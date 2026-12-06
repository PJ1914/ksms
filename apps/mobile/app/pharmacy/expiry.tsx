import { router, useLocalSearchParams } from 'expo-router';
import Decimal from 'decimal.js';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { useLoad } from '@/hooks/useLoad';
import {
  Chip,
  KV,
  monthYear,
  PButton,
  PCard,
  PEmpty,
  PError,
  PLoading,
  PScreen,
} from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import type { ExpiryRow } from '@/pharmacy/types';
import { formatINR } from '@/utils/currency';
import { ShowMore, useShown } from '@/pharmacy/ShowMore';

const OPTIONS = [
  { months: 0, label: 'Expired' },
  { months: 1, label: '1 month' },
  { months: 2, label: '2 months' },
  { months: 3, label: '3 months' },
  { months: 6, label: '6 months' },
];

/** Expired stock to return, and stock that expires soon, valued at cost, with the supplier to return it to. */
export default function ExpiryScreen() {
  const { can } = useAuth();
  const params = useLocalSearchParams<{ months?: string }>();
  const [months, setMonths] = useState(Number(params.months ?? 1));
  const r = useLoad(
    () =>
      getData<{ totalValue: string; rows: ExpiryRow[] }>(
        `/pharmacy/reports/expiry?months=${months}`,
      ),
    [months],
  );
  const rows = r.data?.rows ?? [];
  const page = useShown(months);
  return (
    <PScreen
      title="Expiry"
      subtitle={
        months === 0
          ? 'Not for sale. Return to the supplier'
          : `Expiring within ${months} month${months > 1 ? 's' : ''}`
      }
      onRefresh={() => void r.reload(true)}
      refreshing={r.refreshing}
    >
      <View style={s.chips}>
        {OPTIONS.map((o) => (
          <Chip
            key={o.months}
            label={o.label}
            selected={months === o.months}
            onPress={() => setMonths(o.months)}
          />
        ))}
      </View>
      <PError message={r.error} />
      {r.loading && !r.data ? (
        <PLoading />
      ) : rows.length === 0 ? (
        <PEmpty
          icon="checkmark-circle-outline"
          title={months === 0 ? 'No expired stock' : 'Nothing expires in this time'}
          note="Good: nothing to return."
        />
      ) : (
        <>
          <PCard tone={months === 0 ? 'bad' : 'warn'}>
            <KV
              label={`${rows.length} batch${rows.length > 1 ? 'es' : ''} at cost`}
              value={formatINR(r.data!.totalValue)}
              bold
            />
          </PCard>
          {rows.slice(0, page.shown).map((x) => (
            <PCard key={x.batchId}>
              <View style={s.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={2}>
                    {x.name}
                  </Text>
                  <Text style={s.sub}>
                    Batch {x.batchNumber} · {months === 0 ? 'expired' : 'expires'}{' '}
                    {monthYear(x.expiry)}
                  </Text>
                  {x.supplier ? <Text style={s.sub}>Supplier: {x.supplier}</Text> : null}
                  {months === 0 ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      {x.purchaseId ? (
                        <PButton
                          title="Return to supplier"
                          icon="return-down-back"
                          small
                          variant="soft"
                          onPress={() =>
                            router.push({
                              pathname: '/purchase/return',
                              params: { purchaseId: x.purchaseId! },
                            })
                          }
                        />
                      ) : null}
                      {can('stock.adjust') ? (
                        <PButton
                          title="Write off"
                          icon="trash-outline"
                          small
                          variant="ghost"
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
                      ) : null}
                    </View>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.value}>{formatINR(x.value)}</Text>
                  <Text style={s.sub}>{new Decimal(x.quantityBase).toFixed()} units</Text>
                </View>
              </View>
            </PCard>
          ))}
          <ShowMore total={rows.length} shown={page.shown} onPress={page.more} />
        </>
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  value: { fontSize: 17, fontWeight: '800', color: pc.ink },
});
