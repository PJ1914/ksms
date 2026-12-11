import { Redirect, router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getData, getPage } from '@/api/client';
import type { Dashboard, ExpiringRow, HomeInsights } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { useCart } from '@/cart/CartProvider';
import { Avatar, Screen, useLayout, MAX_FONT_SCALE } from '@/components/ui';
import {
  AttentionList,
  BillButtons,
  MoodHero,
  OwedCards,
  RecentBills,
  ShortcutRow,
  WeekStrip,
} from '@/components/HomeParts';
import { useSync } from '@/sync/SyncProvider';
import { PharmacyHome } from '@/pharmacy/PharmacyHome';
import { AgriHome } from '@/agri/AgriHome';
import { OpenSwitch } from '@/food/OpenSwitch';
import { RawStockWarning } from '@/food/RawStockWarning';
import { PlanBanner } from '@/components/PlanBanner';
import { DesktopHome } from '@/components/DesktopHome';
import { formatINR } from '@/utils/currency';
import { useLoad } from '@/hooks/useLoad';
import { colors, shadow } from '@/theme/colors';
import { attentionRows } from '@/utils/home';
import { todayInIndia } from '@/utils/today';

interface Counts {
  billsToday: number | null;
  lowStock: number | null;
  expiring: number | null;
  customersOwing: number | null;
  suppliersOwed: number | null;
}

/** Home: today at a glance. Counts for everyone; money figures only for roles that may see them. */
/** A medical shop gets the pharmacy Home; every other shop keeps this one. */
export default function HomeScreen() {
  const { isMedical, isAgri, isFood, can } = useAuth();
  // The Kitchen role sees the kitchen screen and nothing else; the Counter role starts on Orders.
  if (isFood && can('kot.read') && !can('sale.read'))
    return <Redirect href={'/food/kitchen' as Href} />;
  if (isFood && can('order.read') && !can('report.financial')) {
    return <Redirect href={'/food/orders' as Href} />;
  }
  if (isAgri) return <AgriHome />;
  return isMedical ? <PharmacyHome /> : <KiranaHome />;
}

