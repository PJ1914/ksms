import { router, Stack, useLocalSearchParams } from 'expo-router';
import { getData } from '@/api/client';
import type { SaleDetail } from '@/api/types';
import { Button, Card, ErrorText, KeyValue, Loading, Screen, SectionTitle } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { formatINR } from '@/utils/currency';
import { formatDateTime, trimZeros } from '@/utils/format';

interface Detail {
  id: string;
  returnNumber: string;
  saleId?: string;
  saleNumber?: string;
  purchaseId?: string;
  purchaseNumber?: string | null;
  supplier?: { name: string } | null;
  reason: string;
  refundTo?: string;
  total: string;
  createdAt: string;
  items: {
    id: string;
    productId: string;
    productName?: string | null;
    quantity: string;
    disposition?: string;
    lineTotal: string;
  }[];
}
const DISP: Record<string, string> = {
  SALEABLE: 'Back on the shelf',
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
  QUARANTINED: 'Set aside',
};

/** One return in full: what came back, why, how it was settled. */
export default function ReturnDetailScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: 'sale' | 'purchase'; id: string }>();
  const r = useLoad(() => getData<Detail>(`/${kind}-returns/${id}`), [kind, id]);
  // a customer return only carries product ids; the names come from the bill it belongs to
  const sale = useLoad(
    () => (r.data?.saleId ? getData<SaleDetail>(`/sales/${r.data.saleId}`) : Promise.resolve(null)),
    [r.data?.saleId],
  );
  const names = new Map((sale.data?.items ?? []).map((i) => [i.productId ?? '', i.name]));
  const d = r.data;
  return (
    <Screen>
      <Stack.Screen options={{ title: d?.returnNumber ?? 'Return' }} />
      {!d ? (
        r.loading ? (
          <Loading />
        ) : (
          <ErrorText message={r.error} />
        )
      ) : (
        <>
          <Card tint="green">
            <KeyValue label="Value of the return" value={formatINR(d.total)} bold />
            <KeyValue label="Date" value={formatDateTime(d.createdAt)} />
            {d.saleNumber ? <KeyValue label="Bill" value={d.saleNumber} /> : null}
            {d.purchaseNumber ? <KeyValue label="Purchase" value={d.purchaseNumber} /> : null}
            {d.supplier ? <KeyValue label="Supplier" value={d.supplier.name} /> : null}
            {d.refundTo ? (
              <KeyValue
                label="Settled by"
                value={d.refundTo === 'CUSTOMER_ACCOUNT' ? 'Taken off khata' : d.refundTo}
              />
            ) : null}
            <KeyValue label="Reason" value={d.reason} />
          </Card>
          <SectionTitle>Goods</SectionTitle>
          {d.items.map((i) => (
            <Card key={i.id}>
              <KeyValue
                label={i.productName ?? names.get(i.productId) ?? 'Item'}
                value={formatINR(i.lineTotal)}
                bold
              />
              <KeyValue label="Quantity" value={trimZeros(i.quantity)} tone="muted" />
              {i.disposition ? (
                <KeyValue
                  label="Condition"
                  value={DISP[i.disposition] ?? i.disposition}
                  tone="muted"
                />
              ) : null}
            </Card>
          ))}
          {d.saleId ? (
            <Button
              title="Open the bill"
              variant="secondary"
              onPress={() => router.push({ pathname: '/sale/[id]', params: { id: d.saleId! } })}
            />
          ) : d.purchaseId ? (
            <Button
              title="Open the purchase"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/purchase/[id]', params: { id: d.purchaseId! } })
              }
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
