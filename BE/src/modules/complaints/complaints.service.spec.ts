import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { AppEvents } from '../../common/events/app-events';
import { PrismaService } from '../../prisma/prisma.service';
import { ComplaintsService } from './complaints.service';

describe('ComplaintsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: jest.Mocked<EventEmitter2>;
  let service: ComplaintsService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    eventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>;
    service = new ComplaintsService(prisma, eventEmitter);
  });

  it('từ chối khiếu nại gắn đơn của người khác (403 FORBIDDEN)', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1', status: 'ACTIVE' } as never);
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'other-user',
      court: { venueId: 'venue-1' },
    } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        title: 'Sân bị dột',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn',
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'FORBIDDEN' },
    });
  });

  it('từ chối khiếu nại không gắn đơn cho cụm sân đang HIDDEN (404 NOT_FOUND)', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1', status: 'HIDDEN' } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        title: 'Sân bị dột',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn',
      }),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'NOT_FOUND' },
    });
  });

  it('chặn tạo trùng khiếu nại đang OPEN/IN_PROGRESS cho cùng bookingId (409 CONFLICT)', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1', status: 'ACTIVE' } as never);
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'user-1',
      court: { venueId: 'venue-1' },
    } as never);
    prisma.complaint.findFirst.mockResolvedValue({ id: 'cmp-open' } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        title: 'Sân bị dột',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn',
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'CONFLICT' },
    });
  });

  it('từ chối chuyển trạng thái khiếu nại đã RESOLVED với 409 INVALID_STATUS_TRANSITION', async () => {
    prisma.complaint.findUnique.mockResolvedValue({
      id: 'cmp-1',
      status: 'RESOLVED',
    } as never);

    await expect(
      service.adminUpdate('cmp-1', 'admin-1', {
        status: 'IN_PROGRESS',
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
  });

  it('cho phép giữ IN_PROGRESS, không ghi đè adminResponse cũ khi truyền rỗng, dùng optimistic lock và emit ComplaintUpdated', async () => {
    prisma.complaint.findUnique.mockResolvedValue({
      id: 'cmp-1',
      status: 'IN_PROGRESS',
      adminResponse: 'Đang liên hệ chủ sân',
    } as never);
    prisma.complaint.updateMany.mockResolvedValue({ count: 1 });
    prisma.complaint.findUniqueOrThrow.mockResolvedValue({
      id: 'cmp-1',
      venueId: 'venue-1',
      venue: { id: 'venue-1', name: 'Sân A' },
      bookingId: null,
      booking: null,
      author: { id: 'u1', fullName: 'Khách', email: 'k@sango.vn' },
      title: 'Khiếu nại',
      content: 'Nội dung khiếu nại dài hơn 10 ký tự',
      status: 'IN_PROGRESS',
      adminResponse: 'Đang liên hệ chủ sân',
      handledBy: { id: 'admin-1', fullName: 'Admin' },
      resolvedAt: null,
      createdAt: new Date('2026-11-20T10:00:00.000Z'),
      updatedAt: new Date('2026-11-20T11:00:00.000Z'),
    } as never);

    const dto = await service.adminUpdate('cmp-1', 'admin-1', {
      status: 'IN_PROGRESS',
      adminResponse: '',
    });

    expect(dto.adminResponse).toBe('Đang liên hệ chủ sân');
    expect(prisma.complaint.updateMany.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 'cmp-1', status: 'IN_PROGRESS' },
      data: {
        status: 'IN_PROGRESS',
        adminResponse: 'Đang liên hệ chủ sân',
        handledById: 'admin-1',
      },
    });
    expect(eventEmitter.emit.mock.calls).toEqual([
      [AppEvents.ComplaintUpdated, { complaintId: 'cmp-1' }],
    ]);
  });

  it('trả 409 INVALID_STATUS_TRANSITION khi updateMany optimistic lock trả count = 0', async () => {
    prisma.complaint.findUnique.mockResolvedValue({
      id: 'cmp-1',
      status: 'OPEN',
      adminResponse: null,
    } as never);
    prisma.complaint.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.adminUpdate('cmp-1', 'admin-1', {
        status: 'RESOLVED',
        adminResponse: 'Đã xử lý xong',
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
    expect(eventEmitter.emit.mock.calls).toHaveLength(0);
  });

  it('listForOwner lọc theo chủ sở hữu cụm sân', async () => {
    prisma.complaint.findMany.mockResolvedValueOnce([]);
    prisma.complaint.count.mockResolvedValueOnce(0);

    await service.listForOwner('owner-1', { page: 1, pageSize: 20, status: 'OPEN' });

    expect(prisma.complaint.findMany.mock.calls[0][0]?.where).toEqual({
      venue: { ownerId: 'owner-1' },
      status: 'OPEN',
    });
  });

  it('chặn gửi trùng khiếu nại không gắn bookingId đang OPEN/IN_PROGRESS với 409 CONFLICT', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1', status: 'ACTIVE' } as never);
    prisma.complaint.findFirst.mockResolvedValue({ id: 'cmp-open' } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        title: 'Khiếu nại spam',
        content: 'Nội dung khiếu nại thử nghiệm dài hơn 10 ký tự',
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'CONFLICT' },
    });
    expect(prisma.complaint.create.mock.calls).toHaveLength(0);
  });
});
