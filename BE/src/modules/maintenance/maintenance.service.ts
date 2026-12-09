import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, type MaintenanceBlock } from '@prisma/client';
import type { CreateMaintenanceInput, MaintenanceDto, UpdateMaintenanceInput } from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CourtsService } from '../courts/courts.service';
import { toMaintenanceDto } from './maintenance.mapper';

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtsService: CourtsService,
  ) {}

  async findOverlapping(
    courtIds: string[],
    from: Date,
    to: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<MaintenanceBlock[]> {
    const db = tx ?? this.prisma;
    return db.maintenanceBlock.findMany({
      where: {
        courtId: { in: courtIds },
        startAt: { lt: to },
        endAt: { gt: from },
      },
    });
  }

  async listUpcoming(courtId: string, ownerId: string): Promise<MaintenanceDto[]> {
    await this.courtsService.getCourtForOwner(courtId, ownerId);

    const now = new Date();
    const blocks = await this.prisma.maintenanceBlock.findMany({
      where: {
        courtId,
        endAt: { gte: now },
      },
      orderBy: { startAt: 'asc' },
    });

    return blocks.map(toMaintenanceDto);
  }

  private async assertNoSlotConflictsOrOverrideHolds(
    tx: Prisma.TransactionClient,
    courtId: string,
    startAt: Date,
    endAt: Date,
    now: Date,
    overrideHolds: boolean,
  ): Promise<void> {
    const conflictedLocks = await tx.slotLock.findMany({
      where: {
        courtId,
        startAt: { gte: startAt, lt: endAt },
        OR: [{ bookingId: { not: null } }, { holdId: { not: null }, expiresAt: { gte: now } }],
      },
      include: {
        booking: { select: { code: true } },
      },
    });

    if (conflictedLocks.length === 0) {
      return;
    }

    const bookingLocks = conflictedLocks.filter(
      (lock) => lock.bookingId != null || lock.booking != null,
    );

    if (bookingLocks.length > 0) {
      const bookingCodes = Array.from(
        new Set(
          bookingLocks
            .map((lock) => lock.booking?.code)
            .filter((code): code is string => Boolean(code)),
        ),
      );
      throw new AppException(
        HttpStatus.CONFLICT,
        'MAINTENANCE_CONFLICT',
        'Khung giờ bảo trì trùng với đơn đặt sân đang hiệu lực',
        { bookingCodes },
      );
    }

    // Chỉ có lượt giữ chỗ (BookingHold) đang hiệu lực bị trùng
    const holdIds = Array.from(
      new Set(
        conflictedLocks
          .map((lock) => lock.holdId)
          .filter((holdId): holdId is string => Boolean(holdId)),
      ),
    );
    const maxHoldExpiryMs = conflictedLocks.reduce<number | null>((max, lock) => {
      const exp = lock.expiresAt?.getTime() ?? null;
      if (exp === null) return max;
      return max === null || exp > max ? exp : max;
    }, null);
    const holdExpiresAt = maxHoldExpiryMs !== null ? new Date(maxHoldExpiryMs).toISOString() : null;

    if (overrideHolds && holdIds.length > 0) {
      const holdMatchConditions: Prisma.BookingPaymentWhereInput[] = [
        { quoteKey: { in: holdIds.map((hid) => `hold:${hid}`) } },
        ...holdIds.map((hid) => ({
          checkoutRequest: {
            path: ['input', 'holdIds'],
            array_contains: [hid],
          },
        })),
      ];

      const protectedPayment = await tx.bookingPayment.findFirst({
        where: {
          AND: [
            { OR: holdMatchConditions },
            {
              OR: [
                { paidAt: { not: null }, resolvedAt: null },
                {
                  verificationEnabled: true,
                  submittedAt: null,
                  completionFailedAt: null,
                  expiresAt: { gt: now },
                },
              ],
            },
          ],
        },
        select: { code: true, paidAt: true },
      });

      if (protectedPayment) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'MAINTENANCE_CONFLICT',
          protectedPayment.paidAt
            ? 'Khách hàng đã thanh toán cho lượt giữ chỗ trong khung giờ này, không thể ghi đè'
            : 'Khách hàng đang trong phiên thanh toán tự động cho khung giờ này, không thể ghi đè',
          { bookingCodes: [], hasActiveHold: true, holdExpiresAt },
        );
      }

      await tx.bookingHold.deleteMany({
        where: { id: { in: holdIds } },
      });
      return;
    }

    throw new AppException(
      HttpStatus.CONFLICT,
      'MAINTENANCE_CONFLICT',
      'Đang có khách hàng giữ chỗ trong khung giờ này. Vui lòng đợi hết hạn giữ chỗ hoặc xác nhận ghi đè.',
      { bookingCodes: [], hasActiveHold: true, holdExpiresAt },
    );
  }

  async create(
    courtId: string,
    ownerId: string,
    userId: string,
    input: CreateMaintenanceInput,
  ): Promise<MaintenanceDto> {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);

    return this.prisma.$transaction(async (tx) => {
      // Serialize maintenance with booking/hold validation for this court.
      await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${courtId} FOR UPDATE`;
      await this.courtsService.getCourtForOwner(courtId, ownerId, tx);

      const now = new Date();
      if (startAt.getTime() <= now.getTime()) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Thời gian bắt đầu bảo trì phải ở tương lai',
        );
      }

      // Kiểm tra trùng với lịch bảo trì khác
      const existingMaintenance = await tx.maintenanceBlock.findFirst({
        where: {
          courtId,
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      });

      if (existingMaintenance) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Khung giờ bảo trì bị trùng với một lịch bảo trì khác đã có',
        );
      }

      await this.assertNoSlotConflictsOrOverrideHolds(
        tx,
        courtId,
        startAt,
        endAt,
        now,
        input.overrideHolds === true,
      );

      const created = await tx.maintenanceBlock.create({
        data: {
          courtId,
          startAt,
          endAt,
          reason: input.reason,
          createdById: userId,
        },
      });

      return toMaintenanceDto(created);
    });
  }

  async update(
    ownerId: string,
    id: string,
    input: UpdateMaintenanceInput,
  ): Promise<MaintenanceDto> {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.maintenanceBlock.findUnique({
        where: { id },
        include: {
          court: {
            include: { venue: true },
          },
        },
      });

      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Lịch bảo trì không tồn tại');
      }

      if (existing.court.venue.ownerId !== ownerId) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Bạn không có quyền cập nhật lịch bảo trì này',
        );
      }

      await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${existing.courtId} FOR UPDATE`;

      const now = new Date();
      if (existing.endAt.getTime() <= now.getTime()) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Không thể cập nhật lịch bảo trì đã kết thúc',
        );
      }

      if (startAt.getTime() <= now.getTime()) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Thời gian bắt đầu bảo trì phải ở tương lai',
        );
      }

      const overlappingMaintenance = await tx.maintenanceBlock.findFirst({
        where: {
          courtId: existing.courtId,
          id: { not: id },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      });

      if (overlappingMaintenance) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Khung giờ bảo trì bị trùng với một lịch bảo trì khác đã có',
        );
      }

      await this.assertNoSlotConflictsOrOverrideHolds(
        tx,
        existing.courtId,
        startAt,
        endAt,
        now,
        input.overrideHolds === true,
      );

      try {
        const updated = await tx.maintenanceBlock.update({
          where: { id },
          data: {
            startAt,
            endAt,
            ...(input.reason !== undefined ? { reason: input.reason } : {}),
          },
        });
        return toMaintenanceDto(updated);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
          throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Lịch bảo trì không tồn tại');
        }
        throw error;
      }
    });
  }

  async remove(id: string, ownerId: string): Promise<void> {
    const block = await this.prisma.maintenanceBlock.findUnique({
      where: { id },
      include: {
        court: {
          include: { venue: true },
        },
      },
    });

    if (!block) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Lịch bảo trì không tồn tại');
    }

    if (block.court.venue.ownerId !== ownerId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền xóa lịch bảo trì này',
      );
    }

    const now = new Date();
    if (block.endAt.getTime() <= now.getTime()) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Không thể xóa lịch bảo trì đã kết thúc',
      );
    }

    await this.prisma.maintenanceBlock.delete({ where: { id } });
  }
}
