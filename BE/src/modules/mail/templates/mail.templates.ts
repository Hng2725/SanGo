export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ??
      character,
  );
}

export interface EmailDetailRow {
  label: string;
  value: string;
}

export interface EmailCardOptions {
  title: string;
  intro: string;
  details?: EmailDetailRow[];
  notice?: string;
  cta?: { label: string; url: string };
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ₫`;
}

export function emailFrame(title: string, message: string): string {
  return renderEmailCard({ title, intro: message });
}

export function renderEmailCard(options: EmailCardOptions): string {
  const detailsHtml =
    options.details && options.details.length > 0
      ? `<table style="width:100%;border-collapse:collapse;margin:16px 0;background:#f7faf8;border-radius:8px">${options.details
          .map(
            (row) =>
              `<tr><td style="padding:8px 12px;border-bottom:1px solid #e4ece7;color:#4f5d55;width:38%"><strong>${escapeHtml(row.label)}</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e4ece7;color:#1b2420">${escapeHtml(row.value)}</td></tr>`,
          )
          .join('')}</table>`
      : '';
  const noticeHtml = options.notice
    ? `<div style="margin:16px 0;padding:12px 14px;background:#fff8e6;border-left:4px solid #d97706;color:#78350f">${escapeHtml(options.notice)}</div>`
    : '';
  const ctaHtml = options.cta
    ? `<p style="margin:20px 0"><a href="${escapeHtml(options.cta.url)}" style="display:inline-block;padding:10px 18px;background:#1e7a4f;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600">${escapeHtml(options.cta.label)}</a></p>`
    : '';

  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body style="font-family:Arial,sans-serif;line-height:1.6;color:#1b2420"><main style="max-width:560px;margin:auto;padding:24px"><h1 style="color:#1e7a4f">SanGo</h1><h2>${escapeHtml(options.title)}</h2><p>${escapeHtml(options.intro)}</p>${detailsHtml}${noticeHtml}${ctaHtml}<p>Trân trọng,<br>Đội ngũ SanGo</p></main></body></html>`;
}
