import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList } from 'react-native';
import { query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { ListFooter } from '@/components/ListFooter';
import { FilterBar } from '@/components/Filters';
import { EmptyState, ErrorText, ListRow, Loading, Page, SearchBox } from '@/components/ui';
import { usePagedList } from '@/hooks/useLoad';
import { formatINR } from '@/utils/currency';
import { type FilterSection, type FilterValues, filterDefaults } from '@/utils/filters';
import { invoiceQuery } from '@/utils/list-queries';
import { formatDateTime } from '@/utils/format';
import { todayInIndia } from '@/utils/today';

interface Inv {
  id: string;
  saleId: string;
  saleNumber: string;
  invoiceNumber: string;
  type: 'NORMAL' | 'GST' | 'BILL_OF_SUPPLY';
  status: 'ISSUED' | 'CANCELLED';
  issuedAt: string;
  customerName: string | null;
  total: string;
  taxTotal: string;
}

/** Date, invoice type and issued/cancelled: the filters the accountant asks for. */
const SECTIONS: readonly FilterSection[] = [
  { kind: 'date', key: 'date', title: 'Date' },
  {
    kind: 'choice',
    key: 'type',
    title: 'Type',
    default: 'all',
    options: [
      { key: 'all', label: 'All' },
      { key: 'GST', label: 'GST invoices' },
      { key: 'BILL_OF_SUPPLY', label: 'Bill of supply' },
      { key: 'NORMAL', label: 'Plain bills' },
    ],
  },
  {
    kind: 'choice',
    key: 'status',
    title: 'Status',
    default: 'all',
    options: [
      { key: 'all', label: 'All' },
      { key: 'ISSUED', label: 'Issued' },
      { key: 'CANCELLED', label: 'Cancelled' },
    ],
  },
];

/** Invoice register: find any GST invoice by number, type or status. Tap one to open its bill and PDF. */
export default function InvoicesScreen() {
  const { can, isMedical } = useAuth();
  const [filters, setFilters] = useState<FilterValues>({});
  const [q, setQ] = useState('');
  const values = { ...filterDefaults(SECTIONS), ...filters };
  const list = usePagedList<Inv>(
    can('sale.read') ? `/invoices${query(invoiceQuery(values, q, todayInIndia()))}` : null,
    25,
  );
  return (
    <Page>
      <Stack.Screen options={{ title: 'Invoice register' }} />
      <FlatList
        data={list.items}
        keyExtractor={(i) => i.id}
        refreshing={list.refreshing}
        onRefresh={() => void list.reload(true)}
        onEndReached={() => void list.loadMore()}
        ListHeaderComponent={
          <>
            <SearchBox value={q} onChangeText={setQ} placeholder="Invoice number" />
            <FilterBar sections={SECTIONS} values={values} onChange={setFilters} />
            <ErrorText message={list.error} />
            {list.loading && list.items.length === 0 ? <Loading /> : null}
          </>
        }
        ListEmptyComponent={
          list.loading ? undefined : (
            <EmptyState icon="documents-outline" title="No invoices found" />
          )
        }
        ListFooterComponent={
          <ListFooter
            shown={list.items.length}
            total={list.meta?.total}
            loadingMore={list.loadingMore}
            onLoadMore={() => void list.loadMore()}
          />
        }
        renderItem={({ item: i }) => (
          <ListRow
            title={i.invoiceNumber}
            subtitle={`${i.customerName ?? 'Walk-in'} · ${formatDateTime(i.issuedAt)}`}
            right={formatINR(i.total)}
            rightSub={
              i.status === 'CANCELLED'
                ? 'Cancelled'
                : i.taxTotal !== '0.00'
                  ? `GST ${formatINR(i.taxTotal)}`
                  : undefined
            }
            icon="document-text-outline"
            onPress={() =>
              router.push(
                isMedical
                  ? ({
                      pathname: '/sale/[id]' as never,
                      params: { id: i.saleId },
                    } as never)
                  : { pathname: '/sale/[id]', params: { id: i.saleId } },
              )
            }
          />
        )}
      />
    </Page>
  );
}
