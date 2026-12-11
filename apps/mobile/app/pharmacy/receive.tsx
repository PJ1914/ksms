import { DiscountField } from '@/components/DiscountField';
import { MonthField } from '@/components/DatePicker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Decimal from 'decimal.js';
import { getData, newKey, postData, query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Chip,
  PButton,
  PCard,
  PError,
  PField,
  PScreen,
  PSearch,
  SectionHead,
  Sheet,
  useWide,
} from '@/pharmacy/kit';
import { expiryFromTyped } from '@/pharmacy/stock-text';
import { pc } from '@/pharmacy/theme';
import type { MedicineHit } from '@/pharmacy/types';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';
import {
  type LabelScan,
  hasPackDetails,
  parseLabelCode,
  scanProblem,
  scanSummary,
} from '@/utils/label-scan';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { VoiceBar, VoiceChoices } from '@/voice/VoiceBar';
import { matchProducts, parseSpeech } from '@/voice/parse';
import {
  type VoiceDeps,
  type VoiceState,
  choose,
  fill as fillBox,
  runSentence,
  startVoice,
} from '@/voice/receive-voice';

interface Line {
  uid: string;
  med: MedicineHit;
  unitId: string;
  unitCode: string;
  quantity: string;
  free: string;
  cost: string;
  mrp: string;
  batch: string;
  expiry: string;
  mfd: string;
  /** Discount for the whole line in rupees. */
  discount: string;
  /** GST rate in percent, as on the supplier's bill. */
  gst: string;
}
interface Supplier {
  id: string;
  name: string;
  phone: string | null;
}

/** Chemical fertilizer has a batch but usually no expiry on the bag, so the date may be left blank. */
const noExpiry = (l: { med: { kind?: string } }) => l.med.kind === 'FERTILIZER';

/**
 * "New stock arrived": supplier bill, then every medicine with batch, expiry (MM/YYYY), MRP of the pack,
 * cost, and any free quantity. Saves the purchase and receives it into stock in one step.
 */
