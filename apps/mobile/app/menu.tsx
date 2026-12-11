import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, Text } from 'react-native';
import { getData, getPage, patchData, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { CategoryChips, type CategoryChipItem } from '@/components/CategoryChips';
import { Button, Card, EmptyState, ErrorText, ListRow, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import {
  MENU_TEMPLATES,
  type MenuTemplate,
  buildDishPayload,
  missingDishes,
  missingGroups,
} from '@/food/menu';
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

/** Every dish, 100 at a time (the most the server sends in one page). */
async function allDishes(): Promise<Dish[]> {
  const out: Dish[] = [];
  for (let page = 1; ; page++) {
    const r = await getPage<Dish>(`/products?kind=MENU_ITEM&sort=name&page=${page}&pageSize=100`);
    out.push(...r.data);
    if (r.data.length === 0 || out.length >= r.meta.total) return out;
  }
}

/** The menu: every dish with its price, a Sold out switch, and the starter menu for a new shop. */
export default function MenuScreen() {
  const { can } = useAuth();
  const [group, setGroup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resume, setResume] = useState<MenuTemplate | null>(null);
  const menu = useLoad(
    async () => {
      const [dishes, cats] = await Promise.all([
        allDishes(),
        getData<CategoryChipItem[]>('/categories?kind=MENU_ITEM'),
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

  /**
   * Adds a ready-made menu: its groups the shop lacks, then its dishes the shop lacks. Safe to tap again after a
   * bad signal: what was already added is skipped.
   */
  async function applyTemplate(t: MenuTemplate) {
    if (!menu.data) return;
    setBusy(true);
    setError(null);
    setResume(t);
    try {
      const units = await getData<Unit[]>('/units');
      const pcs = units.find((u) => u.code === 'PCS')?.id;
      const plate = units.find((u) => u.code === 'PLATE')?.id ?? null;
      if (!pcs) throw new Error('The piece unit is missing.');
      const cats = [...menu.data.cats];
      const todo = missingDishes(
        t,
        menu.data.dishes.map((x) => x.name),
      );
      for (const name of missingGroups(
        todo,
        cats.map((c) => c.name),
      )) {
        cats.push(await postData<CategoryChipItem>('/categories', { name }));
      }
      const catId = (name: string) =>
        cats.find((c) => c.name.trim().toLowerCase() === name.toLowerCase())?.id ?? null;
      for (const d of todo) {
        await postData(
          '/products',
          buildDishPayload(
            {
              name: d.name,
              categoryId: catId(d.group),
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
      setResume(null);
      await menu.reload();
    } catch (e) {
      setError(friendlyError(e));
      await menu.reload();
    } finally {
      setBusy(false);
    }
  }

  if (menu.loading && !menu.data) return <Loading />;
  const dishes = (menu.data?.dishes ?? []).filter((d) => !group || d.category?.id === group);
  // templates are offered on an empty menu, or to finish one that stopped half way
  const templates = resume ? [resume] : menu.data?.dishes.length === 0 ? MENU_TEMPLATES : [];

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
        <CategoryChips
          // only groups that have dishes: an empty group would filter the menu to nothing
          categories={(menu.data?.cats ?? []).filter((c) => (c.productCount ?? 1) > 0)}
          value={group}
          onChange={setGroup}
        />
        {canAdd && templates.length > 0 ? (
          <Card>
            <Text style={{ color: colors.text, marginBottom: 8 }}>
              {resume
                ? 'Adding the ready-made menu stopped part way. Tap to add the rest.'
                : 'Add your own groups and dishes, or start from a ready-made menu and change any price after.'}
            </Text>
            {templates.map((t) => (
              <Button
                key={t.key}
                title={busy ? 'Adding…' : `${t.title} (${t.dishes.length} dishes)`}
                variant="secondary"
                onPress={() => void applyTemplate(t)}
                disabled={busy}
              />
            ))}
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
              onPress={() => router.push({ pathname: '/product/[id]', params: { id: d.id } })}
              actions={
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Recipe for ${d.name}`}
                    onPress={() => router.push(`/food/recipe?id=${d.id}` as never)}
                    style={{ paddingHorizontal: 10, paddingVertical: 8 }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700' }}>Recipe</Text>
                  </Pressable>
                  {canSwitch ? (
                    <Switch
                      accessibilityLabel={`${d.name} available`}
                      value={d.isAvailable}
                      onValueChange={(v) => void setAvailable(d, v)}
                    />
                  ) : null}
                </>
              }
            />
          ))
        )}
      </Screen>
    </>
  );
}
