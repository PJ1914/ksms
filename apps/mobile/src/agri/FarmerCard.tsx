import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { patchData, getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Button,
  Card,
  Choice,
  EntryRow,
  ErrorText,
  Field,
  Group,
  KeyValue,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';
import { todayInIndia } from '@/utils/today';
import { dueLabel } from './rules';

interface Farmer {
  village: string | null;
  isDealer: boolean;
  dealerLicenceNo: string | null;
  balance: string;
  nextDueDate: string | null;
  bills: {
    saleId: string;
    saleNumber: string;
    date: string;
    total: string;
    credit: string;
    dueDate: string | null;
  }[];
}

/** The farmer's village, dealer licence, harvest due date and credit bills, on the customer page. */
export function FarmerCard({
  customerId,
  version,
  onSaved,
}: {
  customerId: string;
  version: number | undefined;
  onSaved: () => void;
}) {
  const { can } = useAuth();
  const today = todayInIndia();
  const f = useLoad<Farmer>(() => getData<Farmer>(`/agri/farmers/${customerId}`), [customerId]);
  const [edit, setEdit] = useState<{ village: string; dealer: boolean; licence: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = f.data;
  if (!d) return <ErrorText message={f.error} />;

  async function save() {
    if (!edit) return;
    setBusy(true);
    setError(null);
    try {
      await patchData(`/customers/${customerId}`, {
        village: edit.village.trim() || null,
        isDealer: edit.dealer,
        dealerLicenceNo: edit.dealer ? edit.licence.trim() || null : null,
        version,
      });
      setEdit(null);
      await f.reload();
      onSaved();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const owes = Number(d.balance) > 0;
  return (
    <>
      <SectionTitle>Farmer details</SectionTitle>
      <Card>
        {edit ? (
          <>
            <Field
              label="Village"
              value={edit.village}
              onChangeText={(village) => setEdit({ ...edit, village })}
              autoCapitalize="words"
              maxLength={80}
            />
            <Choice
              label="A dealer or bulk buyer"
              options={[
                { key: 'no', label: 'No' },
                { key: 'yes', label: 'Yes' },
              ]}
              value={edit.dealer ? 'yes' : 'no'}
              onChange={(v) => setEdit({ ...edit, dealer: v === 'yes' })}
            />
            {edit.dealer ? (
              <Field
                label="Their licence number"
                value={edit.licence}
                onChangeText={(licence) => setEdit({ ...edit, licence })}
                maxLength={60}
              />
            ) : null}
            <ErrorText message={error} />
            <Button title="Save farmer details" busy={busy} onPress={() => void save()} />
            <Button title="Cancel" variant="secondary" onPress={() => setEdit(null)} />
          </>
        ) : (
          <>
            <KeyValue label="Village" value={d.village ?? 'Not set'} />
            {d.isDealer ? (
              <KeyValue label="Dealer licence" value={d.dealerLicenceNo ?? '-'} />
            ) : null}
            {owes && d.nextDueDate ? (
              <KeyValue
                label={`Due at harvest ${d.nextDueDate}`}
                value={dueLabel(d.nextDueDate, today)}
                tone={d.nextDueDate < today ? 'danger' : undefined}
              />
            ) : null}
            {can('customer.manage') ? (
              <Button
                title="Edit village and dealer"
                icon="create-outline"
                variant="secondary"
                onPress={() =>
                  setEdit({
                    village: d.village ?? '',
                    dealer: d.isDealer,
                    licence: d.dealerLicenceNo ?? '',
                  })
                }
              />
            ) : null}
          </>
        )}
      </Card>
      {d.bills.length > 0 ? (
        <>
          <SectionTitle>Credit bills</SectionTitle>
          <Group>
            {d.bills.slice(0, 10).map((b) => (
              <EntryRow
                key={b.saleId}
                title={b.saleNumber}
                subtitle={`${b.date}${b.dueDate ? ` · due ${b.dueDate}` : ''} · bill ${formatINR(b.total)}`}
                amount={formatINR(b.credit)}
                direction="out"
                onPress={() => router.push(`/sale/${b.saleId}` as Href)}
              />
            ))}
          </Group>
        </>
      ) : null}
    </>
  );
}
