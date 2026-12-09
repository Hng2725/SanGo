import { Image, Skeleton } from 'antd';
import type { ComplaintAttachmentType } from '@sango/shared';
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
  const file = useGetComplaintAttachmentQuery(url);
  if (file.isLoading) return <Skeleton.Input active size="small" />;
  if (file.isError || !file.data) return <span>Không tải được {fileName}</span>;
  return type === 'IMAGE' ? (
    <Image width={100} src={file.data} alt={fileName} />
  ) : (
    <video width={200} controls src={file.data}>
      Trình duyệt không hỗ trợ video.
    </video>
  );
}
