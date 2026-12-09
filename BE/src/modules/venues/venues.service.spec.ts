import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { vnDateMinuteToUtc, type OpeningHoursInput } from '@sango/shared';
import type { Request, Response } from 'express';
import { AppException } from '../../common/exceptions/app.exception';
import { VenueImagesController } from './venues-public.controller';
import { VenuesService } from './venues.service';

type DayOverride = { isClosed?: boolean; openMinute?: number; closeMinute?: number };

function makeDefaultWeekHours(
  overrides: Partial<Record<number, DayOverride>> = {},
): OpeningHoursInput {
  return Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    isClosed: overrides[dayOfWeek]?.isClosed ?? false,
    openMinute: overrides[dayOfWeek]?.openMinute ?? 360,
    closeMinute: overrides[dayOfWeek]?.closeMinute ?? 1320,
  }));
}

describe('VenuesService', () => {
  const prisma = {
    venue: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    venueImage: {
      findUnique: jest.fn(),
    },
    openingHour: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
    },
    booking: {
      findMany: jest.fn(),
    },
    bookingHold: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    auditLog: {
      findFirst: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const config = {
    get: jest.fn().mockReturnValue('https://api.sango.test/api'),
  } as unknown as ConfigService;
  const service = new VenuesService(prisma as never, config);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((cb: (tx: typeof prisma) => Promise<unknown>) =>
      cb(prisma),
    );
  });

  describe('assertVenueOwner', () => {
    it('ném lỗi 404 khi cụm sân không tồn tại', async () => {
      prisma.venue.findUnique.mockResolvedValue(null);

      await expect(service.assertVenueOwner('v1', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('ném lỗi 403 khi cụm sân thuộc về chủ khác', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'other_owner',
      });

      await expect(service.assertVenueOwner('v1', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('trả về venue khi chủ sân hợp lệ', async () => {
      const mockVenue = { id: 'v1', ownerId: 'owner1' };
      prisma.venue.findUnique.mockResolvedValue(mockVenue);

      const result = await service.assertVenueOwner('v1', 'owner1');
      expect(result).toBe(mockVenue);
    });
  });

  describe('reopen', () => {
    it('đưa cụm sân của chủ sở hữu về trạng thái hoạt động', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        status: 'HIDDEN',
      });
      prisma.user.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        ownerStatus: 'APPROVED',
      });
      prisma.auditLog.findFirst.mockResolvedValue(null);

      await service.reopen('v1', 'owner1');

      expect(prisma.venue.update).toHaveBeenCalledWith({
        where: { id: 'v1', ownerId: 'owner1' },
        data: { status: 'ACTIVE' },
      });
    });

    it('chặn chủ sân tự mở lại cụm sân đang bị quản trị viên ẩn (403 FORBIDDEN)', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        status: 'HIDDEN',
      });
      prisma.user.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        ownerStatus: 'APPROVED',
      });
      prisma.auditLog.findFirst.mockResolvedValue({ action: 'VENUE_HIDDEN' });

      await expect(service.reopen('v1', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
        response: { code: 'FORBIDDEN' },
      });
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });

    it('từ chối mở lại cụm sân của chủ khác', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner2' });

      await expect(service.reopen('v1', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('từ chối tạo cụm sân khi thiếu ảnh', async () => {
      await expect(
        service.create('owner1', {
          name: 'Sân bóng Hoa Lư',
          address: '123 Đinh Tiên Hoàng',
          district: 'Quận 1',
          city: 'TP. Hồ Chí Minh',
          imageUrls: [],
          cancelBeforeHours: 2,
        }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('ghi file và giữ URL ảnh ngoài trong cùng lần tạo cụm sân', async () => {
      const buffer = Buffer.from('photo bytes');
      const imageUrl = 'https://example.com/court.jpg';
      prisma.venue.findUnique.mockResolvedValue(null);
      prisma.venue.create.mockReturnValue({ id: 'v_new' });
      prisma.venue.findUniqueOrThrow.mockResolvedValue({
        id: 'v_new',
        createdAt: new Date(),
        courts: [],
        openingHours: [],
      });

      await service.create(
        'owner1',
        {
          name: 'Sân bóng Hoa Lư',
          address: '123 Đinh Tiên Hoàng',
          district: 'Quận 1',
          city: 'TP. Hồ Chí Minh',
          imageUrls: [imageUrl],
          cancelBeforeHours: 2,
        },
        [{ buffer, mimetype: 'image/png' }],
      );

      const [[{ data }]] = prisma.venue.create.mock.calls as [
        {
          data: {
            imageUrls: string[];
            images: { create: { id: string; content: Uint8Array; mimeType: string }[] };
          };
        },
      ][];
      const [image] = data.images.create;
      expect(image).toMatchObject({ content: new Uint8Array(buffer), mimeType: 'image/png' });
      expect(data.imageUrls).toEqual([
        imageUrl,
        `https://api.sango.test/api/venue-images/${image.id}`,
      ]);
    });

    it('sinh hậu tố cho slug khi slug gốc đã tồn tại', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v_existing', slug: 'san-bong-hoa-lu' });

      prisma.venue.create.mockImplementation(({ data }: { data: { slug: string } }) => {
        expect(data.slug).toMatch(/^san-bong-hoa-lu-[a-z0-9]{4}$/);
        return { id: 'v_new', ...data };
      });

      prisma.venue.findUniqueOrThrow.mockResolvedValue({
        id: 'v_new',
        slug: 'san-bong-hoa-lu-abcd',
        name: 'Sân bóng Hoa Lư',
        description: null,
        address: '123 Đinh Tiên Hoàng',
        district: 'Quận 1',
        city: 'TP. Hồ Chí Minh',
        latitude: null,
        longitude: null,
        phone: null,
        imageUrls: ['https://example.com/court.jpg'],
        cancelBeforeHours: 2,
        status: 'ACTIVE',
        avgRating: 0,
        reviewCount: 0,
        createdAt: new Date(),
        courts: [],
        openingHours: [],
      });

      const res = await service.create('owner1', {
        name: 'Sân bóng Hoa Lư',
        address: '123 Đinh Tiên Hoàng',
        district: 'Quận 1',
        city: 'TP. Hồ Chí Minh',
        imageUrls: ['https://example.com/court.jpg'],
        cancelBeforeHours: 2,
      });

      expect(res.name).toBe('Sân bóng Hoa Lư');
    });

    it('thử lại tạo slug khi gặp lỗi Prisma P2002 trùng slug và thành công ở lần thử tiếp theo', async () => {
      prisma.venue.findUnique.mockResolvedValue(null);
      const slugP2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.0.0',
        meta: { target: ['slug'] },
      });

      prisma.venue.create
        .mockRejectedValueOnce(slugP2002)
        .mockRejectedValueOnce(slugP2002)
        .mockResolvedValueOnce({ id: 'v_new' });
      prisma.venue.findUniqueOrThrow.mockResolvedValue({
        id: 'v_new',
        slug: 'san-bong-hoa-lu-12ab',
        name: 'Sân bóng Hoa Lư',
        createdAt: new Date(),
        courts: [],
        openingHours: [],
      });

      const res = await service.create('owner1', {
        name: 'Sân bóng Hoa Lư',
        address: '123 Đinh Tiên Hoàng',
        district: 'Quận 1',
        city: 'TP. Hồ Chí Minh',
        imageUrls: ['https://example.com/court.jpg'],
        cancelBeforeHours: 2,
      });

      expect(res.id).toBe('v_new');
      expect(prisma.venue.create).toHaveBeenCalledTimes(3);
    });

    it('ném 409 CONFLICT sau khi hết số lần thử lại P2002 trùng slug', async () => {
      prisma.venue.findUnique.mockResolvedValue(null);
      const slugP2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.0.0',
        meta: { target: ['slug'] },
      });
      prisma.venue.create.mockRejectedValue(slugP2002);

      await expect(
        service.create('owner1', {
          name: 'Sân bóng Hoa Lư',
          address: '123 Đinh Tiên Hoàng',
          district: 'Quận 1',
          city: 'TP. Hồ Chí Minh',
          imageUrls: ['https://example.com/court.jpg'],
          cancelBeforeHours: 2,
        }),
      ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
      expect(prisma.venue.create).toHaveBeenCalledTimes(6);
    });
  });

  describe('update & imageUrls ownership verification', () => {
    const ownedImageId = '11111111-2222-3333-4444-555555555555';
    const otherImageId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

    it('từ chối xóa ảnh cuối cùng của cụm sân', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        imageUrls: ['https://example.com/court.jpg'],
      });

      await expect(service.update('v1', 'owner1', { imageUrls: [] })).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
      });
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });

    it('chặn bypass uppercase host cho URL ảnh nội bộ thuộc cụm sân khác', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        imageUrls: [`https://api.sango.test/api/venue-images/${ownedImageId}`],
      });

      await expect(
        service.update('v1', 'owner1', {
          imageUrls: [`HTTPS://API.SANGO.TEST/api/venue-images/${otherImageId}`],
        }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    });

    it('chặn bypass query string cho URL ảnh nội bộ', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        imageUrls: [`https://api.sango.test/api/venue-images/${ownedImageId}`],
      });

      await expect(
        service.update('v1', 'owner1', {
          imageUrls: [`https://api.sango.test/api/venue-images/${ownedImageId}?bypass=1`],
        }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    });

    it('chặn đường dẫn tương đối /api/venue-images/:id không thuộc cụm sân', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        imageUrls: [`https://api.sango.test/api/venue-images/${ownedImageId}`],
      });

      await expect(
        service.update('v1', 'owner1', {
          imageUrls: [`/api/venue-images/${otherImageId}`],
        }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    });

    it('chấp nhận đường dẫn tương đối /api/venue-images/:id thuộc chính cụm sân và giữ lại ID ảnh', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        ownerId: 'owner1',
        imageUrls: [`https://api.sango.test/api/venue-images/${ownedImageId}`],
      });
      prisma.venue.update.mockResolvedValue({
        id: 'v1',
        createdAt: new Date(),
        courts: [],
        openingHours: [],
      });

      await service.update('v1', 'owner1', {
        imageUrls: [`/api/venue-images/${ownedImageId}`],
      });

      expect((prisma.venue.update.mock.calls as Array<[unknown]>)[0]?.[0]).toMatchObject({
        data: {
          imageUrls: [`https://api.sango.test/api/venue-images/${ownedImageId}`],
          images: {
            deleteMany: { id: { notIn: [ownedImageId] } },
          },
        },
      });
    });
  });

  describe('hide', () => {
    it('chặn ẩn cụm sân với 409 CONFLICT kèm bookingCodes khi còn đơn tương lai', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner1' });
      prisma.booking.findMany.mockResolvedValue([{ code: 'SG001' }, { code: 'SG002' }]);
      prisma.bookingHold.count.mockResolvedValue(0);

      let caught: unknown;
      try {
        await service.hide('v1', 'owner1');
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'CONFLICT',
        details: { bookingCodes: ['SG001', 'SG002'] },
      });
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });

    it('chặn ẩn cụm sân với 409 CONFLICT khi đang có lượt giữ chỗ hiệu lực', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner1' });
      prisma.booking.findMany.mockResolvedValue([]);
      prisma.bookingHold.count.mockResolvedValue(1);

      await expect(service.hide('v1', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
      });
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });

    it('ẩn cụm sân thành công khi không có đơn tương lai hay giữ chỗ', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner1' });
      prisma.booking.findMany.mockResolvedValue([]);
      prisma.bookingHold.count.mockResolvedValue(0);

      await service.hide('v1', 'owner1');

      expect(prisma.venue.update).toHaveBeenCalledWith({
        where: { id: 'v1' },
        data: { status: 'HIDDEN' },
      });
    });
  });

  describe('replaceOpeningHours', () => {
    it('chặn cập nhật giờ mở cửa với 409 CONFLICT khi đơn tương lai rơi ra ngoài giờ mới', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner1' });
      // 2026-11-20 (Thứ 6, dayOfWeek = 5), đơn 21:00 - 22:00 VN
      prisma.booking.findMany.mockResolvedValue([
        {
          code: 'SG_LATE',
          startAt: vnDateMinuteToUtc('2026-11-20', 1260),
          endAt: vnDateMinuteToUtc('2026-11-20', 1320),
        },
      ]);
      prisma.bookingHold.findMany.mockResolvedValue([]);

      // Đóng cửa Thứ 6 lúc 20:00 (1200) -> đơn 21:00-22:00 bị nằm ngoài!
      const newHours = makeDefaultWeekHours({ 5: { openMinute: 360, closeMinute: 1200 } });

      let caught: unknown;
      try {
        await service.replaceOpeningHours('v1', 'owner1', newHours);
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'CONFLICT',
        details: { bookingCodes: ['SG_LATE'] },
      });
      expect(prisma.$queryRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('ORDER BY id FOR UPDATE')]),
        'v1',
      );
      expect(prisma.openingHour.deleteMany).not.toHaveBeenCalled();
    });

    it('cho phép cập nhật giờ mở cửa khi đơn 00:00-02:00 nằm trong ca qua đêm của ngày trước', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner1' });
      // 2026-11-21 (Thứ 7) 00:00 - 02:00 VN (thuộc ca qua đêm Thứ 6)
      prisma.booking.findMany.mockResolvedValue([
        {
          code: 'SG_OVERNIGHT',
          startAt: vnDateMinuteToUtc('2026-11-21', 0),
          endAt: vnDateMinuteToUtc('2026-11-21', 120),
        },
      ]);
      prisma.bookingHold.findMany.mockResolvedValue([]);
      prisma.openingHour.findMany.mockResolvedValue([]);

      // Thứ 6 mở tới 02:00 hôm sau (1560), Thứ 7 mở từ 06:00 (360)
      const newHours = makeDefaultWeekHours({ 5: { openMinute: 360, closeMinute: 1560 } });

      await service.replaceOpeningHours('v1', 'owner1', newHours);

      expect(prisma.openingHour.deleteMany).toHaveBeenCalledWith({ where: { venueId: 'v1' } });
      expect(prisma.openingHour.createMany).toHaveBeenCalledTimes(1);
    });

    it('chặn cập nhật giờ mở cửa khi lượt giữ chỗ đang hiệu lực rơi ra ngoài giờ mới', async () => {
      prisma.venue.findUnique.mockResolvedValue({ id: 'v1', ownerId: 'owner1' });
      prisma.booking.findMany.mockResolvedValue([]);
      prisma.bookingHold.findMany.mockResolvedValue([
        {
          id: 'h1',
          startAt: vnDateMinuteToUtc('2026-11-20', 360), // 06:00
          endAt: vnDateMinuteToUtc('2026-11-20', 420), // 07:00
        },
      ]);

      // Thứ 6 mở muộn hơn từ 08:00 (480)
      const newHours = makeDefaultWeekHours({ 5: { openMinute: 480, closeMinute: 1320 } });

      await expect(service.replaceOpeningHours('v1', 'owner1', newHours)).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
      });
      expect(prisma.openingHour.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('getPublicBySlug', () => {
    it('ném lỗi 404 khi cụm sân ở trạng thái HIDDEN', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        slug: 'san-an',
        status: 'HIDDEN',
        owner: { fullName: 'Owner', status: 'ACTIVE', ownerStatus: 'APPROVED' },
      });

      await expect(service.getPublicBySlug('san-an')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('ném lỗi 404 khi chủ sân bị LOCKED hoặc chưa APPROVED', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        slug: 'san-locked',
        status: 'ACTIVE',
        owner: { fullName: 'Owner', status: 'LOCKED', ownerStatus: 'APPROVED' },
      });

      await expect(service.getPublicBySlug('san-locked')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });
  });

  describe('getLocations', () => {
    it('chỉ lấy khu vực của cụm sân ACTIVE có chủ ACTIVE/APPROVED và có ít nhất 1 sân con active', async () => {
      prisma.venue.findMany.mockResolvedValue([{ city: 'TP. Hồ Chí Minh', district: 'Quận 1' }]);

      const locations = await service.getLocations();

      expect(prisma.venue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: 'ACTIVE',
            owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
            courts: { some: { isActive: true } },
          },
        }),
      );
      expect(locations).toEqual([{ city: 'TP. Hồ Chí Minh', districts: ['Quận 1'] }]);
    });
  });
});

