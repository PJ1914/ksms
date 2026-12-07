import { router, useLocalSearchParams } from 'expo-router';
import Decimal from 'decimal.js';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { deleteData, getData, patchData, postData, putData, newKey } from '@/api/client';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import type { ProductDetail } from '@/api/types';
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
  PField,
  PLoading,
  PScreen,
  ScheduleChip,
  SectionHead,
  Sheet,
  useWide,
} from '@/pharmacy/kit';
import { stockText } from '@/pharmacy/stock-text';
import { pc } from '@/pharmacy/theme';
import type { BatchRow } from '@/pharmacy/types';
import { formatINR } from '@/utils/currency';
import { formatDateTime, words } from '@/utils/format';
import { friendlyError } from '@/utils/errors';
import { showAlert } from '@/utils/alert';

interface Drug {
  genericName: string;
  strength: string | null;
  dosageForm: string | null;
  manufacturer: string | null;
  schedule: string;
  packSize: string | null;
  storage: string;
  defaultDiscountPercent: string | null;
}
const SCHEDULES = ['NONE', 'G', 'H', 'H1', 'C', 'X'];
const GST_RATES = ['0', '5', '12', '18'];
interface StockInfo {
  quantityOnHand: string;
  recentMovements?: {
    id: string;
    type: string;
    quantity: string;
    balanceAfter: string;
    occurredAt: string;
    reason: string | null;
  }[];
}

