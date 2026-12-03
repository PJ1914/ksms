import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import Decimal from 'decimal.js';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getData, newKey, postData } from '@/api/client';
import type { SaleDetail } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { useLoad } from '@/hooks/useLoad';
import {
  Chip,
  KV,
  monthYear,
  PButton,
  PCard,
  PError,
  PLoading,
  PScreen,
  ScheduleChip,
  SectionHead,
  Sheet,
  useWide,
} from '@/pharmacy/kit';
import { pc } from '@/pharmacy/theme';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';
import { formatDateTime, trimZeros } from '@/utils/format';
import { canPrint, printPage } from '@/utils/print';
import { downloadInvoicePdf, shareInvoicePdf } from '@/utils/share-invoice';

type Refund = 'CASH' | 'UPI' | 'CARD' | 'CUSTOMER_ACCOUNT';

/** A finished pharmacy bill: the total first, then what was handed over, then the paperwork. */
export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const w = useWide();
  const sale = useLoad(() => getData<SaleDetail>(`/sales/${id}`), [id]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = sale.data;

  const pdf = async (share: boolean) => {
    if (!s?.invoice) return setError('This bill has no saved invoice.');
    setError(null);
    try {
      const ok = share
        ? await shareInvoicePdf(s.invoice.id, s.invoice.invoiceNumber)
        : await downloadInvoicePdf(s.invoice.id, s.invoice.invoiceNumber);
      if (!ok) setError('This device cannot share files.');
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  if (!s) {
    return (
      <PScreen title="Receipt" back>
        <PError message={sale.error} />
        {sale.loading ? <PLoading /> : null}
      </PScreen>
    );
  }
  const cancelled = s.status === 'CANCELLED';
  const returnable = s.items.some((i) => new Decimal(i.baseQuantity).gt(i.returnedBaseQuantity));
  const canReturn = !cancelled && can('sale.return') && returnable;
  const canCancel = !cancelled && can('sale.cancel') && new Decimal(s.returnedTotal).isZero();
  const saved = s.items.reduce(
    (a, i) =>
      a.plus(
        i.mrp
          ? new Decimal(i.mrp).times(i.quantity).minus(new Decimal(i.lineTotal)).clampedTo(0, 1e9)
          : 0,
      ),
    new Decimal(0),
  );
  const rx = s.pharmacy?.prescription;

  const content = (
    <View nativeID="invoice-print">
      {/* hero */}
      <View style={[st.hero, cancelled && { backgroundColor: pc.coral }]}>
        <View style={st.circleA} />
        <View style={st.circleB} />
        <View style={st.heroTop}>
          <View style={st.badge}>
            <Ionicons
              name={cancelled ? 'close-circle' : 'checkmark-circle'}
              size={16}
              color="#fff"
            />
            <Text style={st.badgeText}>
              {cancelled ? 'Cancelled' : new Decimal(s.creditAmount).gt(0) ? 'On khata' : 'Paid'}
            </Text>
          </View>
          <Text style={st.heroNo}>{s.invoice?.invoiceNumber ?? s.saleNumber}</Text>
        </View>
        <Text style={st.heroAmt}>{formatINR(s.total)}</Text>
        <Text style={st.heroSub}>
          {formatDateTime(s.soldAt)} · {s.customer?.name ?? 'Walk-in customer'}
        </Text>
        {saved.gt(0) && !cancelled ? (
          <View style={st.saveChip}>
            <Ionicons name="pricetag" size={13} color={pc.tealDark} />
            <Text style={st.saveText}>Customer saved {formatINR(saved.toFixed(2))} on MRP</Text>
          </View>
        ) : null}
      </View>

      <View
        style={w.wide ? { flexDirection: 'row', gap: 20, alignItems: 'flex-start' } : undefined}
      >
        <View style={{ flex: 3 }}>
          <SectionHead title={`Medicines · ${s.items.length}`} />
          {s.items.map((i) => (
            <PCard key={i.id}>
              <View style={st.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.name}>{i.name}</Text>
                  <Text style={st.sub}>
                    {trimZeros(i.quantity)} {i.unitCode} × {formatINR(i.unitPrice)}
                  </Text>
                </View>
                <Text style={st.amt}>{formatINR(i.lineTotal)}</Text>
              </View>
              {i.batchNumber ? (
                <View style={st.chips}>
                  <Chip label={`Batch ${i.batchNumber}`} tone={{ bg: pc.bg, fg: pc.inkSoft }} />
                  {i.expiry ? (
                    <Chip
                      label={`Exp ${monthYear(i.expiry)}`}
                      tone={{ bg: pc.bg, fg: pc.inkSoft }}
                    />
                  ) : null}
                  {i.mrp ? (
                    <Chip label={`MRP ${formatINR(i.mrp)}`} tone={{ bg: pc.bg, fg: pc.inkSoft }} />
                  ) : null}
                  {i.schedule && i.schedule !== 'NONE' ? (
                    <ScheduleChip schedule={i.schedule} />
                  ) : null}
                </View>
              ) : null}
              {new Decimal(i.returnedBaseQuantity).gt(0) ? (
                <Text style={[st.sub, { color: pc.coral, marginTop: 6 }]}>
                  Returned {formatINR(i.returnedAmount)}
                </Text>
              ) : null}
            </PCard>
          ))}
        </View>

        <View style={{ flex: 2 }}>
          {rx ? (
            <>
              <SectionHead title="Prescription" />
              <PCard>
                <View style={st.row}>
                  <View style={st.rxIcon}>
                    <Ionicons name="document-text" size={20} color={pc.violet} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.name}>
                      Dr. {rx.prescriberName}
                      {rx.prescriberRegNo ? ` · ${rx.prescriberRegNo}` : ''}
                    </Text>
                    <Text style={st.sub}>Dated {rx.prescriptionDate}</Text>
                  </View>
                </View>
                <View style={st.hr} />
                <Text style={st.name}>{rx.patientName}</Text>
                <Text style={st.sub}>{rx.patientAddress}</Text>
              </PCard>
            </>
          ) : null}

          <SectionHead title="Amount" />
          <PCard>
            <KV label="Items" value={formatINR(s.subtotal)} />
            {new Decimal(s.discountTotal).gt(0) ? (
              <KV label="Discount" value={`- ${formatINR(s.discountTotal)}`} />
            ) : null}
            {new Decimal(s.taxTotal).gt(0) ? (
              <KV label="GST included" value={formatINR(s.taxTotal)} />
            ) : null}
            {!new Decimal(s.roundOff).isZero() ? (
              <KV label="Round off" value={formatINR(s.roundOff)} />
            ) : null}
            <KV label="Total" value={formatINR(s.total)} bold />
            <View style={st.hr} />
            {s.payments.map((p) => (
              <KV
                key={p.paymentId}
                label={p.method === 'UPI' ? 'UPI' : p.method[0] + p.method.slice(1).toLowerCase()}
                value={formatINR(p.amount)}
              />
            ))}
            {new Decimal(s.creditAmount).gt(0) ? (
              <KV label="On khata" value={formatINR(s.creditAmount)} />
            ) : null}
          </PCard>

          {s.pharmacy && (s.pharmacy.licences.length > 0 || s.pharmacy.pharmacist) ? (
            <PCard style={{ backgroundColor: pc.bg }}>
              {s.pharmacy.licences.map((l) => (
                <Text key={l.number} style={st.fine}>
                  Drug Licence {l.form.replace('_', ' ')}: {l.number}
                  {l.validUntil ? ` (valid to ${l.validUntil})` : ''}
                </Text>
              ))}
              {s.pharmacy.pharmacist ? (
                <Text style={st.fine}>
                  Registered Pharmacist: {s.pharmacy.pharmacist.name} (Reg. No.{' '}
                  {s.pharmacy.pharmacist.registrationNo})
                </Text>
              ) : null}
            </PCard>
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    <PScreen
      title={s.saleNumber}
      subtitle="Receipt"
      max={1100}
      onRefresh={() => void sale.reload(true)}
      refreshing={sale.refreshing}
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {canPrint ? (
            <View style={{ flex: 1 }}>
              <PButton title="Print" icon="print" onPress={printPage} />
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <PButton title="Share PDF" icon="share-outline" onPress={() => pdf(true)} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <PButton
              title="Next bill"
              icon="add"
              variant="soft"
              onPress={() => router.replace('/pharmacy/bill' as never)}
            />
          </View>
        </View>
      }
    >
      <PError message={error ?? sale.error} />
      <View style={st.actions}>
        <Action icon="download-outline" label="PDF" onPress={() => pdf(false)} />
        <Action icon="share-outline" label="Share" onPress={() => pdf(true)} />
        {canReturn ? (
          <Action icon="return-down-back" label="Return" onPress={() => setReturnOpen(true)} />
        ) : null}
        {canCancel ? (
          <Action
            icon="close-circle-outline"
            label="Cancel bill"
            danger
            onPress={() => setCancelOpen(true)}
          />
        ) : null}
      </View>
      {content}
      <CancelSheet
        visible={cancelOpen}
        id={s.id}
        onClose={() => setCancelOpen(false)}
        onDone={() => {
          setCancelOpen(false);
          void sale.reload();
        }}
      />
      <ReturnSheet
        visible={returnOpen}
        sale={s}
        onClose={() => setReturnOpen(false)}
        onDone={() => {
          setReturnOpen(false);
          void sale.reload();
        }}
      />
    </PScreen>
  );
}

function Action({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [st.action, pressed && { opacity: 0.8 }]}
    >
      <View style={[st.actionIcon, danger && { backgroundColor: pc.coralSoft }]}>
        <Ionicons name={icon} size={22} color={danger ? pc.coral : pc.teal} />
      </View>
      <Text style={[st.actionLabel, danger && { color: pc.coral }]}>{label}</Text>
    </Pressable>
  );
}

function CancelSheet({
  visible,
  id,
  onClose,
  onDone,
}: {
  visible: boolean;
  id: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef(newKey());
  return (
    <Sheet
      visible={visible}
      title="Cancel this bill?"
      onClose={onClose}
      footer={
        <PButton
          title="Yes, cancel the bill"
          variant="danger"
          busy={busy}
          disabled={reason.trim().length < 5}
          onPress={async () => {
            setBusy(true);
            setErr(null);
            try {
              await postData(`/sales/${id}/cancel`, { reason: reason.trim() }, key.current);
              onDone();
            } catch (e) {
              setErr(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <Text style={st.sub}>
        Stock goes back, the money is reversed and the register gets a reversal entry. This cannot
        be undone.
      </Text>
      <PError message={err} />
      <TextBox value={reason} onChange={setReason} />
    </Sheet>
  );
}

import { PField } from '@/pharmacy/kit';
function TextBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <PField
      label="Why is it cancelled? (at least 5 letters)"
      value={value}
      onChangeText={onChange}
      multiline
      style={{ marginTop: 12 }}
    />
  );
}

function ReturnSheet({
  visible,
  sale,
  onClose,
  onDone,
}: {
  visible: boolean;
  sale: SaleDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const open = sale.items.filter((i) => new Decimal(i.baseQuantity).gt(i.returnedBaseQuantity));
  const [qty, setQty] = useState<Record<string, string>>({});
  const [disp, setDisp] = useState<'SALEABLE' | 'DAMAGED' | 'EXPIRED'>('SALEABLE');
  const [refund, setRefund] = useState<Refund>('CASH');
  const [reason, setReason] = useState('Customer returned');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef(newKey());
  const lines = open
    .map((i) => ({ id: i.id, quantity: qty[i.id] ?? '' }))
    .filter((l) => /^\d+(\.\d{1,3})?$/.test(l.quantity) && Number(l.quantity) > 0);
  return (
    <Sheet
      visible={visible}
      title="Return medicines"
      onClose={onClose}
      footer={
        <PButton
          title="Return and refund"
          busy={busy}
          disabled={lines.length === 0 || reason.trim().length < 3}
          onPress={async () => {
            setBusy(true);
            setErr(null);
            try {
              await postData(
                '/sale-returns',
                {
                  saleId: sale.id,
                  reason: reason.trim(),
                  refundTo: refund,
                  items: lines.map((l) => ({
                    saleItemId: l.id,
                    quantity: l.quantity,
                    disposition: disp,
                  })),
                },
                key.current,
              );
              onDone();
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
      {open.map((i) => (
        <PCard key={i.id}>
          <Text style={st.name}>{i.name}</Text>
          <Text style={st.sub}>
            Sold {trimZeros(i.quantity)} {i.unitCode}
          </Text>
          <PField
            label={`Return how many ${i.unitCode}?`}
            value={qty[i.id] ?? ''}
            onChangeText={(t) => setQty({ ...qty, [i.id]: t.replace(/[^0-9.]/g, '') })}
            keyboardType="decimal-pad"
            style={{ marginTop: 8, marginBottom: 0 }}
          />
        </PCard>
      ))}
      <View style={st.chips}>
        {(['SALEABLE', 'DAMAGED', 'EXPIRED'] as const).map((d) => (
          <Chip
            key={d}
            label={d === 'SALEABLE' ? 'Back on shelf' : d === 'DAMAGED' ? 'Damaged' : 'Expired'}
            selected={disp === d}
            onPress={() => setDisp(d)}
          />
        ))}
      </View>
      <View style={st.chips}>
        {(['CASH', 'UPI', 'CARD', 'CUSTOMER_ACCOUNT'] as const).map((r) => (
          <Chip
            key={r}
            label={
              r === 'CUSTOMER_ACCOUNT'
                ? 'To khata'
                : r === 'UPI'
                  ? 'UPI'
                  : r[0] + r.slice(1).toLowerCase()
            }
            selected={refund === r}
            onPress={() => setRefund(r)}
          />
        ))}
      </View>
      <PField label="Reason" value={reason} onChangeText={setReason} />
    </Sheet>
  );
}

const st = StyleSheet.create({
  hero: {
    backgroundColor: pc.teal,
    borderRadius: 28,
    padding: 20,
    overflow: 'hidden',
    marginBottom: 6,
  },
  circleA: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.08)',
    right: -60,
    top: -80,
  },
  circleB: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.07)',
    left: -40,
    bottom: -60,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 12.5 },
  heroNo: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', fontSize: 13 },
  heroAmt: { color: '#fff', fontSize: 46, fontWeight: '800', letterSpacing: -1.5, marginTop: 14 },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13.5, marginTop: 2 },
  saveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: pc.mint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 14,
  },
  saveText: { color: pc.tealDark, fontWeight: '800', fontSize: 12.5 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: pc.card,
    borderRadius: 22,
    paddingVertical: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: pc.line,
  },
  action: { alignItems: 'center', gap: 6, minWidth: 64 },
  actionIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: pc.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 12, fontWeight: '800', color: pc.inkSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 15.5, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  amt: { fontSize: 17, fontWeight: '800', color: pc.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  rxIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: pc.violetSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hr: { height: 1, backgroundColor: pc.line, marginVertical: 10 },
  fine: { fontSize: 12, color: pc.inkSoft, marginBottom: 3 },
});
