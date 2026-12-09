import { randomBytes, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Venue } from '@prisma/client';
import {
  addDaysToDateStr,
  enumerateSlotStarts,
  toVnParts,
  venueImageCountSchema,
} from '@sango/shared';
import type {
  CreateVenueInput,
  LocationDto,
  OpeningHourDto,
  OpeningHoursInput,
  OwnerVenueDetailDto,
  UpdateVenueInput,
  VenueDetailDto,
  VenueDto,
} from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { generateDaySlots, type OpeningHourLike } from '../availability/slot-generator';
import {
  toOpeningHourDto,
  toOwnerVenueDetailDto,
  toVenueDetailDto,
  toVenueDto,
} from './venues.mapper';

const MAX_SLUG_RETRIES = 5;

function isSlugUniqueError(error: unknown): boolean {
  if (!isPrismaUniqueError(error)) return false;
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.includes('slug');
  if (typeof target === 'string') return target.includes('slug');
  return false;
}

function extractHostedVenueImageId(
  rawUrl: string,
  baseUrl: URL,
): { isHosted: boolean; imageId: string | null } {
  const isRelative = rawUrl.startsWith('/');
  let parsed: URL;
  try {
    parsed = isRelative ? new URL(rawUrl, baseUrl.origin) : new URL(rawUrl);
  } catch {
    return { isHosted: false, imageId: null };
  }

  const isOurHost = isRelative || parsed.hostname === baseUrl.hostname;
  const normalizedPath = parsed.pathname;
  const matchesBasePath = normalizedPath.startsWith(baseUrl.pathname);
  const matchesRelativeApiPath = normalizedPath.startsWith('/api/venue-images/');

  if (!isOurHost || (!matchesBasePath && !matchesRelativeApiPath)) {
    return { isHosted: false, imageId: null };
  }

  const prefix = matchesBasePath ? baseUrl.pathname : '/api/venue-images/';
  const rest = normalizedPath.slice(prefix.length);
  if (parsed.search || parsed.hash || !rest || rest.includes('/')) {
    return { isHosted: true, imageId: null };
  }
  return { isHosted: true, imageId: rest };
}

function areSlotsWithinOpeningHours(
  slotStarts: readonly Date[],
  openingHours: readonly OpeningHourLike[],
  daySlotsCache: Map<string, Set<number>>,
): boolean {
  if (slotStarts.length === 0) return true;
  const { dateStr } = toVnParts(slotStarts[0]);

  const getDaySlotTimes = (ds: string): Set<number> => {
    let cached = daySlotsCache.get(ds);
    if (!cached) {
      cached = new Set(generateDaySlots(openingHours, ds).map((slot) => slot.startAt.getTime()));
      daySlotsCache.set(ds, cached);
    }
    return cached;
  };

  const todaySlots = getDaySlotTimes(dateStr);
  if (slotStarts.every((start) => todaySlots.has(start.getTime()))) {
    return true;
  }

  const prevDateStr = addDaysToDateStr(dateStr, -1);
  const prevSlots = getDaySlotTimes(prevDateStr);
  return slotStarts.every((start) => prevSlots.has(start.getTime()));
}

