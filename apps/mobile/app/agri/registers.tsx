import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData } from '@/api/client';
import { DateField } from '@/components/DatePicker';
import { Card, Choice, EmptyState, ErrorText, KeyValue, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { todayInIndia } from '@/utils/today';
import { ShowMore, useShown } from '@/pharmacy/ShowMore';
import { PdfButton, qty } from '@/agri/parts';
import type {
  BatchStockRow,
  DealerRow,
  FormNRow,
  GstRow,
  PurchaseRow,
  SeedRow,
  WrittenOffRow,
} from '@/agri/types';

const REGISTERS = [
  { key: 'form-n', label: 'Fertilizer (Form N)' },
  { key: 'seeds', label: 'Seeds' },
  { key: 'dealers', label: 'Pesticide dealers' },
  { key: 'written-off', label: 'Written off' },
  { key: 'gst', label: 'GST by rate' },
  { key: 'batches', label: 'Batch stock' },
  { key: 'purchases', label: 'Purchases' },
] as const;
type Key = (typeof REGISTERS)[number]['key'];

/** The last 6 months as YYYY-MM, newest first. */
function recentMonths(today: string) {
  const [y, m] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return {
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
    };
  });
}

interface Entry {
  key: string;
  title: string;
  lines: [string, string][];
}

function toEntries(register: Key, rows: unknown[]): Entry[] {
  switch (register) {
    case 'form-n':
      return (rows as FormNRow[]).map((r) => ({
        key: `${r.productId}-${r.date}`,
        title: `${r.date} · ${r.product}`,
        lines: [
          ['Opening', `${qty(r.opening)} ${r.unit}`],
          [r.suppliers ? `Received from ${r.suppliers}` : 'Received', qty(r.received)],
          ['Sold', qty(r.sold)],
          ['Returned / other', `${qty(r.returned)} / ${qty(r.other)}`],
          ['Closing', `${qty(r.closing)} ${r.unit}`],
        ],
      }));
    case 'seeds':
      return (rows as SeedRow[]).map((r) => ({
        key: `${r.crop}-${r.variety}`,
        title: [r.crop, r.variety].filter(Boolean).join(' · '),
        lines: [
          ['Opening', qty(r.opening)],
          ['Purchased', qty(r.purchased)],
          ['Sold', qty(r.sold)],
          ['Other', qty(r.other)],
          ['Closing', qty(r.closing)],
        ],
      }));
    case 'dealers':
      return (rows as DealerRow[]).map((r, i) => ({
        key: `${r.billNumber}-${i}`,
        title: `${r.date} · ${r.dealer}`,
        lines: [
          ['Licence', r.dealerLicenceNo ?? '-'],
          [r.product, `${qty(r.quantity)} ${r.unit}`],
          ['Batch · expiry', `${r.batchNumber ?? '-'} · ${r.expiry ?? '-'}`],
          [`Bill ${r.billNumber}`, formatINR(r.total)],
        ],
      }));
    case 'written-off':
      return (rows as WrittenOffRow[]).map((r, i) => ({
        key: `${r.date}-${i}`,
        title: `${r.date} · ${r.product}`,
        lines: [
          [r.what, qty(r.quantity)],
          ['Batch · expiry', `${r.batchNumber ?? '-'} · ${r.expiry ?? '-'}`],
          ...(r.reason ? ([['Reason', r.reason]] as [string, string][]) : []),
        ],
      }));
    case 'batches':
      return (rows as BatchStockRow[]).map((r) => ({
        key: r.batchId,
        title: r.name,
        lines: [
          ['Batch · expiry', `${r.batchNumber} · ${r.expiry ?? '-'}`],
          ['In stock', qty(r.quantityBase)],
          ['MRP', r.mrp ? formatINR(r.mrp) : '-'],
          ['Value at cost', formatINR(r.value)],
        ],
      }));
    case 'purchases':
      return (rows as PurchaseRow[]).map((r, i) => ({
        key: `${r.purchaseNumber}-${i}`,
        title: `${r.date} · ${r.product}`,
        lines: [
          ['Supplier', r.supplier],
          ['Bill', r.supplierBillNo ?? r.purchaseNumber],
          ['Batch · expiry', `${r.batchNumber ?? '-'} · ${r.expiry ?? '-'}`],
          [
            'Quantity',
            Number(r.freeQuantity) > 0
              ? `${qty(r.quantity)} + ${qty(r.freeQuantity)} free`
              : qty(r.quantity),
          ],
        ],
      }));
    case 'gst':
      return (rows as GstRow[]).map((r) => ({
        key: `${r.ratePercent}-${r.hsn}`,
        title: `GST ${qty(r.ratePercent)}%${r.hsn ? ` · HSN ${r.hsn}` : ''}`,
        lines: [
          ['Taxable', formatINR(r.taxable)],
          ['CGST', formatINR(r.cgst)],
          ['SGST', formatINR(r.sgst)],
          ['IGST', formatINR(r.igst)],
          ['Total', formatINR(r.total)],
        ],
      }));
  }
}