/** One medicine: its details, every batch with expiry and MRP, and what it sells for. */
export default function MedicineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const w = useWide();
  const [editing, setEditing] = useState(false);
  const [fixing, setFixing] = useState<BatchRow | null>(null);

  const product = useLoad(() => getData<ProductDetail>(`/products/${id}`), [id]);
  const drug = useLoad(() => getData<Drug | null>(`/pharmacy/products/${id}/drug`), [id]);
  const batches = useLoad(() => getData<BatchRow[]>(`/pharmacy/products/${id}/batches`), [id]);
  const stock = useLoad(
    () => getData<StockInfo>(`/inventory/balances/${id}`).catch(() => null),
    [id],
  );

  const p = product.data;
  const d = drug.data;
  const units = (p?.conversions ?? []).map((c) => ({
    code: c.unitCode,
    factorToBase: c.factorToBase,
  }));
  const live = (batches.data ?? []).filter((b) => new Decimal(b.quantityBase).gt(0));

  return (
    <PScreen
      title={p?.name ?? 'Medicine'}
      subtitle={d ? [d.genericName, d.strength].filter(Boolean).join(' · ') : undefined}
      onRefresh={() => {
        void product.reload(true);
        void drug.reload();
        void batches.reload();
      }}
      refreshing={product.refreshing}
      right={
        can('pharmacy.manage') ? (
          <PButton
            title="Edit"
            small
            variant="soft"
            icon="create-outline"
            onPress={() => setEditing(true)}
          />
        ) : undefined
      }
    >
      <PError message={product.error ?? batches.error} />
      {product.loading && !p ? <PLoading /> : null}
      {p ? (
        <View
          style={w.wide ? { flexDirection: 'row', gap: 20, alignItems: 'flex-start' } : undefined}
        >
          <View style={{ flex: 2 }}>
            <PCard>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {d ? (
                  <ScheduleChip schedule={d.schedule} />
                ) : (
                  <Chip
                    label="Not set up as a medicine"
                    tone={{ bg: pc.amberSoft, fg: pc.amber }}
                  />
                )}
                {d?.dosageForm ? (
                  <Chip label={d.dosageForm} tone={{ bg: pc.bg, fg: pc.inkSoft }} />
                ) : null}
                {d?.storage === 'COLD' ? (
                  <Chip label="Keep cold" tone={{ bg: pc.blueSoft, fg: pc.blue }} />
                ) : null}
              </View>
              <KV
                label="In stock"
                value={
                  stock.data ? stockText(stock.data.quantityOnHand, p.baseUnit.code, units) : '-'
                }
                bold
              />
              {d?.manufacturer ? <KV label="Manufacturer" value={d.manufacturer} /> : null}
              {d?.packSize ? <KV label="Pack" value={d.packSize} /> : null}
              {d?.defaultDiscountPercent ? (
                <KV
                  label="Usual discount"
                  value={`${new Decimal(d.defaultDiscountPercent).toFixed()}% on MRP`}
                />
              ) : null}
              <KV
                label="GST"
                value={
                  p.gstRatePercent
                    ? `${new Decimal(p.gstRatePercent).toFixed()}% · HSN ${p.hsnCode ?? '-'}`
                    : 'None'
                }
              />
            </PCard>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {can('purchase.create') ? (
                <View style={{ flex: 1 }}>
                  <PButton
                    title="Receive stock"
                    icon="download"
                    onPress={() =>
                      router.push({
                        pathname: '/pharmacy/receive' as never,
                        params: { productId: id },
                      } as never)
                    }
                  />
                </View>
              ) : null}
              {can('stock.adjust') ? (
                <View style={{ flex: 1 }}>
                  <PButton
                    title="Add stock"
                    variant="ghost"
                    icon="add"
                    onPress={() =>
                      router.push({
                        pathname: '/stock-adjust',
                        params: { productId: id, mode: 'ADD' },
                      } as never)
                    }
                  />
                </View>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              {can('stock.adjust') ? (
                <View style={{ flex: 1 }}>
                  <PButton
                    title="Remove stock"
                    variant="ghost"
                    icon="remove"
                    onPress={() =>
                      router.push({
                        pathname: '/stock-adjust',
                        params: { productId: id, mode: 'REMOVE' },
                      } as never)
                    }
                  />
                </View>
              ) : null}
              {can('stock.adjust') ? (
                <View style={{ flex: 1 }}>
                  <PButton
                    title="Count stock"
                    variant="ghost"
                    icon="checkbox-outline"
                    onPress={() =>
                      router.push({
                        pathname: '/pharmacy/stock-count' as never,
                        params: { productId: id },
                      } as never)
                    }
                  />
                </View>
              ) : null}
            </View>
          </View>

          <View style={{ flex: 3 }}>
            <SectionHead title={`Batches (${live.length})`} />
            {batches.loading && !batches.data ? (
              <PLoading />
            ) : live.length === 0 ? (
              <PEmpty
                icon="cube-outline"
                title="No stock"
                note="Receive stock to create the first batch with its expiry and MRP."
              />
            ) : (
              live.map((b) => (
                <PCard key={b.id} tone={b.expired ? 'bad' : undefined}>
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.bn}>{b.batchNumber}</Text>
                      <Text style={s.sub}>
                        {b.expired ? 'EXPIRED ' : 'Expires '}
                        {monthYear(b.expiry)}
                        {b.manufacturedOn ? ` · mfd ${monthYear(b.manufacturedOn)}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={s.mrp}>{b.mrp ? formatINR(b.mrp) : 'No MRP'}</Text>
                      <Text style={s.sub}>{stockText(b.quantityBase, p.baseUnit.code, units)}</Text>
                      {b.mrp && can('pharmacy.manage') ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Fix the MRP of batch ${b.batchNumber}`}
                          hitSlop={8}
                          onPress={() => setFixing(b)}
                          style={s.fix}
                        >
                          <Ionicons name="create-outline" size={14} color={pc.blue} />
                          <Text style={s.fixText}>Fix MRP</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </PCard>
              ))
            )}
            {stock.data?.recentMovements && stock.data.recentMovements.length > 0 ? (
              <>
                <SectionHead title="Stock history" />
                <PCard>
                  {stock.data.recentMovements.slice(0, 15).map((m) => {
                    const q = new Decimal(m.quantity);
                    return (
                      <View key={m.id} style={s.moveRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.bn}>{words(m.type)}</Text>
                          <Text style={s.sub}>
                            {formatDateTime(m.occurredAt)}
                            {m.reason ? ` · ${m.reason}` : ''}
                          </Text>
                        </View>
                        <Text style={[s.mv, { color: q.gte(0) ? pc.teal : pc.coral }]}>
                          {q.gte(0) ? '+' : '-'}
                          {stockText(q.abs().toFixed(3), p.baseUnit.code, units)}
                        </Text>
                      </View>
                    );
                  })}
                </PCard>
              </>
            ) : null}
          </View>
        </View>
      ) : null}

      <BatchMrpSheet
        batch={fixing}
        onClose={() => setFixing(null)}
        onSaved={() => {
          setFixing(null);
          void batches.reload();
        }}
      />
      <EditSheet
        visible={editing}
        id={id}
        initial={d ?? null}
        product={p ?? null}
        canManageProduct={can('product.manage')}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          void drug.reload();
          void product.reload();
        }}
      />
    </PScreen>
  );
}

