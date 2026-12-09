import { useId, useMemo } from 'react';
import { Grid, Table, Typography, type TableColumnsType } from 'antd';
import { formatMinute, type PriceRuleDto, type VenueDetailDto } from '@sango/shared';
import { useLanguage, type Language } from '@/common/contexts/LanguageContext';
import { getDayTypeLabel, getSportLabel } from '@/common/i18n/labels';
import { formatCurrency } from '@/common/utils/format';
import { EmptyState } from '@/components/feedback/EmptyState';
import styles from './CourtPriceSummary.module.css';

type Court = VenueDetailDto['courts'][number];

interface CourtPriceSummaryProps {
  courts: VenueDetailDto['courts'];
}

function CourtIdentity({
  name,
  sport,
  language,
}: Pick<Court, 'name' | 'sport'> & { language: Language }) {
  return (
    <div className={styles.courtIdentity}>
      <strong>{name}</strong>
      <span className={styles.secondary}>{getSportLabel(sport, language)}</span>
    </div>
  );
}

function DefaultRate({ amount }: { amount: number }) {
  return <strong className={styles.amount}>{formatCurrency(amount)}</strong>;
}

function SpecialRates({
  rules,
  language,
  specialRatesLabel,
  emptyLabel,
  perHourUnit,
}: {
  rules: PriceRuleDto[];
  language: Language;
  specialRatesLabel: string;
  emptyLabel: string;
  perHourUnit: string;
}) {
  if (rules.length === 0) {
    return <span className={styles.secondary}>{emptyLabel}</span>;
  }

  return (
    <ul className={styles.rules} role="list" aria-label={specialRatesLabel}>
      {rules.map((rule) => (
        <li key={rule.id}>
          <span className={styles.secondary}>
            {getDayTypeLabel(rule.dayType, language)}
          </span>
          <div className={styles.ruleDetails}>
            <span>{formatMinute(rule.startMinute)} – {formatMinute(rule.endMinute)}</span>
            <strong className={styles.amount}>{`${formatCurrency(rule.pricePerHour)} ${perHourUnit}`}</strong>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CourtPriceSummary({ courts }: CourtPriceSummaryProps) {
  const { lg } = Grid.useBreakpoint();
  const titleId = useId();
  const { language, tx } = useLanguage();

  const defaultRateLabel = tx('Giá mặc định / giờ', 'Default price / hour');
  const specialRatesLabel = tx('Khung giá đặc biệt', 'Special pricing rules');
  const emptyRulesLabel = tx('Áp dụng giá mặc định cả ngày', 'Default rate applies all day');
  const perHourUnit = tx('/ giờ', '/ hour');

  const columns: TableColumnsType<Court> = useMemo(
    () => [
      {
        title: tx('Sân con', 'Court'),
        key: 'name',
        width: '27%',
        rowScope: 'row',
        className: styles.cell,
        render: (_, court) => (
          <CourtIdentity name={court.name} sport={court.sport} language={language} />
        ),
      },
      {
        title: defaultRateLabel,
        key: 'basePricePerHour',
        width: '29%',
        align: 'right',
        className: styles.cell,
        render: (_, court) => <DefaultRate amount={court.basePricePerHour} />,
      },
      {
        title: specialRatesLabel,
        key: 'priceRules',
        width: '44%',
        className: styles.cell,
        render: (_, court) => (
          <SpecialRates
            rules={court.priceRules}
            language={language}
            specialRatesLabel={specialRatesLabel}
            emptyLabel={emptyRulesLabel}
            perHourUnit={perHourUnit}
          />
        ),
      },
    ],
    [defaultRateLabel, emptyRulesLabel, language, perHourUnit, specialRatesLabel, tx],
  );

  return (
    <section className={styles.summary} aria-labelledby={titleId}>
      <Typography.Title level={4} id={titleId} className={styles.title}>
        {tx('Bảng giá sân con', 'Court pricing')}
      </Typography.Title>

      {courts.length === 0 ? (
        <EmptyState description={tx('Chưa có sân con.', 'No courts available yet.')} />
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
              <CourtIdentity name={court.name} sport={court.sport} language={language} />
              <dl className={styles.prices}>
                <div className={styles.defaultRate}>
                  <dt className={styles.secondary}>{defaultRateLabel}</dt>
                  <dd><DefaultRate amount={court.basePricePerHour} /></dd>
                </div>
                <div className={styles.specialRates}>
                  <dt>{specialRatesLabel}</dt>
                  <dd>
                    <SpecialRates
                      rules={court.priceRules}
                      language={language}
                      specialRatesLabel={specialRatesLabel}
                      emptyLabel={emptyRulesLabel}
                      perHourUnit={perHourUnit}
                    />
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
