import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { getData, putData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Button,
  Card,
  Choice,
  ErrorText,
  Field,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import type { AgriSettings } from '@/agri/types';

const YES_NO = [
  { key: 'yes', label: 'Yes' },
  { key: 'no', label: 'No' },
] as const;
const month = (v: string) => /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 12;

/** Rules for this shop: PoS receipt, farmer on the memo, season months and the reminder message. */
export default function AgriSettingsScreen() {
  const { can } = useAuth();
  const s = useLoad<AgriSettings>(() => getData<AgriSettings>('/agri/settings'), []);
  const [pos, setPos] = useState(false);
  const [farmer, setFarmer] = useState(true);
  const [kFrom, setKFrom] = useState('6');
  const [kTo, setKTo] = useState('10');
  const [rFrom, setRFrom] = useState('11');
  const [rTo, setRTo] = useState('3');
  const [template, setTemplate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const d = s.data;
    if (!d) return;
    setPos(d.requirePosReceipt);
    setFarmer(d.requireFarmer);
    setKFrom(String(d.seasons.kharif.from));
    setKTo(String(d.seasons.kharif.to));
    setRFrom(String(d.seasons.rabi.from));
    setRTo(String(d.seasons.rabi.to));
    setTemplate(d.reminderTemplate);
  }, [s.data]);

  const valid = [kFrom, kTo, rFrom, rTo].every(month) && template.trim().length > 0;
  const manage = can('agri.manage');

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await putData('/agri/settings', {
        requirePosReceipt: pos,
        requireFarmer: farmer,
        kharif: { from: Number(kFrom), to: Number(kTo) },
        rabi: { from: Number(rFrom), to: Number(rTo) },
        reminderTemplate: template.trim(),
      });
      setSaved(true);
      await s.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        manage ? (
          <Button title="Save settings" busy={busy} disabled={!valid} onPress={() => void save()} />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Agri settings' }} />
      <ErrorText message={s.error ?? error} />
      {s.loading && !s.data ? <Loading /> : null}
      <SectionTitle>On the bill</SectionTitle>
      <Card>
        <Choice
          label="PoS receipt number is required for subsidised fertilizer"
          options={YES_NO}
          value={pos ? 'yes' : 'no'}
          onChange={(v) => setPos(v === 'yes')}
        />
        <Choice
          label="Subsidised fertilizer and pesticide bills need a farmer with a village"
          options={YES_NO}
          value={farmer ? 'yes' : 'no'}
          onChange={(v) => setFarmer(v === 'yes')}
        />
      </Card>
      <SectionTitle>Seasons (month numbers 1 to 12)</SectionTitle>
      <Card>
        <Text style={{ color: colors.textMuted, marginBottom: 8 }}>
          A credit bill falls due at the end of its season unless you pick another date.
        </Text>
        <Field
          label="Kharif starts in month"
          value={kFrom}
          onChangeText={setKFrom}
          keyboardType="number-pad"
          error={month(kFrom) ? null : 'Enter 1 to 12'}
        />
        <Field
          label="Kharif ends in month"
          value={kTo}
          onChangeText={setKTo}
          keyboardType="number-pad"
          error={month(kTo) ? null : 'Enter 1 to 12'}
        />
        <Field
          label="Rabi starts in month"
          value={rFrom}
          onChangeText={setRFrom}
          keyboardType="number-pad"
          error={month(rFrom) ? null : 'Enter 1 to 12'}
        />
        <Field
          label="Rabi ends in month"
          value={rTo}
          onChangeText={setRTo}
          keyboardType="number-pad"
          error={month(rTo) ? null : 'Enter 1 to 12'}
        />
      </Card>
      <SectionTitle>Reminder message</SectionTitle>
      <Card>
        <Field
          label="Text sent to the farmer"
          value={template}
          onChangeText={setTemplate}
          multiline
          hint="Use {name}, {amount}, {date} and {shop}."
        />
      </Card>
      {saved ? <Text style={{ color: colors.success, fontWeight: '700' }}>Saved.</Text> : null}
    </Screen>
  );
}
