import { DateField, MonthField } from '@/components/DatePicker';
import Decimal from 'decimal.js';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  ADD_REASONS,
  REMOVE_REASONS,
  type StockForm,
  buildStockRequest,
  validateStockForm,
} from '@ksms/validation';
import { getData } from '@/api/client';
import type { ProductDetail, StockDetail } from '@/api/types';
import { expiryFromTyped, stockText } from '@/pharmacy/stock-text';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { SupplierPicker } from '@/components/SupplierPicker';
import {
  type LabelScan,
  hasPackDetails,
  parseLabelCode,
  scanProblem,
  scanSummary,
} from '@/utils/label-scan';
import { Button, Choice, ErrorText, Field, FormHeader, Loading, Screen } from '@/components/ui';
import { icons } from '@/theme/art';
import { colors } from '@/theme/colors';
import { useLoad } from '@/hooks/useLoad';
import { useSubmit } from '@/hooks/useSubmit';
import { formatDate, trimZeros } from '@/utils/format';
import { buyingFeedback } from '@/utils/buying';
import { VoiceBar } from '@/voice/VoiceBar';
import { useFormVoice } from '@/voice/useFormVoice';
import type { VoiceBoxes } from '@/voice/single-item';

type Mode = 'OPENING' | 'ADD' | 'REMOVE';
const TITLES: Record<Mode, string> = {
  OPENING: 'Opening stock',
  ADD: 'Add stock',
  REMOVE: 'Remove stock',
};

