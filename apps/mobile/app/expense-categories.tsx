import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData, patchData, postData } from '@/api/client';
import type { ExpenseCategoryRow } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Button,
  Card,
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

/** Expense categories: add, rename, or switch one off (old expenses keep their category). */
export default function ExpenseCategoriesScreen() {
  const { can } = useAuth();
  const cats = useLoad(() => getData<ExpenseCategoryRow[]>('/expense-categories'), []);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const manage = can('expense.create');

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      setEditing(null);
      await cats.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const list = cats.data ?? [];
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Expense categories' }} />
      <ErrorText message={error ?? cats.error} />
      {manage ? (
        <Card>
          <Field
            label="New category"
            value={fresh}
            onChangeText={setFresh}
            placeholder="For example: Tea and snacks"
          />
          <Button
            title="Add category"
            icon="add"
            busy={busy}
            disabled={fresh.trim().length < 2}
            onPress={() =>
              run(async () => {
                await postData('/expense-categories', { name: fresh.trim() });
                setFresh('');
              })
            }
          />
        </Card>
      ) : null}
      <SectionTitle>Your categories</SectionTitle>
      {cats.loading && !cats.data ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon="pricetags-outline" title="No categories yet" />
      ) : (
        list.map((c) => (
          <Card key={c.id}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text
                style={{
                  fontWeight: '800',
                  fontSize: 16,
                  color: c.isActive ? colors.text : colors.textMuted,
                }}
              >
                {c.name}
              </Text>
              <Badge
                text={c.isActive ? 'In use' : 'Switched off'}
                tone={c.isActive ? 'good' : 'neutral'}
              />
            </View>
            {manage && editing !== c.id ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Rename"
                    variant="secondary"
                    onPress={() => {
                      setEditing(c.id);
                      setName(c.name);
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title={c.isActive ? 'Switch off' : 'Switch on'}
                    variant={c.isActive ? 'danger' : 'secondary'}
                    busy={busy}
                    onPress={() =>
                      run(() => patchData(`/expense-categories/${c.id}`, { isActive: !c.isActive }))
                    }
                  />
                </View>
              </View>
            ) : null}
            {editing === c.id ? (
              <View style={{ marginTop: 10 }}>
                <Field label="New name" value={name} onChangeText={setName} />
                <Button
                  title="Save name"
                  busy={busy}
                  disabled={name.trim().length < 2 || name.trim() === c.name}
                  onPress={() =>
                    run(() => patchData(`/expense-categories/${c.id}`, { name: name.trim() }))
                  }
                />
                <View style={{ height: 8 }} />
                <Button title="Cancel" variant="secondary" onPress={() => setEditing(null)} />
              </View>
            ) : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
