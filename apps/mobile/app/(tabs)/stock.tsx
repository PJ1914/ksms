import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { stockText } from '@/pharmacy/stock-text';
import { MedicineTile } from '@/pharmacy/medicine-art';
import { useBottomBarSpace } from '@/pharmacy/Shell';
import { getData, query } from '@/api/client';
import type { ExpiringRow, ProductDetail, StockRow } from '@/api/types';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { CategoryChips, type CategoryChipItem } from '@/components/CategoryChips';
import { ProductDetailPane } from '../product/[id]';
import { MasterDetail, useOpenDetail } from '@/components/MasterDetail';
import { ListFooter } from '@/components/ListFooter';
import { FilterBar } from '@/components/Filters';
import { type FilterSection, type FilterValues, filterDefaults, multiKeys } from '@/utils/filters';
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
import { illustrations, productArt } from '@/theme/art';
import { useLoad, usePagedList } from '@/hooks/useLoad';
import { isNetworkFailure } from '@/sync/backoff';
import { getCachedProductByBarcode, listCachedCategories } from '@/sync/cache-store';
import { useSync } from '@/sync/SyncProvider';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { trimZeros } from '@/utils/format';
import { showAlert } from '@/utils/alert';
import { parseLabelCode, scanProblem } from '@/utils/label-scan';

const SORTS = {
  name_asc: { label: 'Name A–Z', sort: 'name', order: 'asc' },
  name_desc: { label: 'Name Z–A', sort: 'name', order: 'desc' },
  qty_asc: { label: 'Least stock first', sort: 'quantity', order: 'asc' },
  qty_desc: { label: 'Most stock first', sort: 'quantity', order: 'desc' },
  first: { label: 'First added to last', sort: 'created', order: 'asc' },
  last: { label: 'Last added to first', sort: 'created', order: 'desc' },
  edited: { label: 'Recently modified', sort: 'updated', order: 'desc' },
  stale: { label: 'Modified long ago', sort: 'updated', order: 'asc' },
} as const;
type SortKey = keyof typeof SORTS;

const LEVELS = [
  { key: 'low', label: 'Low stock' },
  { key: 'out', label: 'Out of stock' },
  { key: 'in', label: 'In stock' },
] as const;

/** Every stock filter. Categories come from the shop. */
function stockSections(categories: CategoryChipItem[], medical = false): FilterSection[] {
  return [
    {
      kind: 'choice',
      key: 'sort',
      title: 'Sort by',
      sort: true,
      default: 'name_asc',
      options: (Object.keys(SORTS) as SortKey[]).map((k) => ({ key: k, label: SORTS[k].label })),
    },
    { kind: 'multi', key: 'level', title: 'Stock level', noun: 'levels', options: LEVELS },
    {
      kind: 'choice',
      key: 'expiry',
      title: 'Expiry',
      default: 'all',
      options: [
        { key: 'all', label: 'All' },
        // medicines are returned to the supplier months ahead, so a pharmacy looks 3 months out
        { key: 'soon', label: medical ? 'Expiring in 3 months' : 'Expiring in 30 days' },
      ],
    },
    ...(categories.length
      ? [
          {
            kind: 'multi' as const,
            key: 'category',
            title: 'Category',
            noun: 'categories',
            options: categories.map((c) => ({ key: c.id, label: c.name })),
          },
        ]
      : []),
    {
      kind: 'multi',
      key: 'status',
      title: medical ? 'Medicine status' : 'Product status',
      noun: 'statuses',
      options: [
        { key: 'ACTIVE', label: 'On sale' },
        { key: 'INACTIVE', label: 'Switched off' },
        { key: 'DISCONTINUED', label: 'Discontinued' },
      ],
    },
  ];
}

/**
 * The stock list, for every kind of shop. A medical shop sees the same list as "Medicines": searched by brand,
 * salt or barcode, stock shown as strips + loose tablets, and each row opens the medicine's page.
 */
export default function StockScreen() {
  const { isMedical } = useAuth();
  return (
    <MasterDetail
      renderDetail={(id) => <ProductDetailPane id={id} embedded />}
      emptyTitle="Choose a product"
      emptyNote="Its stock, prices and history appear here."
    >
      <StockListScreen medical={isMedical} />
    </MasterDetail>
  );
}

