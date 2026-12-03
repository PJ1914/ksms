import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { getData, query } from '@/api/client';
import type { ExpiringRow, ProductDetail, StockRow } from '@/api/types';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { CategoryChips, type CategoryChipItem } from '@/components/CategoryChips';
import { ProductDetailPane } from '../product/[id]';
import { MasterDetail, useOpenDetail } from '@/components/MasterDetail';
import { ListFooter } from '@/components/ListFooter';
import { FilterBar } from '@/components/Filters';
import { type FilterSection, type FilterValues, filterDefaults } from '@/utils/filters';
import {
  Badge,
  EmptyState,
  ErrorText,
  IconTile,
  ListRow,
  Loading,
  SearchBox,
  TabHeader,
  Page,
} from '@/components/ui';
import { categoryArt, illustrations } from '@/theme/art';
import { useLoad, usePagedList } from '@/hooks/useLoad';
import { isNetworkFailure } from '@/sync/backoff';
import { getCachedProductByBarcode, listCachedCategories } from '@/sync/cache-store';
import { useSync } from '@/sync/SyncProvider';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { trimZeros } from '@/utils/format';

const SORTS = {
  name_asc: { label: 'Name A–Z', sort: 'name', order: 'asc' },
  name_desc: { label: 'Name Z–A', sort: 'name', order: 'desc' },
  qty_asc: { label: 'Least stock first', sort: 'quantity', order: 'asc' },
  qty_desc: { label: 'Most stock first', sort: 'quantity', order: 'desc' },
} as const;
type SortKey = keyof typeof SORTS;

const LEVELS = [
  { key: 'all', label: 'All' },
  { key: 'low', label: 'Low stock' },
  { key: 'out', label: 'Out of stock' },
  { key: 'in', label: 'In stock' },
  { key: 'expiring', label: 'Expiring in 30 days' },
] as const;

/** Every stock filter. Categories come from the shop. */
function stockSections(categories: CategoryChipItem[]): FilterSection[] {
  return [
    {
      kind: 'choice',
      key: 'sort',
      title: 'Sort by',
      sort: true,
      default: 'name_asc',
      options: (Object.keys(SORTS) as SortKey[]).map((k) => ({ key: k, label: SORTS[k].label })),
    },
    { kind: 'choice', key: 'level', title: 'Stock level', default: 'all', options: LEVELS },
    ...(categories.length
      ? [
          {
            kind: 'choice' as const,
            key: 'category',
            title: 'Category',
            default: 'all',
            options: [
              { key: 'all', label: 'All' },
              ...categories.map((c) => ({ key: c.id, label: c.name })),
            ],
          },
        ]
      : []),
    {
      kind: 'choice',
      key: 'status',
      title: 'Product status',
      default: 'all',
      options: [
        { key: 'all', label: 'All' },
        { key: 'ACTIVE', label: 'On sale' },
        { key: 'INACTIVE', label: 'Switched off' },
        { key: 'DISCONTINUED', label: 'Discontinued' },
      ],
    },
  ];
}

export default function StockScreen() {
  return (
    <MasterDetail
      renderDetail={(id) => <ProductDetailPane id={id} embedded />}
      emptyTitle="Choose a product"
      emptyNote="Its stock, prices and history appear here."
    >
      <StockListScreen />
    </MasterDetail>
  );
}

