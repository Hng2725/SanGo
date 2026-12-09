import { mockDeep } from 'jest-mock-extended';
import type { PrismaClient } from '@prisma/client';
import { seedAdminDemo } from '../../../prisma/seed/admin-demo.seed';
import { seedReviewsAndComplaints } from '../../../prisma/seed/reviews-complaints.seed';

describe('seedAdminDemo khiếu nại', () => {
  it('tạo mã riêng cho ba khiếu nại demo và giữ nguyên mã khi chạy lại', async () => {
    const prisma = mockDeep<PrismaClient>();
    prisma.$transaction.mockImplementation((fn) =>
      typeof fn === 'function' ? fn(prisma) : Promise.resolve([]),
    );
    prisma.user.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'customer-1' }] as never)
      .mockResolvedValueOnce([{ id: 'owner-1' }] as never);
    prisma.user.deleteMany.mockResolvedValue({ count: 0 });
    prisma.user.count.mockResolvedValue(1);
    prisma.venue.upsert.mockResolvedValue({ id: 'venue-1' } as never);
    prisma.venue.findUniqueOrThrow.mockResolvedValue({ id: 'venue-1' } as never);
    prisma.court.upsert.mockResolvedValue({ id: 'court-1' } as never);
    prisma.booking.upsert.mockResolvedValue({ id: 'booking-1' } as never);
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: null }, _count: 0 } as never);

    const now = new Date('2026-12-09T03:00:00Z');
    await seedAdminDemo(prisma, now);

    const rows = prisma.complaint.upsert.mock.calls.map(([args]) => args);
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.create.code)).toEqual([
      'KN-DEMO-ADMIN-01',
      'KN-DEMO-ADMIN-02',
      'KN-DEMO-ADMIN-03',
    ]);
    expect(rows.every((row) => !('code' in row.update))).toBe(true);
    expect(rows[0].create).toMatchObject({
      firstResponseDueAt: new Date('2026-12-10T03:00:00Z'),
      dueAt: new Date('2026-12-12T03:00:00Z'),
    });
  });

  it('mã seed khách không trùng dải mã demo quản trị', async () => {
    const prisma = mockDeep<PrismaClient>();
    prisma.booking.findMany.mockResolvedValue([]);
    prisma.user.findFirst.mockResolvedValue({ id: 'admin-1' } as never);
    prisma.user.findMany.mockResolvedValue([{ id: 'customer-1' }] as never);
    prisma.venue.findMany.mockResolvedValue([{ id: 'venue-1' }] as never);
    (prisma.review.groupBy as unknown as jest.Mock).mockResolvedValue([]);

    await seedReviewsAndComplaints(prisma, new Date('2026-12-09T03:00:00Z'));

    const rows = prisma.complaint.createMany.mock.calls[0]?.[0]?.data;
    if (!Array.isArray(rows)) throw new Error('Thiếu danh sách khiếu nại mẫu');
    const adminCodes = new Set(['KN-DEMO-ADMIN-01', 'KN-DEMO-ADMIN-02', 'KN-DEMO-ADMIN-03']);
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map((row) => row.code)).size).toBe(12);
    expect(rows.every((row) => !adminCodes.has(row.code))).toBe(true);
  });
});