describe('VenueImagesController', () => {
  const venuesService = {
    getImage: jest.fn(),
  };
  const controller = new VenueImagesController(venuesService as never);

  const createResponseMock = () => {
    const res = {
      set: jest.fn(),
      type: jest.fn(),
      send: jest.fn(),
      status: jest.fn(),
      end: jest.fn(),
    };
    res.set.mockReturnValue(res);
    res.type.mockReturnValue(res);
    res.status.mockReturnValue(res);
    return res;
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sets immutable cache headers, ETag, and nosniff when serving an image', async () => {
    venuesService.getImage.mockResolvedValue({
      content: new Uint8Array([1, 2, 3]),
      mimeType: 'image/webp',
    });
    const res = createResponseMock();
    const req = { headers: {} } as unknown as Request;

    await controller.getImage('img-123', req, res as unknown as Response);

    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'public, max-age=31536000, immutable');
    expect(res.set).toHaveBeenCalledWith('ETag', '"venue-img-img-123"');
    expect(res.set).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(res.type).toHaveBeenCalledWith('image/webp');
    expect(res.send).toHaveBeenCalledWith(Buffer.from([1, 2, 3]));
  });

  it('returns 304 Not Modified when If-None-Match matches ETag', async () => {
    venuesService.getImage.mockResolvedValue({
      content: new Uint8Array([1, 2, 3]),
      mimeType: 'image/webp',
    });
    const res = createResponseMock();
    const req = { headers: { 'if-none-match': '"venue-img-img-123"' } } as unknown as Request;

    await controller.getImage('img-123', req, res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.NOT_MODIFIED);
    expect(res.end).toHaveBeenCalledTimes(1);
    expect(res.send).not.toHaveBeenCalled();
  });
});
