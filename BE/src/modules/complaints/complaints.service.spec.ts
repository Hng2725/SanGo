import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { AppEvents } from '../../common/events/app-events';
import { PrismaService } from '../../prisma/prisma.service';
import { ComplaintsService } from './complaints.service';

describe('ComplaintsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let service: ComplaintsService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    prisma.$transaction.mockImplementation((fn) =>
      typeof fn === 'function' ? fn(prisma) : Promise.resolve([]),
    );
    service = new ComplaintsService(prisma, eventEmitter);
  });

  const makeComplaintRecord = (overrides: Record<string, unknown> = {}) => ({
    id: 'cmp-1',
    code: 'KN-0001',
    authorId: 'user-1',
    venueId: 'venue-1',
    bookingId: 'bk-1',
    type: 'COURT_QUALITY',
    title: 'Mặt sân ướt',
    content: 'Đến sân lúc 14:00 mặt sân còn đọng nước, đèn hỏng 2 cột.',
    desiredResolution: 'PARTIAL_REFUND',
    requestedAmount: 100_000,
    contactPhone: '0901234567',
    status: 'OPEN',
    adminResponse: null,
    handledById: null,
    resolutionType: null,
    refundAmount: null,
    refundStatus: 'NONE',
    rejectReason: null,
    internalNote: 'Ghi chú nội bộ',
    firstRespondedAt: null,
    firstResponseDueAt: new Date('2027-02-01T10:00:00.000Z'),
    dueAt: new Date('2027-02-03T10:00:00.000Z'),
    resolvedAt: null,
    appealCount: 0,
    appealedAt: null,
    createdAt: new Date('2027-01-31T10:00:00.000Z'),
    updatedAt: new Date('2027-01-31T10:00:00.000Z'),
    venue: { id: 'venue-1', name: 'CLB Hoa Lư', ownerId: 'owner-1' },
    booking: {
      id: 'bk-1',
      code: 'SG0001',
      status: 'COMPLETED',
      startAt: new Date('2027-01-31T07:00:00.000Z'),
      endAt: new Date('2027-01-31T08:00:00.000Z'),
      totalPrice: 250_000,
      court: { name: 'Sân 5A' },
    },
    author: { id: 'user-1', fullName: 'Khách An', email: 'an@sango.vn', phone: '0901234567' },
    handledBy: null,
    attachments: [],
    events: [],
    ...overrides,
  });

  it('từ chối khiếu nại gắn đơn của người khác (403 FORBIDDEN)', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1' } as never);
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'other-user',
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 3600_000),
      totalPrice: 250_000,
      court: { venueId: 'venue-1' },
      complaints: [],
    } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        type: 'COURT_QUALITY',
        title: 'Sân bị dột',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn, không thể thi đấu an toàn.',
        desiredResolution: 'NOTE_ONLY',
        attachments: [],
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'FORBIDDEN' },
    });
  });

  it('từ chối tạo khiếu nại khi đơn đang PENDING, quá 7 ngày, hoặc đã có khiếu nại mở (409)', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1' } as never);

    prisma.booking.findUnique.mockResolvedValueOnce({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'PENDING',
      startAt: new Date(Date.now() + 3600_000),
      totalPrice: 250_000,
      court: { venueId: 'venue-1' },
      complaints: [],
    } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        type: 'COURT_QUALITY',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn, không thể thi đấu an toàn.',
        desiredResolution: 'NOTE_ONLY',
        attachments: [],
      }),
    ).rejects.toMatchObject({ status: 409 });

    prisma.booking.findUnique.mockResolvedValueOnce({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 8 * 24 * 3600_000),
      totalPrice: 250_000,
      court: { venueId: 'venue-1' },
      complaints: [],
    } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        type: 'COURT_QUALITY',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn, không thể thi đấu an toàn.',
        desiredResolution: 'NOTE_ONLY',
        attachments: [],
      }),
    ).rejects.toMatchObject({ status: 409 });

    prisma.booking.findUnique.mockResolvedValueOnce({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 3600_000),
      totalPrice: 250_000,
      court: { venueId: 'venue-1' },
      complaints: [{ id: 'existing-open' }],
    } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        type: 'COURT_QUALITY',
        content: 'Sân bị dột nước nhiều chỗ khi mưa lớn, không thể thi đấu an toàn.',
        desiredResolution: 'NOTE_ONLY',
        attachments: [],
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('từ chối khi khiếu nại khác được tạo trước lúc khóa giao dịch', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1' } as never);
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 3600000),
      totalPrice: 250000,
      court: { venueId: 'venue-1' },
      complaints: [],
    } as never);
    prisma.complaint.findFirst.mockResolvedValue({ id: 'other-complaint' } as never);
    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        bookingId: 'bk-1',
        type: 'COURT_QUALITY',
        content: 'Sân bị ướt và không thể sử dụng an toàn.',
        desiredResolution: 'NOTE_ONLY',
        attachments: [],
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('từ chối cập nhật khi trạng thái đã thay đổi đồng thời', async () => {
    prisma.complaint.findUnique.mockResolvedValue(
      makeComplaintRecord({ status: 'IN_PROGRESS' }) as never,
    );
    prisma.complaint.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.manageUpdate(
        'cmp-1',
        {
          id: 'owner-1',
          email: 'o@sango.vn',
          fullName: 'Owner',
          role: 'OWNER',
          ownerStatus: 'APPROVED',
        },
        {
          status: 'RESOLVED',
          resolutionType: 'NO_ACTION',
          adminResponse: 'Đã xử lý và phản hồi khách hàng.',
        },
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('tạo khiếu nại hợp lệ sinh mã KN-000x, ẩn internalNote và emit ComplaintCreated', async () => {
    prisma.venue.findUnique.mockResolvedValue({ id: 'venue-1' } as never);
    prisma.booking.findUnique.mockResolvedValue({
      id: 'bk-1',
      customerId: 'user-1',
      status: 'COMPLETED',
      startAt: new Date(Date.now() - 2 * 3600_000),
      totalPrice: 250_000,
      court: { venueId: 'venue-1' },
      complaints: [],
    } as never);
    prisma.complaint.findFirst.mockResolvedValueOnce(null);
    prisma.complaint.findMany.mockResolvedValue([{ code: 'KN-0005' }] as never);
    prisma.user.findUnique.mockResolvedValue({ phone: '0901234567' } as never);
    prisma.complaint.create.mockResolvedValue(
      makeComplaintRecord({ code: 'KN-0006', internalNote: 'Ẩn với khách' }) as never,
    );

    const dto = await service.create('user-1', {
      venueId: 'venue-1',
      bookingId: 'bk-1',
      type: 'COURT_QUALITY',
      content: 'Đến sân lúc 14:00 mặt sân còn đọng nước, đèn hỏng 2 cột.',
      desiredResolution: 'PARTIAL_REFUND',
      requestedAmount: 100_000,
      attachments: [],
    });

    expect(dto.code).toBe('KN-0006');
    expect(dto.internalNote).toBeNull();
    expect(eventEmitter.emit.mock.calls).toContainEqual([
      AppEvents.ComplaintCreated,
      {
        complaintId: 'cmp-1',
      },
    ]);
  });

  it('từ chối chuyển trạng thái nhảy cóc (OPEN -> RESOLVED) với 409 INVALID_STATUS_TRANSITION', async () => {
    prisma.complaint.findUnique.mockResolvedValue(makeComplaintRecord({ status: 'OPEN' }) as never);

    await expect(
      service.manageUpdate(
        'cmp-1',
        {
          id: 'admin-1',
          email: 'admin@sango.vn',
          fullName: 'Admin',
          role: 'ADMIN',
          ownerStatus: 'NONE',
        },
        {
          status: 'RESOLVED',
          resolutionType: 'APOLOGY_OR_EXPLANATION',
          adminResponse: 'Đã xử lý và gửi lời xin lỗi đến khách hàng.',
        },
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
  });

  it.each(['RESOLVED', 'REJECTED'] as const)(
    'không cho lưu nháp khi khiếu nại đã đóng (%s)',
    async (status) => {
      prisma.complaint.findUnique.mockResolvedValue(makeComplaintRecord({ status }) as never);
      await expect(
        service.manageUpdate(
          'cmp-1',
          {
            id: 'owner-1',
            email: 'owner@sango.vn',
            fullName: 'Chủ sân',
            role: 'OWNER',
            ownerStatus: 'APPROVED',
          },
          { isDraft: true, internalNote: 'Không được lưu' },
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(prisma.complaint.updateMany.mock.calls).toHaveLength(0);
    },
  );

  it('chặn chủ sân khác xử lý khiếu nại không thuộc cụm sân của mình (403 FORBIDDEN)', async () => {
    prisma.complaint.findUnique.mockResolvedValue(
      makeComplaintRecord({
        venue: { id: 'venue-1', name: 'Hoa Lư', ownerId: 'owner-1' },
      }) as never,
    );

    await expect(
      service.manageUpdate(
        'cmp-1',
        {
          id: 'owner-2',
          email: 'o2@sango.vn',
          fullName: 'O2',
          role: 'OWNER',
          ownerStatus: 'APPROVED',
        },
        { isDraft: true, internalNote: 'Thử sửa' },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'FORBIDDEN' },
    });
  });

  it('cho phép khách phản đối 1 lần trong 3 ngày sau RESOLVED và chặn lần 2', async () => {
    prisma.complaint.findUnique.mockResolvedValueOnce(
      makeComplaintRecord({
        status: 'RESOLVED',
        resolvedAt: new Date(Date.now() - 24 * 3600_000),
        appealCount: 0,
      }) as never,
    );
    prisma.complaint.findUnique.mockResolvedValueOnce(
      makeComplaintRecord({ status: 'OPEN', appealCount: 1 }) as never,
    );
    prisma.complaint.updateMany.mockResolvedValue({ count: 1 });

    const reopened = await service.appeal(
      'cmp-1',
      {
        id: 'user-1',
        email: 'an@sango.vn',
        fullName: 'An',
        role: 'CUSTOMER',
        ownerStatus: 'NONE',
      },
      { reason: 'Số tiền hoàn chưa đúng thỏa thuận ban đầu với quản lý sân.' },
    );

    expect(reopened.status).toBe('OPEN');
    expect(eventEmitter.emit.mock.calls).toContainEqual([
      AppEvents.ComplaintAppealed,
      {
        complaintId: 'cmp-1',
      },
    ]);

    prisma.complaint.findUnique.mockResolvedValueOnce(
      makeComplaintRecord({
        status: 'RESOLVED',
        resolvedAt: new Date(Date.now() - 24 * 3600_000),
        appealCount: 1,
      }) as never,
    );

    await expect(
      service.appeal(
        'cmp-1',
        {
          id: 'user-1',
          email: 'an@sango.vn',
          fullName: 'An',
          role: 'CUSTOMER',
          ownerStatus: 'NONE',
        },
        { reason: 'Phản đối lần hai không hợp lệ' },
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('chỉ người có quyền được đọc minh chứng đã gắn khiếu nại', async () => {
    prisma.complaintAttachment.findFirst.mockResolvedValue(null);
    await expect(
      service.authorizeAttachment('private.jpg', {
        id: 'owner-2',
        email: 'o@sango.vn',
        fullName: 'Owner',
        role: 'OWNER',
        ownerStatus: 'APPROVED',
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(prisma.complaintAttachment.findFirst.mock.calls[0]?.[0]?.where).toEqual({
      url: '/api/complaints/attachments/private.jpg',
      complaint: { venue: { ownerId: 'owner-2' } },
    });
  });

  it('không xóa tệp của khách khác hoặc minh chứng đã gửi', async () => {
    await expect(
      service.removePendingAttachment('other--file.png', 'user-1'),
    ).rejects.toMatchObject({ status: 404 });
    prisma.complaintAttachment.findFirst.mockResolvedValue({ id: 'attached' } as never);
    await expect(
      service.removePendingAttachment('user-1--file.png', 'user-1'),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('giữ phản hồi nháp riêng và không gửi thông báo cho khách', async () => {
    prisma.complaint.findUnique.mockResolvedValue(makeComplaintRecord() as never);
    prisma.complaint.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findMany.mockResolvedValue([]);
    await service.manageUpdate(
      'cmp-1',
      {
        id: 'owner-1',
        email: 'o@sango.vn',
        fullName: 'Owner',
        role: 'OWNER',
        ownerStatus: 'APPROVED',
      },
      { isDraft: true, adminResponse: 'Phản hồi đang soạn' },
    );
    expect(prisma.complaint.updateMany.mock.calls[0]?.[0].data).toMatchObject({
      draftResponse: 'Phản hồi đang soạn',
    });
    expect(eventEmitter.emit.mock.calls).toHaveLength(0);
  });

  it('chặn gửi trùng khiếu nại tự do (bookingId = null) đang mở trên cùng cụm sân (409 CONFLICT)', async () => {
    prisma.venue.findUnique.mockResolvedValue({
      id: 'venue-1',
      status: 'ACTIVE',
      ownerId: 'owner-1',
    } as never);
    prisma.complaint.findFirst.mockResolvedValue({ id: 'cmp-open' } as never);

    await expect(
      service.create('user-1', {
        venueId: 'venue-1',
        type: 'OTHER',
        content: 'Nội dung phản ánh chung về chất lượng sân tập kéo dài hơn 20 ký tự.',
        desiredResolution: 'NOTE_ONLY',
        attachments: [],
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'CONFLICT' },
    });
    expect(prisma.complaint.create.mock.calls).toHaveLength(0);
  });

  it('chặn duyệt hoàn tiền cho đơn chưa thanh toán online hoặc đã hoàn tiền ở Booking (P0 Double-Refund)', async () => {
    const adminUser = {
      id: 'admin-1',
      email: 'admin@sango.vn',
      fullName: 'Admin',
      role: 'ADMIN' as const,
      ownerStatus: 'NONE' as const,
    };

    // 1. Đơn chưa thanh toán online -> 409 CONFLICT
    prisma.complaint.findUnique.mockResolvedValueOnce(
      makeComplaintRecord({
        status: 'IN_PROGRESS',
        booking: {
          id: 'bk-1',
          code: 'SG1',
          status: 'COMPLETED',
          startAt: new Date('2026-11-20T07:00:00.000Z'),
          endAt: new Date('2026-11-20T08:00:00.000Z'),
          totalPrice: 200_000,
          isWalkIn: false,
          refundStatus: 'NONE',
          refundAmount: 0,
          payment: null,
          court: { name: 'Sân 1' },
        },
      }) as never,
    );
    await expect(
      service.manageUpdate('cmp-1', adminUser, {
        status: 'RESOLVED',
        resolutionType: 'FULL_REFUND',
        refundAmount: 200_000,
        adminResponse: 'Duyệt hoàn tiền toàn phần cho khách.',
      }),
    ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });

    // 2. Đơn đã thanh toán 200k nhưng Booking đã hoàn 200k -> 409 CONFLICT (chặn hoàn lần 2)
    prisma.complaint.findUnique.mockResolvedValueOnce(
      makeComplaintRecord({
        status: 'IN_PROGRESS',
        booking: {
          id: 'bk-1',
          code: 'SG1',
          status: 'CANCELLED',
          startAt: new Date('2026-11-20T07:00:00.000Z'),
          endAt: new Date('2026-11-20T08:00:00.000Z'),
          totalPrice: 200_000,
          isWalkIn: false,
          refundStatus: 'COMPLETED',
          refundAmount: 200_000,
          payment: {
            paidAt: new Date('2026-11-19T10:00:00.000Z'),
            amount: 200_000,
            receivedAmount: 200_000,
          },
          court: { name: 'Sân 1' },
        },
      }) as never,
    );
    prisma.complaint.aggregate.mockResolvedValueOnce({ _sum: { refundAmount: 0 } } as never);

    await expect(
      service.manageUpdate('cmp-1', adminUser, {
        status: 'RESOLVED',
        resolutionType: 'FULL_REFUND',
        refundAmount: 200_000,
        adminResponse: 'Duyệt hoàn tiền toàn phần lần 2.',
      }),
    ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
  });

  it('chặn OWNER xử lý khiếu nại đã được khách phản đối (appealCount >= 1) với 403 FORBIDDEN', async () => {
    prisma.complaint.findUnique.mockResolvedValueOnce(
      makeComplaintRecord({ status: 'OPEN', appealCount: 1 }) as never,
    );
    await expect(
      service.manageUpdate(
        'cmp-1',
        {
          id: 'owner-1',
          email: 'owner@sango.vn',
          fullName: 'Owner',
          role: 'OWNER',
          ownerStatus: 'APPROVED',
        },
        { status: 'IN_PROGRESS', adminResponse: 'Chủ sân tự mở lại xử lý' },
      ),
    ).rejects.toMatchObject({ status: 403, response: { code: 'FORBIDDEN' } });
  });

  it('không ghi resolutionType/refundAmount vào cột live khi isDraft = true và từ chối file giả mạo magic bytes', async () => {
    prisma.complaint.findUnique.mockResolvedValue(makeComplaintRecord() as never);
    prisma.complaint.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.user.findMany.mockResolvedValueOnce([]);
    await service.manageUpdate(
      'cmp-1',
      {
        id: 'owner-1',
        email: 'o@sango.vn',
        fullName: 'Owner',
        role: 'OWNER',
        ownerStatus: 'APPROVED',
      },
      {
        isDraft: true,
        resolutionType: 'FULL_REFUND',
        refundAmount: 999_999_999,
        adminResponse: 'Nháp',
      },
    );
    const updateData = prisma.complaint.updateMany.mock.calls[0]?.[0].data as Record<
      string,
      unknown
    >;
    expect(updateData).not.toHaveProperty('resolutionType');
    expect(updateData).not.toHaveProperty('refundAmount');

    await expect(
      service.uploadAttachment('user-1', {
        originalname: 'fake.png',
        mimetype: 'image/png',
        size: 16,
        buffer: Buffer.from('<script>alert(1)</script>'),
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: 'VALIDATION_ERROR' } });
  });
});
