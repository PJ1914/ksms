import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Decimal from 'decimal.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getData, newKey, postData, query } from '@/api/client';
import type { SalePreview } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import {
  Chip,
  monthYear,
  PButton,
  PCard,
  PEmpty,
  PError,
  PField,
  PScreen,
  PSearch,
  ScheduleChip,
  SectionHead,
  Sheet,
  useWide,
} from '@/pharmacy/kit';
import { stockText } from '@/pharmacy/stock-text';
import { searchMedicines } from '@/pharmacy/offline';
import { useSync } from '@/sync/SyncProvider';
import { pc } from '@/pharmacy/theme';
import type { BatchRow, MedicineHit } from '@/pharmacy/types';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';
import { todayInIndia } from '@/utils/today';

interface CartLine {
  uid: string;
  med: MedicineHit;
  unitId: string;
  unitCode: string;
  quantity: string;
  batch: BatchRow | null;
}
interface Rx {
  prescriberName: string;
  prescriberRegNo: string;
  patientName: string;
  patientAddress: string;
  prescriptionDate: string;
}
type Pay = 'CASH' | 'UPI' | 'CARD' | 'KHATA';
const needsRx = (s: string) => ['C', 'H', 'H1', 'X'].includes(s);

/**
 * Pharmacy billing. Search a medicine by brand or salt, pick the pack (strip or loose tablet) and the batch,
 * and the server prices every line from the batch MRP (never above it). Prescription medicines ask for the
 * doctor and patient before the bill can be made; the register entries are written with the bill.
 */
