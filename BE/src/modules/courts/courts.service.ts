import { HttpStatus, Injectable } from '@nestjs/common';
import type { Court, Prisma, Venue } from '@prisma/client';
import type { CourtDto, CreateCourtInput, UpdateCourtInput } from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { VenuesService } from '../venues/venues.service';
import { toCourtDto } from './courts.mapper';

@Injectable()
export class CourtsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly venuesService: VenuesService,
  ) {}

  async getCourtForOwner(
    courtId: string,
    ownerId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Court & { venue: Venue }> {
    const db = tx ?? this.prisma;
    const court = await db.court.findUnique({
      where: { id: courtId },
      include: { venue: true },
    });
    if (!court) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân con không tồn tại');
    }
    if (court.venue.ownerId !== ownerId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền quản lý sân con này',
      );
    }
    return court;
  }

  async getActiveCourt(courtId: string): Promise<Court & { venue: Venue }> {
    const court = await this.prisma.court.findUnique({
      where: {
        id: courtId,
        isActive: true,
        venue: {
          status: 'ACTIVE',
          owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
        },
      },
      include: {
        venue: {
          include: {
            owner: { select: { status: true, ownerStatus: true } },
          },
        },
      },
    });
    if (
      !court ||
      !court.isActive ||
      court.venue.status !== 'ACTIVE' ||
      court.venue.owner?.status !== 'ACTIVE' ||
      court.venue.owner?.ownerStatus !== 'APPROVED'
    ) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Sân con không tồn tại hoặc đã ngừng hoạt động',
      );
    }
    return court;
  }

  async create(venueId: string, ownerId: string, input: CreateCourtInput): Promise<CourtDto> {
    await this.venuesService.assertVenueOwner(venueId, ownerId);

    const existing = await this.prisma.court.findFirst({
      where: { venueId, name: input.name },
    });
    if (existing) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Tên sân đã tồn tại trong cụm sân này',
      );
    }

    const court = await this.prisma.court.create({
      data: {
        venueId,
        name: input.name,
        sport: input.sport,
        basePricePerHour: input.basePricePerHour,
        isActive: true,
      },
    });

    return toCourtDto(court);
  }

  async update(courtId: string, ownerId: string, input: UpdateCourtInput): Promise<CourtDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${courtId} FOR UPDATE`;
      const existing = await this.getCourtForOwner(courtId, ownerId, tx);

      const now = new Date();

      if (input.isActive === false) {
        const [futureBookings, activeHoldCount] = await Promise.all([
          tx.booking.findMany({
            where: {
              courtId,
              status: { in: ['PENDING', 'CONFIRMED'] },
              endAt: { gt: now },
            },
            select: { code: true },
            orderBy: { startAt: 'asc' },
          }),
          tx.bookingHold.count({
            where: {
              courtId,
              expiresAt: { gt: now },
            },
          }),
        ]);

        if (futureBookings.length > 0 || activeHoldCount > 0) {
          const bookingCodes = futureBookings.map((b) => b.code);
          const message =
            bookingCodes.length > 0
              ? `Không thể tạm ngừng sân vì còn đơn đặt sân đang hiệu lực: ${bookingCodes.join(', ')}`
              : 'Không thể tạm ngừng sân vì đang có khách giữ chỗ';
          throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', message, { bookingCodes });
        }
      }

      if (input.sport && input.sport !== existing.sport) {
        const [futureBookings, activeRecurringCount] = await Promise.all([
          tx.booking.findMany({
            where: {
              courtId,
              status: { in: ['PENDING', 'CONFIRMED'] },
              endAt: { gt: now },
            },
            select: { code: true },
            orderBy: { startAt: 'asc' },
          }),
          tx.recurringSeries.count({
            where: {
              courtId,
              status: 'ACTIVE',
              bookings: {
                some: {
                  status: { in: ['PENDING', 'CONFIRMED'] },
                  endAt: { gt: now },
                },
              },
            },
          }),
        ]);

        if (futureBookings.length > 0 || activeRecurringCount > 0) {
          const bookingCodes = futureBookings.map((b) => b.code);
          const message =
            bookingCodes.length > 0
              ? `Không thể đổi môn thể thao vì sân còn đơn đặt đang hiệu lực: ${bookingCodes.join(', ')}`
              : 'Không thể đổi môn thể thao vì sân đang có lịch đặt cố định hoạt động';
          throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', message, { bookingCodes });
        }
      }

      if (input.name && input.name !== existing.name) {
        const duplicate = await tx.court.findFirst({
          where: {
            venueId: existing.venueId,
            name: input.name,
            NOT: { id: courtId },
          },
        });
        if (duplicate) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Tên sân đã tồn tại trong cụm sân này',
          );
        }
      }

      return tx.court.update({
        where: { id: courtId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.sport !== undefined ? { sport: input.sport } : {}),
          ...(input.basePricePerHour !== undefined
            ? { basePricePerHour: input.basePricePerHour }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
    });

    return toCourtDto(updated);
  }

  async remove(courtId: string, ownerId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${courtId} FOR UPDATE`;
      const court = await this.getCourtForOwner(courtId, ownerId, tx);

      const now = new Date();
      const [futureBookings, activeHoldCount] = await Promise.all([
        tx.booking.findMany({
          where: {
            courtId,
            status: { in: ['PENDING', 'CONFIRMED'] },
            endAt: { gt: now },
          },
          select: { code: true },
          orderBy: { startAt: 'asc' },
        }),
        tx.bookingHold.count({
          where: {
            courtId,
            expiresAt: { gt: now },
          },
        }),
      ]);

      if (futureBookings.length > 0 || activeHoldCount > 0) {
        const bookingCodes = futureBookings.map((b) => b.code);
        const message =
          bookingCodes.length > 0
            ? `Không thể xóa sân vì còn đơn đặt sân đang hiệu lực: ${bookingCodes.join(', ')}`
            : 'Không thể xóa sân vì đang có khách giữ chỗ';
        throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', message, { bookingCodes });
      }

      const [bookingCount, holdCount, recurringCount] = await Promise.all([
        tx.booking.count({ where: { courtId } }),
        tx.bookingHold.count({ where: { courtId } }),
        tx.recurringSeries.count({ where: { courtId } }),
      ]);
      if (bookingCount > 0 || holdCount > 0 || recurringCount > 0) {
        const deletedSuffix = ` (đã xóa ${court.id.slice(-4)})`;
        const archivedName = court.name.endsWith(deletedSuffix)
          ? court.name
          : `${court.name}${deletedSuffix}`;
        await tx.court.update({
          where: { id: courtId },
          data: { isActive: false, name: archivedName },
        });
      } else {
        await tx.court.delete({ where: { id: courtId } });
      }
    });
  }
}
