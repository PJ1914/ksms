import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { query } from '@/api/client';
import type { SaleRow } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { usePagedList } from '@/hooks/useLoad';
import { formatINR } from '@/utils/currency';
import { todayInIndia } from '@/utils/today';
import { Chip, PButton, PCard, PEmpty, PError, PLoading, PScreen } from './kit';
import { pc } from './theme';

type Range = 'today' | 'week' | 'all';

const daysAgo = (n: number) => {
  const d = new Date(`${todayInIndia()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const time = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

/** Sales tab of a pharmacy: today's bills as clean cards, newest first. Tap one for the receipt. */
export function PharmacySales() {
  const { can, branch } = useAuth();
  const [range, setRange] = useState<Range>('today');
  const today = todayInIndia();
  const list = usePagedList<SaleRow>(
    can('sale.read')
      ? `/sales${query({ from: range === 'today' ? today : range === 'week' ? daysAgo(6) : undefined, to: range === 'all' ? undefined : today })}`
      : null,
    25,
  );
  const sum = list.items
    .filter((b) => b.status === 'COMPLETED')
    .reduce((a, b) => a + Number(b.total), 0);

  return (
    <PScreen
      title="Sales"
      subtitle={branch?.name}
      back={false}
      onRefresh={() => void list.reload(true)}
      refreshing={list.refreshing}
      right={
        can('sale.create') ? (
          <PButton
            title="New bill"
            icon="add"
            small
            variant="soft"
            onPress={() => router.push('/pharmacy/bill' as never)}
          />
        ) : undefined
      }
    >
      <View style={s.chips}>
        <Chip label="Today" selected={range === 'today'} onPress={() => setRange('today')} />
        <Chip label="Last 7 days" selected={range === 'week'} onPress={() => setRange('week')} />
        <Chip label="All" selected={range === 'all'} onPress={() => setRange('all')} />
      </View>
      <PError message={list.error} />
      {list.loading && list.items.length === 0 ? (
        <PLoading />
      ) : list.items.length === 0 ? (
        <PEmpty icon="receipt-outline" title="No bills yet" note="Bills you make show up here." />
      ) : (
        <>
          <PCard tone="good">
            <Text style={s.sumLabel}>{list.meta?.total ?? list.items.length} bills · shown</Text>
            <Text style={s.sum}>{formatINR(sum.toFixed(2))}</Text>
          </PCard>
          {list.items.map((b) => (
            <PCard
              key={b.id}
              onPress={() =>
                router.push({
                  pathname: '/pharmacy/receipt/[id]' as never,
                  params: { id: b.id },
                } as never)
              }
            >
              <View style={s.row}>
                <View
                  style={[
                    s.dot,
                    { backgroundColor: b.status === 'CANCELLED' ? pc.coralSoft : pc.tealSoft },
                  ]}
                >
                  <Ionicons
                    name={b.status === 'CANCELLED' ? 'close' : 'receipt'}
                    size={18}
                    color={b.status === 'CANCELLED' ? pc.coral : pc.teal}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.no}>{b.saleNumber}</Text>
                  <Text style={s.sub} numberOfLines={1}>
                    {b.customer?.name ?? 'Walk-in'} · {b.lines} item{b.lines === 1 ? '' : 's'} ·{' '}
                    {time(b.soldAt)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text
                    style={[
                      s.amt,
                      b.status === 'CANCELLED' && {
                        color: pc.muted,
                        textDecorationLine: 'line-through',
                      },
                    ]}
                  >
                    {formatINR(b.total)}
                  </Text>
                  {Number(b.creditAmount) > 0 ? (
                    <Text style={[s.tag, { color: pc.amber }]}>On khata</Text>
                  ) : null}
                  {b.status === 'CANCELLED' ? (
                    <Text style={[s.tag, { color: pc.coral }]}>Cancelled</Text>
                  ) : null}
                </View>
              </View>
            </PCard>
          ))}
          {list.meta && list.items.length < list.meta.total ? (
            <PButton
              title="Load more"
              variant="ghost"
              onPress={() => void list.loadMore()}
              busy={list.loadingMore}
            />
          ) : null}
        </>
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  no: { fontSize: 15.5, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  amt: { fontSize: 17, fontWeight: '800', color: pc.ink },
  tag: { fontSize: 11.5, fontWeight: '800', marginTop: 2 },
  sumLabel: { fontSize: 12.5, fontWeight: '700', color: pc.tealDark },
  sum: { fontSize: 30, fontWeight: '800', color: pc.ink, letterSpacing: -0.6 },
});
