import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData, getPage, putData } from '@/api/client';
import {
  Button,
  Card,
  Choice,
  ErrorText,
  Field,
  ListRow,
  Loading,
  Screen,
  SectionTitle,
  Segmented,
} from '@/components/ui';
import {
  confirmableLines,
  validQuantity,
  withOption,
  type RecipeLineView,
  type Suggestion,
} from '@/food/recipe-logic';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';

interface Option {
  unitId: string;
  label: string;
  price: string;
  lines: RecipeLineView[];
  confirmed: boolean;
  foodCost: string | null;
  foodCostComplete: boolean;
  margin: string | null;
}
interface Recipe {
  menuItemId: string;
  name: string;
  options: Option[];
  suggestions: Suggestion[];
}
interface Found {
  id: string;
  name: string;
}
interface Detail {
  conversions: { unitId: string; unitCode: string; isBase: boolean }[];
}

/**
 * A menu item's recipe: the raw stock one serving uses, one tab per option. Food cost and margin come from the
 * recipe and the raw items' average buying cost. A suggested recipe stays "Not confirmed" (and changes nothing)
 * until the owner taps Confirm.
 */
export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useLoad<Recipe>(
    () => getData<Recipe>(`/food/menu/${id}/recipe`),
    [id],
  );
  const [pick, setPick] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[]>([]);
  const [chosen, setChosen] = useState<{ item: Found; units: Detail['conversions'] } | null>(null);
  const [unit, setUnit] = useState('');
  const [qty, setQty] = useState('');

  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorText message={error} />
      </Screen>
    );
  const option = data.options.find((o) => o.unitId === pick) ?? data.options[0];
  if (!option)
    return (
      <Screen>
        <Text>This item has no price yet.</Text>
      </Screen>
    );
  const suggestion = data.suggestions.find((s) => s.optionUnitId === option.unitId);

  async function save(lines: { rawProductId: string; unitId: string; quantity: string }[]) {
    if (!data || !option) return;
    setBusy(true);
    setProblem(null);
    try {
      await putData(`/food/menu/${id}/recipe`, {
        options: withOption(data.options, option.unitId, lines),
      });
      setChosen(null);
      setQty('');
      setQ('');
      setFound([]);
      await reload();
    } catch (e) {
      setProblem(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const current = () =>
    option!.lines.map((l) => ({
      rawProductId: l.rawProductId,
      unitId: l.unitId,
      quantity: l.quantity,
    }));

  async function search(text: string) {
    setQ(text);
    if (text.trim().length < 2) return setFound([]);
    try {
      const page = await getPage<Found>(
        `/products?q=${encodeURIComponent(text.trim())}&pageSize=6`,
      );
      setFound(page.data.filter((p) => !option!.lines.some((l) => l.rawProductId === p.id)));
    } catch {
      setFound([]);
    }
  }

  async function choose(item: Found) {
    try {
      const d = await getData<Detail>(`/products/${item.id}`);
      setChosen({ item, units: d.conversions });
      setUnit(d.conversions.find((c) => c.isBase)?.unitId ?? d.conversions[0]?.unitId ?? '');
    } catch (e) {
      setProblem(friendlyError(e));
    }
  }

  const missing = suggestion ? confirmableLines(suggestion).missing : [];

  return (
    <Screen onRefresh={() => void reload(true)}>
      <Stack.Screen options={{ title: `Recipe: ${data.name}` }} />
      <ErrorText message={problem ?? error} />
      {data.options.length > 1 ? (
        <Segmented
          options={data.options.map((o) => ({ key: o.unitId, label: o.label }))}
          value={option.unitId}
          onChange={setPick}
        />
      ) : null}
      <Card>
        <Text style={styles.big}>Price {formatINR(option.price)}</Text>
        {option.foodCost !== null ? (
          <>
            <Text style={styles.line}>
              Food cost {formatINR(option.foodCost)}
              {option.foodCostComplete ? '' : ' (some items have no buying cost yet)'}
            </Text>
            <Text style={styles.line}>Margin {formatINR(option.margin ?? '0')}</Text>
          </>
        ) : (
          <Text style={styles.muted}>No recipe yet. This dish takes nothing out of stock.</Text>
        )}
      </Card>

      <SectionTitle>{`Raw stock used for one ${option.label.toLowerCase()}`}</SectionTitle>
      {option.lines.map((l) => (
        <ListRow
          key={l.rawProductId}
          title={l.name}
          subtitle={`${Number(l.quantity)} ${l.unitCode}`}
          right={
            <Button
              title="Remove"
              variant="danger"
              disabled={busy}
              onPress={() => void save(current().filter((x) => x.rawProductId !== l.rawProductId))}
            />
          }
        />
      ))}

      <Card>
        <SectionTitle>Add a raw item</SectionTitle>
        {chosen ? (
          <View style={styles.gap}>
            <Text style={styles.line}>{chosen.item.name}</Text>
            <Choice
              label="Unit"
              options={chosen.units.map((u) => ({ key: u.unitId, label: u.unitCode }))}
              value={unit}
              onChange={setUnit}
            />
            <Field
              label="Quantity for one serving"
              value={qty}
              onChangeText={setQty}
              keyboardType="decimal-pad"
            />
            <Button
              title="Add to recipe"
              busy={busy}
              disabled={!validQuantity(qty) || !unit}
              onPress={() =>
                void save([
                  ...current(),
                  { rawProductId: chosen.item.id, unitId: unit, quantity: qty },
                ])
              }
            />
            <Button title="Cancel" variant="secondary" onPress={() => setChosen(null)} />
          </View>
        ) : (
          <View style={styles.gap}>
            <Field
              label="Search your stock"
              value={q}
              onChangeText={(t) => void search(t)}
              placeholder="Potato"
            />
            {found.map((p) => (
              <ListRow key={p.id} title={p.name} onPress={() => void choose(p)} />
            ))}
          </View>
        )}
      </Card>

      {suggestion && option.lines.length === 0 ? (
        <Card tint="mango">
          <SectionTitle>Suggested recipe (Not confirmed)</SectionTitle>
          <Text style={styles.muted}>
            These are rough guesses. Check each quantity, then confirm. Nothing is taken from stock
            until you do.
          </Text>
          {suggestion.ingredients.map((i) => (
            <Text key={i.raw} style={styles.line}>
              {i.raw}: {i.quantity} {i.unit.toLowerCase()}
              {i.rawProductId ? '' : '  (not in your stock yet)'}
            </Text>
          ))}
          {missing.length > 0 ? (
            <Text style={styles.muted}>
              Add {missing.join(', ')} to your stock first, then come back.
            </Text>
          ) : null}
          <Button
            title="Confirm this recipe"
            busy={busy}
            disabled={confirmableLines(suggestion).lines.length === 0}
            onPress={() => void save(confirmableLines(suggestion).lines)}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 18, fontWeight: '800', color: colors.text },
  line: { fontSize: 16, color: colors.text, marginTop: 4 },
  muted: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  gap: { gap: 8 },
});
