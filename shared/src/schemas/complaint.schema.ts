import { z } from 'zod';
import {
  MAX_COMPLAINT_ATTACHMENTS,
  MAX_COMPLAINT_IMAGE_BYTES,
  MAX_COMPLAINT_VIDEO_BYTES,
} from '../booking/complaint-status-machine';
import {
  COMPLAINT_ATTACHMENT_TYPES,
  COMPLAINT_DESIRED_RESOLUTIONS,
  COMPLAINT_RESOLUTION_TYPES,
  COMPLAINT_STATUSES,
  COMPLAINT_TYPES,
} from '../constants/booking-status';
import { dateStrSchema, idSchema, paginationQuerySchema, phoneVnSchema } from './common.schema';

export const complaintAttachmentInputSchema = z
  .object({
    url: z.string().trim().min(1, 'Đường dẫn tệp không hợp lệ'),
    type: z.enum(COMPLAINT_ATTACHMENT_TYPES),
    size: z.number().int().positive('Kích thước tệp không hợp lệ'),
    mimeType: z.string().trim().min(1),
    fileName: z.string().trim().min(1).max(255),
  })
  .superRefine((file, ctx) => {
    const maxBytes = file.type === 'VIDEO' ? MAX_COMPLAINT_VIDEO_BYTES : MAX_COMPLAINT_IMAGE_BYTES;
    if (file.size > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          file.type === 'VIDEO' ? 'Video minh chứng tối đa 50 MB' : 'Ảnh minh chứng tối đa 5 MB',
        path: ['size'],
      });
    }
  });
export type ComplaintAttachmentInput = z.infer<typeof complaintAttachmentInputSchema>;

export const createComplaintSchema = z
  .object({
    venueId: idSchema,
    bookingId: idSchema,
    type: z.enum(COMPLAINT_TYPES, {
      required_error: 'Vui lòng chọn loại khiếu nại',
    }),
    title: z
      .string()
      .trim()
      .max(100, 'Tiêu đề tối đa 100 ký tự')
      .optional()
      .transform((value) => (value && value.length > 0 ? value : undefined)),
    content: z
      .string()
      .trim()
      .min(20, 'Mô tả chi tiết tối thiểu 20 ký tự')
      .max(2000, 'Mô tả chi tiết tối đa 2000 ký tự'),
    desiredResolution: z.enum(COMPLAINT_DESIRED_RESOLUTIONS).default('NOTE_ONLY'),
    requestedAmount: z
      .number({ invalid_type_error: 'Số tiền đề nghị hoàn không hợp lệ' })
      .int('Số tiền đề nghị hoàn phải là số nguyên')
      .positive('Số tiền đề nghị hoàn phải lớn hơn 0')
      .optional(),
    contactPhone: phoneVnSchema.optional(),
    attachments: z
      .array(complaintAttachmentInputSchema)
      .max(MAX_COMPLAINT_ATTACHMENTS, `Tối đa ${MAX_COMPLAINT_ATTACHMENTS} tệp minh chứng`)
      .default([]),
  })
  .superRefine((data, ctx) => {
    if (
      data.desiredResolution === 'PARTIAL_REFUND' &&
      (data.requestedAmount === undefined || data.requestedAmount <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Vui lòng nhập số tiền đề nghị hoàn',
        path: ['requestedAmount'],
      });
    }
  });
export type CreateComplaintInput = z.infer<typeof createComplaintSchema>;

export const updateComplaintSchema = z
  .object({
    isDraft: z.boolean().optional(),
    status: z.enum(COMPLAINT_STATUSES).optional(),
    assigneeId: idSchema.nullable().optional(),
    resolutionType: z.enum(COMPLAINT_RESOLUTION_TYPES).nullable().optional(),
    refundAmount: z
      .number({ invalid_type_error: 'Số tiền hoàn không hợp lệ' })
      .int('Số tiền hoàn phải là số nguyên')
      .min(0, 'Số tiền hoàn không được âm')
      .nullable()
      .optional(),
    adminResponse: z.string().trim().max(2000, 'Phản hồi tối đa 2000 ký tự').nullable().optional(),
    rejectReason: z
      .string()
      .trim()
      .max(2000, 'Lý do từ chối tối đa 2000 ký tự')
      .nullable()
      .optional(),
    internalNote: z
      .string()
      .trim()
      .max(2000, 'Ghi chú nội bộ tối đa 2000 ký tự')
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.isDraft) {
      return;
    }
    if (!data.status) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Vui lòng chọn trạng thái xử lý',
        path: ['status'],
      });
      return;
    }

    if (data.status === 'IN_PROGRESS' && !data.assigneeId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Vui lòng chọn người phụ trách khi chuyển sang Đang xử lý',
        path: ['assigneeId'],
      });
    }

    if (data.status === 'WAITING_CUSTOMER') {
      if (!data.adminResponse || data.adminResponse.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Vui lòng nhập phản hồi nêu rõ nội dung cần khách bổ sung (tối thiểu 10 ký tự)',
          path: ['adminResponse'],
        });
      }
    }

    if (data.status === 'RESOLVED') {
      if (!data.resolutionType) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Vui lòng chọn hình thức giải quyết',
          path: ['resolutionType'],
        });
      }
      if (!data.adminResponse || data.adminResponse.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Vui lòng nhập phản hồi gửi khách (tối thiểu 10 ký tự)',
          path: ['adminResponse'],
        });
      }
      if (
        (data.resolutionType === 'FULL_REFUND' || data.resolutionType === 'PARTIAL_REFUND') &&
        (data.refundAmount === null || data.refundAmount === undefined || data.refundAmount <= 0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Vui lòng nhập số tiền hoàn hợp lệ',
          path: ['refundAmount'],
        });
      }
    }

    if (data.status === 'REJECTED') {
      if (!data.rejectReason || data.rejectReason.length < 20) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Vui lòng nhập lý do từ chối tối thiểu 20 ký tự',
          path: ['rejectReason'],
        });
      }
    }
  });
export type UpdateComplaintInput = z.infer<typeof updateComplaintSchema>;

export const adminUpdateComplaintSchema = updateComplaintSchema;
export type AdminUpdateComplaintInput = UpdateComplaintInput;

export const appealComplaintSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, 'Lý do phản đối tối thiểu 10 ký tự')
    .max(1000, 'Lý do phản đối tối đa 1000 ký tự'),
});
export type AppealComplaintInput = z.infer<typeof appealComplaintSchema>;

export const supplementComplaintSchema = z.object({
  content: z
    .string()
    .trim()
    .min(5, 'Nội dung bổ sung tối thiểu 5 ký tự')
    .max(2000, 'Nội dung bổ sung tối đa 2000 ký tự'),
  attachments: z
    .array(complaintAttachmentInputSchema)
    .max(MAX_COMPLAINT_ATTACHMENTS, `Tối đa ${MAX_COMPLAINT_ATTACHMENTS} tệp minh chứng`)
    .default([]),
});
export type SupplementComplaintInput = z.infer<typeof supplementComplaintSchema>;

export const adminComplaintsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(COMPLAINT_STATUSES).optional(),
  type: z.enum(COMPLAINT_TYPES).optional(),
  venueId: idSchema.optional(),
  from: dateStrSchema.optional(),
  to: dateStrSchema.optional(),
  q: z.string().trim().max(100).optional(),
});
export type AdminComplaintsQuery = z.infer<typeof adminComplaintsQuerySchema>;
export type ManageComplaintsQuery = AdminComplaintsQuery;

export const myComplaintsQuerySchema = paginationQuerySchema;
export type MyComplaintsQuery = z.infer<typeof myComplaintsQuerySchema>;
