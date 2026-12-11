import { router, Stack, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Switch, Text } from 'react-native';
import { getData, newKey, patchData, postData } from '@/api/client';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorText,
  ListRow,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';

interface MenuItem {
  id: string;
  name: string;
  isVeg: boolean | null;
  isAvailable: boolean;
  group: string | null;
  options: { unit: string | null; price: string }[];
}

const priceText = (m: MenuItem) =>
  m.options
    .map(
      (o) => `${o.unit && o.unit !== 'PCS' ? `${o.unit.toLowerCase()} ` : ''}₹${Number(o.price)}`,
    )
    .join(' / ');

/** The menu, grouped, with one Available / Sold out switch per item. */
export default function MenuScreen() {
  const { can } = useAuth();
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const manage = can('product.manage');

  const load = useCallback(() => {
    getData<MenuItem[]>('/food/menu')
      .then(setItems)
      .catch((e) => setError(friendlyError(e)));
  }, []);
  useFocusEffect(load);

  async function flip(m: MenuItem, isAvailable: boolean) {
    setItems((list) => list?.map((x) => (x.id === m.id ? { ...x, isAvailable } : x)) ?? null);
    try {
      await patchData(`/food/menu/${m.id}/availability`, { isAvailable });
    } catch (e) {
      setError(friendlyError(e));
      load();
    }
  }

  async function importStarter() {
    setBusy(true);
    setError(null);
    try {
      await postData('/food/menu/import-starter', {}, key.current);
      load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      key.current = newKey();
      setBusy(false);
    }
  }

  const groups = [...new Set((items ?? []).map((m) => m.group ?? 'Other'))];

  return (
    <Screen
      footer={
        manage ? (
          <Button title="Add menu item" onPress={() => router.push('/food/item-new' as Href)} />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Menu' }} />
      <ErrorText message={error} />
      {items === null ? (
        <Loading />
      ) : items.length === 0 ? (
        <>
          <EmptyState title="No menu yet" note="Add the starter menu, then check the prices." />
          {manage ? (
            <Button title="Add the starter menu" busy={busy} onPress={() => void importStarter()} />
          ) : null}
        </>
      ) : (
        groups.map((g) => (
          <Card key={g}>
            <SectionTitle>{g}</SectionTitle>
            {items
              .filter((m) => (m.group ?? 'Other') === g)
              .map((m) => (
                <ListRow
                  key={m.id}
                  onPress={() => router.push(`/food/recipe?id=${m.id}` as Href)}
                  title={m.name}
                  subtitle={priceText(m)}
                  leading={<Badge text={m.isVeg === false ? 'Non-veg' : 'Veg'} />}
                  right={
                    manage ? (
                      <Switch
                        value={m.isAvailable}
                        onValueChange={(v) => void flip(m, v)}
                        accessibilityLabel={`${m.name} available`}
                      />
                    ) : (
                      <Text style={{ color: m.isAvailable ? colors.text : colors.danger }}>
                        {m.isAvailable ? 'Available' : 'Sold out'}
                      </Text>
                    )
                  }
                  rightSub={m.isAvailable ? 'Available' : 'Sold out'}
                />
              ))}
          </Card>
        ))
      )}
    </Screen>
  );
}
