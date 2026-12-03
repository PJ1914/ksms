import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData } from '@/api/client';
import { useLoad } from '@/hooks/useLoad';
import { BarChart, Delta, RankBars, SplitBar } from '@/pharmacy/charts';
import {
  Chip,
  PCard,
  PEmpty,
  PError,
  PLoading,
  PScreen,
  SectionHead,
  useWide,
} from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import type { Insights } from '@/pharmacy/types';
import { formatINR } from '@/utils/currency';

const PERIODS = [7, 14, 30, 90] as const;
const WEEKDAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const PAY: Record<string, { label: string; color: string }> = {
  CASH: { label: 'Cash', color: pc.teal },
  UPI: { label: 'UPI', color: pc.violet },
  CARD: { label: 'Card', color: pc.blue },
  BANK_TRANSFER: { label: 'Bank', color: pc.amber },
  OTHER: { label: 'Other', color: pc.muted },
};
const BAND: Record<string, { label: string; color: string }> = {
  expired: { label: 'Expired', color: pc.coral },
  m1: { label: 'Within 1 month', color: '#F08A4B' },
  m3: { label: '1 to 3 months', color: pc.amber },
  m6: { label: '3 to 6 months', color: '#7BB8F5' },
  later: { label: 'More than 6 months', color: pc.teal },
  none: { label: 'No expiry date', color: pc.muted },
};
const money = (v: string) => Number(v);
const short = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return days <= 14 ? WEEKDAY[d.getUTCDay()]! : String(d.getUTCDate());
};

