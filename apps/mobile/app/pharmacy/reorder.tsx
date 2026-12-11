import Decimal from 'decimal.js';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { getPage, query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { useLoad } from '@/hooks/useLoad';
import { PButton, PCard, PEmpty, PError, PField, PLoading, PScreen } from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import { friendlyError } from '@/utils/errors';

interface Bal {
  productId: string;
  name: string;
  baseUnitCode: string;
  quantityOnHand: string;
  minStockLevel: string;
}

/** What to order: every medicine at or below its alert level, with a suggested quantity you can change. */
export default function ReorderScreen() {
  const { isAgri } = useAuth();
  const noun = isAgri ? 'product' : 'medicine';
  const list = useLoad(async () => {
    const r = await getPage<Bal>(
      `/inventory/balances${query({ levels: 'low,out', sort: 'name', order: 'asc', pageSize: 100 })}`,
    );
    return r.data;
  }, []);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  // enough to bring stock back to twice its alert level
  const suggested = (b: Bal) => {
    const need = new Decimal(b.minStockLevel).times(2).minus(b.quantityOnHand);
    return Decimal.max(need, 1).toDecimalPlaces(0, Decimal.ROUND_UP).toFixed();
  };
  const wanted = (b: Bal) => qty[b.productId] ?? suggested(b);

  const share = async () => {
    setError(null);
    try {
      const lines = (list.data ?? [])
        .filter((b) => /^\d+(\.\d+)?$/.test(wanted(b)) && new Decimal(wanted(b)).gt(0))
        .map((b) => `${b.name} - ${wanted(b)} ${b.baseUnitCode}`);
      await Share.share({ message: `Order list\n\n${lines.join('\n')}` });
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <PScreen
      title="Order list"
      subtitle={`${isAgri ? 'Products' : 'Medicines'} running low`}
      max={760}
      onRefresh={() => void list.reload(true)}
      refreshing={list.refreshing}
      footer={
        <PButton
          title="Share order list"
          icon="share-social"
          disabled={(list.data ?? []).length === 0}
          onPress={share}
        />
      }
    >
      <PError message={error ?? list.error} />
      {list.loading && !list.data ? (
        <PLoading />
      ) : (list.data ?? []).length === 0 ? (
        <PEmpty
          title="Nothing is running low"
          note={`Set an alert level on a ${noun} and it shows up here when stock falls to it.`}
        />
      ) : (
        <>
          <Text style={s.sub}>
            Suggested quantities bring each {noun} back to twice its alert level. Change any of
            them, then share the list with your supplier.
          </Text>
          {(list.data ?? []).map((b) => (
            <PCard key={b.productId}>
              <Text style={s.name}>{b.name}</Text>
              <Text style={s.sub}>
                In stock {new Decimal(b.quantityOnHand).toDecimalPlaces(0).toFixed()} · alert at{' '}
                {new Decimal(b.minStockLevel).toDecimalPlaces(0).toFixed()} {b.baseUnitCode}
              </Text>
              <View style={{ marginTop: 6 }}>
                <PField
                  label={`Order (${b.baseUnitCode})`}
                  value={wanted(b)}
                  onChangeText={(t) =>
                    setQty((x) => ({ ...x, [b.productId]: t.replace(/[^0-9.]/g, '') }))
                  }
                  keyboardType="decimal-pad"
                />
              </View>
            </PCard>
          ))}
        </>
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  name: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2, marginBottom: 4 },
});
