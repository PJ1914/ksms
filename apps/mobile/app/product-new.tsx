import { DateField } from '@/components/DatePicker';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { getData, newKey, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/auth/session';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { SupplierPicker } from '@/components/SupplierPicker';
import {
  Button,
  Card,
  Choice,
  CONTENT_MAX,
  ErrorText,
  Field,
  FormHeader,
  Segmented,
  useLayout,
} from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { icons } from '@/theme/art';
import { colors, workspace } from '@/theme/colors';
import { buyingFeedback } from '@/utils/buying';
import { friendlyError } from '@/utils/errors';
import { type LabelScan, parseLabelCode, scanProblem, scanSummary } from '@/utils/label-scan';
import { todayInIndia } from '@/utils/today';
import { VoiceBar } from '@/voice/VoiceBar';
import { useFormVoice } from '@/voice/useFormVoice';
import { expiryFromTyped } from '@/pharmacy/stock-text';
import type { VoiceBoxes } from '@/voice/single-item';
import {
  SELL_BY,
  type SellBy,
  type UnitRow,
  buildOpeningStockPayload,
  buildProductPayload,
  validateProductForm,
} from '@ksms/validation';

const GST_RATES = [
  { key: 'NONE', label: 'No GST' },
  { key: '5', label: '5%' },
  { key: '12', label: '12%' },
  { key: '18', label: '18%' },
  { key: '28', label: '28%' },
] as const;

const EXPIRY_CHOICES = [
  { key: 'no', label: 'No expiry' },
  { key: 'yes', label: 'Has expiry date' },
] as const;

const BARCODE_RE = /^[A-Za-z0-9._-]{3,64}$/;

export default function NewProductScreen() {
  const { can } = useAuth();
  const wide = useLayout().mode !== 'phone';
  const params = useLocalSearchParams<{ barcode?: string }>();
  const [name, setName] = useState('');
  const [sellBy, setSellBy] = useState<SellBy>('PCS');
  const [more, setMore] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [price, setPrice] = useState('');
  const voice = useFormVoice();
  const [mrp, setMrp] = useState('');
  const [barcode, setBarcode] = useState(params.barcode ?? '');
  const [openingQuantity, setOpeningQuantity] = useState('');
  const [openingCost, setOpeningCost] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [gstRate, setGstRate] = useState<string>('NONE');
  const [hsnCode, setHsnCode] = useState('');
  const [minStockLevel, setMinStockLevel] = useState('');
  const [expiry, setExpiry] = useState<'no' | 'yes'>('no');
  const [expiryDate, setExpiryDate] = useState('');
  /** Another product that already has the typed barcode (checked as you type or scan). */
  const [barcodeOwner, setBarcodeOwner] = useState<{ id: string; name: string } | null>(null);
  const [units, setUnits] = useState<UnitRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If product creation succeeded but opening-stock failed on a bad signal, retrying won't duplicate the product.
  const createdProduct = useRef<{ id: string; baseUnitId: string } | null>(null);
  const stockKey = useRef<string | null>(null);

  useEffect(() => {
    api
      .get<{ data: UnitRow[] }>('/units')
      .then((r) => setUnits(r.data))
      .catch((e) => setError(friendlyError(e)));
  }, []);

  /** Fill the form from a scanned code or a label photo; nothing is saved, the user checks it. */
  function fillFromScan(l: LabelScan) {
    if (l.barcode) setBarcode(l.barcode);
    // an expiry date on the pack turns expiry tracking on and fills the date
    if (l.expiryIso) {
      setExpiry('yes');
      setExpiryDate(l.expiryIso);
    }
    if (l.mrp) setMrp(l.mrp);
    setScanNote(scanSummary(l));
    setError(scanProblem(l));
    setScanning(false);
  }

  // Warn as soon as a barcode is already on another product, instead of only after Save.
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
          if (!stale && r.product.id !== createdProduct.current?.id) {
            setBarcodeOwner({ id: r.product.id, name: r.product.name });
          }
        })
        // not found is the good case; on a bad signal the server still checks again on Save
        .catch(() => undefined);
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [barcode]);

  const unitLabel = sellBy === 'KG' ? '1 kg' : sellBy === 'L' ? '1 litre' : '1 piece';
  const unitCode = sellBy === 'KG' ? 'kg' : sellBy === 'L' ? 'L' : 'pcs';
  const canAdjustStock = can('stock.adjust');

  const spoken: VoiceBoxes = {
    name: { value: name, set: setName },
    number: {
      sell: setPrice,
      mrp: (v) => {
        setMore(true);
        setMrp(v);
      },
      ...(canAdjustStock
        ? {
            cost: (v: string) => setOpeningCost(v),
            quantity: (v: string, said?: string) => {
              const mine = sellBy === 'KG' ? 'KG' : sellBy === 'L' ? 'L' : 'PCS';
              if (said && said !== mine && !(mine === 'PCS' && said === 'PACKET'))
                return `Stock here is counted in ${unitCode}, not ${said}.`;
              setOpeningQuantity(v);
            },
          }
        : {}),
    },
    expiry: (v) => {
      setExpiry('yes');
      setExpiryDate(expiryFromTyped(v) ?? '');
    },
  };

  async function save(another: boolean) {
    const input = {
      name,
      sellBy,
      price,
      mrp,
      barcode,
      autoCategorize: true,
      openingQuantity: canAdjustStock ? openingQuantity : '',
      openingCost: canAdjustStock ? openingCost : '',
      isTaxable: gstRate !== 'NONE',
      gstRatePercent: gstRate !== 'NONE' ? gstRate : '',
      hsnCode,
      minStockLevel,
      trackExpiry: expiry === 'yes',
      expiryDate: expiry === 'yes' ? expiryDate : '',
      today: todayInIndia(),
    };
    const problem = validateProductForm(input);
    if (problem) return setError(problem);
    if (barcodeOwner) {
      return setError(
        `This barcode is already on "${barcodeOwner.name}". Use a different barcode or leave it empty.`,
      );
    }
    if (!units) return setError('Still loading units. Please wait a moment.');
    setBusy(true);
    setError(null);
    try {
      if (!createdProduct.current) {
        const created = await postData<{ id: string; baseUnit: { id: string } }>(
          '/products',
          buildProductPayload(input, units),
        );
        createdProduct.current = { id: created.id, baseUnitId: created.baseUnit.id };
      }

      const stockBody = buildOpeningStockPayload(
        createdProduct.current.id,
        createdProduct.current.baseUnitId,
        input,
        supplierId || undefined,
      );
      if (stockBody) {
        stockKey.current ??= newKey();
        await postData('/inventory/opening-stock', stockBody, stockKey.current);
      }

      if (another) {
        setSavedCount((n) => n + 1);
        resetForNext();
      } else {
        router.back();
      }
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  function resetForNext() {
    createdProduct.current = null;
    stockKey.current = null;
    setName('');
    setPrice('');
    setMrp('');
    setBarcode('');
    setOpeningQuantity('');
    setOpeningCost('');
    setSupplierId('');
    setHsnCode('');
    setMinStockLevel('');
    setExpiry('no');
    setExpiryDate('');
    setScanNote(null);
    setBarcodeOwner(null);
    setBusy(false);
  }

  return (
    <>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[
          styles.container,
          // desktop: the form lines up under the page title
          wide && { alignSelf: 'flex-start', paddingHorizontal: workspace.gutter },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {savedCount > 0 ? (
          <View style={styles.saved}>
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            <Text style={styles.savedText}>
              {savedCount} product{savedCount === 1 ? '' : 's'} saved. Add the next one.
            </Text>
          </View>
        ) : (
          <FormHeader
            art={icons.addProduct}
            title="New product"
            note="Name, price and how it is sold are enough to start billing."
          />
        )}

        <VoiceBar
          onSpeech={(text, final) => voice.apply(spoken, text, final)}
          note={voice.note}
          example='Say "Parle G, selling price ten, quantity fifty, buying price eight".'
        />

        <Field
          label="Product name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Sona Masoori Rice"
          autoCapitalize="words"
          autoFocus
        />

        <Text style={styles.label}>Sold by</Text>
        <Segmented
          options={SELL_BY.map((s) => ({
            key: s.key,
            label: s.key === 'PCS' ? 'Piece / packet' : s.key === 'KG' ? 'Weight (kg)' : 'Litre',
          }))}
          value={sellBy}
          onChange={setSellBy}
        />

        <Field
          label={`Selling price for ${unitLabel} (₹)`}
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="e.g. 52.50"
        />

        <View style={styles.barcodeRow}>
          <View style={{ flex: 1 }}>
            <Field
              label="Barcode (optional)"
              value={barcode}
              onChangeText={setBarcode}
              placeholder="Scan or type"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan barcode with camera"
            onPress={() => setScanning(true)}
            style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="barcode-outline" size={24} color={colors.text} />
          </Pressable>
        </View>
        {scanNote ? <Text style={styles.note}>{scanNote}</Text> : null}
        {barcodeOwner ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`This barcode is already on ${barcodeOwner.name}. Open that product`}
            onPress={() =>
              router.push({ pathname: '/product/[id]', params: { id: barcodeOwner.id } })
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

        {canAdjustStock ? (
          <Field
            label={`In stock right now (${unitCode}, optional)`}
            value={openingQuantity}
            onChangeText={setOpeningQuantity}
            keyboardType="decimal-pad"
            placeholder="Leave empty for 0"
          />
        ) : null}
        {canAdjustStock ? (
          <>
            <Field
              label={`Buying price per ${unitLabel} (₹, what you paid)${openingQuantity.trim() === '' ? ', needed with stock' : ''}`}
              value={openingCost}
              onChangeText={setOpeningCost}
              keyboardType="decimal-pad"
              placeholder="e.g. 8.50"
              error={buyingFeedback(openingCost, price, unitLabel).error}
              hint={buyingFeedback(openingCost, price, unitLabel).hint}
            />
            {openingQuantity.trim() !== '' ? (
              <SupplierPicker value={supplierId} onChange={setSupplierId} />
            ) : null}
          </>
        ) : null}

        <Field
          label={`Remind me when stock is below (${unitCode}, optional)`}
          value={minStockLevel}
          onChangeText={setMinStockLevel}
          keyboardType="decimal-pad"
          placeholder="e.g. 5"
          hint="It shows in Low stock, so you know when to buy more."
        />
        <Choice label="Expiry date" options={EXPIRY_CHOICES} value={expiry} onChange={setExpiry} />
        {expiry === 'yes' && canAdjustStock && openingQuantity.trim() !== '' ? (
          <DateField
            label="Expiry date of this stock"
            value={expiryDate}
            onChange={setExpiryDate}
            quick="future"
            hint="The oldest stock is sold first. You will be asked for the date each time new stock arrives."
          />
        ) : expiry === 'yes' ? (
          <Text style={styles.note}>
            You will be asked for the expiry date each time stock is added.
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore((v) => !v)}
          style={styles.moreToggle}
        >
          <Text style={styles.moreText}>
            {more ? 'Hide more details' : 'More details: MRP, GST, HSN'}
          </Text>
          <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primary} />
        </Pressable>

        {more ? (
          <Card>
            <Field
              label={`MRP for ${unitLabel} (₹)`}
              value={mrp}
              onChangeText={setMrp}
              keyboardType="decimal-pad"
              placeholder="Printed MRP on pack"
            />
            <Choice
              label="GST rate (when shop GST is on)"
              options={GST_RATES}
              value={gstRate}
              onChange={setGstRate}
            />
            <Field
              label="HSN code (4-8 digits)"
              value={hsnCode}
              onChangeText={setHsnCode}
              keyboardType="number-pad"
              placeholder="e.g. 1006"
              maxLength={8}
            />
          </Card>
        ) : null}

        <ErrorText message={error} />
        <Button
          title="Save product"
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
        title="Scan product barcode"
        hint="Point the camera at the packet barcode or QR code to fill it in."
        onScanned={(code) => fillFromScan(parseLabelCode(code))}
        onLabelRead={fillFromScan}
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
  label: { fontSize: 13, fontWeight: '700', color: '#3D4C43', marginBottom: 8 },
  barcodeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  scanBtn: {
    marginTop: 26,
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  note: { color: colors.textMuted, fontSize: 13, marginTop: -4, marginBottom: 12 },
});
