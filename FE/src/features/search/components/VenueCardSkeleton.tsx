import { Skeleton } from 'antd';
import styles from './VenueCardSkeleton.module.css';

export function VenueCardSkeleton() {
  return (
    <div className={styles.card} aria-hidden="true">
      <div className={styles.media}>
        <Skeleton.Image active className={styles.image} />
      </div>
      <div className={styles.body}>
        <Skeleton active title={{ width: '75%' }} paragraph={{ rows: 2, width: ['60%', '45%'] }} />
        <div className={styles.footer}>
          <Skeleton.Input active size="small" className={styles.priceSkeleton} />
          <Skeleton.Input active size="small" className={styles.actionSkeleton} />
        </div>
      </div>
    </div>
  );
}
