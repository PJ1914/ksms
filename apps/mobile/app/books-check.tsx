import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, EmptyState, ErrorText, Screen, SectionTitle } from '@/components/ui';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';

const CHECKS = [
  {
    key: 'sales',
    label: 'Sales and billing',
    path: '/sales/reconciliation',
    note: 'Bill totals, payments, stock out, GST',
  },
  {
    key: 'stock',
    label: 'Stock',
    path: '/inventory/reconciliation',
    note: 'Stock counts agree with every movement',
  },
  {
    key: 'buying',
    label: 'Buying and suppliers',
    path: '/procurement/reconciliation',
    note: 'Purchases, receipts, supplier balances',
  },
  {
    key: 'collections',
    label: 'Collections and khata',
    path: '/collections/reconciliation',
    note: 'Money collected, customer dues',
  },
  {
    key: 'money',
    label: 'Cash and closing',
    path: '/finance/reconciliation',
    note: 'Cashbook, expenses, daily closing',
  },
] as const;

type Result = { ok: boolean; problems: { name: string; count: number }[] } | { error: string };

/** Each check returns lists that must all be EMPTY. A non-empty list is a place where two records disagree. */
function summarise(data: Record<string, unknown>): {
  ok: boolean;
  problems: { name: string; count: number }[];
} {
  const problems = Object.entries(data)
    .filter(([, v]) => Array.isArray(v) && v.length > 0)
    .map(([name, v]) => ({ name, count: (v as unknown[]).length }));
  const explicit = (data as { ok?: unknown }).ok;
  return { ok: problems.length === 0 && explicit !== false, problems };
}
const words = (k: string) =>
  k
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .toLowerCase();

/** "Check my books": the owner runs the server's consistency checks and reads the answer in plain words. */
export default function BooksCheckScreen() {
  const { can } = useAuth();
  const [results, setResults] = useState<Record<string, Result>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runAll() {
    setRunning(true);
    setError(null);
    const out: Record<string, Result> = {};
    // one after another: the server allows only a couple of these a minute
    for (const c of CHECKS) {
      try {
        out[c.key] = summarise(await getData<Record<string, unknown>>(c.path));
      } catch (e) {
        out[c.key] = { error: friendlyError(e) };
        if (String(friendlyError(e)).toLowerCase().includes('too many')) break;
      }
      setResults({ ...out });
    }
    setRunning(false);
  }

  if (!can('system.reconcile'))
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Check my books' }} />
        <EmptyState icon="lock-closed-outline" title="Only the owner can run this" />
      </Screen>
    );

  const done = Object.keys(results).length === CHECKS.length;
  const allOk = done && Object.values(results).every((r) => 'ok' in r && r.ok);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Check my books' }} />
      <Card>
        <Text style={{ color: colors.textMuted, marginBottom: 10 }}>
          This compares your bills, stock, money and khata with each other. If everything agrees,
          every line below shows a tick. Run it in a quiet hour.
        </Text>
        <Button
          title={running ? 'Checking…' : done ? 'Check again' : 'Run the checks'}
          icon="shield-checkmark"
          onPress={runAll}
          busy={running}
        />
      </Card>
      <ErrorText message={error} />
      {done ? (
        <Card tint={allOk ? 'green' : 'tomato'}>
          <Text
            style={{
              fontWeight: '800',
              fontSize: 16,
              color: allOk ? colors.success : colors.danger,
            }}
          >
            {allOk ? 'All your books agree.' : 'Something does not match. See below.'}
          </Text>
        </Card>
      ) : null}
      <SectionTitle>Checks</SectionTitle>
      {CHECKS.map((c) => {
        const r = results[c.key];
        return (
          <Card key={c.key}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.text }}>{c.label}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{c.note}</Text>
              </View>
              {!r ? (
                <Badge text="Not run" />
              ) : 'error' in r ? (
                <Badge text="Could not run" tone="warn" />
              ) : r.ok ? (
                <Badge text="All agree" tone="good" />
              ) : (
                <Badge text="Mismatch" tone="bad" />
              )}
            </View>
            {r && 'error' in r ? (
              <Text style={{ color: colors.danger, marginTop: 6 }}>{r.error}</Text>
            ) : null}
            {r && 'problems' in r
              ? r.problems.map((p) => (
                  <Text key={p.name} style={{ color: colors.danger, marginTop: 6 }}>
                    {p.count} × {words(p.name)}
                  </Text>
                ))
              : null}
          </Card>
        );
      })}
    </Screen>
  );
}
