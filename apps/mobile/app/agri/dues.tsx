import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';
import { getData } from '@/api/client';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorText,
  Hero,
  ListRow,
  Loading,
  Screen,
  Segmented,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';
import { todayInIndia } from '@/utils/today';
import { dueLabel, farmersLabel } from '@/agri/rules';
import type { FarmerDue, VillageDue } from '@/agri/types';

const FILTERS = [
  { key: 'all', label: 'All dues' },
  { key: 'overdue', label: 'Overdue' },
] as const;

/** What farmers owe, village by village (the collection route). With ?village= it lists that village's farmers. */
export default function DuesScreen() {
  const { village } = useLocalSearchParams<{ village?: string }>();
  return village ? <Farmers village={village} /> : <Villages />;
}

function Villages() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const today = todayInIndia();
  const r = useLoad(
    () =>
      getData<{ totalDue: string; villages: VillageDue[] }>(
        `/agri/dues/villages${filter === 'overdue' ? '?overdue=true' : ''}`,
      ),
    [filter],
  );
  const villages = r.data?.villages ?? [];
  return (
    <Screen onRefresh={() => void r.reload(true)} refreshing={r.refreshing}>
      <Stack.Screen options={{ title: 'Village dues' }} />
      <Segmented options={FILTERS} value={filter} onChange={setFilter} />
      <ErrorText message={r.error} />
      {r.loading && !r.data ? <Loading /> : null}
      {r.data ? (
        <Hero
          label={filter === 'overdue' ? 'Overdue' : 'Total due'}
          value={formatINR(r.data.totalDue)}
          tint="mango"
        />
      ) : null}
      {r.data && villages.length === 0 ? (
        <EmptyState
          icon="checkmark-circle-outline"
          title={filter === 'overdue' ? 'Nothing overdue' : 'No farmer owes anything'}
        />
      ) : null}
      {villages.map((v) => (
        <ListRow
          key={v.village}
          title={v.village}
          subtitle={`${farmersLabel(v.farmers)} · ${dueLabel(v.nextDueDate, today)}`}
          right={formatINR(v.totalDue)}
          icon="location-outline"
          tint={v.overdue ? 'tomato' : 'green'}
          onPress={() => router.push(`/agri/dues?village=${encodeURIComponent(v.village)}` as Href)}
        />
      ))}
    </Screen>
  );
}

/** WhatsApp wants the country code; a 10-digit Indian mobile gets 91 in front. */
const whatsappNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
};

function Farmers({ village }: { village: string }) {
  const today = todayInIndia();
  const r = useLoad<FarmerDue[]>(
    () => getData<FarmerDue[]>(`/agri/dues/farmers?village=${encodeURIComponent(village)}`),
    [village],
  );
  const [error, setError] = useState<string | null>(null);

  /** Opens WhatsApp with the message filled in; the owner presses send there. */
  async function remind(id: string) {
    setError(null);
    try {
      const m = await getData<{ phone: string | null; message: string }>(
        `/agri/farmers/${id}/reminder`,
      );
      if (!m.phone) return setError('This farmer has no mobile number.');
      await Linking.openURL(
        `https://wa.me/${whatsappNumber(m.phone)}?text=${encodeURIComponent(m.message)}`,
      );
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <Screen onRefresh={() => void r.reload(true)} refreshing={r.refreshing}>
      <Stack.Screen options={{ title: village }} />
      <ErrorText message={r.error ?? error} />
      {r.loading && !r.data ? <Loading /> : null}
      {r.data && r.data.length === 0 ? (
        <EmptyState icon="checkmark-circle-outline" title="Nothing due here" />
      ) : null}
      {(r.data ?? []).map((f) => (
        <ListRow
          key={f.id}
          leading={<Avatar name={f.name} />}
          title={f.name}
          subtitle={`${formatINR(f.balance)} · ${dueLabel(f.nextDueDate, today)}`}
          onPress={() => router.push(`/customer/${f.id}` as Href)}
          actions={
            f.phone ? (
              <Button title="Remind" variant="secondary" onPress={() => void remind(f.id)} />
            ) : undefined
          }
        />
      ))}
    </Screen>
  );
}
