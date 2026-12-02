import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buyingPriceProblem } from '@ksms/validation';
import { newKey, postData, query } from '@/api/client';
import type { StockRow } from '@/api/types';
import { ListFooter } from '@/components/ListFooter';
import { EmptyState, ErrorText, Field, Loading, SearchBox, Segmented } from '@/components/ui';
import { usePagedList } from '@/hooks/useLoad';
import { illustrations } from '@/theme/art';
import { colors } from '@/theme/colors';
import { buyingFeedback } from '@/utils/buying';
import { formatINR, isPositive } from '@/utils/currency';
import { friendlyError } from '@/utils/errors';
import { haptic } from '@/utils/haptics';
import { trimZeros } from '@/utils/format';

type Show = 'missing' | 'all';
const SHOW = [
  { key: 'missing', label: 'Buying price missing' },
  { key: 'all', label: 'All products' },
] as const;

/**
 * Put in the real buying price of stock that was entered without one (or with a wrong one). Only the cost
 * of the stock on the shelf changes; the quantity does not. Each save is logged.
 */
export default function FixCostsScreen() {
  const [show, setShow] = useState<Show>('missing');
  const [search, setSearch] = useState('');
  const [fixed, setFixed] = useState<Record<string, string>>({});
  const list = usePagedList<StockRow>(
    `/inventory/balances${query({ q: search.trim(), costMissing: show === 'missing' })}`,
    50,
  );

  const total = list.meta?.total;
  const done = Object.keys(fixed).length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: 16 }}>
      <Stack.Screen options={{ title: 'Fix buying prices' }} />
      <Text style={{ color: colors.textMuted, marginBottom: 10 }}>
        Type what you paid for one of each product. Only the cost of the stock on the shelf changes,
        not the quantity. Profit is right from now on.
      </Text>
      <SearchBox value={search} onChangeText={setSearch} placeholder="Search product" />
      <Segmented options={SHOW} value={show} onChange={setShow} />
      {done > 0 ? (
        <Text style={{ color: colors.success, fontWeight: '700', marginBottom: 8 }}>
          {done} fixed{show === 'missing' && total !== undefined ? `, ${total} still to do` : ''}.
        </Text>
      ) : null}
      {list.loading ? (
        <Loading />
      ) : (
        <>
          <ErrorText message={list.error} />
          <FlatList
            data={list.items}
            keyExtractor={(r) => r.productId}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 40 }}
            refreshing={list.refreshing}
            onRefresh={() => {
              setFixed({});
              void list.reload(true);
            }}
            onEndReachedThreshold={0.5}
            onEndReached={() => void list.loadMore()}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            ListEmptyComponent={
              <EmptyState
                art={illustrations.duesCleared}
                title={
                  show === 'missing'
                    ? 'Every product has a buying price'
                    : search.trim()
                      ? 'No products match'
                      : 'No products yet'
                }
              />
            }
            ListFooterComponent={
              <ListFooter
                shown={list.items.length}
                total={list.meta?.total}
                loadingMore={list.loadingMore}
                onLoadMore={() => void list.loadMore()}
              />
            }
            renderItem={({ item }) => (
              <CostRow
                row={item}
                savedCost={fixed[item.productId]}
                onSaved={(cost) => setFixed((f) => ({ ...f, [item.productId]: cost }))}
              />
            )}
          />
        </>
      )}
    </View>
  );
}

function CostRow({
  row,
  savedCost,
  onSaved,
}: {
  row: StockRow;
  savedCost?: string;
  onSaved: (cost: string) => void;
}) {
  const current = row.averageCost && isPositive(row.averageCost) ? row.averageCost : null;
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const feedback = buyingFeedback(cost, row.sellingPrice, 'each');
  const unit = row.baseUnitCode;

  async function save() {
    const bad = buyingPriceProblem(cost, row.sellingPrice);
    if (bad) return setProblem(bad);
    setBusy(true);
    setProblem(null);
    try {
      key.current ??= newKey(); // a retry after a bad signal never applies twice
      await postData(
        '/inventory/cost-corrections',
        { productId: row.productId, unitCost: cost.trim() },
        key.current,
      );
      haptic('success');
      key.current = null;
      onSaved(cost.trim());
      setCost('');
    } catch (e) {
      haptic('error');
      setProblem(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: savedCost ? colors.success : colors.border,
        padding: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{row.name}</Text>
          <Text style={{ color: colors.textMuted, marginTop: 2 }}>
            {trimZeros(row.quantityOnHand)} {unit} in stock · sells at{' '}
            {row.sellingPrice ? formatINR(row.sellingPrice) : '—'} per {unit}
          </Text>
          <Text style={{ color: current ? colors.text : colors.danger, marginTop: 2 }}>
            {savedCost
              ? `Buying price saved: ${formatINR(savedCost)}`
              : current
                ? `Buying price now: ${formatINR(current)}`
                : 'No buying price yet'}
          </Text>
        </View>
        {savedCost ? <Ionicons name="checkmark-circle" size={26} color={colors.success} /> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10 }}>
        <View style={{ flex: 1 }}>
          <Field
            label={`Buying price per ${unit} (₹)`}
            value={cost}
            onChangeText={(v) => {
              setCost(v);
              setProblem(null);
            }}
            keyboardType="decimal-pad"
            placeholder="e.g. 8.50"
            error={problem ?? feedback.error}
            hint={feedback.hint}
            returnKeyType="done"
            onSubmitEditing={() => void save()}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Save buying price for ${row.name}`}
          disabled={busy || !cost.trim()}
          onPress={() => void save()}
          style={({ pressed }) => ({
            marginTop: 27,
            height: 52,
            paddingHorizontal: 18,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: cost.trim() ? colors.primary : colors.surfaceMuted,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          {busy ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text
              style={{
                fontWeight: '800',
                color: cost.trim() ? colors.onPrimary : colors.textMuted,
              }}
            >
              Save
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
