import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Text } from 'react-native';
import { getData, query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { FilterBar } from '@/components/Filters';
import { ListFooter } from '@/components/ListFooter';
import {
  Button,
  Card,
  EmptyState,
  ErrorText,
  KeyValue,
  ListRow,
  Loading,
  Page,
} from '@/components/ui';
import { useLoad, usePagedList } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { type FilterSection, type FilterValues, filterDefaults } from '@/utils/filters';
import { formatDateTime, trimZeros } from '@/utils/format';
import { movementQuery } from '@/utils/list-queries';
import { todayInIndia } from '@/utils/today';

interface Movement {
  id: string;
  type: string;
  quantity: string;
  balanceAfter: string;
  batchNumber: string | null;
  referenceType: string;
  reason: string | null;
  occurredAt: string;
  unitCost?: string;
  product: { name: string; sku: string };
  createdBy: string;
}
interface Valuation {
  totalValue: string;
  productsInStock: number;
  productsBelowZero: number;
  byCategory: { category: string; value: string }[];
}

const NAME: Record<string, string> = {
  OPENING: 'Opening stock',
  PURCHASE_RECEIPT: 'Stock arrived',
  SALE: 'Sold',
  SALE_RETURN: 'Customer return',
  PURCHASE_RETURN: 'Returned to supplier',
  ADJUSTMENT_IN: 'Stock added',
  ADJUSTMENT_OUT: 'Stock removed',
  DAMAGE: 'Damaged',
  EXPIRY: 'Expired',
  CANCELLATION_REVERSAL: 'Bill cancelled',
  TRANSFER_IN: 'Transfer in',
  TRANSFER_OUT: 'Transfer out',
};

/** Date and movement type, in the shared Sort & filter sheet. */
const SECTIONS: readonly FilterSection[] = [
  { kind: 'date', key: 'date', title: 'Date' },
  {
    kind: 'choice',
    key: 'type',
    title: 'Movement',
    default: 'all',
    options: [
      { key: 'all', label: 'All' },
      ...Object.entries(NAME).map(([key, label]) => ({ key, label })),
    ],
  },
];

/** Stock history: what the stock is worth, and every movement (append-only) with who did it and when. */
export default function StockHistoryScreen() {
  const { can } = useAuth();
  // opened from a product's "See all movements": only that product, until the chip is removed
  const params = useLocalSearchParams<{ productId?: string; productName?: string }>();
  const productId =
    typeof params.productId === 'string' && params.productId ? params.productId : undefined;
  const [filters, setFilters] = useState<FilterValues>({});
  const values = { ...filterDefaults(SECTIONS), ...filters };
  const value = useLoad(
    () =>
      can('report.inventory') ? getData<Valuation>('/inventory/valuation') : Promise.resolve(null),
    [],
  );
  const list = usePagedList<Movement>(
    can('stock.read')
      ? `/inventory/movements${query(movementQuery(values, productId, todayInIndia()))}`
      : null,
    30,
  );
  const v = value.data;

  return (
    <Page>
      <Stack.Screen options={{ title: 'Stock history' }} />
      <FlatList
        data={list.items}
        keyExtractor={(m) => m.id}
        refreshing={list.refreshing}
        onRefresh={() => {
          void list.reload(true);
          void value.reload();
        }}
        onEndReached={() => void list.loadMore()}
        ListHeaderComponent={
          <>
            {v && !productId ? (
              <Card tint="green">
                <KeyValue label="Stock is worth (at cost)" value={formatINR(v.totalValue)} bold />
                <KeyValue label="Products in stock" value={String(v.productsInStock)} />
                {v.productsBelowZero > 0 ? (
                  <KeyValue
                    label="Below zero (check these)"
                    value={String(v.productsBelowZero)}
                    tone="danger"
                  />
                ) : null}
                {v.byCategory.slice(0, 5).map((c) => (
                  <KeyValue
                    key={c.category}
                    label={c.category}
                    value={formatINR(c.value)}
                    tone="muted"
                  />
                ))}
              </Card>
            ) : null}
            {productId ? (
              <Button
                title={`Only ${params.productName ?? 'this product'} · show all products`}
                variant="secondary"
                onPress={() => router.setParams({ productId: '', productName: '' })}
              />
            ) : null}
            <FilterBar sections={SECTIONS} values={values} onChange={setFilters} />
            <ErrorText message={list.error} />
            {list.loading && list.items.length === 0 ? <Loading /> : null}
          </>
        }
        ListEmptyComponent={
          list.loading ? undefined : (
            <EmptyState
              icon="swap-vertical-outline"
              title="No movements"
              note="Every sale, purchase and adjustment shows up here."
            />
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
        renderItem={({ item: m }) => {
          const out = m.quantity.startsWith('-');
          return (
            <ListRow
              title={m.product.name}
              subtitle={`${NAME[m.type] ?? m.type}${m.batchNumber ? ` · batch ${m.batchNumber}` : ''} · ${formatDateTime(m.occurredAt)} · ${m.createdBy}${m.reason ? ` · ${m.reason}` : ''}`}
              right={
                <Text
                  style={{ fontWeight: '800', color: out ? colors.danger : colors.success }}
                >{`${out ? '' : '+'}${trimZeros(m.quantity)}`}</Text>
              }
              rightSub={`left ${trimZeros(m.balanceAfter)}`}
              icon={out ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'}
            />
          );
        }}
      />
    </Page>
  );
}