/** Corrects the MRP printed on one batch, when it was typed wrong while receiving stock. */
function BatchMrpSheet({
  batch,
  onClose,
  onSaved,
}: {
  batch: BatchRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [mrp, setMrp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!batch) return;
    setMrp(batch.mrp ? new Decimal(batch.mrp).toFixed(2) : '');
    setErr(null);
  }, [batch]);
  const ok = /^\d{1,9}(\.\d{1,2})?$/.test(mrp) && new Decimal(mrp).gt(0);
  return (
    <Sheet
      visible={!!batch}
      title={`MRP of batch ${batch?.batchNumber ?? ''}`}
      onClose={onClose}
      footer={
        <PButton
          title="Save MRP"
          busy={busy}
          disabled={!ok}
          onPress={async () => {
            if (!batch) return;
            setBusy(true);
            setErr(null);
            try {
              await patchData(`/pharmacy/batches/${batch.id}`, { mrp });
              onSaved();
            } catch (e) {
              setErr(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <PError message={err} />
      <PField
        label="MRP printed on the pack (₹)"
        value={mrp}
        onChangeText={(t) => setMrp(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        hint="Bills made from now on use the new MRP. Old bills stay as they were."
      />
    </Sheet>
  );
}

function EditSheet({
  visible,
  id,
  initial,
  product,
  canManageProduct,
  onClose,
  onSaved,
}: {
  visible: boolean;
  id: string;
  initial: Drug | null;
  product: ProductDetail | null;
  canManageProduct: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [generic, setGeneric] = useState('');
  const [strength, setStrength] = useState('');
  const [maker, setMaker] = useState('');
  const [schedule, setSchedule] = useState('NONE');
  const [discount, setDiscount] = useState('');
  const [cold, setCold] = useState(false);
  const [gst, setGst] = useState('5');
  const [hsn, setHsn] = useState('');
  const [minStock, setMinStock] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [newCode, setNewCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // fill the form from the latest data each time the sheet opens
  useEffect(() => {
    if (!visible) return;
    setName(product?.name ?? '');
    setPrice(product?.basePrice ?? '');
    setMrp(product?.mrp ?? '');
    setGeneric(initial?.genericName ?? '');
    setStrength(initial?.strength ?? '');
    setMaker(initial?.manufacturer ?? '');
    setSchedule(initial?.schedule ?? 'NONE');
    setDiscount(
      initial?.defaultDiscountPercent ? new Decimal(initial.defaultDiscountPercent).toFixed() : '',
    );
    setCold(initial?.storage === 'COLD');
    setGst(product?.gstRatePercent ? new Decimal(product.gstRatePercent).toFixed() : '0');
    setHsn(product?.hsnCode ?? '');
    setMinStock(product ? new Decimal(product.minStockLevel).toFixed() : '');
    setCategoryId(product?.category?.id ?? null);
    setNewCode('');
    setErr(null);
    getData<{ id: string; name: string }[]>('/categories')
      .then(setCategories)
      .catch(() => setCategories([]));
  }, [visible, initial, product]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const confirm = (title: string, msg: string, go: () => void) => {
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`${title}\n${msg}`)) go();
      return;
    }
    showAlert(title, msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', style: 'destructive', onPress: go },
    ]);
  };
  const hidden = product?.status !== 'ACTIVE';

  return (
    <Sheet
      visible={visible}
      title="Medicine details"
      onClose={onClose}
      footer={
        <PButton
          title="Save"
          busy={busy}
          disabled={
            generic.trim().length < 2 ||
            (canManageProduct &&
              (name.trim().length < 2 ||
                !/^\d{4,8}$/.test(hsn) ||
                [price, mrp].some((v) => v.trim() && !/^\d+(\.\d{1,2})?$/.test(v.trim()))))
          }
          onPress={() =>
            run(async () => {
              await putData(`/pharmacy/products/${id}/drug`, {
                genericName: generic.trim(),
                ...(strength.trim() ? { strength: strength.trim() } : {}),
                ...(maker.trim() ? { manufacturer: maker.trim() } : {}),
                schedule,
                storage: cold ? 'COLD' : 'NORMAL',
                ...(discount.trim() ? { defaultDiscountPercent: discount.trim() } : {}),
              });
              if (canManageProduct && product) {
                await patchData(`/products/${id}`, {
                  name: name.trim(),
                  mrp: mrp.trim() || null,
                  categoryId,
                  isTaxable: new Decimal(gst).gt(0),
                  gstRatePercent: gst,
                  hsnCode: hsn,
                  ...(minStock.trim() ? { minStockLevel: minStock.trim() } : {}),
                  version: product.version,
                });
              }
              if (
                canManageProduct &&
                product &&
                price.trim() &&
                price.trim() !== (product.basePrice ?? '')
              ) {
                const others = product.prices
                  .filter(
                    (x) =>
                      x.isActive &&
                      !(x.unitId === product.baseUnit.id && new Decimal(x.quantity).eq(1)),
                  )
                  .map((x) => ({ unitId: x.unitId, quantity: x.quantity, price: x.price }));
                await putData(`/products/${id}/prices`, {
                  prices: [
                    { unitId: product.baseUnit.id, quantity: '1', price: price.trim() },
                    ...others,
                  ],
                });
              }
              onSaved();
            })
          }
        />
      }
    >
      <PError message={err} />
      {canManageProduct && product ? (
        <>
          <PField label="Medicine name (brand)" value={name} onChangeText={setName} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <PField
                label={`Selling price / ${product.baseUnit.code} (₹)`}
                value={price}
                onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <PField
                label={`MRP / ${product.baseUnit.code} (₹)`}
                value={mrp}
                onChangeText={(t) => setMrp(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
        </>
      ) : null}
      <PField
        label="Salt / generic name"
        value={generic}
        onChangeText={setGeneric}
        autoCapitalize="words"
      />
      <PField label="Strength" value={strength} onChangeText={setStrength} />
      <PField label="Manufacturer" value={maker} onChangeText={setMaker} autoCapitalize="words" />
      <Text style={s.lbl}>Schedule</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
        {SCHEDULES.map((x) => (
          <Chip
            key={x}
            label={x === 'NONE' ? 'OTC' : x}
            selected={schedule === x}
            onPress={() => setSchedule(x)}
          />
        ))}
      </View>
      <PField
        label="Usual discount on MRP (%)"
        value={discount}
        onChangeText={(t) => setDiscount(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
      />
      <Chip
        label={cold ? 'Keep cold: yes' : 'Keep cold: no'}
        selected={cold}
        onPress={() => setCold(!cold)}
      />

      {canManageProduct && product ? (
        <>
          <Text style={[s.lbl, { marginTop: 16 }]}>GST</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {GST_RATES.map((r) => (
              <Chip key={r} label={`${r}%`} selected={gst === r} onPress={() => setGst(r)} />
            ))}
          </View>
          <PField
            label="HSN code"
            value={hsn}
            onChangeText={(t) => setHsn(t.replace(/\D/g, ''))}
            keyboardType="number-pad"
          />
          <PField
            label="Alert when stock below"
            value={minStock}
            onChangeText={(t) => setMinStock(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            hint="In tablets, or pieces."
          />
          {categories.length > 0 ? (
            <>
              <Text style={s.lbl}>Category</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    selected={categoryId === c.id}
                    onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
                  />
                ))}
              </View>
            </>
          ) : null}

          <Text style={s.lbl}>Barcodes</Text>
          {product.barcodes.map((b) => (
            <View key={b.id} style={s.moveRow}>
              <Text style={[s.bn, { flex: 1 }]}>{b.barcode}</Text>
              <Pressable
                accessibilityLabel={`Remove barcode ${b.barcode}`}
                hitSlop={10}
                onPress={() =>
                  run(async () => {
                    await deleteData(`/products/${id}/barcodes/${b.id}`);
                    onSaved();
                  })
                }
              >
                <Ionicons name="trash-outline" size={20} color={pc.coral} />
              </Pressable>
            </View>
          ))}
          <PField
            label="Add a barcode"
            value={newCode}
            onChangeText={setNewCode}
            autoCapitalize="none"
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PButton
              title="Scan"
              icon="barcode-outline"
              variant="soft"
              small
              onPress={() => setScanning(true)}
            />
            <PButton
              title="Add barcode"
              variant="soft"
              small
              disabled={newCode.trim().length < 3}
              onPress={() =>
                run(async () => {
                  await postData(`/products/${id}/barcodes`, { barcode: newCode.trim() }, newKey());
                  onSaved();
                })
              }
            />
          </View>

          <Text style={[s.lbl, { marginTop: 18 }]}>Stop selling</Text>
          <Text style={s.sub}>
            {hidden
              ? 'This medicine is hidden from billing.'
              : 'Hide it from billing and search. Its history stays.'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <PButton
              title={hidden ? 'Show again' : 'Hide medicine'}
              variant="soft"
              small
              onPress={() =>
                run(async () => {
                  await patchData(`/products/${id}`, {
                    status: hidden ? 'ACTIVE' : 'INACTIVE',
                    version: product.version,
                  });
                  onSaved();
                })
              }
            />
            <PButton
              title="Delete"
              variant="ghost"
              small
              icon="trash-outline"
              onPress={() =>
                confirm(
                  'Delete this medicine?',
                  'It is removed completely if it was never used. Otherwise it is marked discontinued.',
                  () =>
                    void run(async () => {
                      await deleteData(`/products/${id}`);
                      onClose();
                      router.replace('/(tabs)/stock');
                    }),
                )
              }
            />
          </View>
        </>
      ) : null}
      <BarcodeScannerModal
        visible={scanning}
        onScanned={(c) => {
          setNewCode(c);
          setScanning(false);
        }}
        onClose={() => setScanning(false)}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bn: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  mrp: { fontSize: 17, fontWeight: '800', color: pc.teal },
  moveRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  mv: { fontSize: 14, fontWeight: '800' },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  fixText: { fontSize: 12.5, fontWeight: '700', color: pc.blue },
  lbl: { fontSize: 13, fontWeight: '700', color: pc.inkSoft, marginBottom: 6 },
});
