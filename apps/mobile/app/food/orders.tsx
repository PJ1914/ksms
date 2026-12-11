import { ApiError } from '@ksms/api-client';
import { router, Stack, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { newKey, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, EmptyState, ErrorText, Field, Screen, Segmented } from '@/components/ui';
import {
  COUNTER_TABS,
  counterActions,
  countIn,
  inTab,
  minutesAgo,
  oldestFirst,
  unseen,
  type CounterAction,
  type CounterTab,
  type StaffOrder,
} from '@/food/order-logic';
import { useRinger } from '@/food/ringer';
import { useCounterFeed, useNow } from '@/food/useOrderFeed';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';

type Panel = { id: string; kind: 'CANCEL' | 'COLLECT' } | null;

/** The counter: accept new orders, watch the kitchen, mark Served and collect payment (which makes the bill). */
export default function CounterOrdersScreen() {
  const { can } = useAuth();
  const { orders, connected, loaded, reload } = useCounterFeed();
  const ring = useRinger();
  const now = useNow();
  const [tab, setTab] = useState<CounterTab>('NEW');
  const [panel, setPanel] = useState<Panel>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const payKeys = useRef(new Map<string, string>());

  // A new pay-at-counter order beeps and buzzes once while this screen is open. Orders already here do not.
  useEffect(() => {
    if (!loaded) return;
    const waiting = orders.filter((o) => o.state === 'AWAITING_ACCEPT');
    if (seen.current === null) {
      seen.current = new Set(waiting.map((o) => o.id));
      return;
    }
    const fresh = unseen(waiting, seen.current);
    if (fresh.length > 0) {
      fresh.forEach((o) => seen.current!.add(o.id));
      ring();
    }
  }, [loaded, orders, ring]);

  const list = oldestFirst(orders.filter((o) => inTab(o, tab)));

  async function run(o: StaffOrder, action: CounterAction, extra?: { method?: 'CASH' | 'UPI' }) {
    if (busy) return;
    setBusy(o.id);
    setError(null);
    try {
      if (action === 'ACCEPT') await postData(`/orders/${o.id}/accept`, {});
      else if (action === 'SERVE') await postData(`/orders/${o.id}/status`, { state: 'SERVED' });
      else if (action === 'CANCEL') {
        await postData(`/orders/${o.id}/cancel`, { reason: reason.trim() });
        setPanel(null);
        setReason('');
      } else {
        // one key per order until it succeeds: a double tap or a retry can only ever make one bill
        const key = payKeys.current.get(o.id) ?? newKey();
        payKeys.current.set(o.id, key);
        const paid = await postData<StaffOrder>(
          `/orders/${o.id}/pay`,
          { method: extra?.method ?? 'CASH' },
          key,
        );
        payKeys.current.delete(o.id);
        setPanel(null);
        await reload();
        if (paid.saleId) router.push(`/sale/${paid.saleId}` as Href);
        return;
      }
      await reload();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ORDER_ALREADY_ACCEPTED') {
        const who = (e.details as { acceptedBy?: string | null } | undefined)?.acceptedBy;
        setError(who ? `Already accepted by ${who}` : 'Already accepted by another counter');
      } else {
        setError(friendlyError(e));
      }
      await reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen padded={false}>
      <Stack.Screen options={{ title: 'Orders' }} />
      {!connected ? (
        <View style={styles.banner} accessibilityRole="alert">
          <Text style={styles.bannerText}>Not connected. New orders may be missing.</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        <Segmented
          options={COUNTER_TABS.map((t) => {
            const n = countIn(orders, t.key);
            return { key: t.key, label: n > 0 ? `${t.label} (${n})` : t.label };
          })}
          value={tab}
          onChange={(t) => {
            setTab(t);
            setPanel(null);
          }}
        />
        <ErrorText message={error} />
        {loaded && list.length === 0 ? (
          <EmptyState title="Nothing here" note="Orders appear on their own." />
        ) : null}
        {list.map((o) => {
          const actions = counterActions(o, can);
          const open = panel?.id === o.id ? panel.kind : null;
          return (
            <Card key={o.id}>
              <Text style={styles.head}>
                {o.table} · Order {o.orderNumber} · {minutesAgo(o.createdAt, now)}
              </Text>
              {o.customerName ? <Text style={styles.muted}>{o.customerName}</Text> : null}
              {o.items.map((i, n) => (
                <View key={n}>
                  <Text style={styles.item}>
                    {i.quantity} × {i.name}
                    {i.option ? ` (${i.option.toLowerCase()})` : ''}
                  </Text>
                  {i.note ? <Text style={styles.note}>{i.note}</Text> : null}
                </View>
              ))}
              <Text style={styles.total}>
                {formatINR(o.total)} ·{' '}
                {o.paymentState === 'PAID'
                  ? 'Paid'
                  : o.payMode === 'ONLINE'
                    ? 'Waiting for online payment'
                    : 'Pay at counter'}
              </Text>
              {actions.includes('ACCEPT') ? (
                <Button title="Accept" busy={busy === o.id} onPress={() => void run(o, 'ACCEPT')} />
              ) : null}
              {actions.includes('SERVE') ? (
                <Button title="Served" busy={busy === o.id} onPress={() => void run(o, 'SERVE')} />
              ) : null}
              {actions.includes('COLLECT') ? (
                open === 'COLLECT' ? (
                  <View style={styles.row}>
                    <View style={styles.flex}>
                      <Button
                        title="Cash"
                        busy={busy === o.id}
                        onPress={() => void run(o, 'COLLECT', { method: 'CASH' })}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Button
                        title="UPI"
                        busy={busy === o.id}
                        onPress={() => void run(o, 'COLLECT', { method: 'UPI' })}
                      />
                    </View>
                  </View>
                ) : (
                  <Button
                    title={`Collect ${formatINR(o.total)}`}
                    variant="accent"
                    onPress={() => setPanel({ id: o.id, kind: 'COLLECT' })}
                  />
                )
              ) : null}
              {actions.includes('CANCEL') ? (
                open === 'CANCEL' ? (
                  <View style={styles.gap}>
                    <Field label="Why is it cancelled?" value={reason} onChangeText={setReason} />
                    <Button
                      title="Cancel this order"
                      variant="danger"
                      disabled={reason.trim().length < 2}
                      busy={busy === o.id}
                      onPress={() => void run(o, 'CANCEL')}
                    />
                  </View>
                ) : (
                  <Button
                    title="Cancel"
                    variant="danger"
                    onPress={() => setPanel({ id: o.id, kind: 'CANCEL' })}
                  />
                )
              ) : null}
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.danger, padding: 14 },
  bannerText: { color: '#fff', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  body: { padding: 16, gap: 12 },
  head: { fontSize: 18, fontWeight: '800', color: colors.text },
  item: { fontSize: 20, fontWeight: '700', color: colors.text },
  note: { fontSize: 16, fontWeight: '800', color: colors.danger },
  total: { fontSize: 17, fontWeight: '700', color: colors.text, marginVertical: 6 },
  muted: { fontSize: 15, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  gap: { gap: 8 },
});
