import { Button, Empty, List, Progress, Skeleton, Space, Typography } from 'antd';
import { useState } from 'react';
import type { ReviewDto, ReviewSummaryDto } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Section } from '@/components/layout/Section';
import { RatingStars } from './RatingStars';
import { useGetVenueReviewsQuery } from '../api/reviewsApi';
import styles from './VenueReviews.module.css';

interface VenueReviewsProps { venueId: string }

export function VenueReviews({ venueId }: VenueReviewsProps) {
  return <VenueReviewPages key={venueId} venueId={venueId} />;
}

function ReviewItems({ items }: { items: ReviewDto[] }) {
  const { tx } = useLanguage();
  return (
    <List
      className={styles.reviewList}
      dataSource={items}
      renderItem={(review) => (
        <List.Item>
          <Space orientation="vertical">
            <Space>
              <strong>{review.user.fullName}</strong>
              <RatingStars value={review.rating} readOnly />
            </Space>
            <Typography.Text>{review.comment}</Typography.Text>
            {review.ownerReply && (
              <Typography.Text type="secondary">
                {tx('Phản hồi chủ sân:', 'Owner reply:')} {review.ownerReply}
              </Typography.Text>
            )}
          </Space>
        </List.Item>
      )}
    />
  );
}

function VenueRatingSummary({ avgRating, count, distribution }: ReviewSummaryDto) {
  const { tx } = useLanguage();
  return (
    <div className={styles.summary}>
      <div className={styles.score} role="group" aria-label={tx('Điểm đánh giá trung bình', 'Average rating')}>
        <span className={styles.average}>{avgRating.toFixed(1)}</span>
        <div aria-hidden="true">
          <RatingStars value={Math.round(avgRating)} readOnly />
        </div>
      </div>
      <ul className={styles.distribution} role="list" aria-label={tx('Phân bố đánh giá', 'Rating distribution')}>
        {([5, 4, 3, 2, 1] as const).map((rating) => (
          <li className={styles.distributionRow} key={rating}>
            <span>{tx(`${rating} sao`, `${rating} ${rating === 1 ? 'star' : 'stars'}`)}</span>
            <Progress
              aria-label={tx(`Tỷ lệ đánh giá ${rating} sao`, `Percentage of ${rating}-star reviews`)}
              percent={count ? (distribution[rating] / count) * 100 : 0}
              showInfo={false}
              size="small"
              strokeColor="var(--sg-primary)"
              railColor="var(--sg-line)"
            />
            <span className={styles.distributionCount}>{distribution[rating]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReviewPage({ venueId, page }: VenueReviewsProps & { page: number }) {
  const { language, tx } = useLanguage();
  const result = useGetVenueReviewsQuery({ venueId, query: { page, pageSize: 10 } });
  if (result.isLoading) return <Skeleton active />;
  if (result.isError) {
    return (
      <EmptyState
        description={getErrorMessage(result.error, language)}
        action={<Button onClick={() => result.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
      />
    );
  }
  return <ReviewItems items={result.currentData?.items ?? []} />;
}

function VenueReviewPages({ venueId }: VenueReviewsProps) {
  const { language, tx } = useLanguage();
  const [pageCount, setPageCount] = useState(1);
  const result = useGetVenueReviewsQuery({ venueId, query: { page: 1, pageSize: 10 } });
  if (result.isLoading) return <Skeleton active />;
  if (result.isError) {
    return (
      <EmptyState
        description={getErrorMessage(result.error, language)}
        action={<Button onClick={() => result.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
      />
    );
  }
  if (!result.data || result.data.items.length === 0) {
    return <Empty description={tx('Chưa có đánh giá.', 'No reviews yet.')} />;
  }
  return (
    <Section className={styles.reviews}>
      <VenueRatingSummary {...result.data.summary} />
      <ReviewItems items={result.data.items} />
      {Array.from({ length: pageCount - 1 }, (_, index) => <ReviewPage key={index + 2} venueId={venueId} page={index + 2} />)}
      {pageCount < result.data.totalPages && (
        <Button
          className={styles.moreButton}
          loading={result.isFetching}
          onClick={() => setPageCount((value) => value + 1)}
        >
          {tx('Xem thêm', 'Load more')}
        </Button>
      )}
    </Section>
  );
}
