import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { RevenuePoint } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { formatCompactCurrency, formatCurrency, formatDate } from '@/common/utils/format';

interface RevenueChartProps { points: RevenuePoint[] }

export default function RevenueChart({ points }: RevenueChartProps) {
  const { language, tx } = useLanguage();
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 8 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--sg-line)" />
        <XAxis
          dataKey="period"
          interval="preserveStartEnd"
          tickFormatter={(period: string) => formatDate(period).slice(0, 5)}
          tick={{ fontSize: 12, fill: 'var(--sg-stone)' }}
          tickLine={false}
          axisLine={{ stroke: 'var(--sg-line)' }}
        />
        <YAxis
          width={69}
          allowDecimals={false}
          tickFormatter={(value: number) => formatCompactCurrency(value, language).replace(/ ₫$/, '')}
          tick={{ fontSize: 11, fill: 'var(--sg-stone)' }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          formatter={(value) => [formatCurrency(Number(value ?? 0)), tx('Doanh thu', 'Revenue')]}
          labelFormatter={(period) => typeof period === 'string' ? formatDate(period) : period}
          cursor={{ fill: 'var(--sg-selected)' }}
          contentStyle={{
            background: 'var(--sg-surface)',
            border: '1px solid var(--sg-line)',
            borderRadius: 8,
          }}
          labelStyle={{ color: 'var(--sg-ink)' }}
        />
        <Bar
          dataKey="revenue"
          fill="var(--sg-primary)"
          name={tx('Doanh thu', 'Revenue')}
          radius={[4, 4, 0, 0]}
          maxBarSize={56}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
