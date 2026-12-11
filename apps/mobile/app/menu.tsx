import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Switch, Text } from 'react-native';
import { getData, getPage, patchData, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { CategoryChips, type CategoryChipItem } from '@/components/CategoryChips';
import { Button, Card, EmptyState, ErrorText, ListRow, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { missingStarterDishes, STARTER_MENU, buildDishPayload } from '@/food/menu';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';

interface Dish {
  id: string;
  name: string;
  basePrice: string | null;
  isVeg: boolean | null;
  isAvailable: boolean;
  category: { id: string; name: string } | null;
}
interface Unit {
  id: string;
  code: string;
}

/** The menu: every dish with its price, a Sold out switch, and the starter menu for a new shop. */
export default function MenuScreen() {
  const { can } = useAuth();
  const [group, setGroup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menu = useLoad(
    async () => {
      const [dishes, cats] = await Promise.all([
        getPage<Dish>('/products?kind=MENU_ITEM&pageSize=200').then((r) => r.data),
        getData<CategoryChipItem[]>('/categories'),
      ]);
      return { dishes, cats };
    },
    [],
    'menu',
  );
  const canSwitch = can('menu.availability');
  const canAdd = can('product.create');

  async function setAvailable(d: Dish, isAvailable: boolean) {
    setError(null);
    try {
      await patchData(`/products/${d.id}/availability`, { isAvailable });
      await menu.reload();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  /** Adds the 24 starter dishes the shop does not have yet. Safe to tap twice. */
  async function addStarter() {
    if (!menu.data) return;
    setBusy(true);
    setError(null);
    try {
      const units = await getData<Unit[]>('/units');
      const pcs = units.find((u) => u.code === 'PCS')?.id;
      const plate = units.find((u) => u.code === 'PLATE')?.id ?? null;
      if (!pcs) throw new Error('The piece unit is missing.');
      const catId = (name: string) => menu.data?.cats.find((c) => c.name === name)?.id;
      for (const d of missingStarterDishes(menu.data.dishes.map((x) => x.name))) {
        await postData(
          '/products',
          buildDishPayload(
            {
              name: d.name,
              categoryId: catId(d.group) ?? null,
              isVeg: true,
              price: d.price,
              platePrice: d.platePrice,
              perPlate: d.perPlate,
            },
            pcs,
            plate,
          ),
        );
      }
      await menu.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (menu.loading && !menu.data) return <Loading />;
  const dishes = (menu.data?.dishes ?? []).filter((d) => !group || d.category?.id === group);
  const left = menu.data ? missingStarterDishes(menu.data.dishes.map((d) => d.name)).length : 0;

  return (
    <>
      <Stack.Screen options={{ title: 'Menu' }} />
      <Screen
        onRefresh={() => void menu.reload(true)}
        refreshing={menu.refreshing}
        footer={
          canAdd ? (
            <Button title="Add a dish" onPress={() => router.push('/menu-item-new' as never)} />
          ) : undefined
        }
      >
        <ErrorText message={error ?? menu.error} />
        <CategoryChips categories={menu.data?.cats ?? []} value={group} onChange={setGroup} />
        {canAdd && left > 0 ? (
          <Card>
            <Text style={{ color: colors.text, marginBottom: 8 }}>
              {menu.data?.dishes.length === 0
                ? `Start with the ${STARTER_MENU.length} dishes of the Chat Bandar menu. You can change any price after.`
                : `${left} dishes of the starter menu are not added yet.`}
            </Text>
            <Button
              title={busy ? 'Adding…' : 'Add the starter menu'}
              onPress={() => void addStarter()}
              disabled={busy}
            />
          </Card>
        ) : null}
        {dishes.length === 0 ? (
          <EmptyState title="No dishes yet" note="Add a dish to start billing." />
        ) : (
          dishes.map((d) => (
            <ListRow
              key={d.id}
              title={d.name}
              subtitle={d.isAvailable ? (d.category?.name ?? '') : 'Sold out'}
              right={d.basePrice ? `₹${d.basePrice}` : undefined}
              actions={
                canSwitch ? (
                  <Switch
                    accessibilityLabel={`${d.name} available`}
                    value={d.isAvailable}
                    onValueChange={(v) => void setAvailable(d, v)}
                  />
                ) : undefined
              }
            />
          ))
        )}
      </Screen>
    </>
  );
}
