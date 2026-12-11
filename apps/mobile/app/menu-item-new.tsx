import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { getData, newKey, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { CategoryChips, type CategoryChipItem } from '@/components/CategoryChips';
import { Button, Choice, ErrorText, Field, Screen } from '@/components/ui';
import { buildDishPayload, validateDish } from '@/food/menu';
import { friendlyError } from '@/utils/errors';

interface Unit {
  id: string;
  code: string;
}
type Veg = 'veg' | 'nonveg';

/** Add one dish: name, group, veg or non-veg, price, and an optional plate price. */
export default function NewMenuItemScreen() {
  const [name, setName] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [veg, setVeg] = useState<Veg>('veg');
  const [price, setPrice] = useState('');
  const [platePrice, setPlatePrice] = useState('');
  const [perPlate, setPerPlate] = useState('');
  const [cats, setCats] = useState<CategoryChipItem[]>([]);
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newKey());
  const { can } = useAuth();
  const [newGroup, setNewGroup] = useState('');

  /** A group the shop does not have yet ("Starters", "Coffee"): made here and picked at once. */
  async function addGroup() {
    const name = newGroup.trim();
    if (name.length < 2) return setError('Enter a group name of at least 2 letters.');
    const same = cats.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
    if (same) {
      setGroup(same.id);
      setNewGroup('');
      return;
    }
    setError(null);
    try {
      const made = await postData<CategoryChipItem>('/categories', { name });
      setCats((c) => [...c, made]);
      setGroup(made.id);
      setNewGroup('');
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  useEffect(() => {
    getData<CategoryChipItem[]>('/categories')
      .then(setCats)
      .catch((e) => setError(friendlyError(e)));
    getData<Unit[]>('/units')
      .then(setUnits)
      .catch((e) => setError(friendlyError(e)));
  }, []);

  async function save() {
    const input = { name, categoryId: group, isVeg: veg === 'veg', price, platePrice, perPlate };
    const problem = validateDish(input);
    if (problem) return setError(problem);
    const pcs = units?.find((u) => u.code === 'PCS')?.id;
    if (!pcs) return setError('Still loading. Please wait a moment.');
    const plate = units?.find((u) => u.code === 'PLATE')?.id ?? null;
    setBusy(true);
    setError(null);
    try {
      await postData('/products', buildDishPayload(input, pcs, plate), key.current);
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'New dish' }} />
      <Screen
        footer={
          <Button
            title={busy ? 'Saving…' : 'Save dish'}
            onPress={() => void save()}
            disabled={busy}
          />
        }
      >
        <Field
          label="Dish name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Pav Bhaji"
          autoCapitalize="words"
          autoFocus
        />
        <CategoryChips categories={cats} value={group} onChange={setGroup} />
        {can('category.manage') ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field
                label="New group (optional)"
                value={newGroup}
                onChangeText={setNewGroup}
                placeholder="e.g. Starters, Biryani, Coffee"
                autoCapitalize="words"
              />
            </View>
            <View style={{ marginBottom: 12 }}>
              <Button title="Add group" variant="secondary" onPress={() => void addGroup()} />
            </View>
          </View>
        ) : null}
        <Choice
          label="Type"
          options={[
            { key: 'veg', label: 'Veg' },
            { key: 'nonveg', label: 'Non-veg' },
          ]}
          value={veg}
          onChange={setVeg}
        />
        <Field
          label="Price (₹)"
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="e.g. 40"
        />
        <Field
          label="Plate price (₹), only if sold by the plate"
          value={platePrice}
          onChangeText={setPlatePrice}
          keyboardType="decimal-pad"
          placeholder="e.g. 60"
        />
        {platePrice.trim() ? (
          <Field
            label="Pieces in a plate"
            value={perPlate}
            onChangeText={setPerPlate}
            keyboardType="number-pad"
            placeholder="e.g. 2"
          />
        ) : null}
        <ErrorText message={error} />
      </Screen>
    </>
  );
}
