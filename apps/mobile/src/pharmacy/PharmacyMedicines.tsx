import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Decimal from 'decimal.js';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getData, getPage, query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { useLoad } from '@/hooks/useLoad';
import { friendlyError } from '@/utils/errors';
import {
  Chip,
  monthYear,
  PButton,
  PCard,
  PEmpty,
  PError,
  PLoading,
  PScreen,
  PSearch,
  ScheduleChip,
} from './kit';
import { stockText } from './stock-text';
import { searchMedicines } from './offline';
import { useSync } from '@/sync/SyncProvider';
import { pc } from './theme';
import type { MedicineHit } from './types';

interface Bal {
  productId: string;
  name: string;
  sku: string;
  baseUnitCode: string;
  quantityOnHand: string;
  isLowStock: boolean;
}
interface Exp {
  productId: string;
  productName?: string;
  name?: string;
  batchNumber: string;
  expiryDate?: string;
  expiry?: string;
}

type Filter = 'all' | 'low' | 'expiring';

/** The Stock tab of a pharmacy: find any medicine by brand or salt; open it to see batches, MRP and expiry. */
export function PharmacyMedicines() {
  const { can, branch } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [scanning, setScanning] = useState(false);
  const [offline, setOffline] = useState(false);
  const { db } = useSync();
  const [hits, setHits] = useState<MedicineHit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const searching = q.trim().length >= 1;

  useEffect(() => {
    if (!searching) {
      setHits(null);
      return;
    }
    const t = setTimeout(() => {
      searchMedicines(db, q.trim(), 40)
        .then((r) => {
          setHits(r.hits);
          setOffline(r.offline);
          setErr(null);
        })
        .catch((e) => setErr(friendlyError(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [q, searching]);

  const list = useLoad(async () => {
    if (filter === 'expiring') {
      const rows = await getData<Exp[]>('/inventory/expiring?withinDays=90');
      return rows.map((r) => ({
        productId: r.productId,
        name: r.productName ?? r.name ?? 'Medicine',
        sku: `Batch ${r.batchNumber}`,
        baseUnitCode: '',
        quantityOnHand: '',
        isLowStock: false,
        expiry: r.expiryDate ?? r.expiry ?? null,
      }));
    }
    const r = await getPage<Bal>(
      `/inventory/balances${query({ lowStock: filter === 'low', pageSize: 60 })}`,
    );
    return r.data.map((b) => ({ ...b, expiry: null as string | null }));
  }, [filter, branch?.id]);

  return (
    <PScreen
      title="Medicines"
      subtitle={branch?.name}
      back={false}
      onRefresh={() => void list.reload(true)}
      refreshing={list.refreshing}
      right={
        can('pharmacy.manage') ? (
          <PButton
            title="Add"
            icon="add"
            small
            variant="soft"
            onPress={() => router.push('/pharmacy/medicine-new')}
          />
        ) : undefined
      }
    >
      <PSearch
        value={q}
        onChangeText={setQ}
        placeholder="Brand, salt or barcode"
        onScan={() => setScanning(true)}
      />
      {!searching ? (
        <View style={s.chips}>
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label="Low stock" selected={filter === 'low'} onPress={() => setFilter('low')} />
          <Chip
            label="Expiring in 3 months"
            selected={filter === 'expiring'}
            onPress={() => setFilter('expiring')}
          />
        </View>
      ) : null}
      <PError message={err ?? list.error} />
      {offline ? (
        <PCard tone="warn">
          <Text style={{ color: pc.amber, fontWeight: '800', fontSize: 13 }}>
            Offline: showing your saved medicine list. Stock and batches may be out of date, and the
            bill needs a connection.
          </Text>
        </PCard>
      ) : null}

      {searching ? (
        hits === null ? (
          <PLoading />
        ) : hits.length === 0 ? (
          <PEmpty
            title="No medicine found"
            note="Try the salt name, or add it as a new medicine."
          />
        ) : (
          hits.map((h) => (
            <PCard
              key={h.id}
              onPress={() =>
                router.push({ pathname: '/pharmacy/medicine/[id]', params: { id: h.id } })
              }
            >
              <View style={s.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={2}>
                    {h.name}
                  </Text>
                  <Text style={s.sub} numberOfLines={1}>
                    {[h.genericName, h.strength, h.manufacturer].filter(Boolean).join(' · ') ||
                      h.sku}
                  </Text>
                  <View style={[s.row, { flexWrap: 'wrap', marginTop: 8 }]}>
                    {h.isMedicine ? <ScheduleChip schedule={h.schedule} /> : null}
                    <Chip
                      label={stockText(h.stockBase, h.baseUnit.code, h.units)}
                      tone={{ bg: pc.bg, fg: pc.inkSoft }}
                    />
                    {h.nextBatch ? (
                      <Chip
                        label={`Exp ${monthYear(h.nextBatch.expiry)}`}
                        tone={{ bg: pc.bg, fg: pc.inkSoft }}
                      />
                    ) : null}
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={20} color={pc.muted} />
              </View>
            </PCard>
          ))
        )
      ) : list.loading && !list.data ? (
        <PLoading />
      ) : (list.data ?? []).length === 0 ? (
        <PEmpty
          title={
            filter === 'low'
              ? 'Nothing is running low'
              : filter === 'expiring'
                ? 'Nothing expires soon'
                : 'No medicines yet'
          }
          note={
            filter === 'all' ? 'Add your first medicine, then receive stock against it.' : undefined
          }
          action={
            filter === 'all' && can('pharmacy.manage') ? (
              <PButton
                title="Add a medicine"
                icon="add"
                onPress={() => router.push('/pharmacy/medicine-new')}
              />
            ) : undefined
          }
        />
      ) : (
        (list.data ?? []).map((b, i) => (
          <PCard
            key={`${b.productId}-${i}`}
            onPress={() =>
              router.push({ pathname: '/pharmacy/medicine/[id]', params: { id: b.productId } })
            }
          >
            <View style={s.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.name} numberOfLines={2}>
                  {b.name}
                </Text>
                <Text style={s.sub}>
                  {b.expiry ? `${b.sku} · expires ${monthYear(b.expiry)}` : b.sku}
                </Text>
              </View>
              {b.quantityOnHand ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[s.qty, b.isLowStock && { color: pc.coral }]}>
                    {new Decimal(b.quantityOnHand).toDecimalPlaces(0).toFixed()}
                  </Text>
                  <Text style={s.sub}>{b.baseUnitCode}</Text>
                </View>
              ) : null}
            </View>
          </PCard>
        ))
      )}
      <BarcodeScannerModal
        visible={scanning}
        onScanned={(c) => {
          setScanning(false);
          setQ(c);
        }}
        onClose={() => setScanning(false)}
      />
    </PScreen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  name: { fontSize: 16, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 2 },
  qty: { fontSize: 20, fontWeight: '800', color: pc.ink },
});