/** Insights: how the pharmacy is doing, drawn from the server's own numbers. */
export default function InsightsScreen() {
  const w = useWide();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const r = useLoad(() => getData<Insights>(`/pharmacy/insights?days=${days}`), [days]);
  const d = r.data && r.data.days === days ? r.data : null;
  const rx =
    d?.schedules
      .filter((x) => x.schedule !== 'NONE' && x.schedule !== 'G')
      .reduce((a, x) => a + money(x.amount), 0) ?? 0;
  const otc = d ? money(d.revenue) - rx : 0;
  const best = d
    ? d.series.reduce((b, p) => (money(p.total) > money(b.total) ? p : b), d.series[0]!)
    : null;
  const expiryTotal = d?.expiryBands.reduce((a, b) => a + money(b.value), 0) ?? 0;

  const sales = (
    <PCard>
      <Text style={s.cardTitle}>Sales by day</Text>
      <Text style={s.cardSub}>
        {best && money(best.total) > 0
          ? `Best day ${best.date.slice(8, 10)}/${best.date.slice(5, 7)} · ${formatINR(best.total)}`
          : 'No sales in this period'}
      </Text>
      <View style={{ marginTop: 14 }}>
        <BarChart
          data={(d?.series ?? []).map((p) => ({
            label: short(p.date, days),
            value: money(p.total),
          }))}
          height={w.phone ? 150 : 190}
        />
      </View>
    </PCard>
  );

  const top = (
    <PCard>
      <Text style={s.cardTitle}>Top medicines</Text>
      <Text style={[s.cardSub, { marginBottom: 14 }]}>By sales value</Text>
      {d && d.topMedicines.length > 0 ? (
        <RankBars
          data={d.topMedicines.map((m) => ({
            label: m.name,
            value: money(m.revenue),
            right: formatINR(m.revenue),
            sub: `${m.units} units sold`,
          }))}
        />
      ) : (
        <Text style={s.empty}>Nothing sold yet.</Text>
      )}
    </PCard>
  );

  const payments = (
    <PCard>
      <Text style={s.cardTitle}>How customers paid</Text>
      <View style={{ marginTop: 14 }}>
        <SplitBar
          data={(d?.payments ?? []).map((p) => ({
            label: PAY[p.method]?.label ?? p.method,
            value: money(p.amount),
            color: PAY[p.method]?.color ?? pc.muted,
            right: formatINR(p.amount),
          }))}
        />
      </View>
      {d && d.payments.length === 0 ? (
        <Text style={s.empty}>No payments in this period.</Text>
      ) : null}
    </PCard>
  );

  const mix = (
    <PCard>
      <Text style={s.cardTitle}>Prescription and over the counter</Text>
      <View style={{ marginTop: 14 }}>
        <SplitBar
          data={[
            {
              label: 'Prescription medicines (H, H1, C, X)',
              value: rx,
              color: pc.violet,
              right: formatINR(rx.toFixed(2)),
            },
            {
              label: 'Over the counter and others',
              value: Math.max(otc, 0),
              color: pc.teal,
              right: formatINR(Math.max(otc, 0).toFixed(2)),
            },
          ]}
        />
      </View>
    </PCard>
  );

  const expiry = (
    <PCard>
      <Text style={s.cardTitle}>Stock by expiry</Text>
      <Text style={[s.cardSub, { marginBottom: 14 }]}>
        {formatINR(expiryTotal.toFixed(2))} at cost
      </Text>
      <SplitBar
        data={(d?.expiryBands ?? []).map((b) => ({
          label: `${BAND[b.band]?.label ?? b.band} · ${b.batches} batch${b.batches === 1 ? '' : 'es'}`,
          value: money(b.value),
          color: BAND[b.band]?.color ?? pc.muted,
          right: formatINR(b.value),
        }))}
      />
    </PCard>
  );

  return (
    <PScreen
      title="Insights"
      subtitle="How the pharmacy is doing"
      max={1180}
      onRefresh={() => void r.reload(true)}
      refreshing={r.refreshing}
      back
    >
      <View style={s.chips}>
        {PERIODS.map((p) => (
          <Chip
            key={p}
            label={p === 7 ? 'Last 7 days' : `${p} days`}
            selected={days === p}
            onPress={() => setDays(p)}
          />
        ))}
      </View>
      <PError message={r.error} />
      {!d ? (
        r.error ? null : (
          <PLoading />
        )
      ) : (
        <>
          <PCard tone="good">
            <Text style={s.heroLabel}>Sales</Text>
            <Text style={s.heroValue}>{formatINR(d.revenue)}</Text>
            <Delta percent={d.changePercent} />
            <View style={s.stats}>
              <View style={s.stat}>
                <Text style={s.statVal}>{d.bills}</Text>
                <Text style={s.statLabel}>Bills</Text>
              </View>
              <View style={s.stat}>
                <Text style={s.statVal}>{formatINR(d.averageBill)}</Text>
                <Text style={s.statLabel}>Average bill</Text>
              </View>
              <View style={s.stat}>
                <Text style={s.statVal}>{formatINR((money(d.revenue) / days).toFixed(2))}</Text>
                <Text style={s.statLabel}>Per day</Text>
              </View>
            </View>
          </PCard>
          {money(d.revenue) === 0 && d.bills === 0 ? (
            <PEmpty
              icon="bar-chart-outline"
              title="No sales in this period"
              note="Charts fill in as you bill."
            />
          ) : null}
          {w.wide ? (
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
              <View style={{ flex: 3 }}>
                {sales}
                {top}
              </View>
              <View style={{ flex: 2 }}>
                {payments}
                {mix}
                {expiry}
              </View>
            </View>
          ) : (
            <>
              {sales}
              <SectionHead title="Breakdown" />
              {top}
              {payments}
              {mix}
              {expiry}
            </>
          )}
        </>
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  heroLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: pc.tealDark,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  heroValue: {
    fontSize: 38,
    fontWeight: '800',
    color: pc.ink,
    letterSpacing: -1,
    marginVertical: 4,
  },
  stats: { flexDirection: 'row', marginTop: 16, gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: pc.card,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statVal: { fontSize: 16.5, fontWeight: '800', color: pc.ink },
  statLabel: { fontSize: 11.5, color: pc.muted, fontWeight: '700', marginTop: 1 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: pc.ink },
  cardSub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  empty: { color: pc.muted, fontSize: 13, marginTop: 8 },
});