export default function ReceiveStockScreen() {
  const params = useLocalSearchParams<{ productId?: string }>();
  const w = useWide();
  // the same screen serves a medical shop and an agri shop; only the product list and the words change
  const { isAgri } = useAuth();
  const area = isAgri ? 'agri' : 'pharmacy';
  const thing = isAgri ? 'product' : 'medicine';
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [freight, setFreight] = useState('');
  const [notes, setNotes] = useState('');
  const [billNo, setBillNo] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<MedicineHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newKey());
  /** Which scan is open: 'add' a medicine by its pack, or the uid of the line to fill. */
  const [scanFor, setScanFor] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);

  /** Find the product a scanned pack code belongs to, trying each way the number may be stored. */
  const productForCode = async (codes: string[]): Promise<{ id: string; name: string } | null> => {
    for (const c of codes) {
      try {
        const r = await getData<{ product: { id: string; name: string } }>(
          `/products/by-barcode/${encodeURIComponent(c)}`,
        );
        return r.product;
      } catch {
        // not under this spelling of the number; try the next
      }
    }
    return null;
  };

  /** A scanned pack: add its medicine, or (for a line already on the form) fill that line. */
  const onPackScanned = async (l: LabelScan) => {
    const target = scanFor;
    setScanFor(null);
    setError(null);
    const fill: Partial<Line> = {
      ...(l.batch ? { batch: l.batch } : {}),
      ...(l.expiry ? { expiry: l.expiry } : {}),
      ...(l.made ? { mfd: l.made } : {}),
      ...(l.mrp ? { mrp: l.mrp } : {}),
    };
    try {
      const product = l.barcodes.length > 0 ? await productForCode(l.barcodes) : null;
      if (target && target !== 'add') {
        const line = lines.find((x) => x.uid === target);
        if (product && line && product.id !== line.med.id) {
          setError(`That pack is ${product.name}, not ${line.med.name}. Nothing was filled.`);
          return;
        }
        if (!hasPackDetails(l)) {
          setError('That code has no batch or expiry on it. Type them from the pack.');
          return;
        }
        set(target, fill);
        setScanNote(`${line?.med.name ?? 'This line'}: ${scanSummary(l) ?? ''}`);
        return;
      }
      if (!product) {
        setError(
          l.barcode
            ? 'No medicine has that barcode yet. Add the medicine first, or search for it by name.'
            : (scanProblem(l) ?? 'That code does not name a medicine. Search for it by name.'),
        );
        return;
      }
      const hits = await getData<MedicineHit[]>(
        `/${area}/search${query({ q: product.name, limit: 5 })}`,
      );
      const med = hits.find((x) => x.id === product.id);
      if (!med) {
        setError(`${product.name} is not a medicine you can receive stock for.`);
        return;
      }
      add(med, fill);
      setScanNote(hasPackDetails(l) ? `${med.name}: ${scanSummary(l) ?? ''}` : null);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  /** A new line for a product, in the biggest unit it is bought in. */
  const lineFor = (med: MedicineHit, prefill: Partial<Line> = {}): Line | null => {
    const purchase = [...med.units.filter((u) => u.isPurchaseUnit)].sort((a, b) =>
      new Decimal(b.factorToBase).comparedTo(a.factorToBase),
    )[0];
    if (!purchase) return null;
    return {
      uid: `${med.id}-${Date.now()}`,
      med,
      unitId: purchase.unitId,
      unitCode: purchase.code,
      quantity: '',
      free: '',
      cost: '',
      mrp: '',
      batch: '',
      expiry: '',
      mfd: '',
      discount: '',
      gst: med.gstRatePercent ? new Decimal(med.gstRatePercent).toFixed() : '',
      ...prefill,
    };
  };

  const add = (med: MedicineHit, prefill: Partial<Line> = {}) => {
    const line = lineFor(med, prefill);
    if (!line) {
      setError(`${med.name} has no unit it can be bought in`);
      return;
    }
    setLines((x) => [...x, line]);
    setSearch('');
    setHits([]);
  };

  // ---- speaking the stock
  const [voice, setVoice] = useState<VoiceState<MedicineHit, Line>>(() => startVoice([]));
  const voiceRef = useRef(voice);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  /** The form as it was before the sentence being spoken now, while it is shown filling live. */
  const beforeSentence = useRef<VoiceState<MedicineHit, Line> | null>(null);
  const queue = useRef(Promise.resolve());

  const voiceDeps: VoiceDeps<MedicineHit, Line> = {
    find: async (name) => {
      // search by the first real word, then keep only what matches everything that was said
      const word = name.split(' ').find((x) => /^[a-z]{2,}$/.test(x)) ?? name;
      const found = await getData<MedicineHit[]>(`/${area}/search${query({ q: word, limit: 30 })}`);
      return matchProducts(
        name,
        found.map((h) => ({
          ...h,
          extra: [h.genericName, h.strength, h.manufacturer].filter(Boolean).join(' '),
        })),
      );
    },
    newLine: (med) => lineFor(med),
  };

  const showVoice = (next: VoiceState<MedicineHit, Line>) => {
    voiceRef.current = next;
    linesRef.current = next.lines;
    setVoice(next);
    setLines(next.lines);
  };
  const current = () => ({ ...voiceRef.current, lines: linesRef.current });

  const onSpeech = (text: string, final: boolean) => {
    const commands = parseSpeech(text);
    queue.current = queue.current
      .then(async () => {
        const before = beforeSentence.current ?? current();
        if (final) {
          beforeSentence.current = null;
          showVoice(await runSentence(before, commands, voiceDeps));
          return;
        }
        // boxes fill while the sentence is still going; a new item is added once the sentence ends
        if (before.waiting || commands.some((x) => x.type === 'product')) return;
        beforeSentence.current = before;
        let live = before;
        for (const x of commands) if (x.type !== 'product') live = fillBox(live, x);
        linesRef.current = live.lines;
        setLines(live.lines);
      })
      .catch((e) => setError(friendlyError(e)));
  };

  // arriving from a medicine page: start with that medicine
  useEffect(() => {
    if (!params.productId) return;
    getData<{ name: string }>(`/products/${params.productId}`)
      .then((p) => getData<MedicineHit[]>(`/${area}/search${query({ q: p.name, limit: 5 })}`))
      .then((r) => {
        const m = r.find((x) => x.id === params.productId);
        if (m) add(m);
      })
      .catch(() => undefined);
  }, [params.productId]);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 1) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      getData<MedicineHit[]>(`/${area}/search${query({ q, limit: 12 })}`)
        .then(setHits)
        .catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const set = (uid: string, patch: Partial<Line>) =>
    setLines((x) => x.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
  const money = (v: string) => /^\d{1,9}(\.\d{1,2})?$/.test(v);
  const qty = (v: string) => /^\d{1,9}(\.\d{1,3})?$/.test(v) && new Decimal(v).gt(0);

  const problem = (() => {
    if (!supplier) return 'Choose the supplier';
    if (lines.length === 0) return `Add the ${thing}s that arrived`;
    for (const l of lines) {
      if (!qty(l.quantity)) return `${l.med.name}: enter the quantity`;
      if (!money(l.cost)) return `${l.med.name}: enter the cost per ${l.unitCode}`;
      if (!money(l.mrp)) return `${l.med.name}: enter the MRP of one ${l.unitCode}`;
      if (l.batch.trim().length < 1) return `${l.med.name}: enter the batch number`;
      if (!noExpiry(l) && !expiryFromTyped(l.expiry))
        return `${l.med.name}: enter expiry as MM/YYYY`;
      if (l.free && !/^\d{1,9}(\.\d{1,3})?$/.test(l.free))
        return `${l.med.name}: free quantity is not a number`;
      if (l.mfd && !expiryFromTyped(l.mfd)) return `${l.med.name}: manufacture date as MM/YYYY`;
      if (l.discount && !money(l.discount)) return `${l.med.name}: discount is not an amount`;
      if (l.discount && lineBase(l).lt(l.discount))
        return `${l.med.name}: discount is more than the line total`;
      if (l.gst && !/^\d{1,2}(\.\d{1,2})?$/.test(l.gst)) return `${l.med.name}: GST is not a rate`;
    }
    return null;
  })();

  /** Quantity times cost, before discount and GST. */
  function lineBase(l: Line) {
    return qty(l.quantity) && money(l.cost)
      ? new Decimal(l.quantity).times(l.cost)
      : new Decimal(0);
  }
  const extra = money(freight) ? new Decimal(freight) : new Decimal(0);
  const { subtotal, gstTotal } = lines.reduce(
    (a, l) => {
      const taxable = Decimal.max(lineBase(l).minus(money(l.discount) ? l.discount : 0), 0);
      const tax = /^\d{1,2}(\.\d{1,2})?$/.test(l.gst)
        ? taxable.times(l.gst).div(100)
        : new Decimal(0);
      return { subtotal: a.subtotal.plus(taxable), gstTotal: a.gstTotal.plus(tax) };
    },
    { subtotal: new Decimal(0), gstTotal: new Decimal(0) },
  );
  const total = subtotal.plus(gstTotal).plus(extra);

  const save = async () => {
    if (problem || !supplier) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        supplierId: supplier.id,
        ...(billNo.trim() ? { supplierInvoiceNo: billNo.trim() } : {}),
        receiveNow: true,
        ...(money(freight) && new Decimal(freight).gt(0) ? { additionalCosts: freight } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: lines.map((l) => ({
          productId: l.med.id,
          unitId: l.unitId,
          quantity: l.quantity,
          unitCost: l.cost,
          mrp: l.mrp,
          batchNumber: l.batch.trim(),
          ...(noExpiry(l) && !l.expiry.trim() ? {} : { expiryDate: expiryFromTyped(l.expiry)! }),
          ...(l.mfd ? { manufacturedOn: `${expiryFromTyped(l.mfd)!.slice(0, 8)}01` } : {}),
          ...(l.free && /^\d+(\.\d+)?$/.test(l.free) && new Decimal(l.free).gt(0)
            ? { freeQuantity: l.free }
            : {}),
          ...(l.discount && new Decimal(l.discount).gt(0) ? { discount: l.discount } : {}),
          ...(l.gst ? { taxRatePercent: l.gst } : {}),
        })),
      };
      const created = await postData<{ id: string }>('/purchases', body, key.current);
      key.current = newKey();
      router.replace({ pathname: '/purchase/[id]', params: { id: created.id } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PScreen
      title="New stock arrived"
      subtitle="Batch, expiry, MRP and free quantity"
      max={980}
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.sub}>{problem ?? 'Ready to receive'}</Text>
            <Text style={s.total}>{formatINR(total.toFixed(2))}</Text>
          </View>
          <View style={{ width: w.phone ? 160 : 220 }}>
            <PButton
              title="Receive stock"
              icon="checkmark-circle"
              disabled={!!problem}
              busy={busy}
              onPress={save}
            />
          </View>
        </View>
      }
    >
      <PError message={error} />
      <PCard onPress={() => setSupplierOpen(true)}>
        <View style={s.row}>
          <Ionicons name="business" size={22} color={pc.teal} />
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{supplier ? supplier.name : 'Choose supplier'}</Text>
            <Text style={s.sub}>{supplier?.phone ?? 'Who sent the stock'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={pc.muted} />
        </View>
      </PCard>
      <PField label="Supplier bill no. (optional)" value={billNo} onChangeText={setBillNo} />

      <SectionHead title={isAgri ? 'Products' : 'Medicines'} />
      <VoiceBar
        onSpeech={onSpeech}
        note={voice.note}
        example={`Say "${isAgri ? 'Urea 45' : 'Dolo 650'}, ten ${isAgri ? 'bags' : 'strips'}, MRP thirty, batch AB123", then "next". Check the boxes before saving.`}
      />
      {voice.waiting ? (
        <VoiceChoices
          names={voice.waiting.choices}
          onPick={(id) => {
            const med = voice.waiting?.choices.find((x) => x.id === id);
            if (med) showVoice(choose(current(), med, voiceDeps));
          }}
          onCancel={() => showVoice({ ...current(), waiting: null })}
        />
      ) : null}
      <PSearch
        value={search}
        onChangeText={setSearch}
        placeholder={
          isAgri ? 'Add a product by name, brand or chemical' : 'Add a medicine by brand or salt'
        }
      />
      <PButton
        title="Scan a pack to add it"
        icon="scan"
        variant="soft"
        onPress={() => setScanFor('add')}
      />
      {scanNote ? <Text style={s.sub}>{scanNote}</Text> : null}
      {hits.map((h) => (
        <PCard key={h.id} onPress={() => add(h)}>
          <Text style={s.name}>{h.name}</Text>
          <Text style={s.sub}>
            {[h.genericName, h.strength, h.manufacturer].filter(Boolean).join(' · ')}
          </Text>
        </PCard>
      ))}

      {lines.map((l) => (
        <PCard key={l.uid}>
          <View style={s.row}>
            <Text style={[s.name, { flex: 1 }]}>{l.med.name}</Text>
            <Pressable
              accessibilityLabel={`Remove ${l.med.name}`}
              onPress={() => setLines((x) => x.filter((y) => y.uid !== l.uid))}
              hitSlop={10}
            >
              <Ionicons name="trash-outline" size={20} color={pc.coral} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginVertical: 6 }}>
            {l.med.units
              .filter((u) => u.isPurchaseUnit)
              .map((u) => (
                <Chip
                  key={u.unitId}
                  label={u.code}
                  selected={l.unitId === u.unitId}
                  onPress={() => set(l.uid, { unitId: u.unitId, unitCode: u.code })}
                />
              ))}
          </View>
          <View style={w.phone ? undefined : { flexDirection: 'row', gap: 12 }}>
            <PField
              style={{ flex: 1 }}
              label={`Quantity (${l.unitCode})`}
              value={l.quantity}
              onChangeText={(t) => set(l.uid, { quantity: t.replace(/[^0-9.]/g, '') })}
              keyboardType="decimal-pad"
            />
            <PField
              style={{ flex: 1 }}
              label={`Free (${l.unitCode})`}
              value={l.free}
              onChangeText={(t) => set(l.uid, { free: t.replace(/[^0-9.]/g, '') })}
              keyboardType="decimal-pad"
              hint="Given free by the supplier"
            />
          </View>
          <View style={w.phone ? undefined : { flexDirection: 'row', gap: 12 }}>
            <PField
              style={{ flex: 1 }}
              label={`Cost per ${l.unitCode}`}
              value={l.cost}
              onChangeText={(t) => set(l.uid, { cost: t.replace(/[^0-9.]/g, '') })}
              keyboardType="decimal-pad"
            />
            <PField
              style={{ flex: 1 }}
              label={`MRP of one ${l.unitCode}`}
              value={l.mrp}
              onChangeText={(t) => set(l.uid, { mrp: t.replace(/[^0-9.]/g, '') })}
              keyboardType="decimal-pad"
              hint="As printed on the pack"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Scan the pack of ${l.med.name} to fill batch and expiry`}
            onPress={() => setScanFor(l.uid)}
            hitSlop={6}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}
          >
            <Ionicons name="scan" size={18} color={pc.teal} />
            <Text style={[s.sub, { color: pc.teal, fontWeight: '700' }]}>
              Scan pack for batch and expiry
            </Text>
          </Pressable>
          <View style={w.phone ? undefined : { flexDirection: 'row', gap: 12 }}>
            <PField
              style={{ flex: 1 }}
              label="Batch no."
              value={l.batch}
              onChangeText={(t) => set(l.uid, { batch: t.toUpperCase() })}
              autoCapitalize="characters"
            />
            <MonthField
              style={{ flex: 1 }}
              look="pharmacy"
              label={
                l.med.kind === 'SEED'
                  ? 'Valid up to (germination test)'
                  : noExpiry(l)
                    ? 'Expiry (optional)'
                    : 'Expiry'
              }
              optional={noExpiry(l)}
              value={l.expiry}
              onChange={(t) => set(l.uid, { expiry: t })}
            />
            <MonthField
              style={{ flex: 1 }}
              look="pharmacy"
              label="Made"
              kind="made"
              optional
              value={l.mfd}
              onChange={(t) => set(l.uid, { mfd: t })}
              placeholder="optional"
            />
          </View>
          <View style={w.phone ? undefined : { flexDirection: 'row', gap: 12 }}>
            <DiscountField
              style={{ flex: 1 }}
              look="pharmacy"
              label="Discount on this line"
              value={l.discount}
              onChange={(t) => set(l.uid, { discount: t })}
              base={lineBase(l).gt(0) ? lineBase(l).toFixed(2) : null}
              hint="Total off for the whole line"
            />
            <PField
              style={{ flex: 1 }}
              label="GST (%)"
              value={l.gst}
              onChangeText={(t) => set(l.uid, { gst: t.replace(/[^0-9.]/g, '') })}
              keyboardType="decimal-pad"
              hint="As on the supplier's bill"
            />
          </View>
        </PCard>
      ))}
      {lines.length > 0 ? (
        <PCard>
          <PField
            label="Freight and other costs (₹, optional)"
            value={freight}
            onChangeText={(t) => setFreight(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            hint="Shared across the lines to give each medicine its true cost."
          />
          <PField label="Notes (optional)" value={notes} onChangeText={setNotes} />
          <Text style={s.sub}>
            Items {formatINR(subtotal.toFixed(2))} + GST {formatINR(gstTotal.toFixed(2))}
            {extra.gt(0) ? ` + costs ${formatINR(extra.toFixed(2))}` : ''}
          </Text>
        </PCard>
      ) : null}
      <BarcodeScannerModal
        visible={scanFor !== null}
        title={scanFor === 'add' ? 'Scan a medicine pack' : 'Scan the pack'}
        hint="Point the camera at the QR code or barcode on the strip or box."
        onScanned={(code) => void onPackScanned(parseLabelCode(code))}
        onLabelRead={(l) => void onPackScanned(l)}
        needsPackDetails
        // a label photo has no product code, so on its own it cannot choose the medicine
        labelAfterCodeOnly={scanFor === 'add'}
        onClose={() => setScanFor(null)}
      />
      <SupplierSheet
        visible={supplierOpen}
        onClose={() => setSupplierOpen(false)}
        onPick={(x) => {
          setSupplier(x);
          setSupplierOpen(false);
        }}
      />
    </PScreen>
  );
}

function SupplierSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (s: Supplier) => void;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Supplier[]>([]);
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      getData<Supplier[]>(
        `/suppliers${query({ q: q.trim() || undefined, isActive: true, pageSize: 20 })}`,
      )
        .then(setRows)
        .catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [visible, q]);
  return (
    <Sheet
      visible={visible}
      title="Supplier"
      onClose={onClose}
      footer={
        <PButton
          title="Add a new supplier"
          variant="soft"
          icon="add"
          onPress={() => router.push('/supplier-new')}
        />
      }
    >
      <PSearch value={q} onChangeText={setQ} placeholder="Search supplier" />
      {rows.map((r) => (
        <PCard key={r.id} onPress={() => onPick(r)}>
          <Text style={s.name}>{r.name}</Text>
          {r.phone ? <Text style={s.sub}>{r.phone}</Text> : null}
        </PCard>
      ))}
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  total: { fontSize: 24, fontWeight: '800', color: pc.ink, letterSpacing: -0.5 },
});
