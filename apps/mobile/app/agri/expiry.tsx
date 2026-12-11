import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import Decimal from 'decimal.js';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Button,
  ButtonSlot,
  Card,
  Choice,
  EmptyState,
  ErrorText,
  KeyValue,
  Loading,
  Screen,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { ShowMore, useShown } from '@/pharmacy/ShowMore';
import { qty } from '@/agri/parts';
import type { ExpiryRow } from '@/agri/types';

const OPTIONS = [
  { key: '0', label: 'Expired' },
  { key: '1', label: '1 month' },
  { key: '2', label: '2 months' },
  { key: '3', label: '3 months' },
  { key: '6', label: '6 months' },
] as const;
type Months = (typeof OPTIONS)[number]['key'];

/** Expired and soon-to-expire stock, with the last date each batch can go back to the company. */
export default function AgriExpiryScreen() {
  const { can } = useAuth();
  const params = useLocalSearchParams<{ months?: string }>();
  const [months, setMonths] = useState<Months>(
    OPTIONS.find((o) => o.key === params.months)?.key ?? '1',
  );
  const r = useLoad(
    () =>
      getData<{ totalValue: string; rows: (ExpiryRow & { purchaseId: string | null })[] }>(
        `/agri/reports/expiry?months=${months}`,
      ),
    [months],
  );
  const rows = r.data?.rows ?? [];
  // the server's total covers every product; this one is only the agri rows shown
  const total = rows.reduce((a, x) => a.plus(x.value), new Decimal(0)).toFixed(2);
  const page = useShown(months);
  return (
    <Screen onRefresh={() => void r.reload(true)} refreshing={r.refreshing}>
      <Stack.Screen options={{ title: 'Expiry' }} />
      <Choice options={OPTIONS} value={months} onChange={setMonths} />
      <ErrorText message={r.error} />
      {r.loading && !r.data ? <Loading /> : null}
      {r.data && rows.length === 0 ? (
        <EmptyState
          icon="checkmark-circle-outline"
          title={months === '0' ? 'No expired stock' : 'Nothing expires in this time'}
        />
      ) : null}
      {rows.length > 0 ? (
        <Card>
          <KeyValue
            label={`${rows.length} ${rows.length === 1 ? 'batch' : 'batches'} at cost`}
            value={formatINR(total)}
            bold
          />
        </Card>
      ) : null}
      {rows.slice(0, page.shown).map((x) => (
        <Card key={x.batchId}>
          <Text style={{ fontWeight: '800', color: colors.text }}>{x.name}</Text>
          <Text style={{ color: colors.textMuted }}>
            Batch {x.batchNumber} · expiry {x.expiry} · {qty(x.quantityBase)} units ·{' '}
            {formatINR(x.value)}
          </Text>
          {x.supplier ? (
            <Text style={{ color: colors.textMuted }}>Supplier: {x.supplier}</Text>
          ) : null}
          {x.returnBy ? (
            <View style={{ marginTop: 6, alignItems: 'flex-start' }}>
              <Badge
                text={
                  x.returnOpen
                    ? `Return to supplier before ${x.returnBy}`
                    : `Return window closed on ${x.returnBy}`
                }
                tone={x.returnOpen ? 'warn' : 'bad'}
              />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {x.purchaseId && (months === '0' || x.returnOpen) ? (
              <ButtonSlot>
                <Button
                  title="Return to supplier"
                  variant="secondary"
                  onPress={() => router.push(`/purchase/return?purchaseId=${x.purchaseId}` as Href)}
                />
              </ButtonSlot>
            ) : null}
            {months === '0' && can('stock.adjust') ? (
              <ButtonSlot>
                <Button
                  title="Write off"
                  variant="danger"
                  onPress={() =>
                    router.push({
                      pathname: '/stock-adjust',
                      params: {
                        productId: x.productId,
                        mode: 'REMOVE',
                        reason: 'EXPIRY',
                        batchId: x.batchId,
                        qty: new Decimal(x.quantityBase).toFixed(),
                      },
                    })
                  }
                />
              </ButtonSlot>
            ) : null}
          </View>
        </Card>
      ))}
      <ShowMore total={rows.length} shown={page.shown} onPress={page.more} />
    </Screen>
  );
}
