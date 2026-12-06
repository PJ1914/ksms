import { DateField } from '@/components/DatePicker';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData, patchData, postData, putData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { useLoad } from '@/hooks/useLoad';
import {
  Chip,
  PButton,
  PCard,
  PEmpty,
  PError,
  PField,
  PLoading,
  PScreen,
  SectionHead,
  Sheet,
} from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import type { Licence, Pharmacist } from '@/pharmacy/types';
import { friendlyError } from '@/utils/errors';

const FORMS = [
  { key: 'FORM_20', label: 'Form 20 (retail)' },
  { key: 'FORM_21', label: 'Form 21 (retail)' },
  { key: 'FORM_20B', label: 'Form 20B (wholesale)' },
  { key: 'FORM_21B', label: 'Form 21B (wholesale)' },
  { key: 'OTHER', label: 'Other' },
] as const;

/** Licences, the registered pharmacist and Schedule X: set once, printed on every bill. */
export default function LicencesScreen() {
  const { can } = useAuth();
  const manage = can('pharmacy.manage');
  const licences = useLoad(() => getData<Licence[]>('/pharmacy/licences'), []);
  const pharmacists = useLoad(() => getData<Pharmacist[]>('/pharmacy/pharmacists'), []);
  const settings = useLoad(() => getData<{ scheduleXEnabled: boolean }>('/pharmacy/settings'), []);
  const [licenceOpen, setLicenceOpen] = useState(false);
  const [pharmOpen, setPharmOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const reloadAll = () => {
    void licences.reload();
    void pharmacists.reload();
    void settings.reload();
  };

  return (
    <PScreen
      title="Licences & pharmacists"
      subtitle="Printed on every pharmacy bill"
      max={880}
      onRefresh={reloadAll}
      refreshing={licences.refreshing}
    >
      <PError message={err ?? licences.error ?? pharmacists.error} />
      <SectionHead
        title="Drug licences"
        action={
          manage ? (
            <PButton
              title="Add"
              icon="add"
              small
              variant="soft"
              onPress={() => setLicenceOpen(true)}
            />
          ) : undefined
        }
      />
      {licences.loading && !licences.data ? (
        <PLoading />
      ) : (licences.data ?? []).length === 0 ? (
        <PEmpty
          icon="shield-checkmark-outline"
          title="No licence added"
          note="Add Form 20 and Form 21 (or 20B and 21B) with their numbers and validity."
        />
      ) : (
        (licences.data ?? []).map((l) => (
          <PCard key={l.id} tone={l.expired && l.isActive ? 'bad' : undefined}>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>
                  {l.form.replace('_', ' ')} · {l.number}
                </Text>
                <Text style={s.sub}>
                  {l.validUntil
                    ? `Valid until ${l.validUntil}${l.expired ? ' (expired)' : ''}`
                    : 'No end date'}
                  {l.isActive ? '' : ' · switched off'}
                </Text>
              </View>
              {manage ? (
                <PButton
                  title={l.isActive ? 'Switch off' : 'Switch on'}
                  small
                  variant="ghost"
                  onPress={() =>
                    patchData(`/pharmacy/licences/${l.id}`, { isActive: !l.isActive })
                      .then(reloadAll)
                      .catch((e) => setErr(friendlyError(e)))
                  }
                />
              ) : null}
            </View>
          </PCard>
        ))
      )}

      <SectionHead
        title="Registered pharmacists"
        action={
          manage ? (
            <PButton
              title="Add"
              icon="add"
              small
              variant="soft"
              onPress={() => setPharmOpen(true)}
            />
          ) : undefined
        }
      />
      {(pharmacists.data ?? []).map((p) => (
        <PCard key={p.id}>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>
                {p.name}
                {p.isDefault ? '  · default' : ''}
              </Text>
              <Text style={s.sub}>
                Reg. {p.registrationNo}
                {p.councilState ? ` · ${p.councilState}` : ''}
                {p.isActive ? '' : ' · switched off'}
              </Text>
            </View>
            {manage && !p.isDefault && p.isActive ? (
              <PButton
                title="Make default"
                small
                variant="ghost"
                onPress={() =>
                  patchData(`/pharmacy/pharmacists/${p.id}`, { isDefault: true })
                    .then(reloadAll)
                    .catch((e) => setErr(friendlyError(e)))
                }
              />
            ) : null}
          </View>
        </PCard>
      ))}

      <SectionHead title="Schedule X" />
      <PCard>
        <Text style={s.name}>Sell Schedule X drugs</Text>
        <Text style={s.sub}>
          Off by default. When on, only people with the Schedule X permission can bill them, and
          they go in the X register.
        </Text>
        <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
          <Chip
            label={settings.data?.scheduleXEnabled ? 'On' : 'Off'}
            selected={!!settings.data?.scheduleXEnabled}
            onPress={
              manage
                ? () =>
                    putData('/pharmacy/settings', {
                      scheduleXEnabled: !settings.data?.scheduleXEnabled,
                    })
                      .then(reloadAll)
                      .catch((e) => setErr(friendlyError(e)))
                : undefined
            }
          />
        </View>
      </PCard>

      <LicenceSheet
        visible={licenceOpen}
        onClose={() => setLicenceOpen(false)}
        onSaved={() => {
          setLicenceOpen(false);
          reloadAll();
        }}
      />
      <PharmacistSheet
        visible={pharmOpen}
        onClose={() => setPharmOpen(false)}
        onSaved={() => {
          setPharmOpen(false);
          reloadAll();
        }}
      />
    </PScreen>
  );
}

function LicenceSheet({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<(typeof FORMS)[number]['key']>('FORM_20');
  const [number, setNumber] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet
      visible={visible}
      title="Add drug licence"
      onClose={onClose}
      footer={
        <PButton
          title="Save licence"
          busy={busy}
          disabled={number.trim().length < 2}
          onPress={async () => {
            setBusy(true);
            setErr(null);
            try {
              await postData('/pharmacy/licences', {
                form,
                number: number.trim(),
                ...(until.trim() ? { validUntil: until.trim() } : {}),
              });
              setNumber('');
              setUntil('');
              onSaved();
            } catch (e) {
              setErr(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <PError message={err} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
        {FORMS.map((f) => (
          <Chip
            key={f.key}
            label={f.label}
            selected={form === f.key}
            onPress={() => setForm(f.key)}
          />
        ))}
      </View>
      <PField
        label="Licence number"
        value={number}
        onChangeText={setNumber}
        autoCapitalize="characters"
      />
      <DateField
        look="pharmacy"
        label="Valid until"
        value={until}
        onChange={setUntil}
        optional
        placeholder="No end date"
        hint="Leave empty if the licence has no end date."
      />
    </Sheet>
  );
}

function PharmacistSheet({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [reg, setReg] = useState('');
  const [council, setCouncil] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet
      visible={visible}
      title="Add pharmacist"
      onClose={onClose}
      footer={
        <PButton
          title="Save pharmacist"
          busy={busy}
          disabled={name.trim().length < 2 || reg.trim().length < 2}
          onPress={async () => {
            setBusy(true);
            setErr(null);
            try {
              await postData('/pharmacy/pharmacists', {
                name: name.trim(),
                registrationNo: reg.trim(),
                ...(council.trim() ? { councilState: council.trim() } : {}),
              });
              setName('');
              setReg('');
              setCouncil('');
              onSaved();
            } catch (e) {
              setErr(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <PError message={err} />
      <PField label="Full name" value={name} onChangeText={setName} autoCapitalize="words" />
      <PField
        label="Pharmacy Council registration no."
        value={reg}
        onChangeText={setReg}
        autoCapitalize="characters"
      />
      <PField
        label="State council (optional)"
        value={council}
        onChangeText={setCouncil}
        autoCapitalize="words"
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 15.5, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
});
