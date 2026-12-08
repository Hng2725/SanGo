import { mockDeep } from 'jest-mock-extended';
import type { PrismaService } from '../../prisma/prisma.service';
import type { VenuesService } from '../venues/venues.service';
import { StatsService } from './stats.service';

describe('StatsService summary', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-20T18:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('tính độ lấp theo lịch mở cửa của sân chủ sở hữu, kể cả sau nửa đêm', async () => {
    const prisma = mockDeep<PrismaService>();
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
      },
    ] as never);
    const result = await new StatsService(prisma, mockDeep<VenuesService>()).summary('owner-1');
    expect(result).toMatchObject({
      newBookings: 5,
      newBookingsDelta: 3,
      occupancyRate: 0.5,
      todayRevenue: 200000,
      revenueDeltaPct: 100,
      startingSoon: 1,
    });
    expect(prisma.court.findMany.mock.calls[0]?.[0]?.where).toEqual({
      isActive: true,
      venue: { ownerId: 'owner-1', status: 'ACTIVE' },
    });
    expect(prisma.booking.count.mock.calls[2]?.[0]?.where?.court).toEqual({
      venue: { ownerId: 'owner-1' },
    });
  });

  it('không tính tỉ lệ và phần trăm so sánh khi không có khung giờ hoặc doanh thu hôm trước', async () => {
    const prisma = mockDeep<PrismaService>();
    prisma.booking.count.mockResolvedValue(0);
    prisma.booking.aggregate.mockResolvedValue({ _sum: { totalPrice: null } } as never);
    prisma.venue.findMany.mockResolvedValue([]);
    prisma.court.findMany.mockResolvedValue([]);
    const result = await new StatsService(prisma, mockDeep<VenuesService>()).summary('owner-2');
    expect(result.occupancyRate).toBeNull();
    expect(result.revenueDeltaPct).toBeNull();
  });
});
