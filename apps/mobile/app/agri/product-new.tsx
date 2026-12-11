import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { getData, newKey, postData, putData } from '@/api/client';
import {
  Button,
  Card,
  Choice,
  ErrorText,
  Field,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { friendlyError } from '@/utils/errors';
import { KIND_LABELS } from '@/agri/rules';
import type { AgriDetails } from '@/agri/types';

const opts = <T extends string>(list: readonly T[], labels: Partial<Record<T, string>> = {}) =>
  list.map((key) => ({ key, label: labels[key] ?? key.charAt(0) + key.slice(1).toLowerCase() }));

const KINDS = Object.entries(KIND_LABELS).map(([key, label]) => ({ key, label }));
const BASE_UNITS = opts(['KG', 'G', 'L', 'ML', 'PCS', 'PACKET'] as const, {
  KG: 'kg',
  G: 'gram',
  L: 'litre',
  ML: 'ml',
  PCS: 'piece',
});
const PACKS = opts(['NONE', 'BAG', 'BOTTLE', 'PACKET', 'POUCH', 'DRUM', 'CAN', 'BOX'] as const, {
  NONE: 'Loose',
});
const TOXICITY = opts(['NONE', 'RED', 'YELLOW', 'BLUE', 'GREEN'] as const, { NONE: 'Not set' });
const SEED_CLASS = opts(['NONE', 'CERTIFIED', 'TRUTHFUL', 'FOUNDATION'] as const, {
  NONE: 'Not set',
  TRUTHFUL: 'Truthfully labelled',
});
const YES_NO = [
  { key: 'yes', label: 'Yes' },
  { key: 'no', label: 'No' },
] as const;

const blank = {
  name: '',
  kind: 'FERTILIZER',
  composition: '',
  formulation: '',
  manufacturer: '',
  registrationNo: '',
  toxicityLabel: 'NONE',
  crop: '',
  variety: '',
  seedClass: 'NONE',
  isSubsidised: false,
  packSize: '',
  crops: '',
  gst: '',
  hsn: '',
  baseUnit: 'KG',
  packUnit: 'BAG',
  packQuantity: '45',
  barcode: '',
  minStock: '',
};

/** Add an agri product, or (with ?productId=) change the agri details of one that exists. */
export default function AgriProductScreen() {
  const { productId } = useLocalSearchParams<{ productId?: string }>();
  const [f, setF] = useState(blank);
  const [loading, setLoading] = useState(!!productId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newKey());
  const set = (patch: Partial<typeof blank>) => setF((x) => ({ ...x, ...patch }));

  useEffect(() => {
    if (!productId) return;
    getData<AgriDetails | null>(`/agri/products/${productId}/details`)
      .then((d) => {
        if (d)
          set({
            kind: d.kind,
            composition: d.composition ?? '',
            formulation: d.formulation ?? '',
            manufacturer: d.manufacturer ?? '',
            registrationNo: d.registrationNo ?? '',
            toxicityLabel: d.toxicityLabel ?? 'NONE',
            crop: d.crop ?? '',
            variety: d.variety ?? '',
            seedClass: d.seedClass ?? 'NONE',
            isSubsidised: d.isSubsidised,
            packSize: d.packSize ?? '',
            crops: d.cropsUsedFor.join(', '),
            gst: d.gstRatePercent ? String(Number(d.gstRatePercent)) : '',
            hsn: d.hsnCode ?? '',
          });
      })
      .catch((e) => setError(friendlyError(e)))
      .finally(() => setLoading(false));
  }, [productId]);

  const seed = f.kind === 'SEED';
  const pesticide = f.kind === 'PESTICIDE' || f.kind === 'BIO_PESTICIDE';
  const packed = f.packUnit !== 'NONE';
  const gstOk = !f.gst || /^\d{1,2}(\.\d{1,2})?$/.test(f.gst);
  const hsnOk = !f.hsn || /^\d{4,8}$/.test(f.hsn);
  const packOk = !!productId || !packed || Number(f.packQuantity) > 0;
  const valid =
    (!!productId || f.name.trim().length >= 2) &&
    (!seed || f.crop.trim()) &&
    gstOk &&
    hsnOk &&
    packOk;

  async function save() {
    setBusy(true);
    setError(null);
    const text = (v: string) => v.trim() || undefined;
    const details = {
      kind: f.kind,
      composition: text(f.composition),
      formulation: text(f.formulation),
      manufacturer: text(f.manufacturer),
      registrationNo: text(f.registrationNo),
      packSize: text(f.packSize),
      cropsUsedFor: f.crops
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      toxicityLabel: pesticide && f.toxicityLabel !== 'NONE' ? f.toxicityLabel : undefined,
      crop: seed ? text(f.crop) : undefined,
      variety: seed ? text(f.variety) : undefined,
      seedClass: seed && f.seedClass !== 'NONE' ? f.seedClass : undefined,
      isSubsidised: f.kind === 'FERTILIZER' && f.isSubsidised,
      gstRatePercent: text(f.gst),
      hsnCode: text(f.hsn),
    };
    try {
      if (productId) {
        await putData(`/agri/products/${productId}/details`, details);
        router.back();
      } else {
        const made = await postData<{ id: string }>(
          '/agri/products',
          {
            ...details,
            name: f.name.trim(),
            baseUnit: f.baseUnit,
            packUnit: packed ? f.packUnit : undefined,
            packQuantity: packed ? f.packQuantity.trim() : undefined,
            barcode: text(f.barcode),
            minStockLevel: text(f.minStock),
          },
          key.current,
        );
        router.replace(`/product/${made.id}` as Href);
      }
    } catch (e) {
      key.current = newKey();
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <Button
          title={productId ? 'Save details' : 'Add product'}
          busy={busy}
          disabled={!valid || loading}
          onPress={() => void save()}
        />
      }
    >
      <Stack.Screen options={{ title: productId ? 'Agri details' : 'Add a product' }} />
      <ErrorText message={error} />
      {loading ? <Loading /> : null}
      <Card>
        <Choice label="Kind" options={KINDS} value={f.kind} onChange={(kind) => set({ kind })} />
        {!productId ? (
          <Field label="Product name" value={f.name} onChangeText={(name) => set({ name })} />
        ) : null}
        {seed ? (
          <>
            <Field
              label="Crop"
              value={f.crop}
              onChangeText={(crop) => set({ crop })}
              hint="For example Paddy."
            />
            <Field label="Variety" value={f.variety} onChangeText={(variety) => set({ variety })} />
            <Choice
              label="Seed class"
              options={SEED_CLASS}
              value={f.seedClass as 'NONE'}
              onChange={(seedClass) => set({ seedClass })}
            />
          </>
        ) : (
          <Field
            label="Composition"
            value={f.composition}
            onChangeText={(composition) => set({ composition })}
            hint="For example NPK 10:26:26 or Mancozeb 75% WP."
          />
        )}
        {pesticide ? (
          <>
            <Field
              label="Formulation"
              value={f.formulation}
              onChangeText={(formulation) => set({ formulation })}
              hint="EC, WP, SC, GR, SL..."
            />
            <Choice
              label="Toxicity colour on the label"
              options={TOXICITY}
              value={f.toxicityLabel as 'NONE'}
              onChange={(toxicityLabel) => set({ toxicityLabel })}
            />
          </>
        ) : null}
        {f.kind === 'FERTILIZER' ? (
          <Choice
            label="Subsidised (sold on the government PoS)"
            options={YES_NO}
            value={f.isSubsidised ? 'yes' : 'no'}
            onChange={(v) => set({ isSubsidised: v === 'yes' })}
          />
        ) : null}
      </Card>

      {!productId ? (
        <>
          <SectionTitle>Units</SectionTitle>
          <Card>
            <Choice
              label="Pack it comes in"
              options={PACKS}
              value={f.packUnit as 'BAG'}
              onChange={(packUnit) => set({ packUnit })}
            />
            <Choice
              label="Counted in"
              options={BASE_UNITS}
              value={f.baseUnit as 'KG'}
              onChange={(baseUnit) => set({ baseUnit })}
            />
            {packed ? (
              <Field
                label="How much one pack holds"
                value={f.packQuantity}
                onChangeText={(packQuantity) => set({ packQuantity })}
                keyboardType="decimal-pad"
                error={packOk ? null : 'Enter a number above zero'}
                hint="45 for a 45 kg bag, 250 for a 250 ml bottle."
              />
            ) : null}
            <Field
              label="Warn me when stock is below (optional)"
              value={f.minStock}
              onChangeText={(minStock) => set({ minStock })}
              keyboardType="decimal-pad"
            />
            <Field
              label="Barcode (optional)"
              value={f.barcode}
              onChangeText={(barcode) => set({ barcode })}
            />
          </Card>
        </>
      ) : null}

      <SectionTitle>More details (optional)</SectionTitle>
      <Card>
        <Field
          label="Manufacturer"
          value={f.manufacturer}
          onChangeText={(manufacturer) => set({ manufacturer })}
        />
        <Field
          label="Registration number"
          value={f.registrationNo}
          onChangeText={(registrationNo) => set({ registrationNo })}
        />
        <Field
          label="Pack size as printed"
          value={f.packSize}
          onChangeText={(packSize) => set({ packSize })}
          hint="For example 45 kg bag."
        />
        <Field
          label="Crops it is used for"
          value={f.crops}
          onChangeText={(crops) => set({ crops })}
          hint="Separate with commas: Paddy, Cotton, Chilli."
        />
        <Field
          label="GST %"
          value={f.gst}
          onChangeText={(gst) => set({ gst })}
          keyboardType="decimal-pad"
          error={gstOk ? null : 'Enter a number like 5 or 18'}
        />
        <Field
          label="HSN code"
          value={f.hsn}
          onChangeText={(hsn) => set({ hsn })}
          keyboardType="number-pad"
          error={hsnOk ? null : '4 to 8 digits'}
        />
      </Card>
    </Screen>
  );
}