function StockListScreen() {
  const { can } = useAuth();
  const { db } = useSync();
  const params = useLocalSearchParams<{ level?: string }>();
  const [values, setValues] = useState<FilterValues>(() => ({
    ...filterDefaults(stockSections([])),
    category: 'all',
    ...(params.level ? { level: params.level } : {}),
  }));
  const [search, setSearch] = useState('');
  const [scanning, setScanning] = useState(false);

  // the Home "Low stock" tile opens this list already filtered
  useEffect(() => {
    if (params.level) setValues((v) => ({ ...v, level: params.level! }));
  }, [params.level]);

  const cats = useLoad<CategoryChipItem[]>(
    async () => {
      try {
        const list = await getData<CategoryChipItem[]>('/categories');
        return list.filter((c) => (c.productCount ?? 1) > 0);
      } catch (e) {
        if (isNetworkFailure(e) && db) {
          return (await listCachedCategories(db)).map((c) => ({ id: c.id, name: c.name }));
        }
        return [];
      }
    },
    [db],
    'stock-categories',
  );
  const sections = useMemo(() => stockSections(cats.data ?? []), [cats.data]);
  const level = values.level ?? 'all';
  const categoryId = values.category && values.category !== 'all' ? values.category : null;

  async function onBarcodeScanned(code: string) {
    setScanning(false);
    try {
      let product: ProductDetail | null = null;
      try {
        const res = await getData<{ product: ProductDetail }>(
          `/products/by-barcode/${encodeURIComponent(code)}`,
        );
        product = res.product;
      } catch (err) {
        if (isNetworkFailure(err) && db) {
          product = await getCachedProductByBarcode(db, code);
        } else {
          throw err;
        }
      }
      if (product) {
        router.push({ pathname: '/product/[id]', params: { id: product.id } });
        return;
      }
      promptMissing(code);
    } catch (err) {
      if (can('product.manage') && !isNetworkFailure(err)) {
        promptMissing(code);
      } else {
        Alert.alert('Barcode not found', friendlyError(err));
      }
    }
  }

  function promptMissing(code: string) {
    if (!can('product.manage')) {
      Alert.alert('Barcode not found', `No product matches barcode ${code}.`);
      return;
    }
    Alert.alert(
      'Product not found',
      `No product has barcode ${code}. Would you like to add a new product with this barcode?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add product',
          onPress: () => router.push({ pathname: '/product-new', params: { barcode: code } }),
        },
      ],
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <TabHeader
        title="Stock"
        subtitle="Your products and what is on the shelf"
        action={
          can('product.manage')
            ? { label: 'Product', onPress: () => router.push('/product-new') }
            : undefined
        }
      />
      <Page>
        {level !== 'expiring' && (
          <SearchBox
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, SKU or barcode"
            onScan={() => setScanning(true)}
          />
        )}
        <FilterBar sections={sections} values={values} onChange={setValues} />
        {level !== 'expiring' ? (
          <CategoryChips
            categories={cats.data ?? []}
            value={categoryId}
            onChange={(id) => setValues((v) => ({ ...v, category: id ?? 'all' }))}
          />
        ) : null}
        {level === 'expiring' ? (
          <ExpiringList />
        ) : (
          <StockList values={values} search={search} categoryId={categoryId} />
        )}
      </Page>
      <BarcodeScannerModal
        visible={scanning}
        title="Scan product barcode"
        hint="Scan a packet to open its stock page, or add it if it is new."
        onScanned={(code) => void onBarcodeScanned(code)}
        onClose={() => setScanning(false)}
      />
    </View>
  );
}

function StockList({
  values,
  search,
  categoryId,
}: {
  values: FilterValues;
  search: string;
  categoryId: string | null;
}) {
  const { can } = useAuth();
  const open = useOpenDetail('/product/[id]');
  const canAdjust = can('stock.adjust');
  const level = values.level ?? 'all';
  const sort = SORTS[(values.sort as SortKey) ?? 'name_asc'] ?? SORTS.name_asc;
  const filtered = level !== 'all' || (values.status ?? 'all') !== 'all' || !!categoryId;
  const list = usePagedList<StockRow>(
    `/inventory/balances${query({
      q: search.trim(),
      categoryId: categoryId ?? undefined,
      lowStock: level === 'low' ? 'true' : undefined,
      outOfStock: level === 'out' ? 'true' : undefined,
      inStock: level === 'in' ? 'true' : undefined,
      status: values.status && values.status !== 'all' ? values.status : undefined,
      sort: sort.sort,
      order: sort.order,
    })}`,
  );
  if (list.loading) return <Loading />;
  return (
    <>
      <ErrorText message={list.error} />
      <FlatList
        data={list.items}
        keyExtractor={(p) => p.productId}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshing={list.refreshing}
        onRefresh={() => void list.reload(true)}
        onEndReachedThreshold={0.5}
        onEndReached={() => void list.loadMore()}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListFooterComponent={
          <ListFooter
            shown={list.items.length}
            total={list.meta?.total}
            loadingMore={list.loadingMore}
            onLoadMore={() => void list.loadMore()}
          />
        }
        ListEmptyComponent={
          <EmptyState
            art={
              level === 'low'
                ? illustrations.emptyExpiring
                : search.trim() || filtered
                  ? illustrations.emptySearch
                  : illustrations.emptyProducts
            }
            title={
              level === 'low'
                ? 'Nothing is running low'
                : level === 'out'
                  ? 'Nothing is out of stock'
                  : search.trim() || filtered
                    ? 'No products match'
                    : 'No products yet'
            }
            note={
              !filtered && !search.trim()
                ? 'Tap “+ Product” at the top to add your first product.'
                : filtered
                  ? 'Try removing a filter.'
                  : undefined
            }
          />
        }
        renderItem={({ item }) => (
          <ListRow
            leading={<IconTile art={categoryArt(item.name)} tint="mango" size={48} />}
            title={item.name}
            subtitle={item.sku}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: '800',
                      color: item.isLowStock ? colors.danger : colors.text,
                    }}
                  >
                    {trimZeros(item.quantityOnHand)} {item.baseUnitCode}
                  </Text>
                  {item.isLowStock ? (
                    <Text style={{ fontSize: 12, color: colors.danger, fontWeight: '600' }}>
                      Low stock
                    </Text>
                  ) : null}
                </View>
              </View>
            }
            actions={
              canAdjust ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Add stock for ${item.name}`}
                  hitSlop={6}
                  onPress={() =>
                    router.push({
                      pathname: '/stock-adjust',
                      params: { productId: item.productId, mode: 'ADD' },
                    })
                  }
                  style={({ pressed }) => [
                    {
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      backgroundColor: colors.primarySoft,
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons name="add" size={22} color={colors.primary} />
                </Pressable>
              ) : undefined
            }
            onPress={() => open(item.productId)}
          />
        )}
      />
    </>
  );
}

