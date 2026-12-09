import { useState } from 'react';
import { Link } from 'react-router';
import { EnvironmentOutlined, StarOutlined } from '@ant-design/icons';
import type { VenueCardDto } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { formatCurrency } from '@/common/utils/format';
import { SportIcon } from '@/components/icons/SportIcon';
import styles from './VenueCard.module.css';

export interface VenueCardProps {
  venue: VenueCardDto;
  date?: string;
}

export function VenueCard({ venue, date }: VenueCardProps) {
  const { language, tx } = useLanguage();
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const linkTo = `/venues/${venue.slug}${date ? `?date=${encodeURIComponent(date)}` : ''}`;
  const hasImage = venue.imageUrl && venue.imageUrl !== failedImageUrl;

  return (
    <Link to={linkTo} viewTransition className={styles.card}>
      <div className={styles.media}>
        {hasImage ? (
          <img
            src={venue.imageUrl ?? undefined}
            alt={venue.name}
            loading="lazy"
            width={400}
            height={250}
            onError={() => setFailedImageUrl(venue.imageUrl)}
          />
        ) : (
          <div
            className={styles.placeholder}
            role="img"
            aria-label={tx('Chưa có ảnh sân', 'No venue photo yet')}
          >
            {venue.sports[0] ? (
              <SportIcon sport={venue.sports[0]} size={48} decorative />
            ) : (
              <EnvironmentOutlined aria-hidden="true" />
            )}
          </div>
        )}
        <div className={styles.sports}>
          {venue.sports.slice(0, 2).map((sport) => (
            <span key={sport}>
              <SportIcon sport={sport} size={14} decorative />
              {getSportLabel(sport, language)}
            </span>
          ))}
          {venue.sports.length > 2 && (
            <span className={styles.moreSports}>+{venue.sports.length - 2}</span>
          )}
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.titleRow}>
          <h3 title={venue.name}>{venue.name}</h3>
        </div>
        <p className={styles.location}>
          <EnvironmentOutlined aria-hidden="true" />
          <span>
            {venue.district}, {venue.city}
          </span>
        </p>
        <div className={styles.ratingRow}>
          {venue.avgRating > 0 && (
            <span className={styles.rating}>
              <StarOutlined aria-hidden="true" />
              {new Intl.NumberFormat(language === 'en' ? 'en-US' : 'vi-VN', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }).format(venue.avgRating)}
            </span>
          )}
          <span className={styles.reviews}>
            {venue.reviewCount > 0
              ? tx(
                  `${venue.reviewCount} đánh giá`,
                  venue.reviewCount === 1 ? '1 review' : `${venue.reviewCount} reviews`,
                )
              : tx('Chưa có đánh giá', 'No reviews yet')}
          </span>
        </div>
        <div className={styles.footer}>
          <div className={styles.price}>
            {venue.minPricePerHour !== null ? (
              <>
                <span>{tx('Từ ', 'From ')}</span>
                <strong>{formatCurrency(venue.minPricePerHour)}</strong>
                <span>{tx(' /giờ', ' /hr')}</span>
              </>
            ) : (
              <span>{tx('Liên hệ để biết giá', 'Contact for pricing')}</span>
            )}
          </div>
          <span className={styles.detail}>{tx('Xem sân', 'View venue')}</span>
        </div>
      </div>
    </Link>
  );
}

export default VenueCard;
