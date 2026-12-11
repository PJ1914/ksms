import Decimal from 'decimal.js';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { quantityString } from '@ksms/validation';
import { getData } from '@/api/client';
import type { ProductDetail } from '@/api/types';
import { Button, Card, Choice, ErrorText, Field, IconTile, Loading } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors, radius } from '@/theme/colors';
import { formatINR, isPositive } from '@/utils/currency';
import { trimZeros } from '@/utils/format';
import { stockText } from './stock-text';
import type { BatchRow } from './types';

const QUICK = ['1', '2', '3', '5', '10'] as const;

export interface MedicineLine {
  productId: string;
  name: string;
  unitId: string;
  unitCode: string;
  quantity: string;
  batchId?: string;
  batchLabel?: string;
}

const monthYear = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** The largest unit a medicine is sold in (a strip before a loose tablet). */
export function biggestSaleUnit(p: ProductDetail) {
  return [...p.conversions.filter((c) => c.isSaleUnit)].sort((a, b) =>
    new Decimal(b.factorToBase).comparedTo(a.factorToBase),
  )[0];
}

/**
 * Add a medicine to the bill: sell as a strip or loose, how many, and from which batch (the one that expires first
 * unless the customer wants another). The bill prices it from that batch's MRP.
 * `fallback` is shown for a product that is not a medicine (it has no drug details).
 */