const PATHS: Record<Key, string> = {
  'form-n': '/agri/registers/form-n',
  seeds: '/agri/registers/seeds',
  dealers: '/agri/registers/pesticide-dealers',
  'written-off': '/agri/reports/written-off',
  gst: '/agri/reports/gst',
  batches: '/agri/reports/batches',
  purchases: '/agri/reports/purchases',
};

/** Everything an agriculture inspector asks for, on screen and as a PDF. Built from stock movements and bills. */
export default function AgriRegistersScreen() {
  const today = todayInIndia();
  const [register, setRegister] = useState<Key>('form-n');
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const monthly = register === 'seeds';
  const undated = register === 'batches'; // stock as it stands now
  const valid = monthly || undated || (!!from && !!to && from <= to);
  const params = monthly ? `month=${month}` : `from=${from}&to=${to}`;
  const hasPdf = register === 'form-n' || register === 'seeds' || register === 'dealers';

  // the answer remembers which register it is for, so old rows are never read as the new kind
  const r = useLoad(
    async () =>
      valid
        ? {
            register,
            rows: (await getData<{ rows: unknown[] }>(`${PATHS[register]}?${params}`)).rows,
          }
        : null,
    [register, params, valid],
  );
  const ready = r.data?.register === register ? r.data : null;
  const entries = ready ? toEntries(register, ready.rows) : [];
  const page = useShown(`${register}|${params}`);

  return (
    <Screen onRefresh={() => void r.reload(true)} refreshing={r.refreshing}>
      <Stack.Screen options={{ title: 'Registers' }} />
      <Choice options={REGISTERS} value={register} onChange={setRegister} />
      {undated ? null : monthly ? (
        <Choice label="Month" options={recentMonths(today)} value={month} onChange={setMonth} />
      ) : (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <DateField
            style={{ flex: 1 }}
            label="From"
            value={from}
            onChange={setFrom}
            max={to || undefined}
          />
          <DateField
            style={{ flex: 1 }}
            label="To"
            value={to}
            onChange={setTo}
            min={from || undefined}
            quick="past"
          />
        </View>
      )}
      {hasPdf ? (
        <PdfButton
          path={`${PATHS[register]}/pdf?${params}`}
          name={`${register}-${params}.pdf`}
          disabled={!valid}
        />
      ) : null}
      <ErrorText message={r.error ?? (valid ? null : 'From must not be after To.')} />
      {r.loading || (!ready && !r.error && valid) ? <Loading /> : null}
      {ready && entries.length === 0 ? (
        <EmptyState icon="journal-outline" title="No entries in this period" />
      ) : null}
      {entries.slice(0, page.shown).map((e) => (
        <Card key={e.key}>
          <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 4 }}>{e.title}</Text>
          {e.lines.map(([label, value]) => (
            <KeyValue key={label} label={label} value={value} />
          ))}
        </Card>
      ))}
      <ShowMore total={entries.length} shown={page.shown} onPress={page.more} />
    </Screen>
  );
}
