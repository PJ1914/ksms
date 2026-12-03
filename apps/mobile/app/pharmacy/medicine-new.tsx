import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { getData, newKey, postData } from '@/api/client';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import {
  Chip,
  PButton,
  PCard,
  PError,
  PField,
  PScreen,
  SectionHead,
  useWide,
} from '@/pharmacy/kit';
import { pc, scheduleTone } from '@/pharmacy/theme';
import { friendlyError } from '@/utils/errors';

const FORMS = [
  { key: 'TABLET', label: 'Tablet' },
  { key: 'CAPSULE', label: 'Capsule' },
  { key: 'SYRUP', label: 'Syrup' },
  { key: 'INJECTION', label: 'Injection' },
  { key: 'OINTMENT', label: 'Ointment' },
  { key: 'OTHER', label: 'Other' },
] as const;
const SCHEDULES = [
  { key: 'NONE', label: 'OTC / none' },
  { key: 'G', label: 'G' },
  { key: 'H', label: 'H' },
  { key: 'H1', label: 'H1' },
  { key: 'C', label: 'C' },
  { key: 'X', label: 'X' },
] as const;

/** Add a medicine in one step: brand, salt, strength, how it is packed and its schedule. */
export default function NewMedicineScreen() {
  const w = useWide();
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [strength, setStrength] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [form, setForm] = useState<(typeof FORMS)[number]['key']>('TABLET');
  const [pack, setPack] = useState('10');
  const [schedule, setSchedule] = useState<(typeof SCHEDULES)[number]['key']>('NONE');
  const [discount, setDiscount] = useState('');
  const [barcode, setBarcode] = useState('');
  const [minStock, setMinStock] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const key = useRef(newKey());
  const counted = form === 'TABLET' || form === 'CAPSULE';

  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  useEffect(() => {
    getData<{ id: string; name: string }[]>('/categories')
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  const valid =
    name.trim().length >= 2 && genericName.trim().length >= 2 && (!counted || Number(pack) >= 1);

  const save = async (another: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        genericName: genericName.trim(),
        form,
        schedule,
        ...(strength.trim() ? { strength: strength.trim() } : {}),
        ...(manufacturer.trim() ? { manufacturer: manufacturer.trim() } : {}),
        ...(counted ? { packQuantity: Number(pack) } : {}),
        ...(discount.trim() ? { defaultDiscountPercent: discount.trim() } : {}),
        ...(barcode.trim() ? { barcode: barcode.trim() } : {}),
        ...(minStock.trim() ? { minStockLevel: minStock.trim() } : {}),
        ...(categoryId ? { categoryId } : {}),
      };
      const r = await postData<{ id: string; name: string }>(
        '/pharmacy/medicines',
        body,
        key.current,
      );
      key.current = newKey();
      if (another) {
        setSaved(r.name);
        setName('');
        setBarcode('');
        setStrength('');
      } else {
        router.replace({
          pathname: '/pharmacy/medicine/[id]' as never,
          params: { id: r.id },
        } as never);
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PScreen
      title="Add medicine"
      subtitle="Brand, salt and how it is packed"
      max={880}
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <PButton
              title="Save & add another"
              variant="soft"
              disabled={!valid}
              busy={busy}
              onPress={() => save(true)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PButton
              title="Save"
              icon="checkmark"
              disabled={!valid}
              busy={busy}
              onPress={() => save(false)}
            />
          </View>
        </View>
      }
    >
      {saved ? (
        <PCard tone="good">
          <Text style={{ color: pc.tealDark, fontWeight: '800' }}>
            {saved} saved. Add the next one.
          </Text>
        </PCard>
      ) : null}
      <PError message={error} />
      <PCard>
        <PField
          label="Brand name"
          value={name}
          onChangeText={setName}
          placeholder="Crocin 650"
          autoCapitalize="words"
        />
        <PField
          label="Salt / generic name"
          value={genericName}
          onChangeText={setGenericName}
          placeholder="Paracetamol"
          autoCapitalize="words"
          hint="Searching by salt finds every brand."
        />
        <View style={w.wide ? { flexDirection: 'row', gap: 12 } : undefined}>
          <PField
            style={{ flex: 1 }}
            label="Strength"
            value={strength}
            onChangeText={setStrength}
            placeholder="650 mg"
          />
          <PField
            style={{ flex: 1 }}
            label="Manufacturer"
            value={manufacturer}
            onChangeText={setManufacturer}
            autoCapitalize="words"
          />
        </View>
      </PCard>

      <SectionHead title="Form and pack" />
      <PCard>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {FORMS.map((f) => (
            <Chip
              key={f.key}
              label={f.label}
              selected={form === f.key}
              onPress={() => setForm(f.key)}
            />
          ))}
        </View>
        {counted ? (
          <PField
            label={`${form === 'TABLET' ? 'Tablets' : 'Capsules'} in one strip`}
            value={pack}
            onChangeText={(t) => setPack(t.replace(/\D/g, ''))}
            keyboardType="number-pad"
            hint="Stock is kept exactly at both levels: 1 strip = this many loose."
            style={{ marginTop: 12 }}
          />
        ) : (
          <Text style={{ color: pc.muted, marginTop: 8, fontSize: 13 }}>
            Counted in pieces (bottle, vial or tube).
          </Text>
        )}
      </PCard>

      <SectionHead title="Schedule" />
      <PCard>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {SCHEDULES.map((x) => (
            <Chip
              key={x.key}
              label={x.label}
              selected={schedule === x.key}
              onPress={() => setSchedule(x.key)}
            />
          ))}
        </View>
        <Text style={{ color: pc.muted, fontSize: 13, marginTop: 6 }}>
          {schedule === 'H1'
            ? 'Needs a prescription and goes in the H1 register.'
            : schedule === 'X'
              ? 'Needs a prescription and goes in the X register. Switch Schedule X on in Licences & settings first.'
              : schedule === 'H' || schedule === 'C'
                ? 'Needs a prescription; written to the prescription register.'
                : 'No prescription needed.'}
        </Text>
        <View style={{ marginTop: 8, alignSelf: 'flex-start' }}>
          <Chip label={scheduleTone(schedule).label} tone={scheduleTone(schedule)} />
        </View>
      </PCard>

      <SectionHead title="Optional" />
      <PCard>
        {categories.length > 0 ? (
          <>
            <Text style={{ fontSize: 13, fontWeight: '700', color: pc.inkSoft, marginBottom: 6 }}>
              Category
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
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
        <View style={w.wide ? { flexDirection: 'row', gap: 12 } : undefined}>
          <PField
            style={{ flex: 1 }}
            label="Usual discount on MRP (%)"
            value={discount}
            onChangeText={(t) => setDiscount(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="10"
            hint="Applied at billing. The price never goes above MRP."
          />
          <PField
            style={{ flex: 1 }}
            label="Alert when stock below"
            value={minStock}
            onChangeText={(t) => setMinStock(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            hint="In tablets, or pieces."
          />
        </View>
        <PField label="Barcode" value={barcode} onChangeText={setBarcode} autoCapitalize="none" />
        <PButton
          title="Scan barcode"
          icon="barcode-outline"
          variant="soft"
          small
          onPress={() => setScanning(true)}
        />
      </PCard>
      <BarcodeScannerModal
        visible={scanning}
        onScanned={(c) => {
          setBarcode(c);
          setScanning(false);
        }}
        onClose={() => setScanning(false)}
      />
    </PScreen>
  );
}
