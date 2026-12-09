import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../prisma/prisma.service';
import { ReviewsService } from './reviews.service';

describe('ReviewsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: ReviewsService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-25T12:00:00.000Z'));
    prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    service = new ReviewsService(prisma);
  });

  afterEach(() => jest.useRealTimers());

  it('từ chối đánh giá khi đơn chưa COMPLETED (409 REVIEW_NOT_ALLOWED)', async () => {
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'CONFIRMED',
      court: { venueId: 'venue-1' },
      review: null,
    } as never);

    await expect(
      service.create('user-1', { bookingId: 'bk-1', rating: 5, comment: 'Tốt' }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'REVIEW_NOT_ALLOWED' },
    });
  });

  it('từ chối đánh giá lần 2 khi đơn đã có review (409 REVIEW_NOT_ALLOWED)', async () => {
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'COMPLETED',
      court: { venueId: 'venue-1' },
      review: { id: 'rev-1' },
    } as never);

    await expect(service.create('user-1', { bookingId: 'bk-1', rating: 4 })).rejects.toMatchObject({
      status: 409,
      response: { code: 'REVIEW_NOT_ALLOWED' },
    });
  });

  it('tạo đánh giá thành công và tính lại avgRating/reviewCount của cụm sân', async () => {
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'COMPLETED',
      court: { venueId: 'venue-1' },
      review: null,
    } as never);

    prisma.review.create.mockResolvedValue({
      id: 'rev-1',
      bookingId: 'bk-1',
      venueId: 'venue-1',
      userId: 'user-1',
      rating: 4,
      comment: 'Sân sạch',
      ownerReply: null,
      createdAt: new Date('2026-11-20T12:00:00.000Z'),
      updatedAt: new Date('2026-11-20T12:00:00.000Z'),
      user: { id: 'user-1', fullName: 'Nguyễn Văn A' },
      venue: { id: 'venue-1', name: 'Sân A', ownerId: 'owner-1' },
      booking: { court: { id: 'court-1', name: 'Sân 1' } },
    } as never);

    prisma.review.aggregate.mockResolvedValue({
      _avg: { rating: 4.3333 },
      _count: { rating: 3 },
    } as never);
    prisma.venue.update.mockResolvedValue({} as never);

    const dto = await service.create('user-1', {
      bookingId: 'bk-1',
      rating: 4,
      comment: 'Sân sạch',
    });

    expect(dto.rating).toBe(4);
    expect(prisma.$queryRaw.mock.calls).toEqual([
      [['SELECT id FROM "Venue" WHERE id = ', ' FOR UPDATE'], 'venue-1'],
    ]);
    expect(prisma.review.aggregate.mock.calls[0][0]).toMatchObject({
      where: { venueId: 'venue-1', deletedAt: null },
    });
    expect(prisma.venue.update.mock.calls).toEqual([
      [
        {
          where: { id: 'venue-1' },
          data: { avgRating: 4.33, reviewCount: 3 },
        },
      ],
    ]);
  });

  it('remove() thực hiện soft-delete (deletedAt) thay vì xóa cứng và tính lại rating', async () => {
    prisma.review.findUnique.mockResolvedValue({
      id: 'rev-1',
      userId: 'user-1',
      venueId: 'venue-1',
      deletedAt: null,
    } as never);
    prisma.review.aggregate.mockResolvedValue({
      _avg: { rating: null },
      _count: { rating: 0 },
    } as never);

    await service.remove('rev-1', 'user-1');

    expect(prisma.review.delete.mock.calls).toHaveLength(0);
    expect(prisma.review.update.mock.calls).toContainEqual([
      {
        where: { id: 'rev-1' },
        data: { deletedAt: new Date('2026-11-25T12:00:00.000Z') },
      },
    ]);
    expect(prisma.venue.update.mock.calls).toContainEqual([
      {
        where: { id: 'venue-1' },
        data: { avgRating: 0, reviewCount: 0 },
      },
    ]);
  });

  it('chặn đánh giá đơn đặt trực tiếp tại sân (isWalkIn = true) với 403 FORBIDDEN', async () => {
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-walkin',
      customerId: 'owner-1',
      status: 'COMPLETED',
      isWalkIn: true,
      court: { venueId: 'venue-1' },
      review: null,
    } as never);

    await expect(
      service.create('owner-1', {
        bookingId: 'bk-walkin',
        rating: 5,
        comment: 'Tự đánh giá',
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'FORBIDDEN' },
    });
    expect(prisma.review.create.mock.calls).toHaveLength(0);
  });

  it('update() chặn sửa sau 7 ngày hoặc sau khi chủ sân đã phản hồi (409 REVIEW_NOT_ALLOWED)', async () => {
    prisma.review.findUnique.mockResolvedValueOnce({
      id: 'rev-old',
      userId: 'user-1',
      venueId: 'venue-1',
      createdAt: new Date('2026-11-10T12:00:00.000Z'),
      ownerReply: null,
      deletedAt: null,
    } as never);

    await expect(service.update('rev-old', 'user-1', { rating: 3 })).rejects.toMatchObject({
      status: 409,
      response: { code: 'REVIEW_NOT_ALLOWED' },
    });

    prisma.review.findUnique.mockResolvedValueOnce({
      id: 'rev-replied',
      userId: 'user-1',
      venueId: 'venue-1',
      createdAt: new Date('2026-11-24T12:00:00.000Z'),
      ownerReply: 'Cảm ơn bạn',
      deletedAt: null,
    } as never);

    await expect(service.update('rev-replied', 'user-1', { rating: 3 })).rejects.toMatchObject({
      status: 409,
      response: { code: 'REVIEW_NOT_ALLOWED' },
    });
  });

  it('reply() lưu ownerRepliedAt và listByVenue() trả 404 khi cụm sân không ACTIVE', async () => {
    prisma.review.findUnique.mockResolvedValueOnce({
      id: 'rev-1',
      deletedAt: null,
      venue: { ownerId: 'owner-1' },
    } as never);
    prisma.review.update.mockResolvedValueOnce({
      id: 'rev-1',
      bookingId: 'bk-1',
      venueId: 'venue-1',
      rating: 5,
      comment: 'Đẹp',
      ownerReply: 'Cảm ơn bạn!',
      createdAt: new Date('2026-11-24T12:00:00.000Z'),
      updatedAt: new Date('2026-11-25T12:00:00.000Z'),
      user: { id: 'user-1', fullName: 'A' },
      venue: { id: 'venue-1', name: 'Sân A', ownerId: 'owner-1' },
      booking: { court: { id: 'court-1', name: 'Sân 1' } },
    } as never);

    await service.reply('rev-1', 'owner-1', { reply: 'Cảm ơn bạn!' });
    expect(prisma.review.update.mock.calls[0]?.[0]).toMatchObject({
      data: {
        ownerReply: 'Cảm ơn bạn!',
        ownerRepliedAt: new Date('2026-11-25T12:00:00.000Z'),
      },
    });

    prisma.venue.findUnique.mockResolvedValueOnce({ status: 'HIDDEN' } as never);
    await expect(
      service.listByVenue('venue-hidden', { page: 1, pageSize: 10 }),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'NOT_FOUND' },
    });
  });

  it('adminRemove() soft-delete đánh giá và cập nhật rating', async () => {
    prisma.review.findUnique.mockResolvedValueOnce({
      id: 'rev-1',
      venueId: 'venue-1',
      deletedAt: null,
    } as never);
    prisma.review.aggregate.mockResolvedValueOnce({
      _avg: { rating: 5 },
      _count: { rating: 1 },
    } as never);

    await service.adminRemove('rev-1');

    expect(prisma.review.update.mock.calls).toContainEqual([
      {
        where: { id: 'rev-1' },
        data: { deletedAt: new Date('2026-11-25T12:00:00.000Z') },
      },
    ]);
    expect(prisma.venue.update.mock.calls).toContainEqual([
      {
        where: { id: 'venue-1' },
        data: { avgRating: 5, reviewCount: 1 },
      },
    ]);
  });
});
