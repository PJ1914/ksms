import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData, patchData, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Button,
  Card,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { QrCode } from '@/food/QrCode';
import { printQrPage, shareQrPage } from '@/food/print-qr';
import { qrPageHtml } from '@/food/qr';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { showAlert } from '@/utils/alert';
import { friendlyError } from '@/utils/errors';
import { newKey } from '@/api/client';

interface Table {
  id: string;
  label: string;
  isActive: boolean;
}
interface WithLink extends Table {
  qrLink: string;
}

/**
 * Tables and their QR codes. The server keeps only a hash of each table's secret, so a link exists on this phone
 * only from the moment the table is added or its code is renewed. Print or share it then.
 */
export default function TablesScreen() {
  const { profile } = useAuth();
  const shop = profile?.organization.name ?? 'Our shop';
  const { data, error, loading, reload } = useLoad<Table[]>(() => getData<Table[]>('/tables'), []);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [label, setLabel] = useState('');
  const [rename, setRename] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const key = useRef(newKey());

  const fail = (e: unknown) => setProblem(friendlyError(e));

  async function add() {
    if (label.trim().length < 1) return;
    setBusy('add');
    setProblem(null);
    try {
      const t = await postData<WithLink>('/tables', { label: label.trim() }, key.current);
      key.current = newKey();
      setLinks((l) => ({ ...l, [t.id]: t.qrLink }));
      setLabel('');
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function saveRename() {
    if (!rename || rename.label.trim().length < 1) return;
    setBusy(rename.id);
    setProblem(null);
    try {
      await patchData(`/tables/${rename.id}`, { label: rename.label.trim() });
      setRename(null);
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  function renew(t: Table) {
    showAlert('New QR code?', 'The old QR code will stop working. Print and replace it.', [
      { text: 'Keep the old one', style: 'cancel' },
      {
        text: 'Make a new one',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBusy(t.id);
            setProblem(null);
            try {
              const r = await postData<WithLink>(`/tables/${t.id}/rotate-token`, {});
              setLinks((l) => ({ ...l, [t.id]: r.qrLink }));
            } catch (e) {
              fail(e);
            } finally {
              setBusy(null);
            }
          })();
        },
      },
    ]);
  }

  return (
    <Screen onRefresh={() => void reload(true)}>
      <Stack.Screen options={{ title: 'Tables and QR codes' }} />
      <ErrorText message={problem ?? error} />
      <Card>
        <SectionTitle>Add a table</SectionTitle>
        <Field label="Table name" value={label} onChangeText={setLabel} placeholder="Table 4" />
        <Button
          title="Add table"
          busy={busy === 'add'}
          disabled={label.trim().length < 1}
          onPress={() => void add()}
        />
      </Card>
      {loading && !data ? <Loading /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No tables yet" note="Add a table to get its QR code." />
      ) : null}
      {data?.map((t) => {
        const link = links[t.id];
        const html = link ? qrPageHtml(shop, t.label, link) : null;
        return (
          <Card key={t.id}>
            {rename?.id === t.id ? (
              <View style={styles.gap}>
                <Field
                  label="Table name"
                  value={rename.label}
                  onChangeText={(v) => setRename({ id: t.id, label: v })}
                />
                <Button title="Save name" busy={busy === t.id} onPress={() => void saveRename()} />
                <Button title="Cancel" variant="secondary" onPress={() => setRename(null)} />
              </View>
            ) : (
              <Text style={styles.name}>{t.label}</Text>
            )}
            {link && html ? (
              <View style={styles.qr}>
                <QrCode value={link} size={240} />
                <Button title="Print (A6)" onPress={() => void printQrPage(html)} />
                <Button
                  title="Share"
                  variant="secondary"
                  onPress={() => {
                    void shareQrPage(html, t.label).then((ok) => {
                      if (!ok) showAlert('Cannot share here', 'Use Print instead.');
                    });
                  }}
                />
              </View>
            ) : (
              <Text style={styles.muted}>
                The QR code is shown when a table is added or renewed. To print it again, make a new
                one.
              </Text>
            )}
            <Button
              title="New QR code"
              variant="secondary"
              busy={busy === t.id}
              onPress={() => renew(t)}
            />
            {rename?.id !== t.id ? (
              <Button
                title="Rename"
                variant="secondary"
                onPress={() => setRename({ id: t.id, label: t.label })}
              />
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 22, fontWeight: '800', color: colors.text },
  muted: { fontSize: 14, color: colors.textMuted },
  qr: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  gap: { gap: 8 },
});
