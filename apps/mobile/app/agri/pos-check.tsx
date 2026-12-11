import { Stack } from 'expo-router';
import Decimal from 'decimal.js';
import { useState } from 'react';
import { Text } from 'react-native';
import { getData, postData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorText,
  Field,
  KeyValue,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { todayInIndia } from '@/utils/today';
import { PdfButton, qty } from '@/agri/parts';
import type { PosCheckItem, PosCheckRow } from '@/agri/types';

const QTY = /^\d{1,9}(\.\d{1,3})?$/;

/** Our stock of each subsidised fertilizer next to the number on the government PoS machine. */
export default function PosCheckScreen() {
  const today = todayInIndia();
  const list = useLoad<PosCheckItem[]>(() => getData<PosCheckItem[]>('/agri/pos-check'), []);
  return (
    <Screen onRefresh={() => void list.reload(true)} refreshing={list.refreshing}>
      <Stack.Screen options={{ title: 'PoS stock check' }} />
      <ErrorText message={list.error} />
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && list.data.length === 0 ? (
        <EmptyState
          icon="swap-horizontal-outline"
          title="No subsidised fertilizer"
          note="Mark urea, DAP and others as subsidised in their agri details."
        />
      ) : null}
      {(list.data ?? []).map((p) => (
        <Item key={p.productId} p={p} onSaved={() => void list.reload()} />
      ))}
      {list.data && list.data.length > 0 ? (
        <>
          <SectionTitle>This month's checks</SectionTitle>
          <History />
          <PdfButton
            path={`/agri/pos-check/history/pdf?from=${today.slice(0, 8)}01&to=${today}`}
            name={`pos-check-${today}.pdf`}
          />
        </>
      ) : null}
    </Screen>
  );
}

/** Checks saved this month, newest first. */
function History() {
  const h = useLoad(() => getData<{ rows: PosCheckRow[] }>('/agri/pos-check/history'), []);
  const rows = h.data?.rows ?? [];
  if (!rows.length) return <ErrorText message={h.error} />;
  return (
    <Card>
      {rows.slice(0, 30).map((r) => (
        <KeyValue
          key={r.id}
          label={`${r.date} · ${r.productName}`}
          value={
            Number(r.difference) === 0
              ? 'Matched'
              : `App ${qty(r.appQuantity)}, PoS ${qty(r.posQuantity)}`
          }
          tone={Number(r.difference) === 0 ? 'success' : 'danger'}
        />
      ))}
    </Card>
  );
}

function Item({ p, onSaved }: { p: PosCheckItem; onSaved: () => void }) {
  const { can } = useAuth();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = QTY.test(value);
  const diff = valid ? new Decimal(value).minus(p.appQuantity) : null;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await postData('/agri/pos-check', { productId: p.productId, posQuantity: value });
      setValue('');
      onSaved();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 6 }}>{p.name}</Text>
      <KeyValue label="Stock in this app" value={`${qty(p.appQuantity)} ${p.unit}`} bold />
      {p.lastCheckDate ? (
        <KeyValue
          label={`Last check ${p.lastCheckDate}`}
          value={
            Number(p.lastDifference) === 0 ? 'Matched' : `Off by ${qty(p.lastDifference ?? '0')}`
          }
          tone={Number(p.lastDifference) === 0 ? 'success' : 'danger'}
        />
      ) : null}
      {can('agri.manage') ? (
        <>
          <Field
            label={`Stock on the PoS machine (${p.unit})`}
            value={value}
            onChangeText={setValue}
            keyboardType="decimal-pad"
          />
          {diff ? (
            <Badge
              text={
                diff.isZero()
                  ? 'Matches'
                  : `PoS shows ${diff.abs().toFixed()} ${p.unit} ${diff.gt(0) ? 'more' : 'less'}`
              }
              tone={diff.isZero() ? 'good' : 'bad'}
            />
          ) : null}
          <ErrorText message={error} />
          <Button
            title="Save check"
            variant="secondary"
            busy={busy}
            disabled={!valid}
            onPress={() => void save()}
          />
        </>
      ) : null}
    </Card>
  );
}