function KiranaHome() {
  const { profile, branch, can } = useAuth();
  const { syncState, stats } = useSync();
  // a red dot on the bell when the sync status (inside Notifications) needs a look
  const syncNeedsLook =
    syncState === 'offline' || stats.failedOutbox > 0 || stats.pendingOutbox > 0;
  const { cart } = useCart();
  const today = todayInIndia();
  const layout = useLayout();

  const { data, refreshing, reload } = useLoad<Counts>(
    async () => {
      const total = async (path: string) => (await getPage(path)).meta.total;
      const [billsToday, lowStock, expiring, customersOwing, suppliersOwed] = await Promise.all([
        can('sale.read')
          ? total(`/sales?from=${today}&to=${today}&status=COMPLETED&pageSize=1`).catch(() => null)
          : null,
        can('stock.read')
          ? total('/inventory/balances?lowStock=true&pageSize=1').catch(() => null)
          : null,
        can('stock.read')
          ? getData<ExpiringRow[]>('/inventory/expiring?withinDays=30')
              .then((r) => r.length)
              .catch(() => null)
          : null,
        can('customer.read') ? total('/customers?owes=true&pageSize=1').catch(() => null) : null,
        can('supplier.read') ? total('/suppliers?owed=true&pageSize=1').catch(() => null) : null,
      ]);
      return { billsToday, lowStock, expiring, customersOwing, suppliersOwed };
    },
    [today, branch?.id],
    `home-counts:${today}`,
  );

  const money = useLoad<Dashboard | null>(
    () =>
      can('report.financial') ? getData<Dashboard>('/reports/dashboard') : Promise.resolve(null),
    [today, branch?.id],
    `home-dashboard:${today}`,
  );
  const d = money.data;

  // how the day is going, the last 7 days, recent bills and missing buying prices (one call)
  const insights = useLoad<HomeInsights | null>(
    () =>
      can('sale.read')
        ? getData<HomeInsights>('/reports/home-insights').catch(() => null)
        : Promise.resolve(null),
    [today, branch?.id],
    `home-insights:${branch?.id ?? ''}:${today}`,
  );
  const ins = insights.data;
  const attention = attentionRows({
    missingCosts: ins?.missingCosts ?? null,
    lowStock: data?.lowStock ?? null,
    expiring: data?.expiring ?? null,
  });

  const fullName = profile?.user.fullName ?? '';
  const firstName = fullName.split(' ')[0] ?? '';

  if (layout.mode !== 'phone')
    return (
      <DesktopHome
        shop={`${profile?.organization.name ?? ''}${branch ? ` · ${branch.name}` : ''}`}
        d={d}
        counts={data ?? undefined}
        missingCosts={ins?.missingCosts ?? null}
      />
    );

  const openAttention = (key: 'costs' | 'low' | 'expiring') => {
    if (key === 'costs') router.push('/fix-costs');
    else
      router.push({
        pathname: '/(tabs)/stock',
        params: { level: key === 'low' ? 'low' : 'expiring' },
      });
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen
        onRefresh={() => {
          void reload(true);
          void money.reload(true);
          void insights.reload(true);
        }}
        refreshing={refreshing || money.refreshing || insights.refreshing}
      >
        {/* Greeting */}
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Your profile"
            onPress={() => router.push('/(tabs)/more')}
          >
            <Avatar name={fullName || 'You'} size={46} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.shop} numberOfLines={1}>
              {profile?.organization.name}
              {branch ? ` · ${branch.name}` : ''}
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.hello} numberOfLines={1}>
              Namaste, {firstName}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            onPress={() => router.push('/notifications')}
            style={styles.bell}
          >
            <Ionicons name="notifications-outline" size={22} color={colors.text} />
            {syncNeedsLook ? (
              <View
                style={{
                  position: 'absolute',
                  top: 9,
                  right: 10,
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: colors.danger,
                }}
              />
            ) : null}
          </Pressable>
        </View>

        <View style={{ gap: 16 }}>
          <PlanBanner />
          <OpenSwitch />
          <RawStockWarning />
          <MoodHero d={d} billsToday={data?.billsToday} insights={ins} />

          {can('sale.create') ? <BillButtons lines={cart.lines.length} /> : null}
          <ShortcutRow
            items={[
              ...(can('product.manage')
                ? [
                    {
                      label: 'Product',
                      icon: 'cube-outline' as const,
                      onPress: () => router.push('/product-new'),
                    },
                  ]
                : []),
              ...(can('customer.manage')
                ? [
                    {
                      label: 'Customer',
                      icon: 'person-add-outline' as const,
                      onPress: () => router.push('/customer-new'),
                    },
                  ]
                : []),
              {
                label: 'Calculator',
                icon: 'calculator-outline' as const,
                onPress: () => router.push('/calculator'),
              },
            ]}
          />

          {ins?.week ? <WeekStrip week={ins.week} /> : null}

          <AttentionList rows={attention.rows} allGood={attention.allGood} onOpen={openAttention} />

          <OwedCards
            collect={d?.owed.customerDue ?? null}
            pay={d?.owed.supplierPayable ?? null}
            customers={d?.owed.customersOwing ?? data?.customersOwing}
            suppliers={d?.owed.suppliersOwed ?? data?.suppliersOwed}
          />

          <RecentBills bills={ins?.recentBills ?? []} today={today} />

          {d?.stock ? (
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.footNote}>
              Stock on the shelf, at cost: {formatINR(d.stock.stockValue)}
            </Text>
          ) : null}
        </View>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  shop: { fontSize: 14, color: colors.textMuted, fontWeight: '500' },
  hello: { fontSize: 24, fontWeight: '900', color: colors.text, letterSpacing: -0.3 },
  bell: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  footNote: { fontSize: 14, color: colors.textMuted, textAlign: 'center' },
});
