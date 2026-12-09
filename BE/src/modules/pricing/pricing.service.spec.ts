import { HttpStatus } from '@nestjs/common';
import { PricingService } from './pricing.service';

describe('PricingService', () => {
  const prisma = {
    court: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    priceRule: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const courtsService = {
    getCourtForOwner: jest.fn(),
  };

  const service = new PricingService(prisma as never, courtsService as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => Promise<unknown>) =>
      callback(prisma),
    );
  });

  describe('replaceForOwner', () => {
    it('ném lỗi 403 khi người dùng không sở hữu sân con', async () => {
      courtsService.getCourtForOwner.mockRejectedValue({
        status: HttpStatus.FORBIDDEN,
      });

      await expect(
        service.replaceForOwner('court1', 'owner1', {
          basePricePerHour: 100_000,
          rules: [],
        }),
      ).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });
  });

  describe('quote', () => {
    const startAt = new Date('2026-12-01T01:00:00Z');
    const endAt = new Date('2026-12-01T02:00:00Z');

    it('does not expose a quote for a hidden venue', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        isActive: true,
        venue: { status: 'HIDDEN', owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' } },
        basePricePerHour: 100_000,
        priceRules: [],
      });
      await expect(service.quote('court1', startAt, endAt)).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('rejects public quote when owner is LOCKED', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        isActive: true,
        venue: { status: 'ACTIVE', owner: { status: 'LOCKED', ownerStatus: 'APPROVED' } },
        basePricePerHour: 100_000,
        priceRules: [],
      });

      await expect(service.quote('court1', startAt, endAt)).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('rejects public quote when owner is not APPROVED', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        isActive: true,
        venue: { status: 'ACTIVE', owner: { status: 'ACTIVE', ownerStatus: 'PENDING' } },
        basePricePerHour: 100_000,
        priceRules: [],
      });

      await expect(service.quote('court1', startAt, endAt)).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('returns quote when venue is ACTIVE and owner is ACTIVE + APPROVED', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        isActive: true,
        venue: { status: 'ACTIVE', owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' } },
        basePricePerHour: 120_000,
        priceRules: [],
      });

      const quote = await service.quote('court1', startAt, endAt);
      expect(quote.total).toBe(120_000);
    });

    it('allows quote inside an existing tx without blocking on owner status', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        isActive: true,
        venue: { status: 'ACTIVE', owner: { status: 'LOCKED', ownerStatus: 'APPROVED' } },
        basePricePerHour: 120_000,
        priceRules: [],
      });

      const quote = await service.quote('court1', startAt, endAt, prisma as never);
      expect(quote.total).toBe(120_000);
    });
  });

  describe('copyToCourts', () => {
    it('returns cleanly without transaction when targetCourtIds only contains sourceCourtId', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({
        id: 'court1',
        venueId: 'v1',
      });

      await service.copyToCourts('court1', 'owner1', ['court1', 'court1']);

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.court.updateMany).not.toHaveBeenCalled();
    });

    it('ném lỗi 403 khi một số sân đích thuộc chủ khác (kiểm tra trong transaction)', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({
        id: 'court1',
        venueId: 'v1',
      });
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        basePricePerHour: 150_000,
        priceRules: [],
        venue: { ownerId: 'owner1' },
      });

      // Chỉ tìm thấy 1/2 sân thuộc owner1
      prisma.court.findMany.mockResolvedValue([{ id: 'target1' }]);

      await expect(
        service.copyToCourts('court1', 'owner1', ['target1', 'target_other']),
      ).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('deduplicates targetCourtIds, skips sourceCourtId, and copies inside transaction', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({
        id: 'court1',
        venueId: 'v1',
      });
      prisma.court.findUnique.mockResolvedValue({
        id: 'court1',
        basePricePerHour: 150_000,
        priceRules: [
          {
            dayType: 'WEEKDAY',
            startMinute: 1020,
            endMinute: 1260,
            pricePerHour: 200_000,
            label: 'Giờ vàng',
          },
        ],
        venue: { ownerId: 'owner1' },
      });
      prisma.court.findMany.mockResolvedValue([{ id: 'target1' }, { id: 'target2' }]);

      await service.copyToCourts('court1', 'owner1', ['target1', 'target1', 'court1', 'target2']);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.court.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['target1', 'target2'] }, venue: { ownerId: 'owner1' } },
        select: { id: true },
      });
      expect(prisma.court.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['target1', 'target2'] } },
        data: { basePricePerHour: 150_000 },
      });
      expect(prisma.priceRule.deleteMany).toHaveBeenCalledWith({
        where: { courtId: { in: ['target1', 'target2'] } },
      });
      expect(prisma.priceRule.createMany).toHaveBeenCalledWith({
        data: [
          {
            courtId: 'target1',
            dayType: 'WEEKDAY',
            startMinute: 1020,
            endMinute: 1260,
            pricePerHour: 200_000,
            label: 'Giờ vàng',
          },
          {
            courtId: 'target2',
            dayType: 'WEEKDAY',
            startMinute: 1020,
            endMinute: 1260,
            pricePerHour: 200_000,
            label: 'Giờ vàng',
          },
        ],
      });
    });
  });
});
