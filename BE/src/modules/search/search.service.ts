import { Injectable } from '@nestjs/common';
import type { DayType, Prisma } from '@prisma/client';
import {
  isWeekendDay,
  SLOT_MINUTES,
  type Paginated,
  type SearchVenuesQuery,
  type VenueCardDto,
} from '@sango/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { buildSearchWhere } from './search-where.builder';

interface OpenHourWindow {
  dayOfWeek: number;
  isClosed: boolean;
  openMinute: number;
  closeMinute: number;
}

interface PriceRuleWindow {
  dayType: DayType;
  startMinute: number;
  endMinute: number;
  pricePerHour: number;
}

function computeCourtMinPrice(
  basePricePerHour: number,
  priceRules: readonly PriceRuleWindow[],
  openingHours: readonly OpenHourWindow[],
): number {
  const openWindows = openingHours.filter((oh) => !oh.isClosed && oh.closeMinute > oh.openMinute);
  if (openWindows.length === 0) {
    return basePricePerHour;
  }

  let minPrice: number | null = null;
  for (const oh of openWindows) {
    for (let m = oh.openMinute; m < oh.closeMinute; m += SLOT_MINUTES) {
      const dayOfWeek = m >= 1440 ? (oh.dayOfWeek + 1) % 7 : oh.dayOfWeek;
      const minuteOfDay = m % 1440;
      const dayType: DayType = isWeekendDay(dayOfWeek) ? 'WEEKEND' : 'WEEKDAY';
      const matchingRule = priceRules.find(
        (rule) =>
          rule.dayType === dayType &&
          rule.startMinute <= minuteOfDay &&
          minuteOfDay < rule.endMinute,
      );
      const slotPrice = matchingRule ? matchingRule.pricePerHour : basePricePerHour;
      if (minPrice === null || slotPrice < minPrice) {
        minPrice = slotPrice;
      }
    }
  }

  return minPrice ?? basePricePerHour;
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(query: SearchVenuesQuery): Promise<Paginated<VenueCardDto>> {
    const now = new Date();
    const where = buildSearchWhere(query, now);

    const orderBy = this.resolveOrderBy(query.sort);

    const [total, venues] = await Promise.all([
      this.prisma.venue.count({ where }),
      this.prisma.venue.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          openingHours: {
            where: { isClosed: false },
            select: {
              dayOfWeek: true,
              isClosed: true,
              openMinute: true,
              closeMinute: true,
            },
          },
          courts: {
            where: { isActive: true },
            include: { priceRules: true },
          },
        },
      }),
    ]);

    const items: VenueCardDto[] = venues.map((venue) => {
      const activeCourts = venue.courts;

      // Always keep all active sports of the venue on VenueCardDto.sports
      const sports = [...new Set(activeCourts.map((c) => c.sport))] as VenueCardDto['sports'];

      const priceCourts = query.sport
        ? activeCourts.filter((c) => c.sport === query.sport)
        : activeCourts;
      const courtsForMinPrice = priceCourts.length > 0 ? priceCourts : activeCourts;

      let minPricePerHour: number | null = null;
      for (const court of courtsForMinPrice) {
        const courtMin = computeCourtMinPrice(
          court.basePricePerHour,
          court.priceRules,
          venue.openingHours,
        );
        if (minPricePerHour === null || courtMin < minPricePerHour) {
          minPricePerHour = courtMin;
        }
      }

      return {
        id: venue.id,
        slug: venue.slug,
        name: venue.name,
        address: venue.address,
        district: venue.district,
        city: venue.city,
        imageUrl: venue.imageUrls[0] ?? null,
        sports,
        minPricePerHour,
        avgRating: venue.avgRating,
        reviewCount: venue.reviewCount,
        latitude: venue.latitude,
        longitude: venue.longitude,
      };
    });

    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    };
  }

  private resolveOrderBy(sort: SearchVenuesQuery['sort']): Prisma.VenueOrderByWithRelationInput[] {
    switch (sort) {
      case 'newest':
        return [{ createdAt: 'desc' }, { id: 'asc' }];
      case 'name':
        return [{ name: 'asc' }, { id: 'asc' }];
      case 'rating':
      default:
        return [{ avgRating: 'desc' }, { id: 'asc' }];
    }
  }
}
