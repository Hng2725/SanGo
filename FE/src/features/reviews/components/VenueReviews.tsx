import { Button, Empty, List, Progress, Skeleton, Space, Typography } from 'antd';
import { useState } from 'react';
import type { ReviewDto, ReviewSummaryDto } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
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
  return <List className={styles.reviewList} dataSource={items} renderItem={(review) => <List.Item><Space orientation="vertical"><Space><strong>{review.user.fullName}</strong><RatingStars value={review.rating} readOnly /></Space><Typography.Text>{review.comment}</Typography.Text>{review.ownerReply && <Typography.Text type="secondary">Phản hồi chủ sân: {review.ownerReply}</Typography.Text>}</Space></List.Item>} />;
}

function VenueRatingSummary({ avgRating, count, distribution }: ReviewSummaryDto) {
  return (
    <div className={styles.summary}>
      <div className={styles.score} role="group" aria-label="Điểm đánh giá trung bình">
        <span className={styles.average}>{avgRating.toFixed(1)}</span>
        <div aria-hidden="true">
          <RatingStars value={Math.round(avgRating)} readOnly />
        </div>
      </div>
      <ul className={styles.distribution} role="list" aria-label="Phân bố đánh giá">
        {([5, 4, 3, 2, 1] as const).map((rating) => (
          <li className={styles.distributionRow} key={rating}>
            <span>{rating} sao</span>
            <Progress
              aria-label={`Tỷ lệ đánh giá ${rating} sao`}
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
  const result = useGetVenueReviewsQuery({ venueId, query: { page, pageSize: 10 } });
  if (result.isLoading) return <Skeleton active />;
  if (result.isError) return <EmptyState description={getErrorMessage(result.error)} action={<Button onClick={() => result.refetch()}>Thử lại</Button>} />;
  return <ReviewItems items={result.currentData?.items ?? []} />;
}

function VenueReviewPages({ venueId }: VenueReviewsProps) {
  const [pageCount, setPageCount] = useState(1);
  const result = useGetVenueReviewsQuery({ venueId, query: { page: 1, pageSize: 10 } });
  if (result.isLoading) return <Skeleton active />;
  if (result.isError) return <EmptyState description={getErrorMessage(result.error)} action={<Button onClick={() => result.refetch()}>Thử lại</Button>} />;
  if (!result.data || result.data.items.length === 0) return <Empty description="Chưa có đánh giá." />;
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
          Xem thêm
        </Button>
      )}
    </Section>
  );
}
