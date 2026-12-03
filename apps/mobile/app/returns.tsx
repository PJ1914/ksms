import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList } from 'react-native';
import { query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { ListFooter } from '@/components/ListFooter';
import { Choice, EmptyState, ErrorText, ListRow, Loading, Page } from '@/components/ui';
import { usePagedList } from '@/hooks/useLoad';
import { formatINR } from '@/utils/currency';
import { formatDateTime } from '@/utils/format';

interface Row {
  id: string;
  returnNumber: string;
  saleNumber?: string;
  purchaseNumber?: string | null;
  supplier?: { name: string } | null;
  total: string;
  createdAt: string;
}
const KINDS = [
  { key: 'sale', label: 'Customer returns' },
  { key: 'purchase', label: 'Supplier returns' },
] as const;

/** Every return: goods customers gave back, and goods sent back to suppliers. Tap one for the details. */
export default function ReturnsScreen() {
  const { can } = useAuth();
  const [kind, setKind] = useState<'sale' | 'purchase'>('sale');
  const allowed = kind === 'sale' ? can('sale.read') : can('purchase.read');
  const list = usePagedList<Row>(allowed ? `/${kind}-returns${query({})}` : null, 25);
  return (
    <Page>
      <Stack.Screen options={{ title: 'Returns' }} />
      <Choice options={KINDS} value={kind} onChange={setKind} />
      <ErrorText message={list.error} />
      {list.loading && list.items.length === 0 ? (
        <Loading />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(r) => r.id}
          refreshing={list.refreshing}
          onRefresh={() => void list.reload(true)}
          onEndReached={() => void list.loadMore()}
          ListEmptyComponent={<EmptyState icon="return-down-back-outline" title="No returns yet" />}
          ListFooterComponent={
            <ListFooter
              shown={list.items.length}
              total={list.meta?.total}
              loadingMore={list.loadingMore}
              onLoadMore={() => void list.loadMore()}
            />
          }
          renderItem={({ item: r }) => (
            <ListRow
              title={r.returnNumber}
              subtitle={`${kind === 'sale' ? `Bill ${r.saleNumber ?? ''}` : (r.supplier?.name ?? 'Supplier')} · ${formatDateTime(r.createdAt)}`}
              right={formatINR(r.total)}
              icon="return-down-back-outline"
              onPress={() =>
                router.push({ pathname: '/return-detail', params: { kind, id: r.id } })
              }
            />
          )}
        />
      )}
    </Page>
  );
}
