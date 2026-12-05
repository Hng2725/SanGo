import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { VenuesService } from './venues.service';

describe('VenuesService', () => {
  const prisma = {
    venue: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    openingHour: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const config = {
    get: jest.fn().mockReturnValue('https://api.sango.test/api'),
  } as unknown as ConfigService;
  const service = new VenuesService(prisma as never, config);

  beforeEach(() => {
    jest.clearAllMocks();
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

      await service.reopen('v1', 'owner1');

      expect(prisma.venue.update).toHaveBeenCalledWith({
        where: { id: 'v1', ownerId: 'owner1' },
        data: { status: 'ACTIVE' },
      });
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
      prisma.$transaction.mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) =>
        cb(prisma),
      );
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
      // Slug 'san-bong-hoa-lu' đã có trong DB
      prisma.venue.findUnique.mockResolvedValue({ id: 'v_existing', slug: 'san-bong-hoa-lu' });

      prisma.$transaction.mockImplementation(
        async (cb: (tx: typeof prisma) => Promise<unknown>) => {
          return cb(prisma);
        },
      );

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
  });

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

  describe('getPublicBySlug', () => {
    it('ném lỗi 404 khi cụm sân ở trạng thái HIDDEN', async () => {
      prisma.venue.findUnique.mockResolvedValue({
        id: 'v1',
        slug: 'san-an',
        status: 'HIDDEN',
      });

      await expect(service.getPublicBySlug('san-an')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });
  });
});
