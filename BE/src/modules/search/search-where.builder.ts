import type { Prisma } from '@prisma/client';
import type { SearchVenuesQuery } from '@sango/shared';
import { vnDateMinuteToUtc } from '@sango/shared';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function parseTimeToMinute(time: string): number {
  if (time === '24:00') return 1440;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Hàm thuần (không phụ thuộc IO) xây dựng Prisma.VenueWhereInput từ query params.
 * @param query - Đã được validate bởi searchVenuesQuerySchema
 * @param now  - Thời điểm hiện tại (dùng để kiểm tra hold chưa hết hạn và chặn khung quá khứ)
 */
export function buildSearchWhere(query: SearchVenuesQuery, now: Date): Prisma.VenueWhereInput {
  const where: Prisma.VenueWhereInput = {
    status: 'ACTIVE',
    owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
  };

  // Tìm kiếm theo tên hoặc địa chỉ
  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: 'insensitive' } },
      { address: { contains: query.q, mode: 'insensitive' } },
    ];
  }

  // Lọc theo city/district
  if (query.city) {
    where.city = { equals: query.city, mode: 'insensitive' };
  }
  if (query.district) {
    where.district = { equals: query.district, mode: 'insensitive' };
  }

  // Điều kiện courts cơ bản
  const courtCondition: Prisma.CourtWhereInput = { isActive: true };
  if (query.sport) {
    courtCondition.sport = query.sport;
  }

  // Nếu có date/from/to → thêm điều kiện khả dụng
  if (query.date && query.from && query.to) {
    const fromMinute = parseTimeToMinute(query.from);
    const toMinute = parseTimeToMinute(query.to);

    const fromUtc = vnDateMinuteToUtc(query.date, fromMinute);
    const toUtc = vnDateMinuteToUtc(query.date, toMinute);

    // Không bao giờ trả về khung giờ đã qua như là còn trống
    if (fromUtc.getTime() <= now.getTime()) {
      return { id: { in: [] } };
    }

    // Tính dayOfWeek theo giờ VN: dùng fromUtc rồi shift về VN
    const dayOfWeek = new Date(fromUtc.getTime() + VN_OFFSET_MS).getUTCDay();

    // Lọc không có slotLock chồng [fromUtc, toUtc)
    const noSlotLock: Prisma.SlotLockWhereInput = {
      startAt: { gte: fromUtc, lt: toUtc },
      OR: [{ bookingId: { not: null } }, { expiresAt: { gt: now } }],
    };

    // Lọc không có maintenanceBlock chồng
    const noMaintenance: Prisma.MaintenanceBlockWhereInput = {
      startAt: { lt: toUtc },
      endAt: { gt: fromUtc },
    };

    courtCondition.slotLocks = { none: noSlotLock };
    courtCondition.maintenanceBlocks = { none: noMaintenance };

    // Venue phải có openingHour khớp dayOfWeek và bao phủ [fromMinute, toMinute]
    where.openingHours = {
      some: {
        isClosed: false,
        OR: [
          { dayOfWeek, openMinute: { lte: fromMinute }, closeMinute: { gte: toMinute } },
          {
            dayOfWeek: (dayOfWeek + 6) % 7,
            openMinute: { lte: fromMinute + 1440 },
            closeMinute: { gte: toMinute + 1440 },
          },
        ],
      },
    };
  } else if (query.date) {
    const dayStartUtc = vnDateMinuteToUtc(query.date, 0);
    const dayOfWeek = new Date(dayStartUtc.getTime() + VN_OFFSET_MS).getUTCDay();
    where.openingHours = {
      some: {
        dayOfWeek,
        isClosed: false,
      },
    };
  }

  where.courts = { some: courtCondition };

  return where;
}
