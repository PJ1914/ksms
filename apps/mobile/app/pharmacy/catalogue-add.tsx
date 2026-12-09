import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { getData, newKey, postData } from '@/api/client';
import {
  type CatalogueMedicine,
  type Schedule,
  catalogueReady,
  saltLine,
  scheduleAdvice,
  subtitle,
  toImportRow,
} from '@/pharmacy/catalogue';
import { clearCatalogueCache, useCatalogueSearch } from '@/pharmacy/CatalogueSuggest';
import {
  Chip,
  PButton,
  PCard,
  PEmpty,
  PError,
  PLoading,
  PScreen,
  PSearch,
  ScheduleChip,
  SectionHead,
} from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import { friendlyError } from '@/utils/errors';

interface Result {
  created: number;
  skipped: { row: number; name: string }[];
  failed: { row: number; name: string; message: string }[];
}
interface Picked {
  m: CatalogueMedicine;
  /** null until the shop chooses: a missing suggestion is never treated as "no schedule". */
  schedule: Schedule | null;
}

const MAX = 300;
const CHOICES: { key: Schedule; label: string }[] = [
  { key: 'NONE', label: 'OTC' },
  { key: 'H', label: 'H' },
  { key: 'H1', label: 'H1' },
  { key: 'X', label: 'X' },
  { key: 'G', label: 'G' },
  { key: 'C', label: 'C' },
];

/**
 * Add many medicines from the shared medicine list: search, tap to pick, confirm each schedule, add all.
 * Only names, salts, company, form and pack are copied; MRP, batch and expiry come with the stock.
 */
