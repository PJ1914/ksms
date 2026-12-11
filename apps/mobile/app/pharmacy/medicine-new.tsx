import { VoiceBar } from '@/voice/VoiceBar';
import { useFormVoice } from '@/voice/useFormVoice';
import type { VoiceBoxes } from '@/voice/single-item';
import { MonthField } from '@/components/DatePicker';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getData, newKey, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { SupplierPicker } from '@/components/SupplierPicker';
import { Button, Card, Choice, CONTENT_MAX, ErrorText, Field, FormHeader } from '@/components/ui';
import { type CatalogueMedicine, saltLine, scheduleAdvice } from '@/pharmacy/catalogue';
import { CatalogueSuggest, clearCatalogueCache } from '@/pharmacy/CatalogueSuggest';
import { expiryFromTyped } from '@/pharmacy/stock-text';
import { icons } from '@/theme/art';
import { colors } from '@/theme/colors';
import { buyingFeedback } from '@/utils/buying';
import { formatINR } from '@/utils/currency';
import { type LabelScan, parseLabelCode, scanProblem, scanSummary } from '@/utils/label-scan';
import { friendlyError } from '@/utils/errors';

const FORMS = [
  { key: 'TABLET', label: 'Tablet' },
  { key: 'CAPSULE', label: 'Capsule' },
  { key: 'SYRUP', label: 'Syrup' },
  { key: 'INJECTION', label: 'Injection' },
  { key: 'OINTMENT', label: 'Ointment' },
  { key: 'OTHER', label: 'Other' },
] as const;
type Form = (typeof FORMS)[number]['key'];
const SCHEDULES = [
  { key: 'NONE', label: 'OTC / none' },
  { key: 'G', label: 'G' },
  { key: 'H', label: 'H' },
  { key: 'H1', label: 'H1' },
  { key: 'C', label: 'C' },
  { key: 'X', label: 'X' },
] as const;
type Schedule = (typeof SCHEDULES)[number]['key'];
const GST_RATES = [
  { key: '0', label: '0%' },
  { key: '5', label: '5%' },
  { key: '12', label: '12%' },
  { key: '18', label: '18%' },
] as const;
type Gst = (typeof GST_RATES)[number]['key'];

const BARCODE_RE = /^[A-Za-z0-9._-]{3,64}$/;
const money = (v: string) => /^\d{1,9}(\.\d{1,2})?$/.test(v.trim()) && new Decimal(v.trim()).gt(0);
const whole = (v: string) => v.trim() === '' || /^\d{1,9}$/.test(v.trim());
const digits = (t: string) => t.replace(/\D/g, '');
const decimals = (t: string) => t.replace(/[^0-9.]/g, '');

interface Created {
  id: string;
  name: string;
  units: { unitId: string; unitCode: string }[];
}

/**
 * Add a medicine the way a product is added in a kirana: name, how it is packed, its prices (MRP, what you
 * sell at, what you paid) and what is on the shelf right now as full strips + loose tablets.
 */
