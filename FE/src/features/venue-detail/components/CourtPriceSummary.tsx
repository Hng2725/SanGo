import { useId } from 'react';
import { Grid, Table, Typography, type TableColumnsType } from 'antd';
import { formatMinute, SPORT_LABELS, type PriceRuleDto, type VenueDetailDto } from '@sango/shared';
import { formatCurrency } from '@/common/utils/format';
import { EmptyState } from '@/components/feedback/EmptyState';
import styles from './CourtPriceSummary.module.css';

type Court = VenueDetailDto['courts'][number];

interface CourtPriceSummaryProps {
  courts: VenueDetailDto['courts'];
}

const DEFAULT_RATE_LABEL = 'Giá mặc định / giờ';
const SPECIAL_RATES_LABEL = 'Khung giá đặc biệt';

function CourtIdentity({ name, sport }: Pick<Court, 'name' | 'sport'>) {
  return (
    <div className={styles.courtIdentity}>
      <strong>{name}</strong>
      <span className={styles.secondary}>{SPORT_LABELS[sport]}</span>
    </div>
  );
}

function DefaultRate({ amount }: { amount: number }) {
  return <strong className={styles.amount}>{formatCurrency(amount)}</strong>;
}

function SpecialRates({ rules }: { rules: PriceRuleDto[] }) {
  if (rules.length === 0) {
    return <span className={styles.secondary}>Áp dụng giá mặc định cả ngày</span>;
  }

  return (
    <ul className={styles.rules} role="list" aria-label={SPECIAL_RATES_LABEL}>
      {rules.map((rule) => (
        <li key={rule.id}>
          <span className={styles.secondary}>
            {rule.dayType === 'WEEKEND' ? 'Cuối tuần' : 'Ngày thường'}
          </span>
          <div className={styles.ruleDetails}>
            <span>{formatMinute(rule.startMinute)} – {formatMinute(rule.endMinute)}</span>
            <strong className={styles.amount}>{`${formatCurrency(rule.pricePerHour)} / giờ`}</strong>
          </div>
        </li>
      ))}
    </ul>
  );
}

const columns: TableColumnsType<Court> = [
  {
    title: 'Sân con',
    key: 'name',
    width: '27%',
    rowScope: 'row',
    className: styles.cell,
    render: (_, court) => <CourtIdentity name={court.name} sport={court.sport} />,
  },
  {
    title: DEFAULT_RATE_LABEL,
    key: 'basePricePerHour',
    width: '29%',
    align: 'right',
    className: styles.cell,
    render: (_, court) => <DefaultRate amount={court.basePricePerHour} />,
  },
  {
    title: SPECIAL_RATES_LABEL,
    key: 'priceRules',
    width: '44%',
    className: styles.cell,
    render: (_, court) => <SpecialRates rules={court.priceRules} />,
  },
];

export function CourtPriceSummary({ courts }: CourtPriceSummaryProps) {
  const { lg } = Grid.useBreakpoint();
  const titleId = useId();

  return (
    <section className={styles.summary} aria-labelledby={titleId}>
      <Typography.Title level={4} id={titleId} className={styles.title}>
        Bảng giá sân con
      </Typography.Title>

      {courts.length === 0 ? (
        <EmptyState description="Chưa có sân con." />
      ) : lg ? (
        <Table<Court>
          aria-labelledby={titleId}
          dataSource={courts}
          rowKey="id"
          pagination={false}
          size="middle"
          tableLayout="fixed"
          columns={columns}
        />
      ) : (
        <ul className={styles.courts} role="list" aria-labelledby={titleId}>
          {courts.map((court) => (
            <li className={styles.court} key={court.id}>
              <CourtIdentity name={court.name} sport={court.sport} />
              <dl className={styles.prices}>
                <div className={styles.defaultRate}>
                  <dt className={styles.secondary}>{DEFAULT_RATE_LABEL}</dt>
                  <dd><DefaultRate amount={court.basePricePerHour} /></dd>
                </div>
                <div className={styles.specialRates}>
                  <dt>{SPECIAL_RATES_LABEL}</dt>
                  <dd><SpecialRates rules={court.priceRules} /></dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
