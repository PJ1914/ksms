import Decimal from 'decimal.js';
import { DateField } from '@/components/DatePicker';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData } from '@/api/client';
import { useLoad } from '@/hooks/useLoad';
import { Chip, PButton, PCard, PEmpty, PError, PLoading, PScreen } from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import type { RegisterEntry } from '@/pharmacy/types';
import { friendlyError } from '@/utils/errors';
import { todayInIndia } from '@/utils/today';
import { openServerPdf } from '@/pharmacy/open-pdf';
import { ShowMore, useShown } from '@/pharmacy/ShowMore';

const REGISTERS = [
  { key: 'RX', label: 'Prescription' },
  { key: 'H1', label: 'Schedule H1' },
  { key: 'X', label: 'Schedule X' },
] as const;

const monthStart = () => `${todayInIndia().slice(0, 8)}01`;

/** The Rule 65 registers: on screen for any date range, and as a PDF to print. Entries are never edited. */
export default function RegistersScreen() {
  const [register, setRegister] = useState<(typeof REGISTERS)[number]['key']>('RX');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayInIndia());
  const [err, setErr] = useState<string | null>(null);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;

  const page = useShown(`${register}|${from}|${to}`);
  const r = useLoad(
    () =>
      valid
        ? getData<{ title: string; entries: RegisterEntry[] }>(
            `/pharmacy/registers/${register}?from=${from}&to=${to}`,
          )
        : Promise.resolve(null),
    [register, from, to, valid],
  );

  const openPdf = async () => {
    setErr(null);
    try {
      const ok = await openServerPdf(
        `/pharmacy/registers/${register}/pdf?from=${from}&to=${to}`,
        `${register}-register-${from}-${to}.pdf`,
      );
      if (!ok) setErr('This device cannot share files.');
    } catch (e) {
      setErr(friendlyError(e));
    }
  };

  const entries = r.data?.entries ?? [];
  return (
    <PScreen
      title="Registers"
      subtitle={r.data?.title}
      onRefresh={() => void r.reload(true)}
      refreshing={r.refreshing}
      right={
        <PButton
          title="PDF"
          icon="print"
          small
          variant="soft"
          disabled={!valid}
          onPress={openPdf}
        />
      }
    >
      <View style={s.chips}>
        {REGISTERS.map((x) => (
          <Chip
            key={x.key}
            label={x.label}
            selected={register === x.key}
            onPress={() => setRegister(x.key)}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <DateField
          look="pharmacy"
          style={{ flex: 1 }}
          label="From"
          value={from}
          onChange={setFrom}
          max={to || undefined}
        />
        <DateField
          look="pharmacy"
          style={{ flex: 1 }}
          label="To"
          value={to}
          onChange={setTo}
          min={from || undefined}
          quick="past"
        />
      </View>
      <PError
        message={
          err ?? r.error ?? (valid ? null : 'Enter dates like 2026-12-01, with From not after To.')
        }
      />
      {r.loading && !r.data ? (
        <PLoading />
      ) : entries.length === 0 ? (
        <PEmpty
          icon="journal-outline"
          title="No entries"
          note="Entries appear when a prescription medicine is billed."
        />
      ) : (
        <>
          {entries.slice(0, page.shown).map((e) => (
            <PCard key={`${register}-${e.serial}`} tone={e.kind === 'REVERSAL' ? 'bad' : undefined}>
              <View style={s.row}>
                <View style={s.serial}>
                  <Text style={s.serialText}>{e.serial}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={2}>
                    {e.productName}
                    {e.kind === 'REVERSAL' ? '  (returned)' : ''}
                  </Text>
                  <Text style={s.sub}>
                    {e.date} · bill {e.billNumber ?? '-'} · batch {e.batchNumber ?? '-'} · qty{' '}
                    {new Decimal(e.quantity).abs().toFixed()}
                  </Text>
                  <Text style={s.sub} numberOfLines={2}>
                    Dr. {e.prescriberName ?? '-'} · {e.patientName ?? '-'}
                    {e.patientAddress ? `, ${e.patientAddress}` : ''}
                  </Text>
                </View>
              </View>
            </PCard>
          ))}
          <ShowMore total={entries.length} shown={page.shown} onPress={page.more} />
        </>
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  serial: {
    minWidth: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: pc.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  serialText: { fontWeight: '800', color: pc.tealDark },
  name: { fontSize: 15.5, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
});
