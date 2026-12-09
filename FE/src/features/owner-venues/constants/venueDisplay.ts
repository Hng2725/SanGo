export const VN_DAY_NAMES = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
] as const;

/** Thứ tự hiển thị thân thiện trong tuần: Thứ 2 → Chủ nhật */
export const VN_DISPLAY_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

const buildSvgDataUri = (width: number, height: number, label: string) =>
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<rect width="100%" height="100%" fill="#e8f1ec"/>` +
      `<rect x="16" y="16" width="${width - 32}" height="${height - 32}" rx="12" fill="none" stroke="#1e7a4f" stroke-opacity="0.25" stroke-width="2" stroke-dasharray="8 6"/>` +
      `<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#1e7a4f" font-family="system-ui, sans-serif" font-size="${width >= 400 ? 28 : 14}" font-weight="600">${label}</text>` +
      `</svg>`,
  )}`;

export const VENUE_PLACEHOLDER_IMAGE = buildSvgDataUri(800, 500, 'SanGo');
export const IMAGE_ERROR_FALLBACK = buildSvgDataUri(100, 100, 'Lỗi ảnh');
