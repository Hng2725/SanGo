import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import 'dayjs/locale/en';
import { useLocalStorage } from '@/common/hooks/useLocalStorage';
import { vi, type TranslationKey } from '@/common/i18n/vi';
import { en } from '@/common/i18n/en';

export type Language = 'vi' | 'en';
export interface LanguageValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey) => string;
  tx: (viText: string, enText: string) => string;
}
const defaultLanguageValue: LanguageValue = {
  language: 'vi',
  setLanguage: () => undefined,
  t: (key) => vi[key],
  tx: (viText) => viText,
};
const LanguageContext = createContext<LanguageValue>(defaultLanguageValue);
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useLocalStorage<Language>('sango.language', 'vi');
  useEffect(() => {
    dayjs.locale(language);
    document.documentElement.lang = language;
  }, [language]);
  const value = useMemo<LanguageValue>(
    () => ({
      language,
      setLanguage,
      t: (key) => (language === 'vi' ? vi[key] : en[key]),
      tx: (viText, enText) => (language === 'en' ? enText : viText),
    }),
    [language, setLanguage],
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
export function useLanguage(): LanguageValue {
  return useContext(LanguageContext);
}