function StockListScreen({ medical }: { medical: boolean }) {
  const { can, branch } = useAuth();
  const { db } = useSync();
  const params = useLocalSearchParams<{ level?: string }>();
  const [values, setValues] = useState<FilterValues>(() => ({
    ...filterDefaults(stockSections([], medical)),
    category: '',
    ...fromLink(params.level),
  }));
  const [search, setSearch] = useState('');
  const [scanning, setScanning] = useState(false);

  // the Home "Low stock" tile opens this list already filtered
  useEffect(() => {
    if (params.level) setValues((v) => ({ ...v, ...fromLink(params.level) }));
  }, [params.level]);

  const cats = useLoad<CategoryChipItem[]>(
    async () => {
      try {
        const list = await getData<CategoryChipItem[]>('/categories?kind=STOCK');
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
  const sections = useMemo(() => stockSections(cats.data ?? [], medical), [cats.data, medical]);
  const expiring = values.expiry === 'soon';
  const categoryIds = multiKeys(values.category);

  async function onBarcodeScanned(raw: string) {
    setScanning(false);
    // a pack QR / DataMatrix carries the product code inside it; a web-link QR carries none
    const scanned = parseLabelCode(raw);
    if (!scanned.barcode) {
      showAlert('Not a product barcode', scanProblem(scanned) ?? 'Try the barcode on the box.');
      return;
    }
    const code = scanned.barcode;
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
        router.push({
          pathname: medical ? '/pharmacy/medicine/[id]' : '/product/[id]',
          params: { id: product.id },
        } as never);
        return;
      }
      promptMissing(code);
    } catch (err) {
      if (canAdd && !isNetworkFailure(err)) {
        promptMissing(code);
      } else {
        showAlert('Barcode not found', friendlyError(err));
      }
    }
  }

  const canAdd = medical ? can('pharmacy.manage') : can('product.manage');
  const noun = medical ? 'medicine' : 'product';
  const addPath = medical ? '/pharmacy/medicine-new' : '/product-new';

  function promptMissing(code: string) {
    if (!canAdd) {
      showAlert('Barcode not found', `No ${noun} matches barcode ${code}.`);
      return;
    }
    showAlert(
      medical ? 'Medicine not found' : 'Product not found',
      `No ${noun} has barcode ${code}. Would you like to add a new ${noun} with this barcode?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: medical ? 'Add medicine' : 'Add product',
          onPress: () => router.push({ pathname: addPath, params: { barcode: code } } as never),
        },
      ],
    );
  }

  const levels = multiKeys(values.level);
  const showOrderList = medical && !expiring && (levels.includes('low') || levels.includes('out'));

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <TabHeader
        title={medical ? 'Medicines' : 'Stock'}
        subtitle={
          medical
            ? (branch?.name ?? 'Your medicines and what is on the shelf')
            : 'Your products and what is on the shelf'
        }
        action={
          canAdd
            ? {
                label: medical ? 'Medicine' : 'Product',
                onPress: () => router.push(addPath as never),
              }
            : undefined
        }
      />
      <Page>
        {!expiring && (
          <SearchBox
            value={search}
            onChangeText={setSearch}
            placeholder={medical ? 'Search brand, salt or barcode' : 'Search name, SKU or barcode'}
            onScan={() => setScanning(true)}
          />
        )}
        <FilterBar sections={sections} values={values} onChange={setValues} />
        {!expiring && categoryIds.length <= 1 ? (
          <CategoryChips
            categories={cats.data ?? []}
            value={categoryIds[0] ?? null}
            onChange={(id) => setValues((v) => ({ ...v, category: id ?? '' }))}
          />
        ) : null}
        {showOrderList ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/pharmacy/reorder' as never)}
            style={({ pressed }) => [styles.orderBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="list-outline" size={18} color={colors.primary} />
            <Text style={styles.orderText}>Make an order list for the supplier</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        ) : null}
        {!expiring && can('stock.read') ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/stock-history')}
            style={({ pressed }) => [styles.orderBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="swap-vertical-outline" size={18} color={colors.primary} />
            <Text style={styles.orderText}>
              {can('report.inventory') ? 'Stock history and stock value' : 'Stock history'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        ) : null}
        {expiring ? (
          <ExpiringList medical={medical} />
        ) : (
          <StockList values={values} search={search} medical={medical} />
        )}
      </Page>
      <BarcodeScannerModal
        visible={scanning}
        title={medical ? 'Scan medicine barcode' : 'Scan product barcode'}
        hint={`Scan a packet to open its stock page, or add it if it is new.`}
        onScanned={(code) => void onBarcodeScanned(code)}
        onClose={() => setScanning(false)}
      />
    </View>
  );
}

/** The Home tiles link here with ?level=low|expiring. */
function fromLink(level: string | undefined): FilterValues {
  if (level === 'expiring') return { expiry: 'soon' };
  return level === 'low' || level === 'out' || level === 'in' ? { level } : {};
}

function StockList({
  values,
  search,
  medical,
}: {
  values: FilterValues;
  search: string;
  medical: boolean;
}) {
  const { can } = useAuth();
  const endSpace = useBottomBarSpace();
  const open = useOpenDetail(medical ? '/pharmacy/medicine/[id]' : '/product/[id]');
  const noun = medical ? 'medicine' : 'product';
  const canAdjust = can('stock.adjust');
  const levels = multiKeys(values.level);
  const sort = SORTS[(values.sort as SortKey) ?? 'name_asc'] ?? SORTS.name_asc;
  const filtered = levels.length > 0 || !!values.status || !!values.category;
  const onlyLevel = levels.length === 1 ? levels[0] : null;
  const list = usePagedList<StockRow>(
    `/inventory/balances${query({
      q: search.trim(),
      categoryIds: values.category || undefined,
      levels: values.level || undefined,
      statuses: values.status || undefined,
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
        contentContainerStyle={{ paddingBottom: endSpace }}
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
              onlyLevel === 'low'
                ? illustrations.emptyExpiring
                : search.trim() || filtered
                  ? illustrations.emptySearch
                  : illustrations.emptyProducts
            }
            title={
              onlyLevel === 'low'
                ? 'Nothing is running low'
                : onlyLevel === 'out'
                  ? 'Nothing is out of stock'
                  : search.trim() || filtered
                    ? `No ${noun}s match`
                    : `No ${noun}s yet`
            }
            note={
              !filtered && !search.trim()
                ? `Tap “+ ${medical ? 'Medicine' : 'Product'}” at the top to add your first ${noun}.`
                : filtered
                  ? 'Try removing a filter.'
                  : search.trim() && medical
                    ? 'Try the salt name, or scan the strip.'
                    : undefined
            }
            action={
              medical && search.trim() && !filtered && can('pharmacy.manage')
                ? {
                    title: 'Add as a new medicine',
                    onPress: () =>
                      router.push({
                        pathname: '/pharmacy/medicine-new',
                        // a typed or scanned code goes onto the new medicine as its barcode
                        params: /^[A-Za-z0-9._-]{6,}$/.test(search.trim())
                          ? { barcode: search.trim() }
                          : {},
                      } as never),
                  }
                : undefined
            }
          />
        }
        renderItem={({ item }) => (
          <ListRow
            leading={
              medical ? (
                <MedicineTile
                  name={item.name}
                  dosageForm={item.dosageForm}
                  baseUnitCode={item.baseUnitCode}
                />
              ) : (
                <IconTile art={productArt(item.name, item.categoryName)} tint="mango" size={48} />
              )
            }
            // one line each, so a long name or salt does not make its row taller than the rest
            lines={1}
            title={item.name}
            subtitle={medical ? (item.genericName ?? item.sku) : item.sku}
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
                    {item.pack && medical
                      ? stockText(item.quantityOnHand, item.baseUnitCode, [item.pack])
                      : `${trimZeros(item.quantityOnHand)} ${item.baseUnitCode}`}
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

function ExpiringList({ medical }: { medical: boolean }) {
  const open = useOpenDetail(medical ? '/pharmacy/medicine/[id]' : '/product/[id]');
  const endSpace = useBottomBarSpace();
  const days = medical ? 90 : 30;
  const { data, loading, error, refreshing, reload } = useLoad(
    () => getData<ExpiringRow[]>(`/inventory/expiring?withinDays=${days}`),
    [days],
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
            title={
              medical
                ? 'Nothing expires in the next 3 months'
                : 'Nothing expires in the next 30 days'
            }
            note="Everything on your shelves is fresh."
          />
        }
        contentContainerStyle={{ paddingBottom: endSpace }}
        renderItem={({ item }) => (
          <ListRow
            leading={
              medical ? (
                <MedicineTile name={item.product.name} baseUnitCode={item.product.baseUnitCode} />
              ) : (
                <IconTile art={productArt(item.product.name)} tint="tomato" size={48} />
              )
            }
            lines={1}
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

const styles = StyleSheet.create({
  orderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    marginBottom: 12,
  },
  orderText: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.primary },
});
