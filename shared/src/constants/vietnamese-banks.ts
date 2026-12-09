export interface VietnameseBankDefinition {
  name: string;
  displayName: string;
  aliases: string;
  /** Official 6-digit NAPAS / VietQR BIN (null when VietQR/BankHub is not enabled for this bank). */
  bin: string | null;
}

export function normalizeBankKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Canonical Vietnamese bank directory shared by FE dropdowns and BE VietQR/BankHub validation.
 * BINs match BE verified VietQR directory entries.
 */
export const VIETNAMESE_BANKS: readonly VietnameseBankDefinition[] = [
  { name: 'ABBank', displayName: 'An Bình', aliases: 'ABB', bin: '970425' },
  { name: 'ACB', displayName: 'Á Châu', aliases: '', bin: '970416' },
  { name: 'Agribank', displayName: 'Nông nghiệp và Phát triển Nông thôn Việt Nam', aliases: 'VBA', bin: '970405' },
  { name: 'Bac A Bank', displayName: 'Bắc Á', aliases: 'BAB', bin: '970409' },
  { name: 'BaoVietBank', displayName: 'Bảo Việt', aliases: 'BVB', bin: '970438' },
  { name: 'BIDV', displayName: 'Đầu tư và Phát triển Việt Nam', aliases: '', bin: '970418' },
  { name: 'BIDC', displayName: 'Đầu tư và Phát triển Campuchia, Hà Nội', aliases: '', bin: null },
  { name: 'BNP Paribas Hà Nội', displayName: 'Chi nhánh Hà Nội', aliases: 'BNP HN', bin: null },
  { name: 'BNP Paribas TP.HCM', displayName: 'Chi nhánh TP.HCM', aliases: 'BNP HCM', bin: null },
  { name: 'BOCHK', displayName: 'Bank of China (Hong Kong), TP.HCM', aliases: '', bin: null },
  { name: 'BVBank', displayName: 'Bản Việt', aliases: 'VCCB Viet Capital Bank', bin: '970454' },
  { name: 'CAKE', displayName: 'Ngân hàng số Cake by VPBank', aliases: '', bin: '546034' },
  { name: 'Cathay United Bank', displayName: 'Chi nhánh TP.HCM', aliases: 'CUBHCM', bin: null },
  { name: 'CIMB', displayName: 'CIMB Việt Nam', aliases: '', bin: '422589' },
  { name: 'Citibank', displayName: 'Chi nhánh Hà Nội', aliases: '', bin: null },
  { name: 'Co-opBank', displayName: 'Hợp tác xã Việt Nam', aliases: '', bin: '970446' },
  { name: 'DBS Bank', displayName: 'Chi nhánh TP.HCM', aliases: '', bin: null },
  { name: 'E.SUN Bank', displayName: 'Chi nhánh Đồng Nai', aliases: '', bin: null },
  { name: 'Eximbank', displayName: 'Xuất Nhập khẩu Việt Nam', aliases: 'EIB', bin: '970431' },
  { name: 'GPBank', displayName: 'Kỷ Nguyên Thịnh Vượng', aliases: 'GPB Dầu khí Toàn cầu', bin: null },
  { name: 'HDBank', displayName: 'Phát triển TP.HCM', aliases: 'HDB', bin: '970437' },
  { name: 'Hong Leong Bank', displayName: 'Hong Leong Việt Nam', aliases: 'HLBVN', bin: null },
  { name: 'HSBC', displayName: 'HSBC Việt Nam', aliases: '', bin: null },
  { name: 'IBK Hà Nội', displayName: 'Công nghiệp Hàn Quốc, Hà Nội', aliases: 'IBKHN', bin: null },
  { name: 'IBK TP.HCM', displayName: 'Công nghiệp Hàn Quốc, TP.HCM', aliases: 'IBKHCM', bin: null },
  { name: 'ICBC', displayName: 'Công thương Trung Quốc, Hà Nội', aliases: '', bin: null },
  { name: 'Indovina Bank', displayName: 'Indovina', aliases: 'IVB', bin: '970434' },
  { name: 'KBank', displayName: 'Kasikornbank', aliases: '', bin: '668888' },
  { name: 'KEB Hana Hà Nội', displayName: 'Chi nhánh Hà Nội', aliases: 'KEBHANAHN', bin: null },
  { name: 'KEB Hana TP.HCM', displayName: 'Chi nhánh TP.HCM', aliases: 'KEBHANAHCM', bin: null },
  { name: 'KienlongBank', displayName: 'Kiên Long', aliases: 'KLB', bin: '970452' },
  { name: 'Kookmin Hà Nội', displayName: 'Chi nhánh Hà Nội', aliases: 'KBHN', bin: '970462' },
  { name: 'Kookmin TP.HCM', displayName: 'Chi nhánh TP.HCM', aliases: 'KBHCM', bin: '970463' },
  { name: 'LPBank', displayName: 'Lộc Phát Việt Nam', aliases: 'LPB LienVietPostBank Bưu điện Liên Việt', bin: '970449' },
  { name: 'MBBank', displayName: 'Quân đội', aliases: 'MB', bin: '970422' },
  { name: 'MBV', displayName: 'Việt Nam Hiện Đại', aliases: 'OceanBank Đại Dương', bin: '970414' },
  { name: 'MSB', displayName: 'Hàng Hải', aliases: 'Maritime Bank', bin: '970426' },
  { name: 'Nam A Bank', displayName: 'Nam Á', aliases: 'NAB', bin: '970428' },
  { name: 'NCB', displayName: 'Quốc Dân', aliases: '', bin: '970419' },
  { name: 'Nonghyup Bank', displayName: 'Chi nhánh Hà Nội', aliases: 'NHB', bin: null },
  { name: 'OCB', displayName: 'Phương Đông', aliases: '', bin: '970448' },
  { name: 'PGBank', displayName: 'Thịnh vượng và Phát triển', aliases: 'PGB Xăng dầu Petrolimex', bin: '970430' },
  { name: 'Public Bank Việt Nam', displayName: 'Public Bank', aliases: 'PBVN', bin: null },
  { name: 'PVcomBank', displayName: 'Đại Chúng Việt Nam', aliases: 'PVCB', bin: '970412' },
  { name: 'PVcomBank Pay', displayName: 'Ngân hàng số PVcomBank', aliases: 'PVDB', bin: '971133' },
  { name: 'Sacombank', displayName: 'Sài Gòn Tài Lộc', aliases: 'STB Sài Gòn Thương Tín', bin: '970403' },
  { name: 'SaigonBank', displayName: 'Sài Gòn Công Thương', aliases: 'SGICB', bin: '970400' },
  { name: 'SCB', displayName: 'Sài Gòn', aliases: '', bin: '970429' },
  { name: 'SeABank', displayName: 'Đông Nam Á', aliases: 'SEAB', bin: '970440' },
  { name: 'SHB', displayName: 'Sài Gòn – Hà Nội', aliases: '', bin: '970443' },
  { name: 'Shinhan Bank', displayName: 'Shinhan Việt Nam', aliases: 'SHBVN Shinhan', bin: '970424' },
  { name: 'SinoPac', displayName: 'Chi nhánh TP.HCM', aliases: 'BSP', bin: null },
  { name: 'Standard Chartered', displayName: 'Standard Chartered Việt Nam', aliases: 'SCVN', bin: null },
  { name: 'Techcombank', displayName: 'Kỹ thương Việt Nam', aliases: 'TCB', bin: '970407' },
  { name: 'Timo', displayName: 'Ngân hàng số Timo by BVBank', aliases: '', bin: '963388' },
  { name: 'TNEX', displayName: 'Ngân hàng số TNEX by MSB', aliases: '', bin: null },
  { name: 'TPBank', displayName: 'Tiên Phong', aliases: 'TPB', bin: '970423' },
  { name: 'Ubank', displayName: 'Ngân hàng số Ubank by VPBank', aliases: '', bin: '546035' },
  { name: 'UOB', displayName: 'United Overseas Bank Việt Nam', aliases: '', bin: null },
  { name: 'VBSP', displayName: 'Chính sách Xã hội', aliases: '', bin: null },
  { name: 'VCBNeo', displayName: 'Ngoại thương Công nghệ số', aliases: 'CBBank Xây dựng', bin: '970444' },
  { name: 'VIB', displayName: 'Quốc tế Việt Nam', aliases: '', bin: '970441' },
  { name: 'VietABank', displayName: 'Việt Á', aliases: 'VAB', bin: '970427' },
  { name: 'VietBank', displayName: 'Việt Nam Thương Tín', aliases: '', bin: '970433' },
  { name: 'Vietcombank', displayName: 'Ngoại thương Việt Nam', aliases: 'VCB', bin: '970436' },
  { name: 'VietinBank', displayName: 'Công thương Việt Nam', aliases: 'ICB', bin: '970415' },
  { name: 'Vikki', displayName: 'Ngân hàng số Vikki', aliases: 'DongA Bank Đông Á', bin: null },
  { name: 'VPBank', displayName: 'Việt Nam Thịnh Vượng', aliases: 'VPB', bin: '970432' },
  { name: 'VRB', displayName: 'Liên doanh Việt – Nga', aliases: '', bin: null },
  { name: 'Woori Bank', displayName: 'Woori Việt Nam', aliases: 'WVN Woori', bin: '970457' },
];

const EXTRA_BANK_BIN_ALIASES: ReadonlyArray<[string, string]> = [
  ['icb', '970415'],
  ['vcb', '970436'],
  ['vba', '970405'],
  ['mb', '970422'],
  ['tcb', '970407'],
  ['vpb', '970432'],
  ['tpb', '970423'],
  ['stb', '970403'],
  ['vccb', '970454'],
  ['maritimebank', '970426'],
  ['shinhan', '970424'],
  ['klb', '970452'],
  ['woori', '970457'],
];

const bankBinLookup = new Map<string, string>();
for (const bank of VIETNAMESE_BANKS) {
  if (bank.bin) {
    bankBinLookup.set(normalizeBankKey(bank.name), bank.bin);
  }
}
for (const [alias, bin] of EXTRA_BANK_BIN_ALIASES) {
  bankBinLookup.set(alias, bin);
}

export function findVietnameseBankBin(name: string): string | undefined {
  return bankBinLookup.get(normalizeBankKey(name));
}
