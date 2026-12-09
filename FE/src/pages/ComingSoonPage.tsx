import { Result } from 'antd';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';

export default function ComingSoonPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Đang xây dựng', 'Coming soon'));
  return (
    <Result
      title={tx('Đang xây dựng', 'Coming soon')}
      subTitle={tx('Trang này sẽ sớm được bổ sung.', 'This page will be available soon.')}
    />
  );
}
