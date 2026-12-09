import { Link } from 'react-router';
import { SPORTS } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { SportIcon } from '@/components/icons/SportIcon';
import styles from './SportShortcuts.module.css';

export function SportShortcuts() {
  const { language, tx } = useLanguage();

  return (
    <nav className={styles.grid} aria-label={tx('Tìm theo môn thể thao', 'Browse by sport')}>
      {SPORTS.map((sport) => (
        <Link key={sport} to={`/venues?sport=${sport}`} viewTransition className={styles.link}>
          <SportIcon sport={sport} size={28} decorative />
          <span>{getSportLabel(sport, language)}</span>
        </Link>
      ))}
    </nav>
  );
}