export default function NewMedicineScreen() {
  const { can } = useAuth();
  const canStock = can('stock.adjust');
  const params = useLocalSearchParams<{ barcode?: string }>();
  const [name, setName] = useState('');
  const voice = useFormVoice();
  const [genericName, setGenericName] = useState('');
  const [strength, setStrength] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [form, setForm] = useState<Form>('TABLET');
  const [pack, setPack] = useState('10');
  const [schedule, setSchedule] = useState<Schedule>('NONE');
  // a medicine picked from the shared list; its schedule must be confirmed, never silently "none"
  const [picked, setPicked] = useState<CatalogueMedicine | null>(null);
  const [scheduleConfirmed, setScheduleConfirmed] = useState(true);
  const [barcode, setBarcode] = useState(params.barcode ?? '');
  const [barcodeOwner, setBarcodeOwner] = useState<{ id: string; name: string } | null>(null);
  // prices, all per strip (or per piece for syrups and the like)
  const [mrp, setMrp] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [cost, setCost] = useState('');
  // stock on the shelf now: full strips + loose tablets
  const [strips, setStrips] = useState('');
  const [loose, setLoose] = useState('');
  const [batch, setBatch] = useState('');
  const [expiry, setExpiry] = useState('');
  const [mfd, setMfd] = useState('');
  const [supplierId, setSupplierId] = useState('');
  // more details
  const [more, setMore] = useState(false);
  const [gst, setGst] = useState<Gst>('12');
  const [hsn, setHsn] = useState('3004');
  const [minStock, setMinStock] = useState('');
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState<string>('');

  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  // a retry after a failed stock step must not create the medicine twice
  const created = useRef<Created | null>(null);
  const key = useRef(newKey());
  const stockKey = useRef<string | null>(null);

  useEffect(() => {
    getData<{ id: string; name: string }[]>('/categories')
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  // warn as soon as the barcode is on another product, not only after Save
  useEffect(() => {
    const code = barcode.trim();
    setBarcodeOwner(null);
    if (!BARCODE_RE.test(code)) return;
    let stale = false;
    const timer = setTimeout(() => {
      getData<{ product: { id: string; name: string } }>(
        `/products/by-barcode/${encodeURIComponent(code)}`,
      )
        .then((r) => {
          if (!stale && r.product.id !== created.current?.id)
            setBarcodeOwner({ id: r.product.id, name: r.product.name });
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [barcode]);

  // typing a different name after a pick: keep what was filled, but stop treating it as the picked medicine
  useEffect(() => {
    if (picked && name.trim() !== picked.name.slice(0, 150)) setPicked(null);
  }, [name, picked]);

  /** Fill the form from the shared medicine list. Prices, batch and expiry stay with the shop. */
  function applyPick(m: CatalogueMedicine) {
    setPicked(m);
    setName(m.name.slice(0, 150));
    setGenericName(m.genericName ?? '');
    setStrength(m.strength ?? '');
    setManufacturer(m.company ?? '');
    setForm(m.form);
    if ((m.form === 'TABLET' || m.form === 'CAPSULE') && m.packQuantity) {
      setPack(String(m.packQuantity));
    }
    if (m.scheduleSuggestion) {
      setSchedule(m.scheduleSuggestion.schedule);
      setScheduleConfirmed(true);
    } else {
      setScheduleConfirmed(false);
    }
    setError(null);
  }

  const counted = form === 'TABLET' || form === 'CAPSULE';
  const packN = counted ? Number(pack || '0') : 1;
  const looseWord = form === 'CAPSULE' ? 'capsule' : 'tablet';
  const packWord = counted ? 'strip' : form === 'SYRUP' ? 'bottle' : 'piece';

  /** Fill the form from a scanned code or a label photo; nothing is saved, the user checks it. */
  function fillFromScan(l: LabelScan) {
    if (l.barcode) setBarcode(l.barcode);
    if (l.batch) setBatch(l.batch);
    if (l.expiry) setExpiry(l.expiry);
    if (l.made) setMfd(l.made);
    if (l.mrp) setMrp(l.mrp);
    // "MRP ... PER 15 TABS": the MRP is for a strip of that many
    if (l.packSize && counted) setPack(l.packSize);
    setScanNote(scanSummary(l));
    setError(scanProblem(l));
    setScanning(false);
  }

  // what one strip and one loose tablet sell for: the selling price if typed, else the MRP
  const mrpOk = money(mrp);
  const sellOk = money(sellPrice);
  const sellsAt = sellOk ? sellPrice.trim() : mrpOk ? mrp.trim() : null;
  const sellAboveMrp = sellOk && mrpOk && new Decimal(sellPrice.trim()).gt(mrp.trim());
  const discount =
    sellOk && mrpOk && !sellAboveMrp
      ? new Decimal(mrp.trim())
          .minus(sellPrice.trim())
          .div(mrp.trim())
          .mul(100)
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      : null;
  const loosePrice =
    counted && sellsAt && packN >= 1
      ? new Decimal(sellsAt).div(packN).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
      : null;
  const feedback = buyingFeedback(cost, sellsAt, `each ${packWord}`);

  const totalBase =
    whole(strips) && whole(loose)
      ? new Decimal(strips.trim() || '0').mul(packN).plus(loose.trim() || '0')
      : null;
  const hasStock = canStock && (strips.trim() !== '' || loose.trim() !== '');

  function problem(): string | null {
    if (name.trim().length < 2) return 'Enter the brand name.';
    if (genericName.trim().length < 2) return 'Enter the salt (generic name), like Paracetamol.';
    if (!scheduleConfirmed)
      return 'Choose the schedule printed on the pack (OTC / none if it has no Rx mark).';
    if (counted && !(packN >= 1 && packN <= 1000))
      return `Enter how many ${looseWord}s are in one strip.`;
    if (mrp.trim() && !mrpOk) return 'Enter the MRP like 45 or 45.50.';
    if (sellPrice.trim() && !sellOk) return 'Enter the selling price like 40 or 40.50.';
    if (sellPrice.trim() && !mrpOk) return 'Enter the MRP too, so the discount can be worked out.';
    if (sellAboveMrp) return 'The selling price cannot be more than the MRP.';
    if (barcodeOwner)
      return `This barcode is already on "${barcodeOwner.name}". Use a different barcode or leave it empty.`;
    if (!/^\d{4,8}$/.test(hsn)) return 'HSN code is 4 to 8 digits.';
    if (!hasStock) return null;
    if (!totalBase) return `Enter full ${packWord}s and loose ${looseWord}s as whole numbers.`;
    if (totalBase.lte(0)) return 'Enter how many are in stock, or leave both empty.';
    if (!mrpOk) return `Enter the MRP printed on one ${packWord}.`;
    if (!money(cost)) return `Enter what you paid for one ${packWord}.`;
    if (feedback.error) return feedback.error;
    if (!batch.trim()) return 'Enter the batch number printed on the strip.';
    if (!expiryFromTyped(expiry)) return 'Enter the expiry as MM/YYYY, like 07/2027.';
    if (mfd.trim() && !expiryFromTyped(mfd)) return 'Enter the manufacture date as MM/YYYY.';
    return null;
  }

  async function save(another: boolean) {
    const bad = problem();
    if (bad) return setError(bad);
    setBusy(true);
    setError(null);
    try {
      if (!created.current) {
        const r = await postData<{ id: string; name: string }>(
          '/pharmacy/medicines',
          {
            name: name.trim(),
            genericName: genericName.trim(),
            form,
            schedule,
            gstRatePercent: gst,
            hsnCode: hsn,
            ...(strength.trim() ? { strength: strength.trim() } : {}),
            ...(manufacturer.trim() ? { manufacturer: manufacturer.trim() } : {}),
            ...(picked?.dosageForm && picked.form === form
              ? { dosageForm: picked.dosageForm.slice(0, 60) }
              : {}),
            ...(picked?.packLabel && picked.form === form
              ? { packSize: picked.packLabel.slice(0, 60) }
              : {}),
            ...(counted ? { packQuantity: packN } : {}),
            ...(discount && discount.gt(0) ? { defaultDiscountPercent: discount.toFixed() } : {}),
            ...(barcode.trim() ? { barcode: barcode.trim() } : {}),
            ...(minStock.trim() ? { minStockLevel: minStock.trim() } : {}),
            ...(categoryId ? { categoryId } : {}),
          },
          key.current,
        );
        const detail = await getData<{ conversions: { unitId: string; unitCode: string }[] }>(
          `/products/${r.id}`,
        );
        clearCatalogueCache();
        created.current = { id: r.id, name: r.name, units: detail.conversions };
      }
      const made = created.current;
      if (hasStock && totalBase) {
        // the count goes in loose units; the prices are for one strip (or one piece)
        const baseCode = counted ? (form === 'TABLET' ? 'TAB' : 'CAP') : 'PCS';
        const base = made.units.find((u) => u.unitCode === baseCode);
        const priced = counted ? made.units.find((u) => u.unitCode === 'STRIP') : base;
        if (!base || !priced) throw new Error(`This medicine has no ${baseCode} unit`);
        stockKey.current ??= newKey();
        await postData(
          '/inventory/opening-stock',
          {
            productId: made.id,
            unitId: base.unitId,
            quantity: totalBase.toFixed(),
            ...(priced.unitId !== base.unitId ? { priceUnitId: priced.unitId } : {}),
            unitCost: cost.trim(),
            mrp: mrp.trim(),
            batchNumber: batch.trim().toUpperCase(),
            expiryDate: expiryFromTyped(expiry)!,
            ...(mfd.trim() ? { manufacturedOn: `${expiryFromTyped(mfd)!.slice(0, 8)}01` } : {}),
            ...(supplierId ? { supplierId } : {}),
          },
          stockKey.current,
        );
      }
      key.current = newKey();
      created.current = null;
      stockKey.current = null;
      if (another) {
        setSavedCount((n) => n + 1);
        setPicked(null);
        setScheduleConfirmed(true);
        setName('');
        setStrength('');
        setBarcode('');
        setMrp('');
        setSellPrice('');
        setCost('');
        setStrips('');
        setLoose('');
        setBatch('');
        setExpiry('');
        setScanNote(null);
        setMfd('');
        setSupplierId('');
        setBusy(false);
      } else {
        router.replace({ pathname: '/pharmacy/medicine/[id]', params: { id: made.id } } as never);
      }
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  const spoken: VoiceBoxes = {
    name: { value: name, set: setName },
    number: {
      mrp: (v) => setMrp(decimals(v)),
      sell: (v) => setSellPrice(decimals(v)),
      cost: (v) => setCost(decimals(v)),
      ...(canStock
        ? {
            quantity: (v: string, said?: string) => {
              if (said === 'TAB' || said === 'CAP') {
                if (!counted) return `This is counted in ${packWord}s, not loose pieces.`;
                return setLoose(digits(v));
              }
              if (said && said !== (counted ? 'STRIP' : packWord.toUpperCase()))
                return `This is counted in ${counted ? 'strip' : packWord}s, not ${said}.`;
              setStrips(digits(v));
            },
          }
        : {}),
    },
    ...(canStock ? { batch: setBatch, expiry: setExpiry, made: setMfd } : {}),
  };

  return (
    <>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        {savedCount > 0 ? (
          <View style={styles.saved}>
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            <Text style={styles.savedText}>
              {savedCount} medicine{savedCount === 1 ? '' : 's'} saved. Add the next one.
            </Text>
          </View>
        ) : (
          <FormHeader
            art={icons.addProduct}
            title="New medicine"
            note="Name, pack, prices and the stock on your shelf."
          />
        )}

        <VoiceBar
          onSpeech={(text, final) => voice.apply(spoken, text, final)}
          note={voice.note}
          example='Say "Dolo 650, MRP thirty, ten strips, batch AB123, expiry March 2027".'
        />

        <Field
          label="Brand name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Dolo 650"
          autoCapitalize="words"
          autoFocus
          hint={picked ? undefined : 'Type 3 letters to pick from the medicine list.'}
        />
        <CatalogueSuggest query={name} hidden={!!picked} onPick={applyPick} />
        {picked ? (
          <View style={styles.picked}>
            <Ionicons name="list-circle" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.pickedText}>
                Filled from the medicine list{picked.company ? ` (${picked.company})` : ''}. Check
                it against the strip.
              </Text>
              {picked.compositionIncomplete ? (
                <Text style={styles.pickedWarn}>
                  The list may be missing a salt for {saltLine(picked) || 'this medicine'}. Check
                  the salts printed on the strip.
                </Text>
              ) : null}
              {picked.inShop ? (
                <Text style={styles.pickedWarn}>
                  A medicine with this name is already in your shop.
                </Text>
              ) : null}
              {picked.discontinued ? (
                <Text style={styles.pickedWarn}>Marked discontinued by the company.</Text>
              ) : null}
            </View>
          </View>
        ) : null}
        <Field
          label="Salt / generic name"
          value={genericName}
          onChangeText={setGenericName}
          placeholder="e.g. Paracetamol"
          autoCapitalize="words"
          hint="Searching by salt finds every brand."
        />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Field
              label="Strength"
              value={strength}
              onChangeText={setStrength}
              placeholder="650 mg"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Company"
              value={manufacturer}
              onChangeText={setManufacturer}
              placeholder="optional"
              autoCapitalize="words"
            />
          </View>
        </View>

        <Choice label="Form" options={FORMS} value={form} onChange={setForm} />
        {counted ? (
          <Field
            label={`${looseWord === 'tablet' ? 'Tablets' : 'Capsules'} in one strip`}
            value={pack}
            onChangeText={(t) => setPack(digits(t))}
            keyboardType="number-pad"
            hint={`Sold by the strip or loose. 1 strip = ${packN || '?'} ${looseWord}s.`}
          />
        ) : (
          <Text style={styles.note}>Counted and sold by the {packWord}.</Text>
        )}

        <View style={styles.barcodeRow}>
          <View style={{ flex: 1 }}>
            <Field
              label="Barcode (optional)"
              value={barcode}
              onChangeText={setBarcode}
              placeholder="Scan or type"
              autoCapitalize="none"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan barcode with camera"
            onPress={() => setScanning(true)}
            style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="barcode-outline" size={24} color={colors.onPrimary} />
          </Pressable>
        </View>
        {scanNote ? (
          <Text style={styles.note}>
            {scanNote}
            {hasStock ? '' : ' Enter the stock on the shelf to see the batch and dates.'}
          </Text>
        ) : null}
        {barcodeOwner ? (
          <Pressable
            accessibilityRole="link"
            onPress={() =>
              router.push({
                pathname: '/pharmacy/medicine/[id]',
                params: { id: barcodeOwner.id },
              } as never)
            }
            style={styles.taken}
          >
            <Ionicons name="alert-circle" size={20} color={colors.danger} />
            <Text style={styles.takenText}>
              Already on <Text style={{ fontWeight: '800' }}>{barcodeOwner.name}</Text>. Tap to open
              it, or use a different barcode.
            </Text>
          </Pressable>
        ) : null}

        <Text style={styles.section}>Prices (for one {packWord})</Text>
        <Card>
          <Field
            label={`MRP of one ${packWord} (₹)`}
            value={mrp}
            onChangeText={(t) => setMrp(decimals(t))}
            keyboardType="decimal-pad"
            placeholder="As printed on the pack"
          />
          <Field
            label={`You sell one ${packWord} at (₹, optional)`}
            value={sellPrice}
            onChangeText={(t) => setSellPrice(decimals(t))}
            keyboardType="decimal-pad"
            placeholder={mrpOk ? `${mrp.trim()} (the MRP)` : 'Leave empty to sell at MRP'}
            error={sellAboveMrp ? 'Cannot be more than the MRP.' : undefined}
            hint={
              discount && discount.gt(0)
                ? `${discount.toDecimalPlaces(2).toFixed()}% off MRP on every bill (also on new batches).`
                : 'Leave empty to sell at the MRP.'
            }
          />
          <Field
            label={`Buying price of one ${packWord} (₹${hasStock ? '' : ', optional'})`}
            value={cost}
            onChangeText={(t) => setCost(decimals(t))}
            keyboardType="decimal-pad"
            placeholder="What you paid the wholesaler"
            error={feedback.error}
            hint={feedback.hint}
          />
          {counted && loosePrice ? (
            <Text style={styles.note}>
              One loose {looseWord} sells at {formatINR(loosePrice)} ({formatINR(sellsAt!)} ÷{' '}
              {packN}).
            </Text>
          ) : null}
          {!hasStock && (mrp.trim() || cost.trim()) ? (
            <Text style={styles.note}>
              MRP and buying price are saved with stock. With no stock now, enter them when it
              arrives.
            </Text>
          ) : null}
        </Card>

        {canStock ? (
          <>
            <Text style={styles.section}>In stock right now (optional)</Text>
            <Card>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Field
                    label={
                      counted ? 'Full strips' : `${packWord[0]!.toUpperCase()}${packWord.slice(1)}s`
                    }
                    value={strips}
                    onChangeText={(t) => setStrips(digits(t))}
                    keyboardType="number-pad"
                    placeholder="0"
                  />
                </View>
                {counted ? (
                  <View style={{ flex: 1 }}>
                    <Field
                      label={`Loose ${looseWord}s`}
                      value={loose}
                      onChangeText={(t) => setLoose(digits(t))}
                      keyboardType="number-pad"
                      placeholder="0"
                    />
                  </View>
                ) : null}
              </View>
              <Text style={styles.note}>
                {counted && totalBase && totalBase.gt(0)
                  ? `Total ${totalBase.toFixed()} ${looseWord}s. A cut strip goes in Loose.`
                  : 'Leave empty to add stock later.'}
              </Text>
              {hasStock ? (
                <>
                  <Field
                    label="Batch no."
                    value={batch}
                    onChangeText={(t) => setBatch(t.toUpperCase())}
                    autoCapitalize="characters"
                    placeholder="e.g. B2611"
                  />
                  <View style={styles.row}>
                    <MonthField
                      style={{ flex: 1 }}
                      label="Expiry"
                      value={expiry}
                      onChange={setExpiry}
                    />
                    <MonthField
                      style={{ flex: 1 }}
                      label="Made (optional)"
                      kind="made"
                      optional
                      value={mfd}
                      onChange={setMfd}
                    />
                  </View>
                  <SupplierPicker value={supplierId} onChange={setSupplierId} />
                </>
              ) : null}
            </Card>
          </>
        ) : null}

        {picked ? (
          <Text style={[styles.note, !scheduleConfirmed && { color: colors.warning }]}>
            {scheduleAdvice(picked)}
          </Text>
        ) : null}
        <Choice
          label={scheduleConfirmed ? 'Schedule' : 'Schedule (choose one)'}
          options={SCHEDULES}
          value={scheduleConfirmed ? schedule : ('' as Schedule)}
          onChange={(s) => {
            setSchedule(s);
            setScheduleConfirmed(true);
          }}
        />
        <Text style={[styles.note, { marginTop: -6 }]}>
          {!scheduleConfirmed
            ? 'Not chosen yet.'
            : schedule === 'H1'
              ? 'Needs a prescription and goes in the H1 register.'
              : schedule === 'X'
                ? 'Needs a prescription and goes in the X register. Switch Schedule X on in Licences & settings first.'
                : schedule === 'H' || schedule === 'C'
                  ? 'Needs a prescription; written to the prescription register.'
                  : 'No prescription needed.'}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore((v) => !v)}
          style={styles.moreToggle}
        >
          <Text style={styles.moreText}>
            {more ? 'Hide more details' : 'More details: GST, HSN, category, low-stock alert'}
          </Text>
          <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primary} />
        </Pressable>
        {more ? (
          <Card>
            <Choice label="GST rate" options={GST_RATES} value={gst} onChange={setGst} />
            <Field
              label="HSN code (4-8 digits)"
              value={hsn}
              onChangeText={(t) => setHsn(digits(t))}
              keyboardType="number-pad"
              maxLength={8}
              hint="Most medicines are 3004. Check the supplier's bill."
            />
            {categories.length > 0 ? (
              <Choice
                label="Category"
                options={[
                  { key: '', label: 'None' },
                  ...categories.map((c) => ({ key: c.id, label: c.name })),
                ]}
                value={categoryId}
                onChange={setCategoryId}
              />
            ) : null}
            <Field
              label={`Remind me when stock is below (${counted ? `${looseWord}s` : `${packWord}s`})`}
              value={minStock}
              onChangeText={(t) => setMinStock(decimals(t))}
              keyboardType="decimal-pad"
              placeholder={counted ? `e.g. ${Math.max(packN, 1) * 5} (5 strips)` : 'e.g. 5'}
              hint="It shows in Low stock, so you know when to order."
            />
          </Card>
        ) : null}

        <ErrorText message={error} />
        <Button
          title="Save medicine"
          icon="checkmark"
          onPress={() => void save(false)}
          busy={busy}
        />
        <Button
          title="Save & add another"
          icon="add"
          variant="secondary"
          onPress={() => void save(true)}
          disabled={busy}
        />
      </ScrollView>
      <BarcodeScannerModal
        visible={scanning}
        title="Scan medicine barcode"
        hint="Point the camera at the barcode or QR code on the strip or box."
        onScanned={(code) => fillFromScan(parseLabelCode(code))}
        onLabelRead={fillFromScan}
        needsPackDetails={canStock}
        onClose={() => setScanning(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
    width: '100%',
    maxWidth: CONTENT_MAX,
    alignSelf: 'center',
  },
  row: { flexDirection: 'row', gap: 12 },
  section: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    marginTop: 8,
    marginBottom: 8,
  },
  note: { color: colors.textMuted, fontSize: 13, marginBottom: 12 },
  barcodeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  scanBtn: {
    marginTop: 26,
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taken: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.dangerSoft,
    borderRadius: 12,
    padding: 10,
    marginTop: -6,
    marginBottom: 12,
  },
  takenText: { flex: 1, color: colors.danger },
  moreToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginBottom: 8,
  },
  moreText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.successSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  savedText: { flex: 1, color: colors.success, fontWeight: '700' },
  picked: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    padding: 10,
    marginTop: -6,
    marginBottom: 14,
  },
  pickedText: { color: colors.text, fontSize: 13 },
  pickedWarn: { color: colors.warning, fontSize: 13, fontWeight: '700', marginTop: 4 },
});