export function slugifyVn(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface VenueImageFile {
  buffer: Buffer;
  mimetype: string;
}

@Injectable()
export class VenuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env>,
  ) {}

  private prepareImages(urls: string[], files: VenueImageFile[], savedUrls: string[] = []) {
    const count = venueImageCountSchema.safeParse(urls.length + files.length);
    if (!count.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        count.error.issues[0].message,
      );
    }

    const apiUrl =
      this.config.get<string>('PUBLIC_API_URL') ??
      new URL('/api', this.config.getOrThrow<string>('APP_URL')).href;
    const imageBase = `${apiUrl.replace(/\/+$/, '')}/venue-images/`;
    const baseUrl = new URL(imageBase);

    const savedImageIds = new Set<string>();
    for (const savedUrl of savedUrls) {
      const parsed = extractHostedVenueImageId(savedUrl, baseUrl);
      if (parsed.isHosted && parsed.imageId) {
        savedImageIds.add(parsed.imageId);
      }
    }

    const normalizedUrls: string[] = [];
    const keptIds: string[] = [];
    for (const url of urls) {
      const parsed = extractHostedVenueImageId(url, baseUrl);
      if (parsed.isHosted) {
        if (!parsed.imageId || !savedImageIds.has(parsed.imageId)) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            'VALIDATION_ERROR',
            'Ảnh đã tải lên không thuộc cụm sân này hoặc đã bị xóa.',
          );
        }
        keptIds.push(parsed.imageId);
        normalizedUrls.push(`${imageBase}${parsed.imageId}`);
      } else {
        normalizedUrls.push(url);
      }
    }

    const images = files.map(({ buffer, mimetype }) => ({
      id: randomUUID(),
      mimeType: mimetype,
      content: new Uint8Array(buffer),
    }));
    return {
      urls: [...normalizedUrls, ...images.map(({ id }) => imageBase + id)],
      images,
      keptIds,
    };
  }

  /** Kiểm tra quyền sở hữu ở tầng dữ liệu. Không tồn tại -> 404, khác chủ -> 403. */
  async assertVenueOwner(
    venueId: string,
    ownerId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Venue> {
    const db = tx ?? this.prisma;
    const venue = await db.venue.findUnique({
      where: { id: venueId },
    });
    if (!venue) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cụm sân không tồn tại');
    }
    if (venue.ownerId !== ownerId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền quản lý cụm sân này',
      );
    }
    return venue;
  }

  async listMine(ownerId: string): Promise<VenueDto[]> {
    const venues = await this.prisma.venue.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
    });
    return venues.map(toVenueDto);
  }

  async getMine(id: string, ownerId: string): Promise<OwnerVenueDetailDto> {
    await this.assertVenueOwner(id, ownerId);
    const venue = await this.prisma.venue.findUniqueOrThrow({
      where: { id },
      include: {
        courts: { orderBy: { createdAt: 'asc' } },
        openingHours: { orderBy: { dayOfWeek: 'asc' } },
      },
    });
    return toOwnerVenueDetailDto(venue);
  }

  async create(
    ownerId: string,
    input: CreateVenueInput,
    files: VenueImageFile[] = [],
  ): Promise<OwnerVenueDetailDto> {
    const { urls, images } = this.prepareImages(input.imageUrls, files);
    const baseSlug = slugifyVn(input.name) || 'cum-san';
    let slug = baseSlug;

    const existing = await this.prisma.venue.findUnique({ where: { slug } });
    if (existing) {
      slug = `${baseSlug}-${randomBytes(2).toString('hex')}`;
    }

    for (let attempt = 0; attempt <= MAX_SLUG_RETRIES; attempt++) {
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const venue = await tx.venue.create({
            data: {
              ownerId,
              name: input.name,
              slug,
              description: input.description,
              address: input.address,
              district: input.district,
              city: input.city,
              latitude: input.latitude,
              longitude: input.longitude,
              phone: input.phone,
              imageUrls: urls,
              ...(images.length ? { images: { create: images } } : {}),
              cancelBeforeHours: input.cancelBeforeHours,
              status: 'ACTIVE',
            },
          });

          const defaultOpeningHours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
            venueId: venue.id,
            dayOfWeek,
            isClosed: false,
            openMinute: 360, // 06:00
            closeMinute: 1320, // 22:00
          }));

          await tx.openingHour.createMany({
            data: defaultOpeningHours,
          });

          return tx.venue.findUniqueOrThrow({
            where: { id: venue.id },
            include: {
              courts: true,
              openingHours: { orderBy: { dayOfWeek: 'asc' } },
            },
          });
        });

        return toOwnerVenueDetailDto(created);
      } catch (error) {
        if (isSlugUniqueError(error) && attempt < MAX_SLUG_RETRIES) {
          slug = `${baseSlug}-${randomBytes(2).toString('hex')}`;
          continue;
        }
        if (isSlugUniqueError(error)) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Không thể tạo đường dẫn cụm sân do trùng lặp, vui lòng thử lại',
          );
        }
        throw error;
      }
    }

    throw new AppException(
      HttpStatus.CONFLICT,
      'CONFLICT',
      'Không thể tạo đường dẫn cụm sân do trùng lặp, vui lòng thử lại',
    );
  }

  async update(
    id: string,
    ownerId: string,
    input: UpdateVenueInput,
    files: VenueImageFile[] = [],
  ): Promise<OwnerVenueDetailDto> {
    const venue = await this.assertVenueOwner(id, ownerId);
    const photos =
      input.imageUrls !== undefined || files.length > 0
        ? this.prepareImages(input.imageUrls ?? venue.imageUrls, files, venue.imageUrls)
        : undefined;
    const keptIds = photos?.keptIds;

    try {
      const updated = await this.prisma.venue.update({
        // Check the previous list before changing the row and its stored images.
        where: { id, ...(photos ? { imageUrls: { equals: venue.imageUrls } } : {}) },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.district !== undefined ? { district: input.district } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
          ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(photos
            ? {
                imageUrls: photos.urls,
                images: {
                  deleteMany: { id: { notIn: keptIds } },
                  create: photos.images,
                },
              }
            : {}),
          ...(input.cancelBeforeHours !== undefined
            ? { cancelBeforeHours: input.cancelBeforeHours }
            : {}),
        },
        include: {
          courts: { orderBy: { createdAt: 'asc' } },
          openingHours: { orderBy: { dayOfWeek: 'asc' } },
        },
      });

      return toOwnerVenueDetailDto(updated);
    } catch (error) {
      if (
        photos &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Danh sách ảnh đã thay đổi. Tải lại trang trước khi lưu.',
        );
      }
      throw error;
    }
  }

  async getImage(id: string) {
    const image = await this.prisma.venueImage.findUnique({
      where: { id },
      select: { content: true, mimeType: true },
    });
    if (!image) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy ảnh cụm sân');
    }
    return image;
  }

  async hide(id: string, ownerId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.assertVenueOwner(id, ownerId, tx);
      await tx.$queryRaw`SELECT id FROM "Court" WHERE "venueId" = ${id} ORDER BY id FOR UPDATE`;

      const now = new Date();
      const [futureBookings, activeHoldCount] = await Promise.all([
        tx.booking.findMany({
          where: {
            court: { venueId: id },
            status: { in: ['PENDING', 'CONFIRMED'] },
            endAt: { gt: now },
          },
          select: { code: true },
          orderBy: { startAt: 'asc' },
        }),
        tx.bookingHold.count({
          where: {
            court: { venueId: id },
            expiresAt: { gt: now },
          },
        }),
      ]);

      if (futureBookings.length > 0 || activeHoldCount > 0) {
        const bookingCodes = futureBookings.map((b) => b.code);
        const message =
          bookingCodes.length > 0
            ? `Không thể ẩn cụm sân vì còn đơn đặt sân đang hiệu lực: ${bookingCodes.join(', ')}`
            : 'Không thể ẩn cụm sân vì đang có khách giữ chỗ';
        throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', message, { bookingCodes });
      }

      await tx.venue.update({
        where: { id },
        data: { status: 'HIDDEN' },
      });
    });
  }

  async reopen(id: string, ownerId: string): Promise<void> {
    await this.assertVenueOwner(id, ownerId);

    const [owner, latestAdminAction] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: ownerId },
        select: { status: true, ownerStatus: true },
      }),
      this.prisma.auditLog.findFirst({
        where: {
          targetType: 'VENUE',
          targetId: id,
          action: { in: ['VENUE_HIDDEN', 'VENUE_REOPENED'] },
        },
        orderBy: { createdAt: 'desc' },
        select: { action: true },
      }),
    ]);

    if (owner && (owner.status !== 'ACTIVE' || owner.ownerStatus !== 'APPROVED')) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Tài khoản chủ sân hiện không đủ điều kiện mở lại cụm sân',
      );
    }

    if (latestAdminAction?.action === 'VENUE_HIDDEN') {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Cụm sân đang bị quản trị viên tạm ẩn, bạn không thể tự mở lại. Vui lòng liên hệ hỗ trợ.',
      );
    }

    await this.prisma.venue.update({
      where: { id, ownerId },
      data: { status: 'ACTIVE' },
    });
  }

  async replaceOpeningHours(
    venueId: string,
    ownerId: string,
    input: OpeningHoursInput,
  ): Promise<OpeningHourDto[]> {
    await this.assertVenueOwner(venueId, ownerId);

    const hours = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Court" WHERE "venueId" = ${venueId} ORDER BY id FOR UPDATE`;

      const now = new Date();
      const [futureBookings, activeHolds] = await Promise.all([
        tx.booking.findMany({
          where: {
            court: { venueId },
            status: { in: ['PENDING', 'CONFIRMED'] },
            endAt: { gt: now },
          },
          select: { code: true, startAt: true, endAt: true },
          orderBy: { startAt: 'asc' },
        }),
        tx.bookingHold.findMany({
          where: {
            court: { venueId },
            expiresAt: { gt: now },
          },
          select: { id: true, startAt: true, endAt: true },
        }),
      ]);

      const daySlotsCache = new Map<string, Set<number>>();
      const bookingCodes: string[] = [];
      for (const booking of futureBookings) {
        const slots = enumerateSlotStarts(booking.startAt, booking.endAt);
        if (!areSlotsWithinOpeningHours(slots, input, daySlotsCache)) {
          bookingCodes.push(booking.code);
        }
      }

      let hasConflictingHold = false;
      for (const hold of activeHolds) {
        const slots = enumerateSlotStarts(hold.startAt, hold.endAt);
        if (!areSlotsWithinOpeningHours(slots, input, daySlotsCache)) {
          hasConflictingHold = true;
          break;
        }
      }

      if (bookingCodes.length > 0 || hasConflictingHold) {
        const message =
          bookingCodes.length > 0
            ? `Giờ mở cửa mới không bao gồm các đơn đặt sân đã có: ${bookingCodes.join(', ')}`
            : 'Giờ mở cửa mới xung đột với lượt giữ chỗ đang hiệu lực';
        throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', message, { bookingCodes });
      }

      await tx.openingHour.deleteMany({ where: { venueId } });
      await tx.openingHour.createMany({
        data: input.map((h) => ({
          venueId,
          dayOfWeek: h.dayOfWeek,
          isClosed: h.isClosed,
          openMinute: h.openMinute,
          closeMinute: h.closeMinute,
        })),
      });
      return tx.openingHour.findMany({
        where: { venueId },
        orderBy: { dayOfWeek: 'asc' },
      });
    });

    return hours.map(toOpeningHourDto);
  }

  async getOpeningHours(venueId: string): Promise<OpeningHourDto[]> {
    const hours = await this.prisma.openingHour.findMany({
      where: { venueId },
      orderBy: { dayOfWeek: 'asc' },
    });
    return hours.map(toOpeningHourDto);
  }

  async getPublicBySlug(slug: string): Promise<VenueDetailDto> {
    const venue = await this.prisma.venue.findUnique({
      where: {
        slug,
        status: 'ACTIVE',
        owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
      },
      include: {
        owner: { select: { fullName: true, status: true, ownerStatus: true } },
        courts: {
          where: { isActive: true },
          include: { priceRules: true },
          orderBy: { createdAt: 'asc' },
        },
        openingHours: { orderBy: { dayOfWeek: 'asc' } },
      },
    });

    if (
      !venue ||
      venue.status !== 'ACTIVE' ||
      venue.owner?.status !== 'ACTIVE' ||
      venue.owner?.ownerStatus !== 'APPROVED'
    ) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy cụm sân');
    }

    return toVenueDetailDto(venue);
  }

  async getLocations(): Promise<LocationDto[]> {
    const venues = await this.prisma.venue.findMany({
      where: {
        status: 'ACTIVE',
        owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
        courts: { some: { isActive: true } },
      },
      select: { city: true, district: true },
      distinct: ['city', 'district'],
      orderBy: [{ city: 'asc' }, { district: 'asc' }],
    });

    const cityMap = new Map<string, Set<string>>();
    for (const v of venues) {
      if (!cityMap.has(v.city)) {
        cityMap.set(v.city, new Set());
      }
      cityMap.get(v.city)?.add(v.district);
    }

    const result: LocationDto[] = [];
    for (const [city, districtSet] of cityMap.entries()) {
      result.push({
        city,
        districts: Array.from(districtSet),
      });
    }
    return result;
  }
}