export default function CatalogueAddScreen() {
  const [status, setStatus] = useState<{ available: boolean; medicines: number } | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const key = useRef(newKey());
  const { results, loading } = useCatalogueSearch(q, !!status?.available, 20);

  useEffect(() => {
    getData<{ available: boolean; medicines: number }>('/medicine-catalogue/status')
      .then(setStatus)
      .catch((e) => {
        setStatus({ available: false, medicines: 0 });
        setError(friendlyError(e));
      });
  }, []);

  const isPicked = (id: number) => picked.some((p) => p.m.id === id);
  const toggle = (m: CatalogueMedicine) => {
    setResult(null);
    setPicked((list) =>
      list.some((p) => p.m.id === m.id)
        ? list.filter((p) => p.m.id !== m.id)
        : list.length >= MAX
          ? list
          : [...list, { m, schedule: m.scheduleSuggestion?.schedule ?? null }],
    );
  };
  const setSchedule = (id: number, schedule: Schedule) =>
    setPicked((list) => list.map((p) => (p.m.id === id ? { ...p, schedule } : p)));
  const unknown = picked.filter((p) => p.schedule === null).length;

  const send = async () => {
    if (unknown > 0) return setError('Choose the schedule for every medicine marked "Choose".');
    setBusy(true);
    setError(null);
    try {
      const rows = picked.map((p) => toImportRow(p.m, p.schedule!));
      const r = await postData<Result>('/pharmacy/medicines/import', { rows }, key.current);
      key.current = newKey();
      clearCatalogueCache();
      setResult(r);
      setPicked([]);
      setQ('');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (!status) {
    return (
      <PScreen title="Add from medicine list">
        <PLoading />
      </PScreen>
    );
  }
  if (!status.available) {
    return (
      <PScreen title="Add from medicine list">
        <PError message={error} />
        <PEmpty
          icon="list-outline"
          title="The medicine list is not available yet"
          note="Add medicines one by one or paste a list from Excel for now."
          action={
            <PButton
              title="Import from a list"
              icon="cloud-upload-outline"
              variant="soft"
              onPress={() => router.replace('/pharmacy/import' as never)}
            />
          }
        />
      </PScreen>
    );
  }

  return (
    <PScreen
      title="Add from medicine list"
      subtitle="Search, tap to pick, check the schedule, add"
      max={880}
      footer={
        result && picked.length === 0 ? (
          <PButton title="Done" icon="checkmark" onPress={() => router.back()} />
        ) : (
          <PButton
            title={
              unknown > 0
                ? `Choose ${unknown} schedule${unknown === 1 ? '' : 's'} first`
                : `Add ${picked.length} medicine${picked.length === 1 ? '' : 's'}`
            }
            icon="add-circle"
            disabled={picked.length === 0 || unknown > 0}
            busy={busy}
            onPress={send}
          />
        )
      }
    >
      <PError message={error} />
      {result ? (
        <PCard tone="good">
          <Text style={{ color: pc.tealDark, fontWeight: '800', fontSize: 16 }}>
            {result.created} added
            {result.skipped.length ? `, ${result.skipped.length} already in your shop` : ''}
            {result.failed.length ? `, ${result.failed.length} could not be added` : ''}
          </Text>
          {result.failed.map((f) => (
            <Text key={f.row} style={{ color: pc.coral, fontSize: 13, marginTop: 4 }}>
              {f.name}: {f.message}
            </Text>
          ))}
          <Text style={{ color: pc.muted, marginTop: 4 }}>
            Enter MRP, batch and expiry when you receive stock.
          </Text>
        </PCard>
      ) : null}

      <PSearch
        value={q}
        onChangeText={setQ}
        placeholder="Brand or salt, e.g. Dolo or Paracetamol"
        autoFocus
      />
      <Text style={{ color: pc.muted, fontSize: 12.5, marginBottom: 10 }}>
        {status.medicines.toLocaleString('en-IN')} medicines in the list. Check each one against the
        strip: the list can have gaps or mistakes.
      </Text>

      {catalogueReady(q) ? (
        loading && results.length === 0 ? (
          <PLoading />
        ) : results.length === 0 ? (
          <PEmpty
            icon="search-outline"
            title="Nothing found"
            note="Try the salt name or fewer letters."
          />
        ) : (
          results.map((m) => {
            const on = isPicked(m.id);
            return (
              <PCard
                key={m.id}
                onPress={m.inShop ? undefined : () => toggle(m)}
                style={{ marginBottom: 8, opacity: m.inShop ? 0.6 : 1 }}
                tone={on ? 'good' : undefined}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons
                    name={m.inShop ? 'checkmark-done' : on ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={m.inShop ? pc.muted : pc.teal}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: pc.ink, fontWeight: '800' }} numberOfLines={1}>
                      {m.name}
                    </Text>
                    {m.salts.length ? (
                      <Text style={{ color: pc.inkSoft, fontSize: 13 }} numberOfLines={2}>
                        {saltLine(m)}
                      </Text>
                    ) : null}
                    <Text style={{ color: pc.muted, fontSize: 12 }} numberOfLines={1}>
                      {subtitle(m)}
                      {m.discontinued ? ' · discontinued' : ''}
                      {m.inShop ? ' · already in your shop' : ''}
                    </Text>
                  </View>
                  {m.scheduleSuggestion ? (
                    <ScheduleChip schedule={m.scheduleSuggestion.schedule} />
                  ) : null}
                </View>
              </PCard>
            );
          })
        )
      ) : (
        <Text style={{ color: pc.muted, marginVertical: 8 }}>
          Type at least 3 letters of the brand or the salt.
        </Text>
      )}

      {picked.length > 0 ? (
        <>
          <SectionHead
            title={`Picked (${picked.length})`}
            action={
              unknown > 0 ? (
                <PButton
                  small
                  variant="ghost"
                  title="Mark the rest OTC"
                  onPress={() =>
                    setPicked((l) => l.map((p) => (p.schedule ? p : { ...p, schedule: 'NONE' })))
                  }
                />
              ) : undefined
            }
          />
          {picked.map((p) => (
            <PCard key={p.m.id} style={{ marginBottom: 8 }} tone={p.schedule ? undefined : 'warn'}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, color: pc.ink, fontWeight: '800' }} numberOfLines={1}>
                  {p.m.name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${p.m.name}`}
                  onPress={() => toggle(p.m)}
                  hitSlop={10}
                >
                  <Ionicons name="close-circle" size={22} color={pc.muted} />
                </Pressable>
              </View>
              <Text style={{ color: pc.inkSoft, fontSize: 12.5, marginTop: 4 }}>
                {scheduleAdvice(p.m)}
              </Text>
              {p.m.compositionIncomplete ? (
                <Text style={{ color: pc.amber, fontSize: 12.5, marginTop: 2 }}>
                  A salt may be missing from the list. Check the strip.
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {CHOICES.map((c) => (
                  <Chip
                    key={c.key}
                    label={c.label}
                    selected={p.schedule === c.key}
                    onPress={() => setSchedule(p.m.id, c.key)}
                  />
                ))}
                {p.schedule === null ? (
                  <Text style={{ color: pc.amber, fontWeight: '800', alignSelf: 'center' }}>
                    Choose
                  </Text>
                ) : null}
              </View>
            </PCard>
          ))}
        </>
      ) : null}
    </PScreen>
  );
}
