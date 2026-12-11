import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { newKey, postData } from '@/api/client';
import { Button, Choice, ErrorText, Field, Screen } from '@/components/ui';
import { friendlyError } from '@/utils/errors';

const GROUPS = ['Puri', 'Chaat', 'Pav', 'Extras'].map((g) => ({ key: g, label: g }));
const VEG = [
  { key: 'veg', label: 'Veg' },
  { key: 'non', label: 'Non-veg' },
] as const;
const PRICE = /^\d{1,9}(\.\d{1,2})?$/;

/** Add a menu item: name, group, veg or non-veg, and one price or a plate / single price. */
export default function MenuItemNewScreen() {
  const [name, setName] = useState('');
  const [group, setGroup] = useState('Puri');
  const [veg, setVeg] = useState<'veg' | 'non'>('veg');
  const [price, setPrice] = useState('');
  const [plate, setPlate] = useState('');
  const [single, setSingle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newKey());

  const hasOptions = plate.trim() !== '' || single.trim() !== '';
  const optionsOk = PRICE.test(plate) && PRICE.test(single);
  const valid = name.trim().length >= 2 && (hasOptions ? optionsOk : PRICE.test(price));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await postData(
        '/food/menu',
        {
          name: name.trim(),
          group,
          isVeg: veg === 'veg',
          ...(hasOptions
            ? {
                options: [
                  { unit: 'PLATE', price: plate },
                  { unit: 'SINGLE', price: single },
                ],
              }
            : { price }),
        },
        key.current,
      );
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      key.current = newKey();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={<Button title="Save" busy={busy} disabled={!valid} onPress={() => void save()} />}
    >
      <Stack.Screen options={{ title: 'Add menu item' }} />
      <ErrorText message={error} />
      <Field label="Name" value={name} onChangeText={setName} />
      <Choice label="Group" options={GROUPS} value={group} onChange={setGroup} />
      <Choice label="Veg or non-veg" options={VEG} value={veg} onChange={setVeg} />
      <Field
        label="Price"
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        prefix="₹"
        editable={!hasOptions}
        hint="Leave empty if the item has plate and single prices."
      />
      <Field
        label="Plate price"
        value={plate}
        onChangeText={setPlate}
        keyboardType="decimal-pad"
        prefix="₹"
      />
      <Field
        label="Single price"
        value={single}
        onChangeText={setSingle}
        keyboardType="decimal-pad"
        prefix="₹"
        error={hasOptions && !optionsOk ? 'Fill both plate and single prices' : null}
      />
    </Screen>
  );
}
