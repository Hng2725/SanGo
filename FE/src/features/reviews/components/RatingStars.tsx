import { StarFilled, StarOutlined } from '@ant-design/icons';
import { Space } from 'antd';
import styles from './RatingStars.module.css';
import { useLanguage } from '@/common/contexts/LanguageContext';

interface RatingStarsProps {
  value: number;
  onChange?: (value: number) => void;
  readOnly?: boolean;
  label?: string;
}

export function RatingStars({ value, onChange, readOnly = false, label }: RatingStarsProps) {
  const { tx } = useLanguage();
  const groupLabel = label ?? tx('Số sao', 'Star rating');
  if (readOnly) {
    return (
      <span className={styles.readOnly} role="img" aria-label={`${value} ${tx('trên 5 sao', 'out of 5 stars')}`}>
        {[1, 2, 3, 4, 5].map((star) =>
          star <= value ? <StarFilled key={star} aria-hidden /> : <StarOutlined key={star} aria-hidden />,
        )}
      </span>
    );
  }
  return <div className="rating-stars" role="radiogroup" aria-label={groupLabel}>
    <Space size={2}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-label={tx(`${star} sao`, `${star} ${star === 1 ? 'star' : 'stars'}`)}
          aria-checked={value === star}
          disabled={readOnly}
          onClick={() => onChange?.(star)}
          onKeyDown={(event) => {
            if (!readOnly && (event.key === 'ArrowRight' || event.key === 'ArrowUp')) onChange?.(Math.min(5, star + 1));
            if (!readOnly && (event.key === 'ArrowLeft' || event.key === 'ArrowDown')) onChange?.(Math.max(1, star - 1));
          }}
          className={`rating-star-button ${styles.button}`}
        >
          {star <= value ? <StarFilled aria-hidden /> : <StarOutlined aria-hidden />}
        </button>
      ))}
    </Space>
  </div>;
}
