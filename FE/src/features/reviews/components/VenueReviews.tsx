import { Alert, App, Button, Empty, List, Progress, Skeleton, Space, Typography } from 'antd';
import { useState } from 'react';
import type { ReviewDto, ReviewSummaryDto } from '@sango/shared';
import { useAppSelector } from '@/app/hooks';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { ConfirmAction } from '@/components/feedback/ConfirmAction';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Section } from '@/components/layout/Section';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import { RatingStars } from './RatingStars';
import { useAdminDeleteReviewMutation, useGetVenueReviewsQuery } from '../api/reviewsApi';
import styles from './VenueReviews.module.css';

interface VenueReviewsProps { venueId: string }

export function VenueReviews({ venueId }: VenueReviewsProps) {
  return <VenueReviewPages key={venueId} venueId={venueId} />;
}

interface ReviewItemsProps {
  items: ReviewDto[];
  isAdmin: boolean;
  onRequestDelete(review: ReviewDto): void;
}

function ReviewItems({ items, isAdmin, onRequestDelete }: ReviewItemsProps) {
  const { tx } = useLanguage();
  return (
    <List
      className={styles.reviewList}
      dataSource={items}
      renderItem={(review) => (
        <List.Item
          extra={
            isAdmin ? (
              <Button size="small" danger onClick={() => onRequestDelete(review)}>
                {tx('Xóa đánh giá', 'Remove review')}
              </Button>
            ) : undefined
          }
        >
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

interface ReviewPageProps extends VenueReviewsProps {
  page: number;
  isAdmin: boolean;
  onRequestDelete(review: ReviewDto): void;
}

function ReviewPage({ venueId, page, isAdmin, onRequestDelete }: ReviewPageProps) {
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
  return (
    <ReviewItems
      items={result.currentData?.items ?? []}
      isAdmin={isAdmin}
      onRequestDelete={onRequestDelete}
    />
  );
}

function VenueReviewPages({ venueId }: VenueReviewsProps) {
  const { language, tx } = useLanguage();
  const { message } = App.useApp();
  const currentUser = useAppSelector(selectCurrentUser);
  const isAdmin = currentUser?.role === 'ADMIN';
  const [pageCount, setPageCount] = useState(1);
  const [pendingDelete, setPendingDelete] = useState<ReviewDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [adminDeleteReview, deleteState] = useAdminDeleteReviewMutation();
  const result = useGetVenueReviewsQuery({ venueId, query: { page: 1, pageSize: 10 } });

  const requestDeleteReview = (review: ReviewDto) => {
    setDeleteError(null);
    setPendingDelete(review);
  };

  const confirmDeleteReview = async () => {
    if (!pendingDelete) return;
    setDeleteError(null);
    try {
      await adminDeleteReview(pendingDelete.id).unwrap();
      message.success(tx('Đã xóa đánh giá', 'Review removed'));
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(getErrorMessage(error, language));
    }
  };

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
      <ReviewItems
        items={result.data.items}
        isAdmin={isAdmin}
        onRequestDelete={requestDeleteReview}
      />
      {Array.from({ length: pageCount - 1 }, (_, index) => (
        <ReviewPage
          key={index + 2}
          venueId={venueId}
          page={index + 2}
          isAdmin={isAdmin}
          onRequestDelete={requestDeleteReview}
        />
      ))}
      {pageCount < result.data.totalPages && (
        <Button
          className={styles.moreButton}
          loading={result.isFetching}
          onClick={() => setPageCount((value) => value + 1)}
        >
          {tx('Xem thêm', 'Load more')}
        </Button>
      )}
      {isAdmin && (
        <ConfirmAction
          open={Boolean(pendingDelete)}
          title={tx('Xóa đánh giá này?', 'Remove this review?')}
          confirmText={tx('Xóa đánh giá', 'Remove review')}
          danger
          loading={deleteState.isLoading}
          onCancel={() => {
            setDeleteError(null);
            setPendingDelete(null);
          }}
          onConfirm={() => void confirmDeleteReview()}
        >
          <Typography.Paragraph>
            {tx(
              'Đánh giá sẽ bị xóa vĩnh viễn và điểm trung bình của cụm sân sẽ được cập nhật lại.',
              'This review will be permanently removed and the venue rating will be recalculated.',
            )}
          </Typography.Paragraph>
          {deleteError && <Alert type="error" title={deleteError} />}
        </ConfirmAction>
      )}
    </Section>
  );
}
