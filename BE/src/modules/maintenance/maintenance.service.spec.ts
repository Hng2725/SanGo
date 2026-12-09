import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/exceptions/app.exception';
import { MaintenanceService } from './maintenance.service';

describe('MaintenanceService', () => {
  const prisma = {
    maintenanceBlock: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    slotLock: {
      findMany: jest.fn<Promise<unknown[]>, [unknown]>(),
    },
    bookingHold: {
      deleteMany: jest.fn(),
    },
    bookingPayment: {
      findFirst: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const courtsService = {
    getCourtForOwner: jest.fn(),
  };

  const service = new MaintenanceService(prisma as never, courtsService as never);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T00:00:00Z'));
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => Promise<unknown>) =>
      callback(prisma),
    );
  });
  afterEach(() => jest.useRealTimers());

  describe('create', () => {
    const futureStart = '2026-12-01T01:00:00.000Z';
    const futureEnd = '2026-12-01T03:00:00.000Z';

    it('locks court BEFORE checking ownership and creating maintenance inside transaction', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({ id: 'c1' });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.slotLock.findMany.mockResolvedValue([]);
      prisma.maintenanceBlock.create.mockResolvedValue({
        id: 'mb1',
        courtId: 'c1',
        startAt: new Date(futureStart),
        endAt: new Date(futureEnd),
        reason: null,
        createdAt: new Date(),
      });
      const result = await service.create('c1', 'owner1', 'u1', {
        startAt: futureStart,
        endAt: futureEnd,
      });
      expect(result.id).toBe('mb1');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('FOR UPDATE')]),
        'c1',
      );
      expect(courtsService.getCourtForOwner).toHaveBeenCalledWith('c1', 'owner1', prisma);
      expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        courtsService.getCourtForOwner.mock.invocationCallOrder[0],
      );
      expect(courtsService.getCourtForOwner.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.maintenanceBlock.findFirst.mock.invocationCallOrder[0],
      );
    });

    it('returns hasActiveHold & holdExpiresAt when only live holds overlap and overrideHolds is false', async () => {
      const holdExpiry = new Date('2026-11-28T00:05:00.000Z');
      courtsService.getCourtForOwner.mockResolvedValue({ id: 'c1' });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.slotLock.findMany.mockResolvedValue([
        { bookingId: null, booking: null, holdId: 'hold1', expiresAt: holdExpiry },
      ]);

      let caught: unknown;
      try {
        await service.create('c1', 'owner1', 'u1', {
          startAt: futureStart,
          endAt: futureEnd,
        });
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'MAINTENANCE_CONFLICT',
        details: {
          bookingCodes: [],
          hasActiveHold: true,
          holdExpiresAt: holdExpiry.toISOString(),
        },
      });
      const query: unknown = prisma.slotLock.findMany.mock.calls[0][0];
      expect(query).toHaveProperty('where.OR.1.holdId', { not: null });
      expect(query).toHaveProperty('where.OR.1.expiresAt.gte', new Date());
    });

    it('overrides unpaid active holds when overrideHolds=true', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({ id: 'c1' });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.slotLock.findMany.mockResolvedValue([
        {
          bookingId: null,
          booking: null,
          holdId: 'hold1',
          expiresAt: new Date('2026-11-28T00:05:00.000Z'),
        },
      ]);
      prisma.bookingPayment.findFirst.mockResolvedValue(null);
      prisma.bookingHold.deleteMany.mockResolvedValue({ count: 1 });
      prisma.maintenanceBlock.create.mockResolvedValue({
        id: 'mb_override',
        courtId: 'c1',
        startAt: new Date(futureStart),
        endAt: new Date(futureEnd),
        reason: 'Sửa đèn',
        createdAt: new Date(),
      });

      const result = await service.create('c1', 'owner1', 'u1', {
        startAt: futureStart,
        endAt: futureEnd,
        reason: 'Sửa đèn',
        overrideHolds: true,
      });

      expect(result.id).toBe('mb_override');
      expect(
        (prisma.bookingPayment.findFirst.mock.calls as Array<[unknown]>)[0]?.[0],
      ).toMatchObject({
        where: {
          AND: [
            {
              OR: [
                { quoteKey: { in: ['hold:hold1'] } },
                { checkoutRequest: { path: ['input', 'holdIds'], array_contains: ['hold1'] } },
              ],
            },
            {
              OR: [
                { paidAt: { not: null }, resolvedAt: null },
                {
                  verificationEnabled: true,
                  submittedAt: null,
                  completionFailedAt: null,
                  expiresAt: { gt: new Date('2026-11-28T00:00:00.000Z') },
                },
              ],
            },
          ],
        },
      });
      expect(prisma.bookingHold.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['hold1'] } },
      });
    });

    it('refuses to override holds that already have an active paid BookingPayment', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({ id: 'c1' });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.slotLock.findMany.mockResolvedValue([
        {
          bookingId: null,
          booking: null,
          holdId: 'hold_paid',
          expiresAt: new Date('2026-11-28T00:05:00.000Z'),
        },
      ]);
      prisma.bookingPayment.findFirst.mockResolvedValue({ code: 'PAY123' });

      await expect(
        service.create('c1', 'owner1', 'u1', {
          startAt: futureStart,
          endAt: futureEnd,
          overrideHolds: true,
        }),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: 'MAINTENANCE_CONFLICT' },
      });
      expect(prisma.bookingHold.deleteMany).not.toHaveBeenCalled();
    });

    it('ném lỗi 403 khi không sở hữu sân con', async () => {
      courtsService.getCourtForOwner.mockRejectedValue({
        status: HttpStatus.FORBIDDEN,
      });

      await expect(
        service.create('c1', 'owner1', 'u1', {
          startAt: futureStart,
          endAt: futureEnd,
        }),
      ).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('ném lỗi 409 MAINTENANCE_CONFLICT kèm mã đơn khi trùng với đơn đang hiệu lực', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({ id: 'c1' });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);

      prisma.slotLock.findMany.mockResolvedValue([
        { id: 'lock1', bookingId: 'b1', booking: { code: 'SG261120ABCD' } },
        { id: 'lock2', bookingId: 'b2', booking: { code: 'SG261120EFGH' } },
      ]);

      let caught: unknown;
      try {
        await service.create('c1', 'owner1', 'u1', {
          startAt: futureStart,
          endAt: futureEnd,
        });
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'MAINTENANCE_CONFLICT',
        details: {
          bookingCodes: ['SG261120ABCD', 'SG261120EFGH'],
        },
      });
    });

    it('ném lỗi 409 CONFLICT khi trùng với một lịch bảo trì khác', async () => {
      courtsService.getCourtForOwner.mockResolvedValue({ id: 'c1' });
      prisma.maintenanceBlock.findFirst.mockResolvedValue({ id: 'existing_mb' });

      let caught: unknown;
      try {
        await service.create('c1', 'owner1', 'u1', {
          startAt: futureStart,
          endAt: futureEnd,
        });
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appErr.getResponse()).toMatchObject({
        code: 'CONFLICT',
      });
    });
  });

  describe('update', () => {
    const newStart = '2026-12-02T01:00:00.000Z';
    const newEnd = '2026-12-02T03:00:00.000Z';

    it('atomically updates maintenance window inside transaction with Court FOR UPDATE', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb1',
        courtId: 'c1',
        startAt: new Date('2026-12-01T01:00:00.000Z'),
        endAt: new Date('2026-12-01T02:00:00.000Z'),
        court: { venue: { ownerId: 'owner1' } },
      });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.slotLock.findMany.mockResolvedValue([]);
      prisma.maintenanceBlock.update.mockResolvedValue({
        id: 'mb1',
        courtId: 'c1',
        startAt: new Date(newStart),
        endAt: new Date(newEnd),
        reason: 'Cập nhật lịch',
        createdAt: new Date('2026-11-27T00:00:00.000Z'),
      });

      const res = await service.update('owner1', 'mb1', {
        startAt: newStart,
        endAt: newEnd,
        reason: 'Cập nhật lịch',
      });

      expect(res.id).toBe('mb1');
      expect(res.startAt).toBe(newStart);
      expect(prisma.$queryRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('FOR UPDATE')]),
        'c1',
      );
      expect(
        (prisma.maintenanceBlock.findFirst.mock.calls as Array<[unknown]>)[0]?.[0],
      ).toMatchObject({
        where: { id: { not: 'mb1' } },
      });
    });

    it('blocks updating with 409 MAINTENANCE_CONFLICT when overlapping booking exists', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb1',
        courtId: 'c1',
        startAt: new Date('2026-12-01T01:00:00.000Z'),
        endAt: new Date('2026-12-01T02:00:00.000Z'),
        court: { venue: { ownerId: 'owner1' } },
      });
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.slotLock.findMany.mockResolvedValue([
        { id: 'lock1', bookingId: 'b1', booking: { code: 'SG_BOOKED' } },
      ]);

      await expect(
        service.update('owner1', 'mb1', { startAt: newStart, endAt: newEnd }),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: 'MAINTENANCE_CONFLICT', details: { bookingCodes: ['SG_BOOKED'] } },
      });
      expect(prisma.maintenanceBlock.update).not.toHaveBeenCalled();
    });

    it('rejects updating past maintenance block with 409 CONFLICT', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb_past',
        courtId: 'c1',
        startAt: new Date('2026-11-20T01:00:00.000Z'),
        endAt: new Date('2026-11-20T02:00:00.000Z'),
        court: { venue: { ownerId: 'owner1' } },
      });

      await expect(
        service.update('owner1', 'mb_past', { startAt: newStart, endAt: newEnd }),
      ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
    });

    it('rejects updating another owner maintenance block with 403', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb1',
        courtId: 'c1',
        endAt: new Date('2026-12-01T02:00:00.000Z'),
        court: { venue: { ownerId: 'other_owner' } },
      });

      await expect(
        service.update('owner1', 'mb1', { startAt: newStart, endAt: newEnd }),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });
  });

  describe('remove', () => {
    it('ném lỗi 403 khi xóa lịch bảo trì thuộc sân của chủ khác', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb1',
        endAt: new Date('2026-12-01T02:00:00.000Z'),
        court: {
          venue: {
            ownerId: 'other_owner',
          },
        },
      });

      await expect(service.remove('mb1', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('chặn xóa lịch bảo trì đã kết thúc với 409 CONFLICT', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb_past',
        endAt: new Date('2026-11-27T23:00:00.000Z'),
        court: {
          venue: {
            ownerId: 'owner1',
          },
        },
      });

      await expect(service.remove('mb_past', 'owner1')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: {
          code: 'CONFLICT',
          message: 'Không thể xóa lịch bảo trì đã kết thúc',
        },
      });
      expect(prisma.maintenanceBlock.delete).not.toHaveBeenCalled();
    });

    it('xóa lịch bảo trì tương lai thành công', async () => {
      prisma.maintenanceBlock.findUnique.mockResolvedValue({
        id: 'mb_future',
        endAt: new Date('2026-12-01T02:00:00.000Z'),
        court: {
          venue: {
            ownerId: 'owner1',
          },
        },
      });

      await service.remove('mb_future', 'owner1');
      expect(prisma.maintenanceBlock.delete).toHaveBeenCalledWith({ where: { id: 'mb_future' } });
    });
  });
});
