import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { getData } from '@/api/client';
import {
  Card,
  ErrorText,
  Hero,
  KeyValue,
  Loading,
  Screen,
  Segmented,
  SectionTitle,
  Stats,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { BarChart, RankBars } from '@/pharmacy/charts';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import type { AgriInsights } from '@/agri/types';

const PERIODS = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: '180', label: 'Season' },
] as const;

const METHODS: Record<string, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  CREDIT: 'Credit',
};

/** Season insights: sales, what sold, which crops, how farmers paid, and credit given against collected. */
export default function AgriInsightsScreen() {
  const [days, setDays] = useState<(typeof PERIODS)[number]['key']>('30');
  const r = useLoad(() => getData<AgriInsights>(`/agri/insights?days=${days}`), [days]);
  const d = r.data;
  const none = <Text style={{ color: colors.textMuted }}>Nothing sold in this period.</Text>;
  return (
    <Screen onRefresh={() => void r.reload(true)} refreshing={r.refreshing}>
      <Stack.Screen options={{ title: 'Insights' }} />
      <Segmented options={PERIODS} value={days} onChange={setDays} />
      <ErrorText message={r.error} />
      {r.loading && !d ? <Loading /> : null}
      {d ? (
        <>
          <Hero
            label="Sales"
            value={formatINR(d.revenue)}
            sub={
              d.changePercent === null
                ? 'No earlier period to compare'
                : `${d.changePercent}% against the period before`
            }
          />
          <Stats
            items={[
              { label: 'Bills', value: String(d.bills), tint: 'blue' },
              { label: 'Average bill', value: formatINR(d.averageBill), tint: 'green' },
              { label: 'Credit given', value: formatINR(d.credit.given), tint: 'mango' },
              { label: 'Credit collected', value: formatINR(d.credit.collected), tint: 'green' },
            ]}
          />
          {d.series.length <= 31 ? (
            <>
              <SectionTitle>Sales per day</SectionTitle>
              <Card>
                <BarChart
                  tone={colors.primary}
                  data={d.series.map((x) => ({ label: x.date.slice(8), value: Number(x.total) }))}
                />
              </Card>
            </>
          ) : null}
          <SectionTitle>Top items</SectionTitle>
          <Card>
            {d.topItems.length === 0 ? (
              none
            ) : (
              <RankBars
                tone={colors.primary}
                data={d.topItems.map((x) => ({
                  label: x.name,
                  value: Number(x.revenue),
                  right: formatINR(x.revenue),
                }))}
              />
            )}
          </Card>
          <SectionTitle>Top crops</SectionTitle>
          <Card>
            {d.topCrops.length === 0 ? (
              none
            ) : (
              <RankBars
                tone={colors.primary}
                data={d.topCrops.map((x) => ({
                  label: x.crop,
                  value: Number(x.revenue),
                  right: formatINR(x.revenue),
                }))}
              />
            )}
          </Card>
          <SectionTitle>How they paid</SectionTitle>
          <Card>
            {d.payments.length === 0
              ? none
              : d.payments.map((p) => (
                  <KeyValue
                    key={p.method}
                    label={METHODS[p.method] ?? p.method}
                    value={formatINR(p.amount)}
                  />
                ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
