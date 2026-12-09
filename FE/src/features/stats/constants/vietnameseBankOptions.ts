import { VIETNAMESE_BANKS, normalizeBankKey } from '@sango/shared';
import type { Language } from '@/common/contexts/LanguageContext';

export interface VietnameseBankOption {
  label: string;
  value: string;
  searchText: string;
  supportsVietQr: boolean;
}

export function normalizeBankSearch(text: string): string {
  return normalizeBankKey(text);
}

function createBankOptions(language: Language): VietnameseBankOption[] {
  const unsupportedSuffix =
    language === 'en' ? ' (No VietQR)' : ' (Chưa hỗ trợ VietQR)';
  return VIETNAMESE_BANKS.map((bank) => {
    const supportsVietQr = bank.bin !== null;
    return {
      label: `${bank.name} — ${bank.displayName}${supportsVietQr ? '' : unsupportedSuffix}`,
      value: bank.name,
      searchText: normalizeBankKey(`${bank.name} ${bank.displayName} ${bank.aliases}`),
      supportsVietQr,
    };
  });
}

const bankOptionsByLanguage: Record<Language, VietnameseBankOption[]> = {
  vi: createBankOptions('vi'),
  en: createBankOptions('en'),
};

export function getVietnameseBankOptions(
  savedBankName?: string,
  language: Language = 'vi',
): VietnameseBankOption[] {
  const bankOptions = bankOptionsByLanguage[language];
  if (!savedBankName || bankOptions.some(({ value }) => value === savedBankName)) {
    return bankOptions;
  }
  const savedOption: VietnameseBankOption = {
    label: savedBankName,
    value: savedBankName,
    searchText: normalizeBankKey(savedBankName),
    supportsVietQr: false,
  };
  return [savedOption, ...bankOptions];
}
