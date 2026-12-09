import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/exceptions/app.exception';
import { CourtsService } from './courts.service';

describe('CourtsService', () => {
  const prisma = {
    court: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    booking: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    bookingHold: {
      count: jest.fn(),
    },
    recurringSeries: {
      count: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const service = new CourtsService(prisma as never, {} as never);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.court.findUnique.mockResolvedValue({
      id: 'court_1234',
      venueId: 'v1',
      name: 'Sân 1',
      sport: 'FOOTBALL',
      basePricePerHour: 150_000,
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      venue: { id: 'v1', ownerId: 'owner1', status: 'ACTIVE' },
    });
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => Promise<unknown>) =>
      callback(prisma),
    );
    prisma.booking.findMany.mockResolvedValue([]);
    prisma.booking.count.mockResolvedValue(0);
    prisma.bookingHold.count.mockResolvedValue(0);
    prisma.recurringSeries.count.mockResolvedValue(0);
  });

  describe('getActiveCourt', () => {
    it('throws 404 when owner is LOCKED or not APPROVED', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court_1234',
        isActive: true,
        venue: {
          status: 'ACTIVE',
          owner: { status: 'LOCKED', ownerStatus: 'APPROVED' },
        },
      });

      await expect(service.getActiveCourt('court_1234')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('returns active court when venue and owner are ACTIVE & APPROVED', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court_1234',
        isActive: true,
        venue: {
          id: 'v1',
          status: 'ACTIVE',
          owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
        },
      });

      const court = await service.getActiveCourt('court_1234');
      expect(court.id).toBe('court_1234');
      expect((prisma.court.findUnique.mock.calls as Array<[unknown]>)[0]?.[0]).toMatchObject({
        where: {
          venue: {
            status: 'ACTIVE',
            owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
          },
        },
      });
    });
  });

  describe('update', () => {
    it('blocks setting isActive=false with 409 CONFLICT when future bookings exist', async () => {
      prisma.booking.findMany.mockResolvedValue([{ code: 'SG_FUT1' }]);

      let caught: unknown;
      try {
        await service.update('court_1234', 'owner1', { isActive: false });
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'CONFLICT',
        details: { bookingCodes: ['SG_FUT1'] },
      });
      expect(prisma.$queryRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('FOR UPDATE')]),
        'court_1234',
      );
      expect(prisma.court.update).not.toHaveBeenCalled();
    });

    it('blocks setting isActive=false with 409 CONFLICT when active holds exist', async () => {
      prisma.bookingHold.count.mockResolvedValue(1);

      await expect(
        service.update('court_1234', 'owner1', { isActive: false }),
      ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
      expect(prisma.court.update).not.toHaveBeenCalled();
    });

    it('blocks changing sport when active recurring series exists', async () => {
      prisma.recurringSeries.count.mockResolvedValue(1);

      await expect(
        service.update('court_1234', 'owner1', { sport: 'BADMINTON' }),
      ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
      expect(prisma.court.update).not.toHaveBeenCalled();
    });

    it('blocks changing sport when future bookings exist', async () => {
      prisma.booking.findMany.mockResolvedValue([{ code: 'SG_SP1' }]);

      await expect(
        service.update('court_1234', 'owner1', { sport: 'TENNIS' }),
      ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
      expect(prisma.court.update).not.toHaveBeenCalled();
    });

    it('updates court when no conflicts exist', async () => {
      prisma.court.findFirst.mockResolvedValue(null);
      prisma.court.update.mockResolvedValue({
        id: 'court_1234',
        venueId: 'v1',
        name: 'Sân 1 Mới',
        sport: 'FOOTBALL',
        basePricePerHour: 180_000,
        isActive: true,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      });

      const updated = await service.update('court_1234', 'owner1', {
        name: 'Sân 1 Mới',
        basePricePerHour: 180_000,
      });

      expect(updated.name).toBe('Sân 1 Mới');
      expect(updated.basePricePerHour).toBe(180_000);
    });
  });

  describe('remove', () => {
    it('blocks removal with 409 CONFLICT when future PENDING/CONFIRMED bookings exist', async () => {
      prisma.booking.findMany.mockResolvedValue([{ code: 'SG_ACTIVE1' }]);

      let caught: unknown;
      try {
        await service.remove('court_1234', 'owner1');
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'CONFLICT',
        details: { bookingCodes: ['SG_ACTIVE1'] },
      });
      expect(prisma.court.delete).not.toHaveBeenCalled();
      expect(prisma.court.update).not.toHaveBeenCalled();
    });

    it('blocks removal with 409 CONFLICT when active holds exist', async () => {
      prisma.bookingHold.count.mockResolvedValueOnce(1);

      await expect(service.remove('court_1234', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
      });
      expect(prisma.court.delete).not.toHaveBeenCalled();
      expect(prisma.court.update).not.toHaveBeenCalled();
    });

    it('soft-deletes and renames a court when only historical bookings exist', async () => {
      prisma.booking.count.mockResolvedValue(2);

      await service.remove('court_1234', 'owner1');

      expect(prisma.court.delete).not.toHaveBeenCalled();
      expect(prisma.court.update).toHaveBeenCalledWith({
        where: { id: 'court_1234' },
        data: { isActive: false, name: 'Sân 1 (đã xóa 1234)' },
      });
    });

    it('soft-deletes and renames a court with recurring reservations', async () => {
      prisma.recurringSeries.count.mockResolvedValue(1);

      await service.remove('court_1234', 'owner1');

      expect(prisma.court.delete).not.toHaveBeenCalled();
      expect(prisma.court.update).toHaveBeenCalledWith({
        where: { id: 'court_1234' },
        data: { isActive: false, name: 'Sân 1 (đã xóa 1234)' },
      });
    });

    it('physically removes a court without any reservation references', async () => {
      await service.remove('court_1234', 'owner1');
      expect(prisma.court.delete).toHaveBeenCalledWith({ where: { id: 'court_1234' } });
    });

    it('rejects removal of another owner court', async () => {
      await expect(service.remove('court_1234', 'other_owner')).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
      expect(prisma.court.delete).not.toHaveBeenCalled();
    });
  });
});
