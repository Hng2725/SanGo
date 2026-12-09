import { describe, expect, it } from 'vitest';
import { createRevenueWorkbook } from './revenueWorkbook';

// Read the standard ZIP local-file headers independently of the writer.
function unzipStored(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const result = new Map<string, string>();
  let position = 0;
  while (view.getUint32(position, true) === 0x04034b50) {
    expect(view.getUint16(position + 8, true)).toBe(0);
    const size = view.getUint32(position + 18, true);
    const nameSize = view.getUint16(position + 26, true);
    const extraSize = view.getUint16(position + 28, true);
    const nameStart = position + 30;
    const dataStart = nameStart + nameSize + extraSize;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameSize));
    result.set(name, decoder.decode(bytes.subarray(dataStart, dataStart + size)));
    position = dataStart + size;
  }
  expect(view.getUint32(position, true)).toBe(0x02014b50);
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  return result;
}

describe('xuất bảng doanh thu Excel', () => {
  it('tạo tệp XLSX với dữ liệu ngày, số tiền dạng số và dòng tổng', () => {
    const parts = unzipStored(createRevenueWorkbook([
      { period: '2026-12-08', bookingCount: 2, revenue: 300000 },
      { period: '2026-12-09', bookingCount: 3, revenue: 450000 },
    ]));
    expect(parts.has('[Content_Types].xml')).toBe(true);
    expect(parts.has('xl/workbook.xml')).toBe(true);
    const sheet = parts.get('xl/worksheets/sheet1.xml');
    expect(sheet).toContain('08/12/2026');
    expect(sheet).toContain('<c r="B2"><v>2</v></c>');
    expect(sheet).toContain('<c r="C3"><v>450000</v></c>');
    expect(sheet).toContain('<c r="B4"><v>5</v></c>');
    expect(sheet).toContain('<c r="C4"><v>750000</v></c>');
  });

  it('xuất được báo cáo rỗng với tổng bằng 0', () => {
    const sheet = unzipStored(createRevenueWorkbook([])).get('xl/worksheets/sheet1.xml');
    expect(sheet).toContain('<c r="B2"><v>0</v></c>');
    expect(sheet).toContain('<c r="C2"><v>0</v></c>');
  });
});