export default function PharmacyBillScreen() {
  const { can } = useAuth();
  const w = useWide();
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<MedicineHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [offline, setOffline] = useState(false);
  const { db } = useSync();
  const [scanning, setScanning] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [adding, setAdding] = useState<MedicineHit | null>(null);
  const [rx, setRx] = useState<Rx>({
    prescriberName: '',
    prescriberRegNo: '',
    patientName: '',
    patientAddress: '',
    prescriptionDate: todayInIndia(),
  });
  const [rxOpen, setRxOpen] = useState(false);
  const [pay, setPay] = useState<Pay>('CASH');
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [preview, setPreview] = useState<SalePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const attempt = useRef<{ sig: string; key: string } | null>(null);

  // ---- search (waits a moment after typing)
  useEffect(() => {
    const q = search.trim();
    if (q.length < 1) {
      setHits([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(() => {
      searchMedicines(db, q, 25)
        .then((r) => {
          setHits(r.hits);
          setOffline(r.offline);
          setSearchError(null);
        })
        .catch((e) => {
          setHits([]);
          setSearchError(friendlyError(e));
        })
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const regulated = lines.some((l) => needsRx(l.med.schedule));
  const rxDone =
    rx.prescriberName.trim().length >= 2 &&
    rx.patientName.trim().length >= 2 &&
    rx.patientAddress.trim().length >= 3;

  const items = useMemo(
    () =>
      lines.map((l) => ({
        productId: l.med.id,
        unitId: l.unitId,
        quantity: l.quantity,
        ...(l.batch ? { batchId: l.batch.id } : {}),
      })),
    [lines],
  );

  // ---- live prices from the server (same code as checkout)
  useEffect(() => {
    if (
      items.length === 0 ||
      lines.some((l) => !/^\d+(\.\d{1,3})?$/.test(l.quantity) || Number(l.quantity) <= 0)
    ) {
      setPreview(null);
      setPreviewError(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      postData<SalePreview>('/sales/preview', {
        items,
        ...(customer ? { customerId: customer.id } : {}),
      })
        .then((p) => {
          if (!live) return;
          setPreview(p);
          setPreviewError(null);
        })
        .catch((e) => {
          if (!live) return;
          setPreview(null);
          setPreviewError(friendlyError(e));
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [items, customer, lines]);

  const total = preview?.total ?? null;
  const stockWarning = (preview?.warnings.stock.length ?? 0) > 0;
  const blocker =
    lines.length === 0
      ? 'Add a medicine to start'
      : previewError
        ? previewError
        : !preview
          ? 'Working out the total…'
          : stockWarning
            ? 'Not enough stock for one of the items'
            : regulated && !rxDone
              ? 'Add the prescription details'
              : pay === 'KHATA' && !customer
                ? 'Choose a customer for khata'
                : null;

  const checkout = async () => {
    if (blocker || !total) return;
    setBusy(true);
    setError(null);
    const body = {
      items,
      ...(customer ? { customerId: customer.id } : {}),
      payments: pay === 'KHATA' ? [] : [{ method: pay, amount: total }],
      ...(regulated
        ? {
            prescription: {
              prescriberName: rx.prescriberName.trim(),
              ...(rx.prescriberRegNo.trim() ? { prescriberRegNo: rx.prescriberRegNo.trim() } : {}),
              patientName: rx.patientName.trim(),
              patientAddress: rx.patientAddress.trim(),
              prescriptionDate: rx.prescriptionDate,
            },
          }
        : {}),
    };
    // one key per exact bill: a double tap or a retry on a bad signal returns the first bill, never a second
    const sig = JSON.stringify(body);
    if (!attempt.current || attempt.current.sig !== sig) attempt.current = { sig, key: newKey() };
    try {
      const sale = await postData<{ id: string }>('/sales', body, attempt.current.key);
      attempt.current = null;
      router.replace({
        pathname: '/pharmacy/receipt/[id]' as never,
        params: { id: sale.id },
      } as never);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const scanned = async (code: string) => {
    setScanning(false);
    setSearch(code);
  };

  const list = (
    <View style={{ flex: 1 }}>
      <PSearch
        value={search}
        onChangeText={setSearch}
        placeholder="Medicine name, salt or barcode"
        autoFocus={w.wide}
        onScan={() => setScanning(true)}
      />
      {/* shown here, next to the search box: the bill below is hidden while results are on screen */}
      <PError message={searchError} />
      {offline ? (
        <PCard tone="warn">
          <Text style={{ color: pc.amber, fontWeight: '800', fontSize: 13 }}>
            Offline: showing your saved medicine list. Stock and batches may be out of date, and the
            bill needs a connection.
          </Text>
        </PCard>
      ) : null}
      {search.trim().length < 1 ? (
        lines.length === 0 ? (
          <PEmpty
            icon="search-outline"
            title="Find a medicine"
            note="Type the first letter of the brand or the salt (for example p) and the matching medicines appear, with batch and MRP."
          />
        ) : null
      ) : searching && hits.length === 0 ? (
        <Text style={s.hint}>Searching…</Text>
      ) : hits.length === 0 ? (
        <PEmpty
          icon="alert-circle-outline"
          title="No medicine found"
          note="Check the spelling, or add it as a new medicine."
        />
      ) : (
        hits.map((h) => (
          <PCard key={h.id} onPress={() => setAdding(h)}>
            <View style={s.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.medName} numberOfLines={2}>
                  {h.name}
                </Text>
                <Text style={s.sub} numberOfLines={1}>
                  {[h.genericName, h.strength, h.manufacturer].filter(Boolean).join(' · ') || h.sku}
                </Text>
                <View style={[s.row, { flexWrap: 'wrap', marginTop: 8 }]}>
                  {h.isMedicine ? <ScheduleChip schedule={h.schedule} /> : null}
                  <Chip
                    label={`Stock ${stockText(h.stockBase, h.baseUnit.code, h.units)}`}
                    tone={
                      new Decimal(h.stockBase).lte(0)
                        ? { bg: pc.coralSoft, fg: pc.coral }
                        : { bg: pc.bg, fg: pc.inkSoft }
                    }
                  />
                  {h.nextBatch ? (
                    <Chip
                      label={`Exp ${monthYear(h.nextBatch.expiry)}`}
                      tone={{ bg: pc.bg, fg: pc.inkSoft }}
                    />
                  ) : null}
                </View>
              </View>
              {h.nextBatch?.mrp ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.mrp}>{formatINR(h.nextBatch.mrp)}</Text>
                  <Text style={s.mrpLabel}>MRP / pack</Text>
                </View>
              ) : null}
            </View>
          </PCard>
        ))
      )}
    </View>
  );

  const cart = (
    <View>
      {lines.length > 0 ? (
        <SectionHead title={`Bill · ${lines.length} item${lines.length === 1 ? '' : 's'}`} />
      ) : null}
      {lines.length === 0
        ? null
        : lines.map((l, i) => {
            // a medicine drawing from batches with different MRPs comes back as one line per batch: add them up
            const parts = preview?.lines.filter((x, k) => (x.sourceIndex ?? k) === i) ?? [];
            const pl = parts.length
              ? {
                  net: parts.reduce((a, x) => a.plus(x.net), new Decimal(0)).toFixed(2),
                  discount: parts.reduce((a, x) => a.plus(x.discount), new Decimal(0)).toFixed(2),
                  split: parts.length > 1,
                }
              : undefined;
            return (
              <PCard key={l.uid} style={{ padding: 14 }}>
                <View style={s.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.medName} numberOfLines={1}>
                      {l.med.name}
                    </Text>
                    <Text style={s.sub} numberOfLines={1}>
                      {l.batch
                        ? `Batch ${l.batch.batchNumber} · exp ${monthYear(l.batch.expiry)}`
                        : 'Earliest expiry first'}
                      {pl?.split ? ' · 2 batches' : ''}
                      {pl && new Decimal(pl.discount).gt(0)
                        ? ` · saves ${formatINR(pl.discount)}`
                        : ''}
                    </Text>
                  </View>
                  <Text style={s.lineTotal}>{pl ? formatINR(pl.net) : '…'}</Text>
                </View>
                <View style={[s.row, { marginTop: 8, justifyContent: 'space-between' }]}>
                  <Stepper
                    value={l.quantity}
                    unit={l.unitCode}
                    onChange={(q) =>
                      setLines((x) => x.map((y) => (y.uid === l.uid ? { ...y, quantity: q } : y)))
                    }
                  />
                  <Pressable
                    accessibilityLabel={`Remove ${l.med.name}`}
                    hitSlop={12}
                    onPress={() => setLines((x) => x.filter((y) => y.uid !== l.uid))}
                  >
                    <Ionicons name="trash-outline" size={20} color={pc.coral} />
                  </Pressable>
                </View>
              </PCard>
            );
          })}

      {regulated ? (
        <PCard tone={rxDone ? 'good' : 'warn'} onPress={() => setRxOpen(true)}>
          <View style={s.row}>
            <Ionicons name="document-text" size={22} color={rxDone ? pc.teal : pc.amber} />
            <View style={{ flex: 1 }}>
              <Text style={s.medName}>{rxDone ? 'Prescription added' : 'Prescription needed'}</Text>
              <Text style={s.sub} numberOfLines={2}>
                {rxDone
                  ? `Dr. ${rx.prescriberName} · ${rx.patientName}`
                  : 'Doctor, patient name and address are required for these medicines.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={pc.muted} />
          </View>
        </PCard>
      ) : null}

      {lines.length > 0 ? (
        <PCard>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {(['CASH', 'UPI', 'CARD', 'KHATA'] as Pay[]).map((p) => (
              <Chip
                key={p}
                label={
                  p === 'KHATA' ? 'Khata' : p === 'UPI' ? 'UPI' : p[0] + p.slice(1).toLowerCase()
                }
                selected={pay === p}
                onPress={() => setPay(p)}
              />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setCustomerOpen(true)}
            style={[s.row, { marginTop: 4 }]}
          >
            <Ionicons name="person-circle-outline" size={22} color={pc.teal} />
            <Text style={[s.sub, { flex: 1, marginTop: 0 }]}>
              {customer
                ? customer.name
                : pay === 'KHATA'
                  ? 'Choose the customer'
                  : 'Walk-in customer'}
            </Text>
            <Text style={s.link}>{customer ? 'Change' : 'Add'}</Text>
          </Pressable>
          {preview ? (
            <Text style={[s.sub, { marginTop: 10 }]}>
              {[
                new Decimal(preview.taxTotal).gt(0)
                  ? `Includes GST ${formatINR(preview.taxTotal)}`
                  : '',
                new Decimal(preview.discountTotal).gt(0)
                  ? `Discount ${formatINR(preview.discountTotal)}`
                  : '',
                !new Decimal(preview.roundOff).isZero()
                  ? `Round off ${formatINR(preview.roundOff)}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ') || ' '}
            </Text>
          ) : (
            <Text style={[s.sub, { marginTop: 10 }]}>
              {previewError ?? 'Working out the total…'}
            </Text>
          )}
        </PCard>
      ) : null}
      <PError message={error} />
    </View>
  );

  return (
    <PScreen
      title="New bill"
      subtitle="Medicines priced from the batch MRP"
      max={1280}
      footer={
        lines.length > 0 ? (
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.sub}>{blocker ?? 'Ready'}</Text>
              <Text style={s.footTotal}>{total ? formatINR(total) : '—'}</Text>
            </View>
            <View style={{ width: w.phone ? 170 : 240 }}>
              <PButton
                title={pay === 'KHATA' ? 'Save on khata' : 'Collect & print'}
                icon="checkmark-circle"
                onPress={checkout}
                busy={busy}
                disabled={!!blocker || !can('sale.create')}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {w.wide ? (
        <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
          <View style={{ flex: 3 }}>{list}</View>
          <View style={{ flex: 2 }}>{cart}</View>
        </View>
      ) : (
        <>
          {list}
          {search.trim().length < 1 ? cart : null}
        </>
      )}

      <AddSheet
        med={adding}
        onClose={() => setAdding(null)}
        onAdd={(line) => {
          setLines((x) => [...x, line]);
          setAdding(null);
          setSearch('');
          setHits([]);
        }}
      />
      <RxSheet visible={rxOpen} value={rx} onChange={setRx} onClose={() => setRxOpen(false)} />
      <CustomerSheet
        visible={customerOpen}
        onClose={() => setCustomerOpen(false)}
        onPick={(c) => {
          setCustomer(c);
          setCustomerOpen(false);
        }}
        onClear={() => {
          setCustomer(null);
          setCustomerOpen(false);
        }}
      />
      <BarcodeScannerModal
        visible={scanning}
        onScanned={scanned}
        onClose={() => setScanning(false)}
      />
    </PScreen>
  );
}

function Stepper({
  value,
  unit,
  onChange,
}: {
  value: string;
  unit: string;
  onChange: (v: string) => void;
}) {
  const n = Number(value);
  const set = (x: number) => onChange(String(Math.max(1, Math.round(x))));
  return (
    <View style={s.stepper}>
      <Pressable
        accessibilityLabel="Less"
        hitSlop={8}
        onPress={() => set((Number.isFinite(n) ? n : 1) - 1)}
        style={s.stepBtn}
      >
        <Ionicons name="remove" size={20} color={pc.teal} />
      </Pressable>
      <PField
        label=""
        value={value}
        keyboardType="number-pad"
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, ''))}
        style={{ marginBottom: 0, width: 64 }}
        accessibilityLabel="Quantity"
      />
      <Pressable
        accessibilityLabel="More"
        hitSlop={8}
        onPress={() => set((Number.isFinite(n) ? n : 0) + 1)}
        style={s.stepBtn}
      >
        <Ionicons name="add" size={20} color={pc.teal} />
      </Pressable>
      <Text style={s.unit}>{unit}</Text>
    </View>
  );
}

function AddSheet({
  med,
  onClose,
  onAdd,
}: {
  med: MedicineHit | null;
  onClose: () => void;
  onAdd: (l: CartLine) => void;
}) {
  const [unitId, setUnitId] = useState('');
  const [qty, setQty] = useState('1');
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!med) return;
    const sale = med.units.filter((u) => u.isSaleUnit);
    // a strip first (the usual sale), tablets when there is no strip
    const pick = [...sale].sort((a, b) => Number(b.factorToBase) - Number(a.factorToBase))[0];
    setUnitId(pick?.unitId ?? '');
    setQty('1');
    setBatchId(null);
    setErr(null);
    getData<BatchRow[]>(`/pharmacy/products/${med.id}/batches`)
      .then((r) => setBatches(r.filter((b) => !b.expired && Number(b.quantityBase) > 0)))
      .catch((e) => setErr(friendlyError(e)));
  }, [med]);

  if (!med) return null;
  const unit = med.units.find((u) => u.unitId === unitId);
  return (
    <Sheet
      visible
      title={med.name}
      onClose={onClose}
      footer={
        <PButton
          title="Add to bill"
          icon="add-circle"
          disabled={!unit || !/^\d+(\.\d{1,3})?$/.test(qty) || Number(qty) <= 0}
          onPress={() =>
            unit &&
            onAdd({
              uid: `${med.id}-${Date.now()}`,
              med,
              unitId: unit.unitId,
              unitCode: unit.code,
              quantity: qty,
              batch: batches.find((b) => b.id === batchId) ?? null,
            })
          }
        />
      }
    >
      <Text style={s.sub}>
        {[med.genericName, med.strength, med.dosageForm].filter(Boolean).join(' · ')}
      </Text>
      <SectionHead title="Sell as" />
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {med.units
          .filter((u) => u.isSaleUnit)
          .map((u) => (
            <Chip
              key={u.unitId}
              label={u.code}
              selected={unitId === u.unitId}
              onPress={() => setUnitId(u.unitId)}
            />
          ))}
      </View>
      <Stepper value={qty} unit={unit?.code ?? ''} onChange={setQty} />
      <SectionHead title="Batch" />
      <PError message={err} />
      <Pressable onPress={() => setBatchId(null)} style={[s.batch, batchId === null && s.batchOn]}>
        <Text style={s.medName}>Earliest expiry first (recommended)</Text>
        <Text style={s.sub}>The shop sells the batch that expires soonest.</Text>
      </Pressable>
      {batches.map((b) => (
        <Pressable
          key={b.id}
          onPress={() => setBatchId(b.id)}
          style={[s.batch, batchId === b.id && s.batchOn]}
        >
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.medName}>{b.batchNumber}</Text>
            <Text style={s.mrp}>{b.mrp ? formatINR(b.mrp) : 'No MRP'}</Text>
          </View>
          <Text style={s.sub}>
            Exp {monthYear(b.expiry)} · {stockText(b.quantityBase, med.baseUnit.code, med.units)}
          </Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

function RxSheet({
  visible,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  value: Rx;
  onChange: (r: Rx) => void;
  onClose: () => void;
}) {
  const [docs, setDocs] = useState<{ id: string; name: string; registrationNo: string | null }[]>(
    [],
  );
  useEffect(() => {
    if (!visible) return;
    getData<typeof docs>(
      `/pharmacy/prescribers${query({ q: value.prescriberName.trim() || undefined })}`,
    )
      .then(setDocs)
      .catch(() => setDocs([]));
  }, [visible, value.prescriberName]);
  const set = (k: keyof Rx) => (v: string) => onChange({ ...value, [k]: v });
  return (
    <Sheet
      visible={visible}
      title="Prescription"
      onClose={onClose}
      footer={<PButton title="Done" onPress={onClose} />}
    >
      <PField
        label="Doctor's name"
        value={value.prescriberName}
        onChangeText={set('prescriberName')}
        autoCapitalize="words"
      />
      {docs.length > 0 && value.prescriberName.length < 30 ? (
        <View style={[s.row, { flexWrap: 'wrap', marginBottom: 10 }]}>
          {docs.slice(0, 6).map((d) => (
            <Chip
              key={d.id}
              label={d.name}
              onPress={() =>
                onChange({
                  ...value,
                  prescriberName: d.name,
                  prescriberRegNo: d.registrationNo ?? '',
                })
              }
            />
          ))}
        </View>
      ) : null}
      <PField
        label="Doctor's registration no. (optional)"
        value={value.prescriberRegNo}
        onChangeText={set('prescriberRegNo')}
      />
      <PField
        label="Patient's name"
        value={value.patientName}
        onChangeText={set('patientName')}
        autoCapitalize="words"
      />
      <PField
        label="Patient's address"
        value={value.patientAddress}
        onChangeText={set('patientAddress')}
        multiline
      />
      <PField
        label="Prescription date"
        value={value.prescriptionDate}
        onChangeText={set('prescriptionDate')}
        hint="YYYY-MM-DD"
      />
    </Sheet>
  );
}

function CustomerSheet({
  visible,
  onClose,
  onPick,
  onClear,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (c: { id: string; name: string }) => void;
  onClear: () => void;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<{ id: string; name: string; phone: string | null }[]>([]);
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      getData<typeof rows>(`/customers${query({ q: q.trim() || undefined, pageSize: 20 })}`)
        .then(setRows)
        .catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [visible, q]);
  return (
    <Sheet
      visible={visible}
      title="Customer"
      onClose={onClose}
      footer={<PButton title="Walk-in (no customer)" variant="soft" onPress={onClear} />}
    >
      <PSearch value={q} onChangeText={setQ} placeholder="Name or phone" />
      {rows.map((c) => (
        <PCard key={c.id} onPress={() => onPick({ id: c.id, name: c.name })}>
          <Text style={s.medName}>{c.name}</Text>
          {c.phone ? <Text style={s.sub}>{c.phone}</Text> : null}
        </PCard>
      ))}
      <Pressable onPress={() => router.push('/customer-new')}>
        <Text style={[s.link, { textAlign: 'center', marginTop: 8 }]}>+ Add a new customer</Text>
      </Pressable>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  medName: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 13, color: pc.muted, marginTop: 2 },
  hint: { color: pc.muted, textAlign: 'center', marginVertical: 20 },
  mrp: { fontSize: 17, fontWeight: '800', color: pc.teal },
  mrpLabel: { fontSize: 11, color: pc.muted },
  lineTotal: { fontSize: 18, fontWeight: '800', color: pc.ink },
  save: { fontSize: 12.5, color: pc.teal, fontWeight: '700', marginTop: 4 },
  link: { color: pc.teal, fontWeight: '800', fontSize: 14 },
  footTotal: { fontSize: 24, fontWeight: '800', color: pc.ink, letterSpacing: -0.5 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: pc.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unit: { fontSize: 14, fontWeight: '700', color: pc.inkSoft },
  batch: { borderWidth: 1.5, borderColor: pc.line, borderRadius: 14, padding: 12, marginBottom: 8 },
  batchOn: { borderColor: pc.teal, backgroundColor: pc.tealSoft },
});
