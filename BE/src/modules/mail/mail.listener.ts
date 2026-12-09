import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import {
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_TYPE_LABELS,
  formatMinute,
  toVnParts,
} from '@sango/shared';
import {
  AppEvents,
  type AccountStatusChangedPayload,
  type BookingEventPayload,
  type ComplaintEventPayload,
  type OwnerEventPayload,
  type PasswordResetEventPayload,
  type PaymentReviewEventPayload,
  type RecurringEventPayload,
} from '../../common/events/app-events';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from './mail.service';
import {
  emailFrame,
  formatVnd,
  renderEmailCard,
  type EmailCardOptions,
  type EmailDetailRow,
} from './templates/mail.templates';

function formatVnDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  return day && month && year ? `${day}/${month}/${year}` : dateStr;
}

function formatBookingTimeRange(startAt: Date, endAt?: Date): string {
  const start = toVnParts(startAt);
  const dateLabel = formatVnDate(start.dateStr);
  const startTime = formatMinute(start.minuteOfDay);
  if (!endAt) return `${dateLabel} lúc ${startTime}`;
  const diffMinutes = Math.round((endAt.getTime() - startAt.getTime()) / 60_000);
  if (diffMinutes <= 0) return `${dateLabel} lúc ${startTime}`;
  const endTime = formatMinute(start.minuteOfDay + diffMinutes);
  return `${dateLabel} (${startTime} - ${endTime})`;
}

@Injectable()
export class MailListener {
  private readonly logger = new Logger(MailListener.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    @Optional() private readonly config?: ConfigService<Env>,
  ) {}

  private appUrl(path: string): string {
    const base = this.config?.get<string>('APP_URL') ?? 'http://localhost:5173';
    return new URL(path, base).href;
  }

