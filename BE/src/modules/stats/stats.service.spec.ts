import { mockDeep } from 'jest-mock-extended';
import type { PrismaService } from '../../prisma/prisma.service';
import type { VenuesService } from '../venues/venues.service';
import { StatsService } from './stats.service';

describe('StatsService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-20T18:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('tính độ lấp trừ khung bảo trì, chỉ đếm CONFIRMED/COMPLETED, đọc trong 1 transaction và dùng COMPLETED cho todayRevenue', async () => {
    const prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    prisma.booking.count
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);
    prisma.booking.aggregate
      .mockResolvedValueOnce({ _sum: { totalPrice: 500000 } } as never)
      .mockResolvedValueOnce({ _sum: { totalPrice: 200000 } } as never)
      .mockResolvedValueOnce({ _sum: { totalPrice: 100000 } } as never);
    prisma.venue.findMany.mockResolvedValue([]);
    prisma.court.findMany.mockResolvedValue([
      {
        venue: {
          openingHours: [{ dayOfWeek: 6, isClosed: false, openMinute: 1320, closeMinute: 1560 }],
        },
        slotLocks: [
          { startAt: new Date('2026-11-21T15:00:00Z') },
          { startAt: new Date('2026-11-21T17:00:00Z') },
        ],
        maintenanceBlocks: [
          // 1 slot (16:00Z - 17:00Z) đang bảo trì -> chỉ còn 3 slot mở, 2 slot đã đặt => 2/3
          {
            startAt: new Date('2026-11-21T16:00:00Z'),
            endAt: new Date('2026-11-21T17:00:00Z'),
          },
        ],
      },
    ] as never);

    const result = await new StatsService(prisma, mockDeep<VenuesService>()).summary('owner-1');
    expect(result).toMatchObject({
      newBookings: 5,
      newBookingsDelta: 3,
      occupancyRate: 2 / 3,
      todayRevenue: 200000,
      revenueDeltaPct: 100,
      startingSoon: 1,
    });
    expect(prisma.$transaction.mock.calls).toHaveLength(1);
    // pendingCount excludes expired PENDING (startAt > now)
    expect(prisma.booking.count.mock.calls[1]?.[0]?.where).toMatchObject({
      status: 'PENDING',
      startAt: { gt: new Date('2026-11-20T18:00:00Z') },
    });
    // newBookings excludes CANCELLED and REJECTED
    expect(prisma.booking.count.mock.calls[2]?.[0]?.where).toMatchObject({
      court: { venue: { ownerId: 'owner-1' } },
      status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] },
    });
    // todayRevenue includes COMPLETED and paid non-refunded NO_SHOW
    expect(prisma.booking.aggregate.mock.calls[1]?.[0]?.where).toMatchObject({
      OR: [
        { status: 'COMPLETED' },
        { status: 'NO_SHOW', payment: { paidAt: { not: null } }, refundStatus: 'NONE' },
      ],
    });
    // slotLocks counts CONFIRMED, COMPLETED and NO_SHOW
    expect(prisma.court.findMany.mock.calls[0]?.[0]?.select?.slotLocks).toMatchObject({
      where: {
        booking: { status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
      },
    });
  });

  it('không tính tỉ lệ và phần trăm so sánh khi không có khung giờ hoặc doanh thu hôm trước', async () => {
    const prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    prisma.booking.count.mockResolvedValue(0);
    prisma.booking.aggregate.mockResolvedValue({ _sum: { totalPrice: null } } as never);
    prisma.venue.findMany.mockResolvedValue([]);
    prisma.court.findMany.mockResolvedValue([]);
    const result = await new StatsService(prisma, mockDeep<VenuesService>()).summary('owner-2');
    expect(result.occupancyRate).toBeNull();
    expect(result.revenueDeltaPct).toBeNull();
  });

  it('revenue() lọc expectedRevenue theo khoảng [fromUtc, toUtc) và endAt > now', async () => {
    const prisma = mockDeep<PrismaService>();
    prisma.booking.findMany.mockResolvedValueOnce([]);
    prisma.booking.aggregate.mockResolvedValueOnce({ _sum: { totalPrice: 300000 } } as never);

    const res = await new StatsService(prisma, mockDeep<VenuesService>()).revenue('owner-1', {
      from: '2026-11-20',
      to: '2026-11-21',
      groupBy: 'day',
    });

    expect(res.expectedRevenue).toBe(300000);
    expect(prisma.booking.aggregate.mock.calls[0]?.[0]?.where).toEqual({
      status: 'CONFIRMED',
      court: { venue: { ownerId: 'owner-1' } },
      endAt: { gt: new Date('2026-11-20T18:00:00Z') },
      startAt: {
        gte: new Date('2026-11-19T17:00:00.000Z'),
        lt: new Date('2026-11-21T17:00:00.000Z'),
      },
    });
  });
});
