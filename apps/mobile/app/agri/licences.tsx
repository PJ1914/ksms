import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData, patchData, postData } from '@/api/client';
import { DateField } from '@/components/DatePicker';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Button,
  Card,
  Choice,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import type { AgriLicence } from '@/agri/types';

const FORMS = [
  { key: 'FERTILIZER', label: 'Fertilizer' },
  { key: 'PESTICIDE', label: 'Pesticide' },
  { key: 'SEED', label: 'Seed' },
  { key: 'OTHER', label: 'Other' },
] as const;
const formLabel = (k: string) => FORMS.find((f) => f.key === k)?.label ?? k;

/** The shop's fertilizer, pesticide and seed licences. They are printed on every bill (Form M). */
export default function AgriLicencesScreen() {
  const { can } = useAuth();
  const list = useLoad<AgriLicence[]>(() => getData<AgriLicence[]>('/agri/licences'), []);
  const [form, setForm] = useState<(typeof FORMS)[number]['key']>('FERTILIZER');
  const [number, setNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');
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

  return (
    <Screen onRefresh={() => void list.reload(true)} refreshing={list.refreshing}>
      <Stack.Screen options={{ title: 'Licences' }} />
      <ErrorText message={list.error ?? error} />
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && list.data.length === 0 ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title="No licence added"
          note="Add your fertilizer, pesticide and seed licence numbers. They are printed on every bill."
        />
      ) : null}
      {(list.data ?? []).map((l) => (
        <Card key={l.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: colors.text }}>
                {formLabel(l.form)} licence
              </Text>
              <Text style={{ color: colors.textMuted }}>
                {l.number}
                {l.validUntil ? ` · valid to ${l.validUntil}` : ''}
              </Text>
            </View>
            {!l.isActive ? (
              <Badge text="Off" />
            ) : l.expired ? (
              <Badge text="Expired" tone="bad" />
            ) : (
              <Badge text="Active" tone="good" />
            )}
          </View>
          {manage ? (
            <View style={{ marginTop: 8 }}>
              <Button
                title={l.isActive ? 'Switch off' : 'Switch on'}
                variant="secondary"
                busy={busy}
                onPress={() =>
                  void run(() => patchData(`/agri/licences/${l.id}`, { isActive: !l.isActive }))
                }
              />
            </View>
          ) : null}
        </Card>
      ))}

      {manage ? (
        <>
          <SectionTitle>Add a licence</SectionTitle>
          <Card>
            <Choice label="Kind" options={FORMS} value={form} onChange={(k) => setForm(k)} />
            <Field label="Licence number" value={number} onChangeText={setNumber} />
            <DateField
              label="Valid until"
              value={validUntil}
              onChange={setValidUntil}
              quick="future"
              optional
            />
            <Button
              title="Add licence"
              busy={busy}
              disabled={number.trim().length < 2}
              onPress={() =>
                void run(async () => {
                  await postData('/agri/licences', {
                    form,
                    number: number.trim(),
                    ...(validUntil ? { validUntil } : {}),
                  });
                  setNumber('');
                  setValidUntil('');
                })
              }
            />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