  private async runSafe(eventName: string, task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error) {
      this.logger.error(
        `Event handler failed (${eventName})`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async booking(id: string) {
    return this.prisma.booking.findUnique({
      where: { id },
      include: {
        customer: true,
        payment: true,
        court: { include: { venue: { include: { owner: true } } } },
      },
    });
  }

  private buildBookingDetails(booking: {
    code: string;
    startAt: Date;
    endAt?: Date;
    totalPrice?: number;
    court: { name: string; venue: { name: string; address?: string } };
  }): EmailDetailRow[] {
    const rows: EmailDetailRow[] = [
      { label: 'Mã đơn', value: booking.code },
      { label: 'Cụm sân', value: booking.court.venue.name },
      { label: 'Sân', value: booking.court.name },
      { label: 'Thời gian', value: formatBookingTimeRange(booking.startAt, booking.endAt) },
    ];
    if (booking.court.venue.address) {
      rows.push({ label: 'Địa chỉ', value: booking.court.venue.address });
    }
    if (typeof booking.totalPrice === 'number') {
      rows.push({ label: 'Tổng tiền', value: formatVnd(booking.totalPrice) });
    }
    return rows;
  }

  private async safeSend(to: string, subject: string, content: string): Promise<void> {
    try {
      await this.mail.send({ to, subject, html: emailFrame(subject, content) });
    } catch (error) {
      this.logger.error(
        `Mail delivery failed: ${subject}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async safeSendCard(to: string, subject: string, card: EmailCardOptions): Promise<void> {
    try {
      await this.mail.send({ to, subject, html: renderEmailCard(card) });
    } catch (error) {
      this.logger.error(
        `Mail delivery failed: ${subject}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @OnEvent(AppEvents.BookingCreated, { async: true })
  async bookingCreated({ bookingId }: BookingEventPayload): Promise<void> {
    await this.runSafe(AppEvents.BookingCreated, async () => {
      const booking = await this.booking(bookingId);
      if (!booking) return;
      const details = this.buildBookingDetails(booking);
      await Promise.all([
        this.safeSendCard(booking.customer.email, 'Đã nhận yêu cầu đặt sân', {
          title: 'Đã nhận yêu cầu đặt sân',
          intro: `Đơn ${booking.code} tại ${booking.court.venue.name} đã được gửi đến chủ sân và đang chờ xác nhận.`,
          details,
          cta: { label: 'Xem đơn đặt của tôi', url: this.appUrl('/my-bookings') },
        }),
        this.safeSendCard(booking.court.venue.owner.email, 'Có đơn đặt sân mới', {
          title: 'Có đơn đặt sân mới',
          intro: `${booking.customer.fullName} vừa tạo đơn ${booking.code} cho ${booking.court.name} và đang chờ bạn xác nhận.`,
          details,
          cta: { label: 'Quản lý đơn đặt', url: this.appUrl('/owner/bookings') },
        }),
      ]);
    });
  }

  @OnEvent(AppEvents.BookingConfirmed, { async: true })
  async bookingConfirmed({ bookingId }: BookingEventPayload): Promise<void> {
    await this.runSafe(AppEvents.BookingConfirmed, async () => {
      const booking = await this.booking(bookingId);
      if (!booking) return;
      await this.safeSendCard(booking.customer.email, 'Đơn đặt sân đã được xác nhận', {
        title: 'Đơn đặt sân đã được xác nhận',
        intro: `Đơn ${booking.code} tại ${booking.court.venue.name} đã được chủ sân xác nhận. Chúc bạn có buổi chơi vui vẻ!`,
        details: this.buildBookingDetails(booking),
        cta: { label: 'Xem chi tiết đơn', url: this.appUrl('/my-bookings') },
      });
    });
  }

  @OnEvent(AppEvents.BookingRejected, { async: true })
  async bookingRejected({ bookingId }: BookingEventPayload): Promise<void> {
    await this.runSafe(AppEvents.BookingRejected, async () => {
      const booking = await this.booking(bookingId);
      if (!booking) return;
      const reason = booking.rejectReason ?? 'Không được cung cấp';
      const needsRefund = Boolean(booking.payment?.paidAt) || booking.refundStatus === 'PENDING';
      const details: EmailDetailRow[] = [
        ...this.buildBookingDetails(booking),
        { label: 'Lý do từ chối', value: reason },
      ];
      const deliveries: Promise<void>[] = [
        this.safeSendCard(booking.customer.email, 'Đơn đặt sân bị từ chối', {
          title: 'Đơn đặt sân bị từ chối',
          intro: `Đơn ${booking.code} tại ${booking.court.venue.name} đã bị từ chối.`,
          details,
          notice: needsRefund
            ? 'Đơn đã thanh toán trước và đang chờ xử lý hoàn tiền. Vui lòng theo dõi trạng thái hoàn tiền trên SanGo.'
            : undefined,
          cta: { label: 'Xem đơn đặt của tôi', url: this.appUrl('/my-bookings') },
        }),
      ];
      if (booking.rejectReason) {
        deliveries.push(
          this.safeSendCard(
            booking.court.venue.owner.email,
            'Thông báo đơn đặt sân bị từ chối / quá hạn',
            {
              title: 'Đơn đặt sân đã bị từ chối',
              intro: `Đơn ${booking.code} của khách ${booking.customer.fullName} tại ${booking.court.venue.name} đã chuyển sang trạng thái từ chối.`,
              details,
              notice: needsRefund
                ? 'Đơn này đã được thanh toán trước và cần xử lý hoàn tiền cho khách hàng.'
                : undefined,
              cta: { label: 'Xem danh sách đơn', url: this.appUrl('/owner/bookings') },
            },
          ),
        );
      }
      await Promise.all(deliveries);
    });
  }

  @OnEvent(AppEvents.BookingCancelled, { async: true })
  async bookingCancelled({ bookingId }: BookingEventPayload): Promise<void> {
    await this.runSafe(AppEvents.BookingCancelled, async () => {
      const booking = await this.booking(bookingId);
      if (!booking) return;
      const needsRefund = Boolean(booking.payment?.paidAt) || booking.refundStatus === 'PENDING';
      const details: EmailDetailRow[] = [...this.buildBookingDetails(booking)];
      if (booking.cancelReason) {
        details.push({ label: 'Lý do hủy', value: booking.cancelReason });
      }
      const deliveries: Promise<void>[] = [];
      if (!booking.isWalkIn) {
        deliveries.push(
          this.safeSendCard(booking.customer.email, 'Đơn đặt sân đã hủy', {
            title: 'Đơn đặt sân đã hủy',
            intro: `Đơn ${booking.code} tại ${booking.court.venue.name} đã được hủy.`,
            details,
            notice: needsRefund
              ? 'Đơn đã thanh toán trước và đang chờ xử lý hoàn tiền. Vui lòng theo dõi trạng thái hoàn tiền trên SanGo hoặc liên hệ chủ sân.'
              : undefined,
            cta: { label: 'Xem đơn đặt của tôi', url: this.appUrl('/my-bookings') },
          }),
        );
      }
      deliveries.push(
        this.safeSendCard(booking.court.venue.owner.email, 'Khách hàng đã hủy đơn đặt sân', {
          title: 'Đơn đặt sân đã bị hủy',
          intro: `Đơn ${booking.code} của khách ${booking.walkInCustomerName ?? booking.customer.fullName} tại ${booking.court.venue.name} đã bị hủy và khung giờ đã được giải phóng.`,
          details,
          notice: needsRefund
            ? 'Đơn này đã được thanh toán trước và đang ở trạng thái chờ hoàn tiền. Vui lòng kiểm tra và hoàn tiền cho khách.'
            : undefined,
          cta: { label: 'Quản lý đơn đặt', url: this.appUrl('/owner/bookings') },
        }),
      );
      await Promise.all(deliveries);
    });
  }

  @OnEvent(AppEvents.BookingCompleted, { async: true })
  async bookingCompleted({ bookingId }: BookingEventPayload): Promise<void> {
    await this.runSafe(AppEvents.BookingCompleted, async () => {
      const booking = await this.booking(bookingId);
      if (!booking || booking.isWalkIn) return;
      await this.safeSendCard(booking.customer.email, 'Buổi chơi đã hoàn thành', {
        title: 'Buổi chơi đã hoàn thành',
        intro: `Đơn ${booking.code} tại ${booking.court.venue.name} đã hoàn thành. Cảm ơn bạn đã sử dụng SanGo!`,
        details: this.buildBookingDetails(booking),
        cta: { label: 'Đánh giá sân ngay', url: this.appUrl('/my-bookings') },
      });
    });
  }

  @OnEvent(AppEvents.RecurringCreated, { async: true })
  async recurringCreated({ seriesId }: RecurringEventPayload): Promise<void> {
    await this.runSafe(AppEvents.RecurringCreated, async () => {
      const series = await this.prisma.recurringSeries.findUnique({
        where: { id: seriesId },
        include: {
          customer: { select: { email: true, fullName: true } },
          _count: { select: { bookings: true } },
          court: {
            select: {
              name: true,
              venue: { select: { name: true, owner: { select: { email: true } } } },
            },
          },
        },
      });
      if (!series) return;
      await Promise.all([
        this.safeSend(
          series.customer.email,
          'Đã tạo lịch cố định',
          `Đã tạo ${series._count.bookings} buổi trong lịch cố định ${series.weeks} tuần tại ${series.court.venue.name}.`,
        ),
        this.safeSend(
          series.court.venue.owner.email,
          'Có lịch đặt sân cố định mới',
          `${series.customer.fullName} đã đặt ${series._count.bookings} buổi tại ${series.court.name} trong lịch ${series.weeks} tuần. Các đơn đang chờ xác nhận.`,
        ),
      ]);
    });
  }

  @OnEvent(AppEvents.RecurringConfirmed, { async: true })
  async recurringConfirmed({ seriesId, count }: RecurringEventPayload): Promise<void> {
    await this.runSafe(AppEvents.RecurringConfirmed, async () => {
      const series = await this.prisma.recurringSeries.findUnique({
        where: { id: seriesId },
        include: {
          customer: { select: { email: true, fullName: true } },
          _count: { select: { bookings: true } },
          court: {
            select: {
              name: true,
              venue: { select: { name: true, address: true } },
            },
          },
        },
      });
      if (!series) return;
      const confirmedCount = count ?? series._count.bookings;
      await this.safeSendCard(series.customer.email, 'Lịch đặt sân cố định đã được xác nhận', {
        title: 'Lịch đặt sân cố định đã được xác nhận',
        intro: `Chủ sân đã xác nhận ${confirmedCount} buổi trong lịch cố định của bạn tại ${series.court.venue.name}.`,
        details: [
          { label: 'Cụm sân', value: series.court.venue.name },
          { label: 'Sân', value: series.court.name },
          { label: 'Số buổi xác nhận', value: `${confirmedCount} buổi` },
          { label: 'Ngày bắt đầu', value: formatVnDate(series.firstDate) },
          ...(series.court.venue.address
            ? [{ label: 'Địa chỉ', value: series.court.venue.address }]
            : []),
        ],
        cta: { label: 'Xem lịch cố định', url: this.appUrl('/my-bookings') },
      });
    });
  }

  @OnEvent(AppEvents.RecurringCancelled, { async: true })
  async recurringCancelled({ seriesId, count }: RecurringEventPayload): Promise<void> {
    await this.runSafe(AppEvents.RecurringCancelled, async () => {
      const series = await this.prisma.recurringSeries.findUnique({
        where: { id: seriesId },
        include: {
          customer: { select: { email: true, fullName: true } },
          _count: { select: { bookings: true } },
          court: {
            select: {
              name: true,
              venue: {
                select: {
                  name: true,
                  address: true,
                  owner: { select: { email: true } },
                },
              },
            },
          },
        },
      });
      if (!series) return;
      const cancelledCount = count ?? series._count.bookings;
      const details: EmailDetailRow[] = [
        { label: 'Cụm sân', value: series.court.venue.name },
        { label: 'Sân', value: series.court.name },
        { label: 'Số buổi đã hủy', value: `${cancelledCount} buổi` },
        { label: 'Ngày bắt đầu chuỗi', value: formatVnDate(series.firstDate) },
      ];
      await Promise.all([
        this.safeSendCard(series.customer.email, 'Lịch đặt sân cố định đã được hủy', {
          title: 'Lịch đặt sân cố định đã được hủy',
          intro: `Đã hủy ${cancelledCount} buổi trong lịch cố định của bạn tại ${series.court.venue.name}.`,
          details,
          cta: { label: 'Xem lịch sử đặt sân', url: this.appUrl('/my-bookings') },
        }),
        this.safeSendCard(series.court.venue.owner.email, 'Khách đã hủy lịch đặt sân cố định', {
          title: 'Lịch đặt sân cố định đã bị hủy',
          intro: `${series.customer.fullName} đã hủy ${cancelledCount} buổi trong lịch cố định tại ${series.court.venue.name}. Các khung giờ tương ứng đã được mở lại.`,
          details,
          cta: { label: 'Quản lý đơn đặt', url: this.appUrl('/owner/bookings') },
        }),
      ]);
    });
  }

  @OnEvent(AppEvents.PaymentNeedsReview, { async: true })
  async paymentNeedsReview({ paymentCode, reason }: PaymentReviewEventPayload): Promise<void> {
    await this.runSafe(AppEvents.PaymentNeedsReview, async () => {
      const [payment, admins] = await Promise.all([
        this.prisma.bookingPayment.findUnique({
          where: { code: paymentCode },
          include: {
            customer: { select: { email: true, fullName: true } },
            bookings: {
              include: {
                court: {
                  include: {
                    venue: { include: { owner: { select: { email: true, fullName: true } } } },
                  },
                },
              },
            },
          },
        }),
        this.prisma.user.findMany({
          where: { role: 'ADMIN', status: 'ACTIVE' },
          select: { email: true },
        }),
      ]);
      if (!payment) return;
      const detailReason = reason ?? payment.failureReason ?? 'Cần đối soát thanh toán thủ công';
      const details: EmailDetailRow[] = [
        { label: 'Mã thanh toán', value: payment.code },
        { label: 'Khách hàng', value: payment.customer.fullName },
        { label: 'Số tiền yêu cầu', value: formatVnd(payment.amount) },
        ...(typeof payment.receivedAmount === 'number'
          ? [{ label: 'Số tiền nhận được', value: formatVnd(payment.receivedAmount) }]
          : []),
        { label: 'Lý do cần kiểm tra', value: detailReason },
      ];
      const ownerEmails = [...new Set(payment.bookings.map((b) => b.court.venue.owner.email))];
      const adminEmails = [...new Set(admins.map((a) => a.email))];
      const tasks: Promise<void>[] = [
        this.safeSendCard(payment.customer.email, `Giao dịch ${payment.code} đang được kiểm tra`, {
          title: 'Giao dịch thanh toán cần kiểm tra',
          intro: `Giao dịch thanh toán ${payment.code} của bạn cần được kiểm tra bổ sung trước khi hoàn tất đặt sân.`,
          details,
          notice:
            'Đội ngũ chủ sân và quản trị viên đã nhận được thông báo. Nếu bạn đã chuyển khoản, giao dịch sẽ được đối soát và hoàn tiền hoặc xử lý sớm nhất.',
          cta: { label: 'Kiểm tra đơn của tôi', url: this.appUrl('/my-bookings') },
        }),
        ...ownerEmails.map((email) =>
          this.safeSendCard(email, `Cần kiểm tra giao dịch ${payment.code}`, {
            title: 'Giao dịch chuyển khoản cần đối soát',
            intro: `Giao dịch ${payment.code} của khách ${payment.customer.fullName} gặp sự cố khi hoàn tất tự động và cần bạn kiểm tra.`,
            details,
            cta: { label: 'Xem doanh thu & đối soát', url: this.appUrl('/owner/revenue') },
          }),
        ),
        ...adminEmails.map((email) =>
          this.safeSendCard(email, `[Admin] Giao dịch ${payment.code} cần đối soát`, {
            title: 'Giao dịch thanh toán cần quản trị viên kiểm tra',
            intro: `Hệ thống ghi nhận giao dịch ${payment.code} cần rà soát thủ công.`,
            details,
            cta: { label: 'Mở trang quản trị', url: this.appUrl('/admin') },
          }),
        ),
      ];
      await Promise.all(tasks);
    });
  }

  @OnEvent(AppEvents.PasswordResetRequested, { async: true })
  async passwordResetRequested({
    email,
    fullName,
    token,
  }: PasswordResetEventPayload): Promise<void> {
    await this.runSafe(AppEvents.PasswordResetRequested, async () => {
      const resetUrl = new URL('/reset-password', this.appUrl('/')).href;
      const fullResetLink = `${resetUrl}?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
      await this.safeSendCard(email, 'Yêu cầu đặt lại mật khẩu SanGo', {
        title: 'Đặt lại mật khẩu',
        intro: `Xin chào ${fullName}, chúng tôi vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản SanGo của bạn.`,
        notice:
          'Liên kết đặt lại mật khẩu chỉ có hiệu lực trong 15 phút. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.',
        cta: { label: 'Đặt lại mật khẩu', url: fullResetLink },
      });
    });
  }

  @OnEvent(AppEvents.AccountStatusChanged, { async: true })
  async accountStatusChanged({
    userId,
    status,
    reason,
  }: AccountStatusChangedPayload): Promise<void> {
    await this.runSafe(AppEvents.AccountStatusChanged, async () => {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user) return;
      const isLocked = status === 'LOCKED';
      await this.safeSendCard(
        user.email,
        isLocked ? 'Tài khoản SanGo đã bị tạm khóa' : 'Tài khoản SanGo đã được mở khóa',
        {
          title: isLocked ? 'Tài khoản đã bị tạm khóa' : 'Tài khoản đã được mở khóa',
          intro: isLocked
            ? `Xin chào ${user.fullName}, tài khoản SanGo của bạn đã bị quản trị viên tạm khóa.`
            : `Xin chào ${user.fullName}, tài khoản SanGo của bạn đã được mở khóa và có thể đăng nhập trở lại.`,
          details: reason ? [{ label: 'Lý do', value: reason }] : undefined,
          cta: isLocked ? undefined : { label: 'Đăng nhập SanGo', url: this.appUrl('/login') },
        },
      );
    });
  }

  @OnEvent(AppEvents.OwnerApproved, { async: true })
  async ownerApproved({ userId }: OwnerEventPayload): Promise<void> {
    await this.runSafe(AppEvents.OwnerApproved, async () => {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user) return;
      await this.safeSendCard(user.email, 'Tài khoản chủ sân đã được duyệt', {
        title: 'Tài khoản chủ sân đã được duyệt',
        intro: 'Bạn đã có thể đăng cụm sân và nhận đơn đặt trên SanGo.',
        cta: { label: 'Vào trang quản lý chủ sân', url: this.appUrl('/owner') },
      });
    });
  }

  @OnEvent(AppEvents.OwnerRejected, { async: true })
  async ownerRejected({ userId, note }: OwnerEventPayload): Promise<void> {
    await this.runSafe(AppEvents.OwnerRejected, async () => {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user) return;
      await this.safeSendCard(user.email, 'Tài khoản chủ sân chưa được duyệt', {
        title: 'Tài khoản chủ sân chưa được duyệt',
        intro: 'Yêu cầu đăng ký tài khoản chủ sân của bạn chưa được chấp thuận.',
        details: [{ label: 'Lý do', value: note ?? user.ownerNote ?? 'Không được cung cấp' }],
      });
    });
  }
  @OnEvent(AppEvents.ComplaintCreated, { async: true })
  async complaintCreated({ complaintId }: ComplaintEventPayload): Promise<void> {
    await this.runSafe(AppEvents.ComplaintCreated, async () => {
      const complaint = await this.prisma.complaint.findUnique({
        where: { id: complaintId },
        include: {
          author: { select: { fullName: true } },
          venue: { select: { name: true, owner: { select: { email: true } } } },
        },
      });
      if (!complaint) return;
      await this.safeSend(
        complaint.venue.owner.email,
        `Khiếu nại mới ${complaint.code}`,
        `Khách ${complaint.author.fullName} vừa gửi khiếu nại ${complaint.code} (${COMPLAINT_TYPE_LABELS[complaint.type]}) tại ${complaint.venue.name}. Vui lòng phản hồi trong vòng 24 giờ.`,
      );
    });
  }
  @OnEvent(AppEvents.ComplaintUpdated, { async: true })
  async complaintUpdated({ complaintId }: ComplaintEventPayload): Promise<void> {
    await this.runSafe(AppEvents.ComplaintUpdated, async () => {
      const complaint = await this.prisma.complaint.findUnique({
        where: { id: complaintId },
        include: {
          author: { select: { email: true } },
          venue: { select: { name: true } },
        },
      });
      if (!complaint) return;
      const statusLabel = COMPLAINT_STATUS_LABELS[complaint.status];
      const message =
        complaint.status === 'REJECTED'
          ? complaint.rejectReason || complaint.adminResponse || ''
          : complaint.adminResponse || '';
      await this.safeSend(
        complaint.author.email,
        `Cập nhật khiếu nại ${complaint.code}: ${statusLabel}`,
        `Khiếu nại ${complaint.code} tại ${complaint.venue.name} đã chuyển sang trạng thái ${statusLabel}.${message ? ` Phản hồi: ${message}` : ''}`,
      );
    });
  }
  @OnEvent(AppEvents.ComplaintAppealed, { async: true })
  async complaintAppealed({ complaintId }: ComplaintEventPayload): Promise<void> {
    await this.runSafe(AppEvents.ComplaintAppealed, async () => {
      const [complaint, admins] = await Promise.all([
        this.prisma.complaint.findUnique({
          where: { id: complaintId },
          include: {
            author: { select: { fullName: true } },
            venue: { select: { name: true, owner: { select: { email: true } } } },
          },
        }),
        this.prisma.user.findMany({
          where: { role: 'ADMIN', status: 'ACTIVE' },
          select: { email: true },
        }),
      ]);
      if (!complaint) return;
      const recipients = new Set<string>([
        complaint.venue.owner.email,
        ...(Array.isArray(admins) ? admins.map((admin) => admin.email) : []),
      ]);
      await Promise.all(
        [...recipients].map((email) =>
          this.safeSend(
            email,
            `Khách hàng phản đối kết quả khiếu nại ${complaint.code}`,
            `Khách ${complaint.author.fullName} đã gửi phản đối để mở lại khiếu nại ${complaint.code} tại ${complaint.venue.name}. Quản trị viên cần trực tiếp xem xét xử lý.`,
          ),
        ),
      );
    });
  }

  @OnEvent(AppEvents.ComplaintSupplemented, { async: true })
  async complaintSupplemented({ complaintId }: ComplaintEventPayload): Promise<void> {
    await this.runSafe(AppEvents.ComplaintSupplemented, async () => {
      const complaint = await this.prisma.complaint.findUnique({
        where: { id: complaintId },
        include: { venue: { select: { owner: { select: { email: true } } } } },
      });
      if (complaint) {
        await this.safeSend(
          complaint.venue.owner.email,
          `Khách bổ sung khiếu nại ${complaint.code}`,
          `Khách đã bổ sung thông tin cho khiếu nại ${complaint.code}.`,
        );
      }
    });
  }
}
