import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { getData, postData } from '@/api/client';
import type { DeviceRow } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { thisDeviceUid } from '@/auth/session';
import {
  Badge,
  Button,
  ButtonSlot,
  Card,
  EmptyState,
  ErrorText,
  Group,
  IconTile,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { illustrations } from '@/theme/art';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { formatDateTime } from '@/utils/format';
import { haptic } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';

type Action = 'revoke' | 'restore' | 'release';

/**
 * The phones signed in to this shop. A lost or stolen phone can be blocked (it signs out at once and cannot sign
 * in again), unblocked later, or freed so a different person can use it.
 */
export default function DevicesScreen() {
  const { can } = useAuth();
  const canManage = can('employee.manage');
  const [mine, setMine] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const phones = useLoad(() => getData<DeviceRow[]>('/devices'), []);

  useEffect(() => {
    void thisDeviceUid().then(setMine);
  }, []);

  function run(d: DeviceRow, action: Action, title: string, body: string, confirm: string) {
    showAlert(title, body, [
      { text: 'Keep as it is', style: 'cancel' },
      {
        text: confirm,
        style: action === 'restore' ? 'default' : 'destructive',
        onPress: () => {
          setBusyId(d.id);
          setProblem(null);
          postData(`/devices/${d.id}/${action}`)
            .then(() => {
              haptic('success');
              return phones.reload();
            })
            .catch((e: unknown) => {
              haptic('error');
              setProblem(friendlyError(e));
            })
            .finally(() => setBusyId(null));
        },
      },
    ]);
  }

  if (phones.loading) return <Loading />;
  const list = phones.data ?? [];
  const active = list.filter((d) => !d.revokedAt);
  const blocked = list.filter((d) => d.revokedAt);

  const row = (d: DeviceRow) => {
    const isMine = !!mine && d.deviceUid === mine;
    const label = d.name?.trim() || 'Phone';
    const who = d.user?.fullName ? `Used by ${d.user.fullName}` : 'Not used yet';
    const confirm = (action: Action) => {
      if (action === 'restore') {
        run(
          d,
          'restore',
          `Unblock ${label}?`,
          `${d.user?.fullName ?? 'Anyone'} will be able to sign in on this phone again. Only do this if you have it back or it was blocked by mistake.`,
          'Unblock',
        );
      } else if (action === 'revoke') {
        run(
          d,
          'revoke',
          `Block ${label}?`,
          isMine
            ? 'This is the phone you are using. You will be signed out now, and it cannot sign in again until you unblock it from another phone.'
            : 'Everyone signed in on it is signed out at once, and it cannot sign in again until you unblock it. Use this for a lost or stolen phone.',
          'Block it',
        );
      } else {
        run(
          d,
          'release',
          `Free ${label}?`,
          isMine
            ? 'This is the phone you are using. You will be signed out now. Anyone can then sign in on it as a new phone.'
            : 'It is signed out now, and a different person can sign in on it as a new phone. Use this when a phone is handed to someone else.',
          'Free it',
        );
      }
    };
    const busy = busyId === d.id;
    return (
      <View key={d.id} style={{ padding: 14, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconTile icon="phone-portrait-outline" tint={d.revokedAt ? 'tomato' : 'green'} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={2}>
              {label}
            </Text>
            <Text style={{ fontSize: 13, color: colors.textMuted }} numberOfLines={1}>
              {who}
            </Text>
          </View>
          {isMine ? (
            <Badge text="This phone" tone="good" />
          ) : d.revokedAt ? (
            <Badge text="Blocked" tone="bad" />
          ) : null}
        </View>
        <Text style={{ fontSize: 13, color: colors.textMuted }}>
          {d.lastSeenAt ? `Last used ${formatDateTime(d.lastSeenAt)}` : 'Never used'}
          {d.appVersion ? ` · app ${d.appVersion}` : ''}
        </Text>
        {canManage ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {d.revokedAt ? (
              <ButtonSlot>
                <Button
                  title="Unblock"
                  variant="secondary"
                  busy={busy}
                  onPress={() => confirm('restore')}
                />
              </ButtonSlot>
            ) : (
              <>
                <ButtonSlot>
                  <Button
                    title="Block"
                    variant="secondary"
                    busy={busy}
                    onPress={() => confirm('revoke')}
                  />
                </ButtonSlot>
                <ButtonSlot>
                  <Button
                    title="Free it"
                    variant="secondary"
                    busy={busy}
                    onPress={() => confirm('release')}
                  />
                </ButtonSlot>
              </>
            )}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Screen onRefresh={() => void phones.reload(true)} refreshing={phones.refreshing}>
      <Stack.Screen options={{ title: 'Phones' }} />
      <ErrorText message={phones.error ?? problem} />
      <Card>
        <Text style={{ color: colors.textMuted }}>
          These are the phones that have signed in to your shop.
          {canManage
            ? ' If one is lost or stolen, block it: it signs out at once and cannot get back in.'
            : ' Only the owner can block a phone.'}
        </Text>
      </Card>

      {list.length === 0 ? (
        <EmptyState art={illustrations.emptySearch} title="No phones yet" />
      ) : (
        <>
          <SectionTitle>{`Active phones (${active.length})`}</SectionTitle>
          {active.length ? <Group>{active.map(row)}</Group> : null}
          {blocked.length ? (
            <>
              <SectionTitle>{`Blocked (${blocked.length})`}</SectionTitle>
              <Group>{blocked.map(row)}</Group>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
