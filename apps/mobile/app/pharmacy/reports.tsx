import Decimal from 'decimal.js';
import { DateField } from '@/components/DatePicker';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData } from '@/api/client';
import { useLoad } from '@/hooks/useLoad';
import { Chip, KV, monthYear, PCard, PEmpty, PError, PLoading, PScreen } from '@/pharmacy/kit';
import { stockText } from '@/pharmacy/stock-text';
import { pc } from '@/pharmacy/theme';
import { formatINR } from '@/utils/currency';
import { todayInIndia } from '@/utils/today';

type Tab = 'batches' | 'gst' | 'purchases';
/** One row of any of the three reports; each report fills the fields it has. */
interface Row {
  batchId: string;
  name: string;
  batchNumber: string;
  expiry: string;
  mrp: string;
  quantityBase: string;
  value: string;
  ratePercent: string;
  hsn: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  date: string;
  product: string;
  supplier: string;
  supplierLicence: string;
  supplierBillNo: string;
  purchaseNumber: string;
  quantity: string;
  freeQuantity: string;
  manufacturer: string;
}
interface Report {
  rows: Row[];
  totals: { taxable: string; cgst: string; sgst: string; igst: string; total: string };
}
const TABS: { key: Tab; label: string }[] = [
  { key: 'batches', label: 'Batch stock' },
  { key: 'gst', label: 'GST by rate' },
  { key: 'purchases', label: 'Purchase register' },
];
const monthStart = () => `${todayInIndia().slice(0, 8)}01`;

/** Batch-wise stock, sales by GST rate and HSN, and the purchase register with supplier licence numbers. */
export default function PharmacyReports() {
  const [tab, setTab] = useState<Tab>('batches');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayInIndia());
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  const ranged = tab !== 'batches';

  // Every answer is stamped with the tab it was asked for. While another tab's answer is still on its way, the
  // previous tab's data must not be drawn with this tab's layout (that is what crashed the GST view).
  const r = useLoad(async () => {
    if (tab === 'batches')
      return { forTab: tab, ...(await getData<Report>('/pharmacy/reports/batches')) };
    if (!dateOk) return null;
    const rep = await getData<Report>(
      `/pharmacy/reports/${tab === 'gst' ? 'gst' : 'purchases'}?from=${from}&to=${to}`,
    );
    return { forTab: tab, ...rep };
  }, [tab, from, to, dateOk]);
  const data = r.data && r.data.forTab === tab ? r.data : null;
  const rows: Row[] = data?.rows ?? [];

  return (
    <PScreen
      title="Reports"
      subtitle="Computed on the server from your bills and stock"
      onRefresh={() => void r.reload(true)}
      refreshing={r.refreshing}
    >
      <View style={s.chips}>
        {TABS.map((t) => (
          <Chip
            key={t.key}
            label={t.label}
            selected={tab === t.key}
            onPress={() => setTab(t.key)}
          />
        ))}
      </View>
      {ranged ? (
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
      ) : null}
      <PError
        message={
          r.error ??
          (ranged && !dateOk ? 'Enter dates like 2026-12-01, with From not after To.' : null)
        }
      />
      {!data && (r.loading || (ranged && !dateOk ? false : !r.error)) ? (
        <PLoading />
      ) : rows.length === 0 ? (
        <PEmpty icon="stats-chart-outline" title="Nothing to show" note="Try another date range." />
      ) : tab === 'gst' ? (
        <>
          <PCard tone="good">
            <KV label="Taxable value" value={formatINR(data!.totals.taxable)} />
            <KV label="CGST" value={formatINR(data!.totals.cgst)} />
            <KV label="SGST" value={formatINR(data!.totals.sgst)} />
            {new Decimal(data!.totals.igst).gt(0) ? (
              <KV label="IGST" value={formatINR(data!.totals.igst)} />
            ) : null}
            <KV label="Total sales" value={formatINR(data!.totals.total)} bold />
          </PCard>
          {rows.map((x, i) => (
            <PCard key={i}>
              <View style={s.row}>
                <View style={s.rate}>
                  <Text style={s.rateText}>{new Decimal(x.ratePercent).toFixed()}%</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>HSN {x.hsn ?? '-'}</Text>
                  <Text style={s.sub}>
                    Taxable {formatINR(x.taxable)} · CGST {formatINR(x.cgst)} · SGST{' '}
                    {formatINR(x.sgst)}
                  </Text>
                </View>
                <Text style={s.value}>{formatINR(x.total)}</Text>
              </View>
            </PCard>
          ))}
        </>
      ) : tab === 'purchases' ? (
        rows.map((x, i) => (
          <PCard key={i}>
            <Text style={s.name}>{x.product}</Text>
            <Text style={s.sub}>
              {x.date} · {x.supplier}
              {x.supplierLicence ? ` · DL ${x.supplierLicence}` : ''}
            </Text>
            <Text style={s.sub}>
              Bill {x.supplierBillNo ?? x.purchaseNumber} · batch {x.batchNumber ?? '-'} · exp{' '}
              {monthYear(x.expiry)} · qty {new Decimal(x.quantity).toFixed()}
              {new Decimal(x.freeQuantity).gt(0)
                ? ` + ${new Decimal(x.freeQuantity).toFixed()} free`
                : ''}
              {x.manufacturer ? ` · ${x.manufacturer}` : ''}
            </Text>
          </PCard>
        ))
      ) : (
        rows.map((x) => (
          <PCard key={x.batchId}>
            <View style={s.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.name} numberOfLines={2}>
                  {x.name}
                </Text>
                <Text style={s.sub}>
                  Batch {x.batchNumber} · exp {monthYear(x.expiry)} · MRP{' '}
                  {x.mrp ? formatINR(x.mrp) : '-'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={s.value}>{stockText(x.quantityBase, 'units', [])}</Text>
                <Text style={s.sub}>{formatINR(x.value)} at cost</Text>
              </View>
            </View>
          </PCard>
        ))
      )}
    </PScreen>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rate: {
    width: 52,
    height: 40,
    borderRadius: 12,
    backgroundColor: pc.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateText: { fontWeight: '800', color: pc.tealDark },
  name: { fontSize: 15.5, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  value: { fontSize: 16, fontWeight: '800', color: pc.ink },
});
