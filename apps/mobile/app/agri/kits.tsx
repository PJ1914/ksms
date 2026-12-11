import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData, patchData, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Button,
  Card,
  Choice,
  EmptyState,
  ErrorText,
  Field,
  LinkText,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { ProductPicker, qty } from '@/agri/parts';
import type { Kit, SearchHit } from '@/agri/types';

interface Line {
  productId: string;
  productName: string;
  unitId: string;
  quantity: string;
  units: { unitId: string; code: string }[];
}
interface Draft {
  id: string | null;
  name: string;
  crop: string;
  lines: Line[];
}
const EMPTY: Draft = { id: null, name: '', crop: '', lines: [] };
const QTY = /^\d{1,9}(\.\d{1,3})?$/;

/** The units a product can go on a bill in: its base unit and any pack it is sold in. */
const unitsOf = (p: SearchHit) => [
  { unitId: p.baseUnit.id, code: p.baseUnit.code },
  ...p.units.filter((u) => u.isSaleUnit && u.unitId !== p.baseUnit.id),
];

/** Crop kits: a ready list of items ("Paddy basal dose") that goes on a bill in one tap. */
export default function KitsScreen() {
  const { can } = useAuth();
  const list = useLoad<Kit[]>(() => getData<Kit[]>('/agri/kits'), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manage = can('agri.manage');

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await list.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const edit = (k: Kit) =>
    setDraft({
      id: k.id,
      name: k.name,
      crop: k.crop ?? '',
      lines: k.items.map((i) => ({
        productId: i.productId,
        productName: i.productName,
        unitId: i.unitId,
        quantity: qty(i.quantity),
        units: [{ unitId: i.unitId, code: i.unitCode }],
      })),
    });

  const setLine = (index: number, patch: Partial<Line>) =>
    setDraft(
      (d) => d && { ...d, lines: d.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) },
    );

  const valid =
    !!draft &&
    draft.name.trim().length >= 2 &&
    draft.lines.length > 0 &&
    draft.lines.every((l) => QTY.test(l.quantity) && Number(l.quantity) > 0);

  const save = () =>
    run(async () => {
      const d = draft!;
      const body = {
        name: d.name.trim(),
        crop: d.crop.trim(),
        items: d.lines.map(({ productId, unitId, quantity }) => ({ productId, unitId, quantity })),
      };
      if (d.id) await patchData(`/agri/kits/${d.id}`, body);
      else await postData('/agri/kits', body);
      setDraft(null);
    });

  if (draft) {
    return (
      <Screen
        footer={
          <Button title="Save kit" busy={busy} disabled={!valid} onPress={() => void save()} />
        }
      >
        <Stack.Screen options={{ title: draft.id ? 'Edit kit' : 'New kit' }} />
        <ErrorText message={error} />
        <LinkText title="Cancel" onPress={() => setDraft(null)} />
        <Card>
          <Field
            label="Kit name"
            value={draft.name}
            onChangeText={(name) => setDraft({ ...draft, name })}
            hint="For example Paddy basal dose."
          />
          <Field
            label="Crop (optional)"
            value={draft.crop}
            onChangeText={(crop) => setDraft({ ...draft, crop })}
          />
        </Card>
        <SectionTitle>Items</SectionTitle>
        {draft.lines.map((l, i) => (
          <Card key={`${l.productId}-${i}`}>
            <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 6 }}>
              {l.productName}
            </Text>
            <Field
              label="Quantity"
              value={l.quantity}
              onChangeText={(quantity) => setLine(i, { quantity })}
              keyboardType="decimal-pad"
            />
            <Choice
              label="Unit"
              options={l.units.map((u) => ({ key: u.unitId, label: u.code }))}
              value={l.unitId}
              onChange={(unitId) => setLine(i, { unitId })}
            />
            <LinkText
              title="Remove"
              onPress={() => setDraft({ ...draft, lines: draft.lines.filter((_, x) => x !== i) })}
            />
          </Card>
        ))}
        <ProductPicker
          onPick={(p) => {
            const units = unitsOf(p);
            setDraft({
              ...draft,
              lines: [
                ...draft.lines,
                {
                  productId: p.id,
                  productName: p.name,
                  unitId: units[units.length - 1]!.unitId,
                  quantity: '1',
                  units,
                },
              ],
            });
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen
      onRefresh={() => void list.reload(true)}
      refreshing={list.refreshing}
      footer={
        manage ? <Button title="New kit" icon="add" onPress={() => setDraft(EMPTY)} /> : undefined
      }
    >
      <Stack.Screen options={{ title: 'Crop kits' }} />
      <ErrorText message={list.error ?? error} />
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && list.data.length === 0 ? (
        <EmptyState
          icon="leaf-outline"
          title="No kits yet"
          note="Make a kit for a crop and add all its items to a bill in one tap."
        />
      ) : null}
      {(list.data ?? []).map((k) => (
        <Card key={k.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, fontWeight: '800', color: colors.text }}>
              {k.name}
              {k.crop ? ` · ${k.crop}` : ''}
            </Text>
            {!k.isActive ? <Badge text="Off" /> : null}
          </View>
          {k.items.map((i) => (
            <Text key={i.productId + i.unitId} style={{ color: colors.textMuted, marginTop: 2 }}>
              {i.productName}: {qty(i.quantity)} {i.unitCode}
            </Text>
          ))}
          {manage ? (
            <View style={{ flexDirection: 'row', gap: 20, marginTop: 10 }}>
              <LinkText title="Edit" onPress={() => edit(k)} />
              <LinkText
                title={k.isActive ? 'Switch off' : 'Switch on'}
                onPress={() =>
                  void run(() => patchData(`/agri/kits/${k.id}`, { isActive: !k.isActive }))
                }
              />
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
