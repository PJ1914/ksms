import { useState } from 'react';
import { Text, View } from 'react-native';
import { deleteData, getData, patchData, postData, putData } from '@/api/client';
import type { ProductDetail } from '@/api/types';
import { Badge, Button, Card, Choice, ErrorText, Field, SectionTitle } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { trimZeros } from '@/utils/format';
import {
  isValidFactor,
  isValidPrice,
  packPrice,
  packPriceWarning,
  withPackPrice,
} from '@/utils/pack-price';
import { formatINR } from '@/utils/currency';

interface Unit {
  id: string;
  code: string;
  name: string;
  dimension: 'WEIGHT' | 'VOLUME' | 'COUNT';
  isPackaging: boolean;
}

/**
 * Pack sizes of a product (box, bag, crate): how many of the base unit one pack holds, and whether the pack is
 * bought, sold or both. Stock stays exact: everything is kept in the base unit and the pack is only a shortcut.
 */
export function PackSizes({
  product,
  onChanged,
  unitCost,
}: {
  product: ProductDetail;
  onChanged: () => void;
  /** Buying cost of one base unit; only passed for roles that may see cost. */
  unitCost?: string | null;
}) {
  const units = useLoad(() => getData<Unit[]>('/units'), []);
  const [unitId, setUnitId] = useState('');
  const [factor, setFactor] = useState('');
  const [bought, setBought] = useState(true);
  const [sold, setSold] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editFactor, setEditFactor] = useState('');
  const [pricing, setPricing] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [barcode, setBarcode] = useState('');

  const have = new Set(product.conversions.map((c) => c.unitId));
  const choices = (units.data ?? []).filter(
    (u) => u.isPackaging && u.dimension === product.type && !have.has(u.id),
  );
  const packs = product.conversions.filter((c) => !c.isBase);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      setEditing(null);
      onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  const okFactor = isValidFactor(factor);
  const okBarcode = barcode.trim() === '' || /^[A-Za-z0-9._-]{3,64}$/.test(barcode.trim());

  /** Sets the pack's price (the price list is replaced as a whole) and, if typed, adds its barcode. */
  async function savePrice(unitId: string) {
    await putData(`/products/${product.id}/prices`, {
      prices: withPackPrice(product.prices, unitId, price.trim()),
    });
    if (barcode.trim()) {
      await postData(`/products/${product.id}/barcodes`, { barcode: barcode.trim(), unitId });
    }
    setPricing(null);
    setPrice('');
    setBarcode('');
  }

  return (
    <>
      <SectionTitle>Pack sizes</SectionTitle>
      <Card>
        <ErrorText message={error} />
        {packs.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>
            No pack sizes yet. Add a box, bag or crate below.
          </Text>
        ) : null}
        {packs.map((c) => (
          <View
            key={c.unitId}
            style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontWeight: '800', color: colors.text }}>
                1 {c.unitCode} = {trimZeros(c.factorToBase)} {product.baseUnit.code}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {c.isPurchaseUnit ? <Badge text="bought" tone="good" /> : null}
                {c.isSaleUnit ? <Badge text="sold" tone="good" /> : null}
              </View>
            </View>
            {c.isSaleUnit ? (
              <Text style={{ color: colors.textMuted, marginTop: 4 }}>
                {packPrice(product.prices, c.unitId)
                  ? `Sells at ${formatINR(packPrice(product.prices, c.unitId) as string)} a ${c.unitCode}`
                  : `No price for a ${c.unitCode} yet`}
              </Text>
            ) : null}
            {pricing === c.unitId ? (
              <View style={{ marginTop: 8 }}>
                <Field
                  label={`Selling price of one ${c.unitCode}`}
                  value={price}
                  onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                />
                {packPriceWarning(price, c.factorToBase, unitCost) ? (
                  <Text style={{ color: colors.warning, marginBottom: 8 }}>
                    {packPriceWarning(price, c.factorToBase, unitCost)}
                  </Text>
                ) : null}
                <Field
                  label="Barcode on this pack (optional)"
                  value={barcode}
                  onChangeText={setBarcode}
                  autoCapitalize="none"
                />
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    title="Save price"
                    busy={busy}
                    disabled={!isValidPrice(price.trim()) || !okBarcode}
                    onPress={() => run(() => savePrice(c.unitId))}
                  />
                  <Button title="Cancel" variant="secondary" onPress={() => setPricing(null)} />
                </View>
              </View>
            ) : null}
            {editing === c.unitId ? (
              <View style={{ marginTop: 8 }}>
                <Field
                  label={`${product.baseUnit.code} in one ${c.unitCode}`}
                  value={editFactor}
                  onChangeText={(t) => setEditFactor(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                />
                <Button
                  title="Save"
                  busy={busy}
                  disabled={!isValidFactor(editFactor)}
                  onPress={() =>
                    run(() =>
                      patchData(`/products/${product.id}/conversions/${c.unitId}`, {
                        factorToBase: editFactor,
                      }),
                    )
                  }
                />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                {c.isSaleUnit && pricing !== c.unitId ? (
                  <Button
                    title={packPrice(product.prices, c.unitId) ? 'Change price' : 'Set price'}
                    variant="secondary"
                    onPress={() => {
                      setPricing(c.unitId);
                      setPrice(packPrice(product.prices, c.unitId) ?? '');
                      setBarcode('');
                      setError(null);
                    }}
                  />
                ) : null}
                <Button
                  title="Change size"
                  variant="secondary"
                  onPress={() => {
                    setEditing(c.unitId);
                    setEditFactor(trimZeros(c.factorToBase));
                  }}
                />
                <Button
                  title={c.isPurchaseUnit ? 'Stop buying in it' : 'Buy in it'}
                  variant="secondary"
                  busy={busy}
                  onPress={() =>
                    run(() =>
                      patchData(`/products/${product.id}/conversions/${c.unitId}`, {
                        isPurchaseUnit: !c.isPurchaseUnit,
                      }),
                    )
                  }
                />
                <Button
                  title={c.isSaleUnit ? 'Stop selling in it' : 'Sell in it'}
                  variant="secondary"
                  busy={busy}
                  onPress={() =>
                    run(() =>
                      patchData(`/products/${product.id}/conversions/${c.unitId}`, {
                        isSaleUnit: !c.isSaleUnit,
                      }),
                    )
                  }
                />
                <Button
                  title="Remove"
                  variant="danger"
                  busy={busy}
                  onPress={() =>
                    run(() => deleteData(`/products/${product.id}/conversions/${c.unitId}`))
                  }
                />
              </View>
            )}
          </View>
        ))}
      </Card>
      {choices.length > 0 ? (
        <Card>
          <Choice
            label="Add a pack size"
            options={choices.map((u) => ({ key: u.id, label: u.name }))}
            value={unitId}
            onChange={setUnitId}
          />
          {unitId ? (
            <>
              <Field
                label={`How many ${product.baseUnit.code} in one pack?`}
                value={factor}
                onChangeText={(t) => setFactor(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                hint="For example 25 for a 25 kg bag"
              />
              <Choice
                options={[
                  { key: 'yes', label: 'Bought in it' },
                  { key: 'no', label: 'Not bought' },
                ]}
                value={bought ? 'yes' : 'no'}
                onChange={(v) => setBought(v === 'yes')}
              />
              <Choice
                options={[
                  { key: 'yes', label: 'Sold in it' },
                  { key: 'no', label: 'Not sold' },
                ]}
                value={sold ? 'yes' : 'no'}
                onChange={(v) => setSold(v === 'yes')}
              />
              <Button
                title="Add pack size"
                icon="add"
                busy={busy}
                disabled={!okFactor}
                onPress={() =>
                  run(async () => {
                    await postData(`/products/${product.id}/conversions`, {
                      unitId,
                      factorToBase: factor,
                      isPurchaseUnit: bought,
                      isSaleUnit: sold,
                    });
                    setUnitId('');
                    setFactor('');
                  })
                }
              />
            </>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