export default function StockAdjustScreen() {
  const {
    productId,
    mode: rawMode,
    reason: presetReason,
    batchId: presetBatch,
    qty: presetQty,
  } = useLocalSearchParams<{
    productId: string;
    mode: string;
    reason?: string;
    batchId?: string;
    qty?: string;
  }>();
  const mode: Mode = rawMode === 'OPENING' || rawMode === 'REMOVE' ? rawMode : 'ADD';
  const {
    data,
    loading,
    error: loadError,
  } = useLoad(async () => {
    const [product, stock, drug] = await Promise.all([
      getData<ProductDetail>(`/products/${productId}`),
      getData<StockDetail>(`/inventory/balances/${productId}`),
      // a medicine has drug details; a grocery product does not
      getData<{ genericName: string } | null>(`/pharmacy/products/${productId}/drug`).catch(
        () => null,
      ),
    ]);
    return { product, stock, isMedicine: !!drug };
  }, [productId]);

  const { run, busy, error, setError } = useSubmit();
  const [unitId, setUnitId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(presetQty ?? '');
  // medicines: strips and loose tablets typed together (null = not typed yet)
  const [strips, setStrips] = useState<string | null>(null);
  const [loose, setLoose] = useState<string | null>(null);
  const [unitCost, setUnitCost] = useState('');
  const [costTouched, setCostTouched] = useState(false);
  const [reason, setReason] = useState<string>(
    presetReason ?? (mode === 'REMOVE' ? 'DAMAGE' : mode === 'ADD' ? 'RECEIVED' : ''),
  );
  const [mrp, setMrp] = useState('');
  const [madeOn, setMadeOn] = useState('');
  const [notes, setNotes] = useState('');
  const [batchId, setBatchId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const voice = useFormVoice();

  if (loading) return <Loading />;
  if (!data) return <ErrorText message={loadError ?? 'Could not load this product.'} />;
  const { product, stock, isMedicine } = data;
  const tracked = product.trackBatch || product.trackExpiry;
  // a medicine sold by the strip and loose: count both at once, price per strip
  const pack = isMedicine
    ? product.conversions
        .filter((c) => !c.isBase && new Decimal(c.factorToBase).gt(1))
        .sort((a, b) => new Decimal(b.factorToBase).comparedTo(a.factorToBase))[0]
    : undefined;
  const packFactor = new Decimal(pack?.factorToBase ?? '1');
  const chosenUnit = pack ? product.baseUnit.id : (unitId ?? product.baseUnit.id);
  const unit = product.conversions.find((c) => c.unitId === chosenUnit);
  // the unit prices are typed in: one strip for a split medicine, else the chosen unit
  const priceUnit = pack ?? unit;
  const factor = new Decimal(priceUnit?.factorToBase ?? '1');
  // a preset quantity (e.g. writing off a batch) is in loose units; show it as strips + loose
  const preset = new Decimal(/^\d+(\.\d+)?$/.test(presetQty ?? '') ? presetQty! : '0');
  const stripsText =
    strips ?? (pack && preset.gt(0) ? preset.div(packFactor).floor().toFixed() : '');
  const looseText =
    loose ??
    (pack && preset.gt(0)
      ? preset.minus(preset.div(packFactor).floor().mul(packFactor)).toFixed()
      : '');
  const numOk = (v: string) => v.trim() === '' || /^\d{1,9}(\.\d{1,3})?$/.test(v.trim());
  const splitQty =
    pack && numOk(stripsText) && numOk(looseText)
      ? new Decimal(stripsText.trim() || '0').mul(packFactor).plus(looseText.trim() || '0')
      : null;
  const qtyText = pack ? (splitQty && splitQty.gt(0) ? splitQty.toFixed() : '') : quantity;
  // a delivery or opening stock needs the real buying price; corrections may use the average
  const needsCost = mode === 'OPENING' || (mode === 'ADD' && reason === 'RECEIVED');
  // last buying price, so the user only confirms it (in the chosen unit, to the paisa)
  const lastBase = stock.lastBuyingCost ?? null;
  const suggested =
    lastBase && new Decimal(lastBase).gt(0)
      ? new Decimal(lastBase).mul(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
      : '';
  const costText = costTouched ? unitCost : needsCost ? suggested : '';
  // selling price of one chosen unit: its own price, or the base price times the unit size
  const priceUnitId = priceUnit?.unitId ?? chosenUnit;
  const priceCode = priceUnit?.unitCode ?? 'unit';
  const ownPrice = product.prices.find(
    (p) => p.isActive && p.unitId === priceUnitId && new Decimal(p.quantity).eq(1),
  );
  const basePrice = product.prices.find(
    (p) => p.isActive && p.unitId === product.baseUnit.id && new Decimal(p.quantity).eq(1),
  );
  // a medicine sells at the batch's MRP, so the buying price is checked against the MRP typed here
  const mrpOk = /^\d{1,9}(\.\d{1,2})?$/.test(mrp.trim()) && new Decimal(mrp.trim()).gt(0);
  const sellingPrice = isMedicine
    ? mrpOk
      ? mrp.trim()
      : null
    : ownPrice
      ? ownPrice.price
      : basePrice
        ? new Decimal(basePrice.price)
            .mul(factor)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toFixed(2)
        : null;
  const feedback = buyingFeedback(costText, sellingPrice, `each ${priceCode}`);

  // medicines type dates as MM/YYYY (the last day of the month is the expiry)
  /** Fill batch / dates / MRP from a scanned code or a label photo; the user checks them. */
  function fillFromScan(l: LabelScan) {
    if (hasPackDetails(l)) {
      if (l.batch) setBatchNumber(l.batch);
      const exp = isMedicine ? l.expiry : l.expiryIso;
      if (exp) setExpiryDate(exp);
      if (isMedicine && l.made) setMadeOn(l.made);
      if (isMedicine && l.mrp) setMrp(l.mrp);
      setScanNote(scanSummary(l));
    } else {
      setScanNote(null);
      setError(
        scanProblem(l) ?? 'That code has no batch or expiry on it. Type them from the pack.',
      );
    }
    setScanning(false);
  }

  const typedExpiry = isMedicine ? (expiryFromTyped(expiryDate) ?? '') : expiryDate;
  const madeIso = madeOn ? expiryFromTyped(madeOn) : null;

  const form: StockForm = {
    mode,
    productId: product.id,
    unitId: chosenUnit,
    priceUnitId,
    quantity: qtyText,
    unitCost: costText,
    reason,
    notes,
    // only one batch to take from: use it without asking
    batchId: batchId || presetBatch || (stock.batches.length === 1 ? stock.batches[0]!.id : ''),
    batchNumber,
    expiryDate: typedExpiry,
    needsMrp: isMedicine,
    mrp,
    ...(madeIso ? { manufacturedOn: `${madeIso.slice(0, 8)}01` } : {}),
    tracked,
    supplierId,
    sellingPrice,
  };

  const batchBoxes = tracked && mode !== 'REMOVE';
  const spoken: VoiceBoxes = {
    number: {
      quantity: (v, said) => {
        if (pack) {
          if (!said || said === pack.unitCode) return setStrips(v);
          if (said === product.baseUnit.code) return setLoose(v);
          return `This is counted in ${pack.unitCode} and ${product.baseUnit.code}, not ${said}.`;
        }
        if (!said) return setQuantity(v);
        const match = product.conversions.find((x) => x.unitCode === said);
        if (!match) return `${product.name} is not counted in ${said}.`;
        setUnitId(match.unitId);
        setQuantity(v);
      },
      ...(mode !== 'REMOVE'
        ? {
            cost: (v: string) => {
              setCostTouched(true);
              setUnitCost(v);
            },
          }
        : {}),
      ...(batchBoxes && isMedicine ? { mrp: (v: string) => setMrp(v) } : {}),
    },
    ...(batchBoxes
      ? {
          batch: setBatchNumber,
          expiry: (v: string) => setExpiryDate(isMedicine ? v : (expiryFromTyped(v) ?? '')),
        }
      : {}),
    ...(batchBoxes && isMedicine ? { made: setMadeOn } : {}),
  };

  async function save() {
    if (pack && !splitQty)
      return setError('Enter strips and loose as whole numbers, like 5 and 3.');
    if (isMedicine && mode !== 'REMOVE' && expiryDate.trim() && !typedExpiry)
      return setError('Enter the expiry as MM/YYYY, like 07/2027.');
    if (isMedicine && madeOn.trim() && !madeIso)
      return setError('Enter the manufacture date as MM/YYYY, or leave it empty.');
    const problem = validateStockForm(form);
    if (problem) return setError(problem);
    const { path, body } = buildStockRequest(form);
    const result = await run(path, body);
    if (result) router.back();
  }

  return (
    <Screen
      footer={<Button title={`Save ${TITLES[mode].toLowerCase()}`} onPress={save} busy={busy} />}
    >
      <Stack.Screen options={{ title: `${TITLES[mode]}: ${product.name}` }} />
      <FormHeader
        art={icons.stockAdjust}
        title={TITLES[mode]}
        note={`Now in stock: ${
          pack
            ? stockText(stock.quantityOnHand, stock.baseUnitCode, [
                { code: pack.unitCode, factorToBase: pack.factorToBase },
              ])
            : `${trimZeros(stock.quantityOnHand)} ${stock.baseUnitCode}`
        }`}
      />
      <VoiceBar
        onSpeech={(text, final) => voice.apply(spoken, text, final)}
        note={voice.note}
        example={
          mode === 'REMOVE'
            ? 'Say how many, for example "quantity five".'
            : 'Say "quantity ten, buying price forty".'
        }
      />

      {pack ? (
        <>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field
                label={`Full ${pack.unitCode.toLowerCase()}s`}
                value={stripsText}
                onChangeText={(t) => setStrips(t.replace(/[^0-9.]/g, ''))}
                keyboardType="number-pad"
                placeholder="0"
                autoFocus
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label={`Loose ${product.baseUnit.code.toLowerCase()}s`}
                value={looseText}
                onChangeText={(t) => setLoose(t.replace(/[^0-9.]/g, ''))}
                keyboardType="number-pad"
                placeholder="0"
              />
            </View>
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: -6, marginBottom: 12 }}>
            {`1 ${pack.unitCode} = ${trimZeros(pack.factorToBase)} ${product.baseUnit.code}.`}
            {splitQty && splitQty.gt(0)
              ? ` Total ${splitQty.toFixed()} ${product.baseUnit.code}.`
              : ' A cut strip goes in Loose.'}
          </Text>
        </>
      ) : (
        <>
          {product.conversions.length > 1 ? (
            <Choice
              label="Unit"
              options={product.conversions.map((c) => ({ key: c.unitId, label: c.unitCode }))}
              value={chosenUnit}
              onChange={setUnitId}
            />
          ) : null}
          <Field
            label={`How many${unit ? ` (${unit.unitCode})` : ''}`}
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="decimal-pad"
            placeholder="e.g. 25"
            autoFocus
            hint={
              unit && !unit.isBase
                ? `1 ${unit.unitCode} = ${trimZeros(unit.factorToBase)} ${product.baseUnit.code}`
                : undefined
            }
          />
        </>
      )}

      {mode === 'ADD' ? (
        <Choice
          label="Reason"
          options={ADD_REASONS.map((r) => ({ key: r.key, label: r.label }))}
          value={reason}
          onChange={setReason}
        />
      ) : null}
      {mode !== 'REMOVE' ? (
        <Field
          label={`Buying price of one ${priceCode} (₹${needsCost ? '' : ', optional'})`}
          value={costText}
          onChangeText={(v) => {
            setCostTouched(true);
            setUnitCost(v);
          }}
          keyboardType="decimal-pad"
          placeholder="e.g. 40.50"
          error={feedback.error}
          hint={
            !needsCost && !costText
              ? 'Leave empty to use the current average cost.'
              : costText && costText === suggested && !costTouched
                ? `Last time you paid ₹${suggested}. Change it if the price changed. ${feedback.hint}`
                : feedback.hint
          }
        />
      ) : null}

      {mode === 'REMOVE' ? (
        <Choice
          label="Reason"
          options={REMOVE_REASONS.map((r) => ({ key: r.key, label: r.label }))}
          value={reason}
          onChange={setReason}
        />
      ) : null}

      {tracked && mode === 'REMOVE' ? (
        stock.batches.length > 1 ? (
          <Choice
            label="From which batch"
            options={stock.batches.map((b) => ({
              key: b.id,
              label: `${b.batchNumber}${b.expiryDate ? ` · ${formatDate(b.expiryDate)}` : ''} (${trimZeros(b.quantity)})`,
            }))}
            value={batchId || presetBatch || ''}
            onChange={setBatchId}
          />
        ) : stock.batches.length === 0 ? (
          <ErrorText message="There are no batches with stock to remove from." />
        ) : null
      ) : null}

      {tracked && mode !== 'REMOVE' ? (
        <>
          <Button
            title="Scan the pack for batch and expiry"
            variant="secondary"
            icon="scan"
            onPress={() => setScanning(true)}
          />
          {scanNote ? (
            <Text style={{ color: colors.textMuted, fontSize: 13, marginBottom: 10 }}>
              {scanNote}
            </Text>
          ) : null}
          <Field
            label="Batch number"
            value={batchNumber}
            onChangeText={setBatchNumber}
            autoCapitalize="characters"
            placeholder="e.g. B-2611"
          />
          {isMedicine ? (
            <MonthField label="Expiry" value={expiryDate} onChange={setExpiryDate} />
          ) : (
            <DateField
              label="Expiry date"
              value={expiryDate}
              onChange={setExpiryDate}
              quick="future"
            />
          )}
          {isMedicine ? (
            <>
              <Field
                label={`MRP of one ${priceCode} (₹)`}
                value={mrp}
                onChangeText={setMrp}
                keyboardType="decimal-pad"
                placeholder="As printed on the pack"
                hint={
                  pack && mrpOk
                    ? `One loose ${product.baseUnit.code} sells at ₹${new Decimal(mrp.trim())
                        .div(packFactor)
                        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
                        .toFixed(2)} (MRP ÷ ${trimZeros(pack.factorToBase)}).`
                    : 'Bills sell at this MRP, less the usual discount.'
                }
              />
              <MonthField
                label="Made (optional)"
                kind="made"
                optional
                value={madeOn}
                onChange={setMadeOn}
              />
            </>
          ) : null}
        </>
      ) : null}

      {mode !== 'REMOVE' ? <SupplierPicker value={supplierId} onChange={setSupplierId} /> : null}

      {mode !== 'OPENING' ? (
        showNote || notes ? (
          <Field
            label="Note"
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. found behind the shelf"
            autoFocus
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowNote(true)}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ color: colors.primary, fontWeight: '700' }}>+ Add a note</Text>
          </Pressable>
        )
      ) : null}

      <ErrorText message={error} />
      <BarcodeScannerModal
        visible={scanning}
        title="Scan the pack"
        hint="Point the camera at the QR code or barcode on the pack."
        onScanned={(code) => fillFromScan(parseLabelCode(code))}
        onLabelRead={fillFromScan}
        needsPackDetails={tracked}
        onClose={() => setScanning(false)}
      />
    </Screen>
  );
}