function ExpiringList() {
  const open = useOpenDetail('/product/[id]');
  const { data, loading, error, refreshing, reload } = useLoad(
    () => getData<ExpiringRow[]>('/inventory/expiring?withinDays=30'),
    [],
  );
  if (loading) return <Loading />;
  return (
    <>
      <ErrorText message={error} />
      <FlatList
        data={data ?? []}
        keyExtractor={(b) => b.batchId}
        refreshing={refreshing}
        onRefresh={() => void reload(true)}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListEmptyComponent={
          <EmptyState
            art={illustrations.emptyExpiring}
            title="Nothing expires in the next 30 days"
            note="Everything on your shelves is fresh."
          />
        }
        contentContainerStyle={{ paddingBottom: 24 }}
        renderItem={({ item }) => (
          <ListRow
            leading={<IconTile art={categoryArt(item.product.name)} tint="tomato" size={48} />}
            title={item.product.name}
            subtitle={`Batch ${item.batchNumber} · expires ${item.expiryDate}`}
            right={
              <Badge
                text={item.isExpired ? 'Expired' : `${item.daysToExpiry} days`}
                tone={item.isExpired ? 'bad' : 'warn'}
              />
            }
            rightSub={`${trimZeros(item.quantity)} ${item.product.baseUnitCode}`}
            onPress={() => open(item.product.id)}
          />
        )}
      />
    </>
  );
}
