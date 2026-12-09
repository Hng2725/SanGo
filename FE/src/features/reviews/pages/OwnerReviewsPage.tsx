import { Alert, App, Button, Card, Empty, Input, Pagination, Select, Skeleton, Space, Tag, Typography } from 'antd';
import { useSearchParams } from 'react-router';
import { useState } from 'react';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { PageHeader } from '@/components/layout/PageHeader';
import { RatingStars } from '../components/RatingStars';
import { useGetOwnerReviewsQuery, useReplyReviewMutation } from '../api/reviewsApi';

export default function OwnerReviewsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Đánh giá của khách', 'Customer reviews'));
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [reply, setReply] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const rawPage = Number(params.get('page') ?? '1');
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const rawRating = params.get('rating');
  const parsedRating = rawRating ? Number(rawRating) : NaN;
  const rating =
    Number.isInteger(parsedRating) && parsedRating >= 1 && parsedRating <= 5
      ? parsedRating
      : undefined;
  const result = useGetOwnerReviewsQuery({ page, pageSize: 10, rating });
  const [replyReview] = useReplyReviewMutation();
  const saveReply = async (id: string) => {
    const text = reply[id]?.trim();
    if (!text) return;
    setReplyingId(id);
    try {
      await replyReview({ id, input: { reply: text } }).unwrap();
      message.success(tx('Đã gửi phản hồi', 'Reply sent'));
      setReply((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    } catch (error) {
      message.error(getErrorMessage(error, language));
    } finally {
      setReplyingId((current) => (current === id ? null : current));
    }
  };
  return (
    <>
      <PageHeader
        title={tx('Đánh giá của khách', 'Customer reviews')}
        description={tx(
          'Theo dõi và phản hồi đánh giá tại các cụm sân.',
          'Track and reply to customer reviews across your venues.',
        )}
      />
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Select
          allowClear
          placeholder={tx('Lọc số sao', 'Filter by rating')}
          value={rating}
          options={[5, 4, 3, 2, 1].map((value) => ({
            value,
            label: tx(`${value} sao`, `${value} ${value === 1 ? 'star' : 'stars'}`),
          }))}
          onChange={(value) => setParams(value ? { rating: String(value), page: '1' } : { page: '1' })}
        />
        {result.isLoading && <Skeleton active />}
        {result.isError && <Alert type="error" title={getErrorMessage(result.error, language)} />}
        {result.data?.items.length === 0 && (
          <Empty description={tx('Chưa có đánh giá.', 'No reviews yet.')} />
        )}
        {result.data?.items.map((item) => (
          <Card
            key={item.id}
            title={
              <Space>
                <Typography.Text strong>{item.user.fullName}</Typography.Text>
                <RatingStars value={item.rating} readOnly />
              </Space>
            }
            extra={<Tag>{item.court.name}</Tag>}
          >
            <Typography.Paragraph>{item.comment || tx('Không có nhận xét.', 'No comment.')}</Typography.Paragraph>
            <Space.Compact style={{ width: '100%' }}>
              <Input
                value={reply[item.id] ?? item.ownerReply ?? ''}
                onChange={(event) => setReply((current) => ({ ...current, [item.id]: event.target.value }))}
                placeholder={tx('Phản hồi khách hàng', 'Reply to customer')}
                maxLength={1000}
              />
              <Button
                loading={replyingId === item.id}
                disabled={replyingId !== null && replyingId !== item.id}
                onClick={() => void saveReply(item.id)}
              >
                {tx('Phản hồi', 'Reply')}
              </Button>
            </Space.Compact>
          </Card>
        ))}
        {result.data && (
          <Pagination
            current={result.data.page}
            pageSize={result.data.pageSize}
            total={result.data.total}
            onChange={(value) =>
              setParams(
                rating ? { rating: String(rating), page: String(value) } : { page: String(value) },
              )
            }
          />
        )}
      </Space>
    </>
  );
}
