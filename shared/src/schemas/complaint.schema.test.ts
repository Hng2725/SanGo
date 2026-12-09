import { describe, expect, it } from 'vitest';
import { createComplaintSchema, updateComplaintSchema } from './complaint.schema';

describe('kiểm tra dữ liệu khiếu nại', () => {
  it('yêu cầu loại, mô tả đủ dài và số tiền khi đề nghị hoàn một phần', () => {
    const base = {
      venueId: 'venue-1',
      bookingId: 'booking-1',
      type: 'COURT_QUALITY',
      content: 'Mặt sân ẩm ướt gây nguy hiểm cho người chơi.',
      desiredResolution: 'PARTIAL_REFUND',
      attachments: [],
    };
    expect(createComplaintSchema.safeParse(base).success).toBe(false);
    expect(createComplaintSchema.safeParse({ ...base, requestedAmount: 50000 }).success).toBe(true);
    expect(
      createComplaintSchema.safeParse({ ...base, bookingId: undefined, requestedAmount: 50000 })
        .success,
    ).toBe(false);
    expect(
      createComplaintSchema.safeParse({ ...base, requestedAmount: 50000, content: 'Quá ngắn' })
        .success,
    ).toBe(false);
    expect(
      createComplaintSchema.safeParse({ ...base, requestedAmount: 50000, type: undefined }).success,
    ).toBe(false);
  });
  it('kiểm tra người phụ trách và dữ liệu bắt buộc theo trạng thái', () => {
    expect(updateComplaintSchema.safeParse({ status: 'IN_PROGRESS' }).success).toBe(false);
    expect(
      updateComplaintSchema.safeParse({ status: 'IN_PROGRESS', assigneeId: 'owner-1' }).success,
    ).toBe(true);
    expect(
      updateComplaintSchema.safeParse({ status: 'WAITING_CUSTOMER', adminResponse: '' }).success,
    ).toBe(false);
    expect(
      updateComplaintSchema.safeParse({
        status: 'RESOLVED',
        resolutionType: 'PARTIAL_REFUND',
        adminResponse: 'Đã xử lý yêu cầu hoàn tiền.',
      }).success,
    ).toBe(false);
    expect(
      updateComplaintSchema.safeParse({
        status: 'RESOLVED',
        resolutionType: 'PARTIAL_REFUND',
        refundAmount: 50000,
        adminResponse: 'Đã xử lý yêu cầu hoàn tiền.',
      }).success,
    ).toBe(true);
    expect(
      updateComplaintSchema.safeParse({ status: 'REJECTED', rejectReason: 'Không đúng' }).success,
    ).toBe(false);
    expect(
      updateComplaintSchema.safeParse({ isDraft: true, adminResponse: 'Bản nháp' }).success,
    ).toBe(true);
  });
});
