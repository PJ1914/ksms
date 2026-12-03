import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { query } from '@/api/client';
import type { PurchaseRow } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  EmptyState,
  ErrorText,
  FloatingButton,
  ListRow,
  Loading,
  pageStyle,
  SearchBox,
} from '@/components/ui';
import { FilterBar } from '@/components/Filters';
import { icons, illustrations } from '@/theme/art';
import { usePagedList } from '@/hooks/useLoad';
import { formatINR, isPositive } from '@/utils/currency';
import { formatDate, purchaseTone, words } from '@/utils/format';
import {
  type FilterSection,
  type FilterValues,
  activeFilterCount,
  dateRange,
  filterDefaults,
} from '@/utils/filters';
import { todayInIndia } from '@/utils/today';

const SECTIONS: FilterSection[] = [
  {
    kind: 'choice',
    key: 'status',
    title: 'Status',
    default: 'all',
    options: [
      { key: 'all', label: 'All' },
      { key: 'DRAFT', label: 'Draft' },
      { key: 'CONFIRMED', label: 'Waiting for goods' },
      { key: 'PARTIALLY_RECEIVED', label: 'Partly received' },
      { key: 'RECEIVED', label: 'Received' },
      { key: 'CANCELLED', label: 'Cancelled' },
    ],
  },
  {
    kind: 'choice',
    key: 'payment',
    title: 'Payment',
    default: 'all',
    options: [
      { key: 'all', label: 'All' },
      { key: 'unpaid', label: 'Still to pay' },
    ],
  },
  { kind: 'date', key: 'date', title: 'Purchase date' },
];

export default function PurchasesScreen() {
  const { can } = useAuth();
  const [values, setValues] = useState<FilterValues>(() => filterDefaults(SECTIONS));
  const [search, setSearch] = useState('');
  const filtered = activeFilterCount(SECTIONS, values) > 0;
  const range = dateRange(values.date ?? 'any', todayInIndia());
  const list = usePagedList<PurchaseRow>(
    `/purchases${query({
      q: search.trim(),
      unpaid: values.payment === 'unpaid',
      status: values.status && values.status !== 'all' ? values.status : undefined,
      from: range.from,
      to: range.to,
    })}`,
  );
  return (
    <View style={pageStyle}>
      <Stack.Screen options={{ title: 'Purchases' }} />
      <SearchBox
        value={search}
        onChangeText={setSearch}
        placeholder="Search purchase or supplier bill number"
      />
      <FilterBar sections={SECTIONS} values={values} onChange={setValues} />
      {list.loading ? (
        <Loading />
      ) : (
        <>
          <ErrorText message={list.error} />
          <FlatList
            data={list.items}
            keyExtractor={(p) => p.id}
            contentContainerStyle={list.items.length ? { paddingBottom: 96 } : undefined}
            refreshing={list.refreshing}
            onRefresh={() => void list.reload(true)}
            onEndReachedThreshold={0.5}
            onEndReached={() => void list.loadMore()}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            ListEmptyComponent={
              <EmptyState
                art={illustrations.emptyPurchases}
                title={filtered || search.trim() ? 'No purchases match' : 'No purchases yet'}
                note={
                  filtered
                    ? 'Try removing a filter.'
                    : search.trim()
                      ? undefined
                      : 'Tap + to record goods you bought.'
                }
              />
            }
            renderItem={({ item }) => (
              <ListRow
                art={icons.repPurchases}
                tint="mango"
                title={`${item.supplier.name}`}
                subtitle={`${item.purchaseNumber} · ${formatDate(item.purchaseDate)}`}
                right={<Badge text={words(item.status)} tone={purchaseTone(item.status)} />}
                rightSub={
                  isPositive(item.outstanding)
                    ? `${formatINR(item.total)} · due ${formatINR(item.outstanding)}`
                    : formatINR(item.total)
                }
                onPress={() => router.push({ pathname: '/purchase/[id]', params: { id: item.id } })}
              />
            )}
          />
        </>
      )}
      {can('purchase.create') ? (
        <FloatingButton label="New purchase" onPress={() => router.push('/purchase/new')} />
      ) : null}
    </View>
  );
}
