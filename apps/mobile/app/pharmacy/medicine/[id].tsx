import { router, useLocalSearchParams } from 'expo-router';
import Decimal from 'decimal.js';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData, putData } from '@/api/client';
import type { ProductDetail } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { useLoad } from '@/hooks/useLoad';
import {
  Chip,
  KV,
  monthYear,
  PButton,
  PCard,
  PEmpty,
  PError,
  PField,
  PLoading,
  PScreen,
  ScheduleChip,
  SectionHead,
  Sheet,
  useWide,
} from '@/pharmacy/kit';
import { stockText } from '@/pharmacy/stock-text';
import { pc } from '@/pharmacy/theme';
import type { BatchRow } from '@/pharmacy/types';
import { formatINR } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';

interface Drug {
  genericName: string;
  strength: string | null;
  dosageForm: string | null;
  manufacturer: string | null;
  schedule: string;
  packSize: string | null;
  storage: string;
  defaultDiscountPercent: string | null;
}
const SCHEDULES = ['NONE', 'G', 'H', 'H1', 'C', 'X'];

/** One medicine: its details, every batch with expiry and MRP, and what it sells for. */
export default function MedicineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const w = useWide();
  const [editing, setEditing] = useState(false);

  const product = useLoad(() => getData<ProductDetail>(`/products/${id}`), [id]);
  const drug = useLoad(() => getData<Drug | null>(`/pharmacy/products/${id}/drug`), [id]);
  const batches = useLoad(() => getData<BatchRow[]>(`/pharmacy/products/${id}/batches`), [id]);
  const stock = useLoad(
    () => getData<{ quantityOnHand: string }>(`/inventory/balances/${id}`).catch(() => null),
    [id],
  );

  const p = product.data;
  const d = drug.data;
  const units = (p?.conversions ?? []).map((c) => ({
    code: c.unitCode,
    factorToBase: c.factorToBase,
  }));
  const live = (batches.data ?? []).filter((b) => new Decimal(b.quantityBase).gt(0));

  return (
    <PScreen
      title={p?.name ?? 'Medicine'}
      subtitle={d ? [d.genericName, d.strength].filter(Boolean).join(' · ') : undefined}
      onRefresh={() => {
        void product.reload(true);
        void drug.reload();
        void batches.reload();
      }}
      refreshing={product.refreshing}
      right={
        can('pharmacy.manage') ? (
          <PButton
            title="Edit"
            small
            variant="soft"
            icon="create-outline"
            onPress={() => setEditing(true)}
          />
        ) : undefined
      }
    >
      <PError message={product.error ?? batches.error} />
      {product.loading && !p ? <PLoading /> : null}
      {p ? (
        <View
          style={w.wide ? { flexDirection: 'row', gap: 20, alignItems: 'flex-start' } : undefined}
        >
          <View style={{ flex: 2 }}>
            <PCard>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {d ? (
                  <ScheduleChip schedule={d.schedule} />
                ) : (
                  <Chip
                    label="Not set up as a medicine"
                    tone={{ bg: pc.amberSoft, fg: pc.amber }}
                  />
                )}
                {d?.dosageForm ? (
                  <Chip label={d.dosageForm} tone={{ bg: pc.bg, fg: pc.inkSoft }} />
                ) : null}
                {d?.storage === 'COLD' ? (
                  <Chip label="Keep cold" tone={{ bg: pc.blueSoft, fg: pc.blue }} />
                ) : null}
              </View>
              <KV
                label="In stock"
                value={
                  stock.data ? stockText(stock.data.quantityOnHand, p.baseUnit.code, units) : '-'
                }
                bold
              />
              {d?.manufacturer ? <KV label="Manufacturer" value={d.manufacturer} /> : null}
              {d?.packSize ? <KV label="Pack" value={d.packSize} /> : null}
              {d?.defaultDiscountPercent ? (
                <KV
                  label="Usual discount"
                  value={`${new Decimal(d.defaultDiscountPercent).toFixed()}% on MRP`}
                />
              ) : null}
              <KV
                label="GST"
                value={
                  p.gstRatePercent
                    ? `${new Decimal(p.gstRatePercent).toFixed()}% · HSN ${p.hsnCode ?? '-'}`
                    : 'None'
                }
              />
            </PCard>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {can('purchase.create') ? (
                <View style={{ flex: 1 }}>
                  <PButton
                    title="Receive stock"
                    icon="download"
                    onPress={() =>
                      router.push({
                        pathname: '/pharmacy/receive' as never,
                        params: { productId: id },
                      } as never)
                    }
                  />
                </View>
              ) : null}
              {can('stock.adjust') ? (
                <View style={{ flex: 1 }}>
                  <PButton
                    title="Change stock"
                    variant="ghost"
                    icon="swap-vertical"
                    onPress={() =>
                      router.push({ pathname: '/stock-adjust', params: { productId: id } } as never)
                    }
                  />
                </View>
              ) : null}
            </View>
          </View>

          <View style={{ flex: 3 }}>
            <SectionHead title={`Batches (${live.length})`} />
            {batches.loading && !batches.data ? (
              <PLoading />
            ) : live.length === 0 ? (
              <PEmpty
                icon="cube-outline"
                title="No stock"
                note="Receive stock to create the first batch with its expiry and MRP."
              />
            ) : (
              live.map((b) => (
                <PCard key={b.id} tone={b.expired ? 'bad' : undefined}>
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.bn}>{b.batchNumber}</Text>
                      <Text style={s.sub}>
                        {b.expired ? 'EXPIRED ' : 'Expires '}
                        {monthYear(b.expiry)}
                        {b.manufacturedOn ? ` · mfd ${monthYear(b.manufacturedOn)}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={s.mrp}>{b.mrp ? formatINR(b.mrp) : 'No MRP'}</Text>
                      <Text style={s.sub}>{stockText(b.quantityBase, p.baseUnit.code, units)}</Text>
                    </View>
                  </View>
                </PCard>
              ))
            )}
          </View>
        </View>
      ) : null}

      <EditSheet
        visible={editing}
        id={id}
        initial={d ?? null}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          void drug.reload();
          void product.reload();
        }}
      />
    </PScreen>
  );
}

function EditSheet({
  visible,
  id,
  initial,
  onClose,
  onSaved,
}: {
  visible: boolean;
  id: string;
  initial: Drug | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [generic, setGeneric] = useState(initial?.genericName ?? '');
  const [strength, setStrength] = useState(initial?.strength ?? '');
  const [maker, setMaker] = useState(initial?.manufacturer ?? '');
  const [schedule, setSchedule] = useState(initial?.schedule ?? 'NONE');
  const [discount, setDiscount] = useState(
    initial?.defaultDiscountPercent ? new Decimal(initial.defaultDiscountPercent).toFixed() : '',
  );
  const [cold, setCold] = useState(initial?.storage === 'COLD');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet
      visible={visible}
      title="Medicine details"
      onClose={onClose}
      footer={
        <PButton
          title="Save"
          busy={busy}
          disabled={generic.trim().length < 2}
          onPress={async () => {
            setBusy(true);
            setErr(null);
            try {
              await putData(`/pharmacy/products/${id}/drug`, {
                genericName: generic.trim(),
                ...(strength.trim() ? { strength: strength.trim() } : {}),
                ...(maker.trim() ? { manufacturer: maker.trim() } : {}),
                schedule,
                storage: cold ? 'COLD' : 'NORMAL',
                ...(discount.trim() ? { defaultDiscountPercent: discount.trim() } : {}),
              });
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
      <PField
        label="Salt / generic name"
        value={generic}
        onChangeText={setGeneric}
        autoCapitalize="words"
      />
      <PField label="Strength" value={strength} onChangeText={setStrength} />
      <PField label="Manufacturer" value={maker} onChangeText={setMaker} autoCapitalize="words" />
      <Text style={s.lbl}>Schedule</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
        {SCHEDULES.map((x) => (
          <Chip
            key={x}
            label={x === 'NONE' ? 'OTC' : x}
            selected={schedule === x}
            onPress={() => setSchedule(x)}
          />
        ))}
      </View>
      <PField
        label="Usual discount on MRP (%)"
        value={discount}
        onChangeText={(t) => setDiscount(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
      />
      <Chip
        label={cold ? 'Keep cold: yes' : 'Keep cold: no'}
        selected={cold}
        onPress={() => setCold(!cold)}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bn: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  mrp: { fontSize: 17, fontWeight: '800', color: pc.teal },
  lbl: { fontSize: 13, fontWeight: '700', color: pc.inkSoft, marginBottom: 6 },
});
