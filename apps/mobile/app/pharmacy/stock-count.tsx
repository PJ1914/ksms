import Decimal from 'decimal.js';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData, newKey, postData } from '@/api/client';
import type { ProductDetail } from '@/api/types';
import { useLoad } from '@/hooks/useLoad';
import {
  monthYear,
  PButton,
  PCard,
  PError,
  PField,
  PLoading,
  PScreen,
  SectionHead,
} from '@/pharmacy/kit';
import { stockText } from '@/pharmacy/stock-text';
import { pc } from '@/pharmacy/theme';
import type { BatchRow } from '@/pharmacy/types';
import { friendlyError } from '@/utils/errors';

/**
 * Count the shelf for one medicine, batch by batch. Whatever differs from the book is written as a
 * "count correction" (a normal stock movement, so history stays complete).
 */
export default function StockCountScreen() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const data = useLoad(async () => {
    const [product, batches] = await Promise.all([
      getData<ProductDetail>(`/products/${productId}`),
      getData<BatchRow[]>(`/pharmacy/products/${productId}/batches`),
    ]);
    return { product, batches: batches.filter((b) => new Decimal(b.quantityBase).gt(0)) };
  }, [productId]);

  // counted strips and loose tablets per batch id ('' = not counted)
  const [packs, setPacks] = useState<Record<string, string>>({});
  const [loose, setLoose] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // one key per batch, so a retry after a bad signal never applies a correction twice
  const keys = useRef<Record<string, string>>({});

  if (data.loading && !data.data) return <PLoading />;
  const product = data.data?.product;
  const batches = data.data?.batches ?? [];
  if (!product) return <PError message={data.error ?? 'Could not load this medicine'} />;

  const pack = product.conversions
    .filter((c) => !c.isBase && new Decimal(c.factorToBase).gt(1))
    .sort((a, b) => new Decimal(b.factorToBase).comparedTo(a.factorToBase))[0];
  const f = new Decimal(pack?.factorToBase ?? 1);
  const units = product.conversions.map((c) => ({
    code: c.unitCode,
    factorToBase: c.factorToBase,
  }));
  const base = product.baseUnit.code;

  const num = (v: string | undefined) =>
    v && /^\d{1,9}(\.\d{1,3})?$/.test(v) ? new Decimal(v) : null;
  /** Counted quantity of a batch in base units, or null while nothing is typed for it. */
  const counted = (b: BatchRow) => {
    const p = packs[b.id];
    const l = loose[b.id];
    if ((p === undefined || p === '') && (l === undefined || l === '')) return null;
    const pn = p ? num(p) : new Decimal(0);
    const ln = l ? num(l) : new Decimal(0);
    if (!pn || !ln) return undefined; // typed but not a number
    return pn.times(f).plus(ln);
  };
  const changes = batches
    .map((b) => {
      const c = counted(b);
      return c && !c.eq(b.quantityBase) ? { b, diff: c.minus(b.quantityBase) } : null;
    })
    .filter((x): x is { b: BatchRow; diff: Decimal } => x !== null);
  const bad = batches.some((b) => counted(b) === undefined);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const { b, diff } of [...changes]) {
        keys.current[b.id] ??= newKey();
        await postData(
          '/inventory/adjustments',
          {
            productId,
            unitId: product.baseUnit.id,
            quantity: diff.toFixed(),
            reason: 'COUNT_CORRECTION',
            batchId: b.id,
            notes: `Stock count, batch ${b.batchNumber}`,
          },
          keys.current[b.id],
        );
        // done: do not send it again if a later batch fails and the user retries
        setPacks((x) => ({ ...x, [b.id]: '' }));
        setLoose((x) => ({ ...x, [b.id]: '' }));
      }
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      void data.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <PScreen
      title="Count stock"
      subtitle={product.name}
      max={760}
      footer={
        <PButton
          title={
            changes.length
              ? `Save ${changes.length} correction${changes.length === 1 ? '' : 's'}`
              : 'Nothing to change'
          }
          icon="checkmark"
          disabled={changes.length === 0 || bad}
          busy={busy}
          onPress={save}
        />
      }
    >
      <PError message={error} />
      {batches.length === 0 ? (
        <PCard>
          <Text style={s.sub}>No batches with stock. Receive stock first.</Text>
        </PCard>
      ) : (
        <>
          <Text style={s.sub}>
            Count what is on the shelf for each batch and type it in. Leave a batch empty if you did
            not count it.
          </Text>
          <SectionHead title="Batches" />
          {batches.map((b) => {
            const c = counted(b);
            const diff = c ? c.minus(b.quantityBase) : null;
            return (
              <PCard key={b.id}>
                <Text style={s.bn}>
                  {b.batchNumber}
                  {b.expiry ? ` · exp ${monthYear(b.expiry)}` : ''}
                </Text>
                <Text style={s.sub}>Book: {stockText(b.quantityBase, base, units)}</Text>
                <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
                  {pack ? (
                    <PField
                      style={{ flex: 1 }}
                      label={`Counted ${pack.unitCode}`}
                      value={packs[b.id] ?? ''}
                      onChangeText={(t) =>
                        setPacks((x) => ({ ...x, [b.id]: t.replace(/[^0-9.]/g, '') }))
                      }
                      keyboardType="decimal-pad"
                    />
                  ) : null}
                  <PField
                    style={{ flex: 1 }}
                    label={pack ? `Loose ${base}` : `Counted ${base}`}
                    value={loose[b.id] ?? ''}
                    onChangeText={(t) =>
                      setLoose((x) => ({ ...x, [b.id]: t.replace(/[^0-9.]/g, '') }))
                    }
                    keyboardType="decimal-pad"
                  />
                </View>
                {c === undefined ? (
                  <Text style={{ color: pc.coral, fontSize: 13 }}>Enter a number</Text>
                ) : diff && !diff.isZero() ? (
                  <Text
                    style={{
                      color: diff.gt(0) ? pc.teal : pc.coral,
                      fontWeight: '800',
                      fontSize: 14,
                    }}
                  >
                    {diff.gt(0) ? 'Add ' : 'Remove '}
                    {stockText(diff.abs().toFixed(3), base, units)}
                  </Text>
                ) : diff ? (
                  <Text style={{ color: pc.teal, fontSize: 13 }}>Matches the book</Text>
                ) : null}
              </PCard>
            );
          })}
        </>
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  bn: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2, marginBottom: 4 },
});
