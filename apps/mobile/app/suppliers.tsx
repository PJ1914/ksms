import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { query } from '@/api/client';
import type { SupplierRow } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  Avatar,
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
import { illustrations } from '@/theme/art';
import { SupplierDetail } from './supplier/[id]';
import { MasterDetail, useOpenDetail } from '@/components/MasterDetail';
import { usePagedList } from '@/hooks/useLoad';
import { absMoney, formatINR, isNegative, isPositive } from '@/utils/currency';
import {
  type FilterSection,
  type FilterValues,
  activeFilterCount,
  filterDefaults,
} from '@/utils/filters';

const SORTS = {
  az: { label: 'Name A–Z', sort: 'name', order: 'asc' },
  za: { label: 'Name Z–A', sort: 'name', order: 'desc' },
  most: { label: 'I owe most', sort: 'balance', order: 'desc' },
  least: { label: 'I owe least', sort: 'balance', order: 'asc' },
  new: { label: 'New to old', sort: 'createdAt', order: 'desc' },
  old: { label: 'Old to new', sort: 'createdAt', order: 'asc' },
} as const;
type SortKey = keyof typeof SORTS;

const SECTIONS: FilterSection[] = [
  {
    kind: 'choice',
    key: 'sort',
    title: 'Sort by',
    sort: true,
    default: 'az',
    options: (Object.keys(SORTS) as SortKey[]).map((k) => ({ key: k, label: SORTS[k].label })),
  },
  {
    kind: 'choice',
    key: 'show',
    title: 'Balance',
    default: 'all',
    options: [
      { key: 'all', label: 'All suppliers' },
      { key: 'owed', label: 'I owe money' },
    ],
  },
  {
    kind: 'choice',
    key: 'status',
    title: 'Supplier status',
    default: 'all',
    chip: (l) => `${l} suppliers`,
    options: [
      { key: 'all', label: 'All' },
      { key: 'active', label: 'Active' },
      { key: 'off', label: 'Switched off' },
    ],
  },
];

export default function SuppliersScreen() {
  return (
    <MasterDetail
      renderDetail={(id) => <SupplierDetail id={id} embedded />}
      emptyTitle="Choose a supplier"
      emptyNote="What you owe, purchases and payments appear here."
    >
      <SuppliersList />
    </MasterDetail>
  );
}

function SuppliersList() {
  const open = useOpenDetail('/supplier/[id]');
  const { can } = useAuth();
  const [values, setValues] = useState<FilterValues>(() => filterDefaults(SECTIONS));
  const [search, setSearch] = useState('');
  const filter = values.show ?? 'all';
  const status = values.status ?? 'all';
  const sort = SORTS[(values.sort as SortKey) ?? 'az'] ?? SORTS.az;
  const filtered = activeFilterCount(SECTIONS, values) > 0;
  const list = usePagedList<SupplierRow>(
    `/suppliers${query({
      q: search.trim(),
      owed: filter === 'owed',
      isActive: status === 'all' ? undefined : String(status === 'active'),
      sort: sort.sort,
      order: sort.order,
    })}`,
  );
  return (
    <View style={pageStyle}>
      <Stack.Screen options={{ title: 'Suppliers' }} />
      <SearchBox
        value={search}
        onChangeText={setSearch}
        placeholder="Search name or mobile number"
      />
      <FilterBar sections={SECTIONS} values={values} onChange={setValues} />
      {list.loading ? (
        <Loading />
      ) : (
        <>
          <ErrorText message={list.error} />
          <FlatList
            data={list.items}
            keyExtractor={(s) => s.id}
            contentContainerStyle={list.items.length ? { paddingBottom: 96 } : undefined}
            refreshing={list.refreshing}
            onRefresh={() => void list.reload(true)}
            onEndReachedThreshold={0.5}
            onEndReached={() => void list.loadMore()}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            ListEmptyComponent={
              <EmptyState
                art={illustrations.emptySuppliers}
                title={
                  filter === 'owed'
                    ? 'You owe no supplier anything'
                    : search.trim() || filtered
                      ? 'No suppliers match'
                      : 'No suppliers yet'
                }
                note={
                  !filtered && !search.trim()
                    ? 'Tap + to add a supplier.'
                    : filtered
                      ? 'Try removing a filter.'
                      : undefined
                }
              />
            }
            renderItem={({ item }) => (
              <ListRow
                leading={<Avatar name={item.name} />}
                title={item.name}
                subtitle={item.contactPerson ?? item.phone ?? undefined}
                right={
                  isPositive(item.balance) ? (
                    <Badge text={`You owe ${formatINR(item.balance)}`} tone="warn" />
                  ) : isNegative(item.balance) ? (
                    <Badge text={`Advance ${formatINR(absMoney(item.balance))}`} tone="good" />
                  ) : (
                    <Badge text="Clear" />
                  )
                }
                rightSub={item.isActive ? undefined : 'Switched off'}
                onPress={() => open(item.id)}
              />
            )}
          />
        </>
      )}
      {can('supplier.manage') ? (
        <FloatingButton label="Add supplier" onPress={() => router.push('/supplier-new')} />
      ) : null}
    </View>
  );
}
