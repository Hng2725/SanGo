import type { AuthUser } from '@sango/shared';
import { mockDeep } from 'jest-mock-extended';
import type { PrismaService } from '../../prisma/prisma.service';
import { AdminStatsService } from './admin-stats.service';
const actor: AuthUser = {
  id: 'admin1',
  email: 'admin@sango.vn',
  fullName: 'Admin',
  role: 'ADMIN',
  ownerStatus: 'NONE',
};
describe('AdminStatsService', () => {
  it('groups bookings and realized COMPLETED revenue by Vietnam day without extra yesterday count query', async () => {
    const prisma = {
      booking: {
        findMany: jest.fn(),
        groupBy: jest.fn(),
        count: jest.fn(),
        aggregate: jest.fn(),
      },
      user: { count: jest.fn() },
      complaint: { count: jest.fn() },
      court: { findMany: jest.fn() },
      $transaction: jest.fn().mockResolvedValue([
        [
          { createdAt: new Date('2026-11-20T17:00:00Z') }, // 2026-11-21 00:00 VN (today)
          { createdAt: new Date('2026-11-19T17:30:00Z') }, // 2026-11-20 00:30 VN (yesterday)
        ],
        [
          {
            startAt: new Date('2026-11-20T17:00:00Z'),
            status: 'COMPLETED',
            totalPrice: 200000,
            court: {
              sport: 'FOOTBALL',
              venue: {
                id: 'v1',
                slug: 'stadium',
                name: 'Stadium',
                district: 'Quận 1',
                city: 'TP.HCM',
                imageUrls: [],
                avgRating: 4.5,
                owner: { fullName: 'Owner' },
                courts: [{ sport: 'FOOTBALL' }, { sport: 'PICKLEBALL' }],
              },
            },
          },
          {
            startAt: new Date('2026-11-20T18:00:00Z'),
            status: 'CONFIRMED',
            totalPrice: 150000,
            court: {
              sport: 'FOOTBALL',
              venue: {
                id: 'v1',
                slug: 'stadium',
                name: 'Stadium',
                district: 'Quận 1',
                city: 'TP.HCM',
                imageUrls: [],
                avgRating: 4.5,
                owner: { fullName: 'Owner' },
                courts: [{ sport: 'FOOTBALL' }, { sport: 'PICKLEBALL' }],
              },
            },
          },
          {
            startAt: new Date('2026-11-20T19:00:00Z'),
            status: 'CANCELLED',
            totalPrice: 999999,
            court: {
              sport: 'TENNIS',
              venue: {
                id: 'v2',
                slug: 'cancelled-venue',
                name: 'Cancelled',
                district: 'Quận 2',
                city: 'TP.HCM',
                imageUrls: [],
                avgRating: 4,
                owner: { fullName: 'Owner 2' },
                courts: [{ sport: 'TENNIS' }],
              },
            },
          },
        ],
        [{ status: 'CONFIRMED', _count: { _all: 1 } }],
        2,
        1,
        3,
        1,
        { _sum: { totalPrice: 200000 } },
        { _sum: { totalPrice: 100000 } },
        [
          {
            venue: {
              openingHours: [{ dayOfWeek: 6, isClosed: false, openMinute: 480, closeMinute: 600 }],
            },
            slotLocks: [{ startAt: new Date('2026-11-21T01:00:00Z') }],
            maintenanceBlocks: [],
          },
        ],
      ]),
    };
    const service = new AdminStatsService(prisma as never);
    const result = await service.overview(actor, new Date('2026-11-20T18:00:00Z'));
    expect(result.today).toMatchObject({
      date: '2026-11-21',
      newBookings: 1,
      newBookingsDelta: 0,
      revenue: 200000,
      revenueDeltaPct: 100,
      occupancyRate: 0.5,
    });
    expect(result.bookingsByStatus).toEqual({
      PENDING: 0,
      CONFIRMED: 1,
      COMPLETED: 0,
      NO_SHOW: 0,
      CANCELLED: 0,
      REJECTED: 0,
    });
    expect(result.bySport).toEqual([{ sport: 'FOOTBALL', bookings: 2 }]);
    expect(result.topVenues).toHaveLength(1);
    expect(result.topVenues[0]).toMatchObject({
      slug: 'stadium',
      bookings: 2,
      revenue: 200000,
      sports: ['FOOTBALL', 'PICKLEBALL'],
    });
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { role: 'OWNER', status: 'ACTIVE', ownerStatus: 'PENDING' },
    });
    expect(prisma.booking.count).toHaveBeenCalledTimes(2);
  });

  it('returns null revenueDeltaPct when yesterday revenue is 0 and today revenue > 0', async () => {
    const prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockResolvedValue([
      [],
      [],
      [],
      0,
      0,
      0,
      0,
      { _sum: { totalPrice: 300000 } },
      { _sum: { totalPrice: 0 } },
      [],
    ]);
    const result = await new AdminStatsService(prisma).overview(
      actor,
      new Date('2026-11-20T10:00:00Z'),
    );
    expect(result.today.revenueDeltaPct).toBeNull();
  });

  it.each([
    {
      name: 'overnight slots remain in their Vietnam operating day',
      courts: [
        {
          venue: {
            openingHours: [{ dayOfWeek: 5, isClosed: false, openMinute: 1320, closeMinute: 1560 }],
          },
          slotLocks: [
            { startAt: new Date('2026-11-20T17:00:00Z') },
            { startAt: new Date('2026-11-20T18:00:00Z') },
            { startAt: new Date('2026-11-20T01:00:00Z') },
          ],
          maintenanceBlocks: [],
        },
      ],
      expected: 0.5,
    },
    {
      name: 'maintenance blocks are subtracted from totalSlots',
      courts: [
        {
          venue: {
            // 4 slots: 08-12 VN (01-05 UTC)
            openingHours: [{ dayOfWeek: 5, isClosed: false, openMinute: 480, closeMinute: 720 }],
          },
          slotLocks: [{ startAt: new Date('2026-11-20T01:00:00Z') }],
          maintenanceBlocks: [
            {
              // 10-12 VN maintenance (2 slots)
              startAt: new Date('2026-11-20T03:00:00Z'),
              endAt: new Date('2026-11-20T05:00:00Z'),
            },
          ],
        },
      ],
      expected: 0.5, // 1 booked / (4 - 2) available slots
    },
    { name: 'no active courts', courts: [], expected: 0 },
    {
      name: 'closed courts do not divide by zero',
      courts: [
        {
          venue: {
            openingHours: [{ dayOfWeek: 5, isClosed: true, openMinute: 480, closeMinute: 600 }],
          },
          slotLocks: [{ startAt: new Date('2026-11-20T01:00:00Z') }],
          maintenanceBlocks: [],
        },
      ],
      expected: 0,
    },
  ])('calculates occupancy: $name', async ({ courts, expected }) => {
    const prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockResolvedValue([
      [],
      [],
      [],
      0,
      0,
      0,
      0,
      { _sum: { totalPrice: null } },
      { _sum: { totalPrice: null } },
      courts,
    ]);
    const result = await new AdminStatsService(prisma).overview(
      actor,
      new Date('2026-11-20T10:00:00Z'),
    );
    expect(result.today.occupancyRate).toBe(expected);
    expect(prisma.court.findMany.mock.calls[0]?.[0]).toEqual({
      where: {
        isActive: true,
        venue: { status: 'ACTIVE', owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' } },
      },
      select: {
        venue: { select: { openingHours: true } },
        slotLocks: {
          where: {
            startAt: {
              gte: new Date('2026-11-19T17:00:00Z'),
              lt: new Date('2026-11-20T23:00:00Z'),
            },
            booking: { status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
          },
          select: { startAt: true },
        },
        maintenanceBlocks: {
          where: {
            startAt: { lt: new Date('2026-11-20T23:00:00Z') },
            endAt: { gt: new Date('2026-11-19T17:00:00Z') },
          },
          select: { startAt: true, endAt: true },
        },
      },
    });
  });
});
