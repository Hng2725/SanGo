import { Image, Skeleton } from 'antd';
import type { ComplaintAttachmentType } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useGetComplaintAttachmentQuery } from '../api/complaintsApi';

export function ComplaintAttachment({
  url,
  type,
  fileName,
}: {
  url: string;
  type: ComplaintAttachmentType;
  fileName: string;
}) {
  const { tx } = useLanguage();
  const file = useGetComplaintAttachmentQuery(url);
  if (file.isLoading) return <Skeleton.Input active size="small" />;
  if (file.isError || !file.data) {
    return <span>{tx(`Không tải được ${fileName}`, `Could not load ${fileName}`)}</span>;
  }
  return type === 'IMAGE' ? (
    <Image width={100} src={file.data} alt={fileName} />
  ) : (
    <video width={200} controls src={file.data}>
      {tx('Trình duyệt không hỗ trợ video.', 'Your browser does not support video playback.')}
    </video>
  );
}
