import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BOOKING_STATUSES,
  MAX_CLOSE_MINUTE,
  toVnParts,
  vnDateMinuteToUtc,
  addDaysToDateStr,
  type AdminOverviewDto,
  type AuthUser,
  type BookingStatus,
  type Sport,
} from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { groupBookingsByVnDate } from './admin-overview.util';
import { generateDaySlots } from '../availability/slot-generator';
@Injectable()
export class AdminStatsService {
  constructor(private readonly prisma: PrismaService) {}
  async overview(actor: AuthUser, now = new Date()): Promise<AdminOverviewDto> {
    if (actor.role !== 'ADMIN')
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Chỉ quản trị viên được xem thống kê',
      );
    const today = toVnParts(now).dateStr,
      tomorrow = addDaysToDateStr(today, 1),
      yesterday = addDaysToDateStr(today, -1);
    const startToday = vnDateMinuteToUtc(today, 0),
      endToday = vnDateMinuteToUtc(tomorrow, 0),
      endOperatingDay = vnDateMinuteToUtc(today, MAX_CLOSE_MINUTE),
      startYesterday = vnDateMinuteToUtc(yesterday, 0);
    const start7 = vnDateMinuteToUtc(addDaysToDateStr(today, -6), 0),
      startMonth = vnDateMinuteToUtc(`${today.slice(0, 7)}-01`, 0);
    const revenueBookingFilter = {
      OR: [
        { status: 'COMPLETED' as const },
        {
          status: 'NO_SHOW' as const,
          payment: { paidAt: { not: null } },
          refundStatus: 'NONE' as const,
        },
      ],
    };