export function MedicinePicker({
  productId,
  onAdd,
  onCancel,
  fallback,
  area = 'pharmacy',
}: {
  /** Which shop's details to read: a pharmacy's drug details or an agri shop's product details. */
  area?: 'pharmacy' | 'agri';
  productId: string;
  onAdd: (line: MedicineLine, label: string) => void;
  onCancel: () => void;
  fallback: React.ReactNode;
}) {
  const { data, loading, error } = useLoad(async () => {
    const [p, drug] = await Promise.all([
      getData<ProductDetail>(`/products/${productId}`),
      (area === 'agri'
        ? getData<{
            composition: string | null;
            packSize: string | null;
            kind: string;
          } | null>(`/agri/products/${productId}/details`).then((d) =>
            d
              ? { genericName: d.composition ?? d.kind, strength: d.packSize, schedule: 'NONE' }
              : null,
          )
        : getData<{ genericName: string; strength: string | null; schedule: string } | null>(
            `/pharmacy/products/${productId}/drug`,
          )
      ).catch(() => null),
    ]);
    // a tool or other item with no batch has details but nothing to pick from
    const batches = drug
      ? (await getData<BatchRow[]>(`/pharmacy/products/${productId}/batches`)).filter(
          (b) => !b.expired && new Decimal(b.quantityBase).gt(0),
        )
      : [];
    return { p, drug, batches };
  }, [productId]);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [batchId, setBatchId] = useState<string | null>(null);

  if (loading) return <Loading />;
  if (!data) return <ErrorText message={error ?? 'Could not load this medicine.'} />;
  const { p, drug, batches } = data;
  if (!drug) return <>{fallback}</>;

  const saleUnits = p.conversions.filter((c) => c.isSaleUnit);
  const chosen = unitId ?? biggestSaleUnit(p)?.unitId ?? null;
  const unit = saleUnits.find((c) => c.unitId === chosen);
  const qtyOk = quantityString.safeParse(quantity.trim()).success && isPositive(quantity);
  const units = p.conversions.map((c) => ({ code: c.unitCode, factorToBase: c.factorToBase }));
  const onHand = batches.reduce((a, b) => a.plus(b.quantityBase), new Decimal(0));
  // MRP of one chosen unit, from a batch's printed MRP (shown only; the server prices the bill)
  const mrpOf = (b: BatchRow | undefined) =>
    b?.mrp && unit
      ? new Decimal(b.mrp)
          .div(b.mrpFactor ?? '1')
          .mul(unit.factorToBase)
          .toDecimalPlaces(2, Decimal.ROUND_DOWN)
          .toFixed(2)
      : null;
  const batch = batches.find((b) => b.id === batchId);
  const shownMrp = mrpOf(batch ?? batches[0]);

  const addNow = () =>
    unit &&
    onAdd(
      {
        productId: p.id,
        name: p.name,
        unitId: unit.unitId,
        unitCode: unit.unitCode,
        quantity: quantity.trim(),
        ...(batch
          ? {
              batchId: batch.id,
              batchLabel: `Batch ${batch.batchNumber}${batch.expiry ? ` · exp ${monthYear(batch.expiry)}` : ''}`,
            }
          : {}),
      },
      `${p.name}, ${trimZeros(quantity.trim())} ${unit.unitCode}`,
    );

  return (
    <Card>
      <View style={styles.head}>
        <IconTile
          icon={area === 'agri' ? 'leaf-outline' : 'medkit-outline'}
          tint="blue"
          size={52}
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{p.name}</Text>
          <Text style={styles.sub}>
            {[drug.genericName, drug.strength].filter(Boolean).join(' · ')}
          </Text>
          <Text style={[styles.sub, onHand.lte(0) && { color: colors.danger }]}>
            In stock: {stockText(onHand.toFixed(), p.baseUnit.code, units)}
          </Text>
        </View>
      </View>

      {saleUnits.length > 1 ? (
        <Choice
          label="Sell as"
          options={saleUnits.map((c) => ({
            key: c.unitId,
            label: c.isBase
              ? `Loose ${c.unitCode}`
              : `${c.unitCode} of ${trimZeros(c.factorToBase)}`,
          }))}
          value={chosen!}
          onChange={setUnitId}
        />
      ) : null}
      <View style={styles.chips}>
        {QUICK.map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            accessibilityState={{ selected: quantity.trim() === q }}
            onPress={() => setQuantity(q)}
            style={[styles.chip, quantity.trim() === q && styles.chipOn]}
          >
            <Text style={[styles.chipText, quantity.trim() === q && styles.chipTextOn]}>
              {q} {unit?.unitCode ?? ''}
            </Text>
          </Pressable>
        ))}
      </View>
      <Field
        label={`Or type how many${unit ? ` (${unit.unitCode})` : ''}`}
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="number-pad"
        selectTextOnFocus
        onSubmitEditing={() => qtyOk && addNow()}
      />
      {shownMrp && qtyOk ? (
        <Text style={styles.price}>
          MRP {formatINR(shownMrp)} / {unit?.unitCode}
          {'  '}
          <Text style={styles.sub}>(less the usual discount on the bill)</Text>
        </Text>
      ) : null}

      <Text style={styles.label}>Batch</Text>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected: batchId === null }}
        onPress={() => setBatchId(null)}
        style={[styles.batch, batchId === null && styles.batchOn]}
      >
        <Text style={styles.batchName}>Earliest expiry first (recommended)</Text>
        <Text style={styles.sub}>
          {batches[0]
            ? `Next: ${batches[0].batchNumber}, exp ${monthYear(batches[0].expiry)}`
            : 'No stock in any batch'}
        </Text>
      </Pressable>
      {batches.length > 1
        ? batches.map((b) => (
            <Pressable
              key={b.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: batchId === b.id }}
              onPress={() => setBatchId(b.id)}
              style={[styles.batch, batchId === b.id && styles.batchOn]}
            >
              <View style={styles.batchRow}>
                <Text style={styles.batchName}>{b.batchNumber}</Text>
                <Text style={styles.batchName}>
                  {mrpOf(b) ? `MRP ${formatINR(mrpOf(b)!)}` : 'No MRP'}
                </Text>
              </View>
              <Text style={styles.sub}>
                Exp {monthYear(b.expiry)} · {stockText(b.quantityBase, p.baseUnit.code, units)}
              </Text>
            </Pressable>
          ))
        : null}

      <ErrorText message={qtyOk ? null : 'Enter how many, like 1 or 2.'} />
      <Button title="Add to bill" icon="add" disabled={!unit || !qtyOk} onPress={addNow} />
      <Button
        title={area === 'agri' ? 'Back to products' : 'Back to medicines'}
        variant="secondary"
        onPress={onCancel}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  name: { fontSize: 18, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  label: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 4, marginBottom: 8 },
  price: { fontSize: 17, fontWeight: '800', color: colors.primary, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipText: { fontSize: 15, fontWeight: '700', color: colors.text },
  chipTextOn: { color: colors.primary },
  batch: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 8,
  },
  batchOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  batchRow: { flexDirection: 'row', justifyContent: 'space-between' },
  batchName: { fontSize: 15, fontWeight: '700', color: colors.text },
});
