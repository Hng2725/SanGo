type Bank = [name: string, displayName: string, aliases?: string];

// NAPAS member banks and bank brands in Vietnam, cross-checked against the VietQR directory.
// https://napas.com.vn/dich-vu-chuyen-tien-nhanh-napas-247
// https://www.vietqr.io/api-bank/demo
const banks: Bank[] = [
  ['ABBank', 'An Bình', 'ABB'],
  ['ACB', 'Á Châu'],
  ['Agribank', 'Nông nghiệp và Phát triển Nông thôn Việt Nam', 'VBA'],
  ['Bac A Bank', 'Bắc Á', 'BAB'],
  ['BaoVietBank', 'Bảo Việt', 'BVB'],
  ['BIDV', 'Đầu tư và Phát triển Việt Nam'],
  ['BIDC', 'Đầu tư và Phát triển Campuchia, Hà Nội'],
  ['BNP Paribas Hà Nội', 'Chi nhánh Hà Nội', 'BNP HN'],
  ['BNP Paribas TP.HCM', 'Chi nhánh TP.HCM', 'BNP HCM'],
  ['BOCHK', 'Bank of China (Hong Kong), TP.HCM'],
  ['BVBank', 'Bản Việt', 'VCCB Viet Capital Bank'],
  ['CAKE', 'Ngân hàng số Cake by VPBank'],
  ['Cathay United Bank', 'Chi nhánh TP.HCM', 'CUBHCM'],
  ['CIMB', 'CIMB Việt Nam'],
  ['Citibank', 'Chi nhánh Hà Nội'],
  ['Co-opBank', 'Hợp tác xã Việt Nam'],
  ['DBS Bank', 'Chi nhánh TP.HCM'],
  ['E.SUN Bank', 'Chi nhánh Đồng Nai'],
  ['Eximbank', 'Xuất Nhập khẩu Việt Nam', 'EIB'],
  ['GPBank', 'Kỷ Nguyên Thịnh Vượng', 'GPB Dầu khí Toàn cầu'],
  ['HDBank', 'Phát triển TP.HCM', 'HDB'],
  ['Hong Leong Bank', 'Hong Leong Việt Nam', 'HLBVN'],
  ['HSBC', 'HSBC Việt Nam'],
  ['IBK Hà Nội', 'Công nghiệp Hàn Quốc, Hà Nội', 'IBKHN'],
  ['IBK TP.HCM', 'Công nghiệp Hàn Quốc, TP.HCM', 'IBKHCM'],
  ['ICBC', 'Công thương Trung Quốc, Hà Nội'],
  ['Indovina Bank', 'Indovina', 'IVB'],
  ['KBank', 'Kasikornbank'],
  ['KEB Hana Hà Nội', 'Chi nhánh Hà Nội', 'KEBHANAHN'],
  ['KEB Hana TP.HCM', 'Chi nhánh TP.HCM', 'KEBHANAHCM'],
  ['KienlongBank', 'Kiên Long', 'KLB'],
  ['Kookmin Hà Nội', 'Chi nhánh Hà Nội', 'KBHN'],
  ['Kookmin TP.HCM', 'Chi nhánh TP.HCM', 'KBHCM'],
  ['LPBank', 'Lộc Phát Việt Nam', 'LPB LienVietPostBank Bưu điện Liên Việt'],
  ['MBBank', 'Quân đội', 'MB'],
  ['MBV', 'Việt Nam Hiện Đại', 'OceanBank Đại Dương'],
  ['MSB', 'Hàng Hải', 'Maritime Bank'],
  ['Nam A Bank', 'Nam Á', 'NAB'],
  ['NCB', 'Quốc Dân'],
  ['Nonghyup Bank', 'Chi nhánh Hà Nội', 'NHB'],
  ['OCB', 'Phương Đông'],
  ['PGBank', 'Thịnh vượng và Phát triển', 'PGB Xăng dầu Petrolimex'],
  ['Public Bank Việt Nam', 'Public Bank', 'PBVN'],
  ['PVcomBank', 'Đại Chúng Việt Nam', 'PVCB'],
  ['PVcomBank Pay', 'Ngân hàng số PVcomBank', 'PVDB'],
  ['Sacombank', 'Sài Gòn Tài Lộc', 'STB Sài Gòn Thương Tín'],
  ['SaigonBank', 'Sài Gòn Công Thương', 'SGICB'],
  ['SCB', 'Sài Gòn'],
  ['SeABank', 'Đông Nam Á', 'SEAB'],
  ['SHB', 'Sài Gòn – Hà Nội'],
  ['Shinhan Bank', 'Shinhan Việt Nam', 'SHBVN'],
  ['SinoPac', 'Chi nhánh TP.HCM', 'BSP'],
  ['Standard Chartered', 'Standard Chartered Việt Nam', 'SCVN'],
  ['Techcombank', 'Kỹ thương Việt Nam', 'TCB'],
  ['Timo', 'Ngân hàng số Timo by BVBank'],
  ['TNEX', 'Ngân hàng số TNEX by MSB'],
  ['TPBank', 'Tiên Phong', 'TPB'],
  ['Ubank', 'Ngân hàng số Ubank by VPBank'],
  ['UOB', 'United Overseas Bank Việt Nam'],
  ['VBSP', 'Chính sách Xã hội'],
  ['VCBNeo', 'Ngoại thương Công nghệ số', 'CBBank Xây dựng'],
  ['VIB', 'Quốc tế Việt Nam'],
  ['VietABank', 'Việt Á', 'VAB'],
  ['VietBank', 'Việt Nam Thương Tín'],
  ['Vietcombank', 'Ngoại thương Việt Nam', 'VCB'],
  ['VietinBank', 'Công thương Việt Nam', 'ICB'],
  ['Vikki', 'Ngân hàng số Vikki', 'DongA Bank Đông Á'],
  ['VPBank', 'Việt Nam Thịnh Vượng', 'VPB'],
  ['VRB', 'Liên doanh Việt – Nga'],
  ['Woori Bank', 'Woori Việt Nam', 'WVN'],
];

export function normalizeBankSearch(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

const bankOptions = banks.map(([name, displayName, aliases = '']) => ({
  label: `${name} — ${displayName}`,
  value: name,
  searchText: normalizeBankSearch(`${name} ${displayName} ${aliases}`),
}));

export function getVietnameseBankOptions(savedBankName?: string) {
  if (!savedBankName || bankOptions.some(({ value }) => value === savedBankName))
    return bankOptions;
  const savedOption = {
    label: savedBankName,
    value: savedBankName,
    searchText: normalizeBankSearch(savedBankName),
  };
  return [savedOption, ...bankOptions];
}