    const [
      recent,
      monthly,
      statusGroups,
      pendingOwners,
      openComplaints,
      pendingConfirm,
      startingSoon,
      todayRevenue,
      yesterdayRevenue,
      activeCourts,
    ] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where: {
          createdAt: { gte: start7, lt: endToday },
          status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] },
        },
        select: { createdAt: true },
      }),
      this.prisma.booking.findMany({
        where: {
          startAt: { gte: startMonth, lt: endToday },
          status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] },
        },
        select: {
          startAt: true,
          status: true,
          totalPrice: true,
          sportSnapshot: true,
          refundStatus: true,
          payment: { select: { paidAt: true } },
          court: {
            select: {
              sport: true,
              venue: {
                select: {
                  id: true,
                  slug: true,
                  name: true,
                  district: true,
                  city: true,
                  imageUrls: true,
                  avgRating: true,
                  owner: { select: { fullName: true } },
                  courts: {
                    where: { isActive: true },
                    select: { sport: true },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.booking.groupBy({
        by: ['status'],
        orderBy: { status: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.user.count({
        where: { role: 'OWNER', status: 'ACTIVE', ownerStatus: 'PENDING' },
      }),
      this.prisma.complaint.count({ where: { status: 'OPEN' } }),
      this.prisma.booking.count({ where: { status: 'PENDING' } }),
      this.prisma.booking.count({
        where: {
          status: 'PENDING',
          startAt: { gte: now, lte: new Date(now.getTime() + 3 * 3600000) },
        },
      }),
      this.prisma.booking.aggregate({
        where: {
          ...revenueBookingFilter,
          startAt: { gte: startToday, lt: endToday },
        },
        _sum: { totalPrice: true },
      }),
      this.prisma.booking.aggregate({
        where: {
          ...revenueBookingFilter,
          startAt: { gte: startYesterday, lt: startToday },
        },
        _sum: { totalPrice: true },
      }),
      this.prisma.court.findMany({
        where: {
          isActive: true,
          venue: {
            status: 'ACTIVE',
            owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
          },
        },
        select: {
          venue: { select: { openingHours: true } },
          slotLocks: {
            where: {
              startAt: { gte: startToday, lt: endOperatingDay },
              booking: { status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
            },
            select: { startAt: true },
          },
          maintenanceBlocks: {
            where: {
              startAt: { lt: endOperatingDay },
              endAt: { gt: startToday },
            },
            select: { startAt: true, endAt: true },
          },
        },
      }),
    ]);
    const last7Days = groupBookingsByVnDate(
      recent.map((item) => item.createdAt),
      today,
      7,
    );
    const yesterdayBookings = last7Days[5].bookings;
    const todayBookings = last7Days[6].bookings;
    const yesterdayAmount = yesterdayRevenue._sum.totalPrice ?? 0,
      todayAmount = todayRevenue._sum.totalPrice ?? 0;
    const bySport = new Map<Sport, number>();
    const byVenue = new Map<string, AdminOverviewDto['topVenues'][number]>();
    for (const booking of monthly) {
      if (
        booking.status !== 'CONFIRMED' &&
        booking.status !== 'COMPLETED' &&
        booking.status !== 'NO_SHOW'
      ) {
        continue;
      }
      const sport = booking.sportSnapshot ?? booking.court.sport;
      bySport.set(sport, (bySport.get(sport) ?? 0) + 1);
      const venue = booking.court.venue;
      const venueSports = Array.isArray(venue.courts)
        ? [...new Set(venue.courts.map((c) => c.sport))]
        : [];
      const item = byVenue.get(venue.id) ?? {
        id: venue.id,
        slug: venue.slug,
        name: venue.name,
        district: venue.district,
        city: venue.city,
        imageUrl: venue.imageUrls[0] ?? null,
        sports: venueSports,
        ownerName: venue.owner.fullName,
        bookings: 0,
        revenue: 0,
        avgRating: venue.avgRating,
      };
      item.bookings += 1;
      const earnsRevenue =
        booking.status === 'COMPLETED' ||
        (booking.status === 'NO_SHOW' &&
          booking.payment?.paidAt != null &&
          booking.refundStatus === 'NONE');
      if (earnsRevenue) item.revenue += booking.totalPrice;
      if (!item.sports.includes(sport)) item.sports.push(sport);
      byVenue.set(venue.id, item);
    }
    const bookingsByStatus = Object.fromEntries(
      BOOKING_STATUSES.map((status) => {
        const count = statusGroups.find((group) => group.status === status)?._count;
        return [status, typeof count === 'object' ? (count?._all ?? 0) : 0];
      }),
    ) as Record<BookingStatus, number>;
    let totalSlots = 0;
    let bookedSlots = 0;
    for (const court of activeCourts) {
      const slots = generateDaySlots(court.venue.openingHours, today);
      const blocks = court.maintenanceBlocks ?? [];
      const availableSlots = slots.filter(
        (slot) =>
          !blocks.some(
            (block) =>
              block.startAt.getTime() < slot.endAt.getTime() &&
              block.endAt.getTime() > slot.startAt.getTime(),
          ),
      );
      const occupied = new Set(court.slotLocks.map((lock) => lock.startAt.getTime()));
      totalSlots += availableSlots.length;
      bookedSlots += availableSlots.filter((slot) => occupied.has(slot.startAt.getTime())).length;
    }
    const revenueDeltaPct =
      yesterdayAmount > 0
        ? Math.round(((todayAmount - yesterdayAmount) / yesterdayAmount) * 100)
        : todayAmount > 0
          ? null
          : 0;
    return {
      today: {
        date: today,
        newBookings: todayBookings,
        newBookingsDelta: todayBookings - yesterdayBookings,
        occupancyRate: totalSlots ? bookedSlots / totalSlots : 0,
        revenue: todayAmount,
        revenueDeltaPct,
        pendingConfirm,
        startingSoon,
      },
      last7Days,
      bySport: [...bySport]
        .map(([sport, bookings]) => ({ sport, bookings }))
        .sort((a, b) => b.bookings - a.bookings),
      bookingsByStatus,
      pendingOwners,
      openComplaints,
      topVenues: [...byVenue.values()].sort((a, b) => b.bookings - a.bookings).slice(0, 5),
    };
  }
}
