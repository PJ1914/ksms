import { useKeepAwake } from 'expo-keep-awake';
import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { ErrorText, Screen } from '@/components/ui';
import {
  itemLine,
  kitchenNext,
  minutesAgo,
  oldestFirst,
  unacknowledged,
  type KitchenOrder,
} from '@/food/order-logic';
import { useRepeatingRinger } from '@/food/ringer';
import { useKitchenFeed, useNow } from '@/food/useOrderFeed';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';

/**
 * The kitchen screen: big cards, oldest first, items in large text, no prices (the API does not send them).
 * A new order rings and vibrates, and keeps going until someone taps its card. The screen stays awake, and a red
 * banner shows when the phone cannot reach the server, so orders are never silently missed.
 */
export default function KitchenScreen() {
  useKeepAwake();
  const { can } = useAuth();
  const { orders, connected, loaded, reload } = useKitchenFeed();
  const now = useNow();
  const [acked, setAcked] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const first = useRef(true);

  // Orders already on the screen when it opens are not "new": only ones that arrive after are rung for.
  useEffect(() => {
    if (!loaded || !first.current) return;
    first.current = false;
    setAcked(new Set(orders.map((o) => o.id)));
  }, [loaded, orders]);

  const ringing = useMemo(() => unacknowledged(orders, acked).length > 0, [orders, acked]);
  useRepeatingRinger(ringing && !first.current);

  const shown = oldestFirst(orders.filter((o) => o.state !== 'READY'));
  const ready = oldestFirst(orders.filter((o) => o.state === 'READY'));

  const ack = (id: string) => setAcked((s) => new Set(s).add(id));

  async function advance(o: KitchenOrder) {
    const next = kitchenNext(o.state);
    if (!next || busy) return;
    ack(o.id);
    setBusy(o.id);
    setError(null);
    try {
      await postData(`/orders/${o.id}/status`, { state: next.to });
      await reload();
    } catch (e) {
      setError(friendlyError(e));
      await reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen padded={false}>
      <Stack.Screen options={{ title: 'Kitchen' }} />
      {!connected ? (
        <View style={styles.banner} accessibilityRole="alert">
          <Text style={styles.bannerText}>Not connected. New orders may be missing.</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        <ErrorText message={error} />
        {!can('kot.update') ? (
          <Text style={styles.muted}>You can look, but not change orders.</Text>
        ) : null}
        {loaded && shown.length === 0 ? <Text style={styles.empty}>No orders to cook.</Text> : null}
        {shown.map((o) => {
          const next = kitchenNext(o.state);
          const fresh = o.state === 'IN_KITCHEN' && !acked.has(o.id);
          return (
            <Pressable
              key={o.id}
              onPress={() => ack(o.id)}
              accessibilityRole="button"
              accessibilityLabel={`Table ${o.table}, order ${o.orderNumber}`}
              style={[styles.card, fresh && styles.fresh]}
            >
              <Text style={styles.head}>
                {o.table} · Order {o.orderNumber} · {minutesAgo(o.createdAt, now)}
              </Text>
              {o.items.map((i, n) => (
                <View key={n}>
                  <Text style={styles.item}>{itemLine(i)}</Text>
                  {i.note ? <Text style={styles.note}>{i.note}</Text> : null}
                </View>
              ))}
              {next && can('kot.update') ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy === o.id}
                  onPress={() => void advance(o)}
                  style={[styles.btn, o.state === 'PREPARING' && styles.btnReady]}
                >
                  <Text style={styles.btnText}>{next.label}</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}
        {ready.length > 0 ? (
          <Text style={styles.muted}>
            Ready, waiting at the counter:{' '}
            {ready.map((o) => `${o.table} #${o.orderNumber}`).join(', ')}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.danger, padding: 14 },
  bannerText: { color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  body: { padding: 16, gap: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 18,
    gap: 8,
    borderWidth: 2,
    borderColor: colors.border,
  },
  fresh: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  head: { fontSize: 20, fontWeight: '800', color: colors.text },
  item: { fontSize: 26, fontWeight: '700', color: colors.text },
  note: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  btn: {
    marginTop: 8,
    minHeight: 64,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnReady: { backgroundColor: colors.success },
  btnText: { color: '#fff', fontSize: 24, fontWeight: '800' },
  empty: { fontSize: 22, textAlign: 'center', color: colors.textMuted, marginTop: 60 },
  muted: { fontSize: 16, color: colors.textMuted },
});
