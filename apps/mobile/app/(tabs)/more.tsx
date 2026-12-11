import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useBottomBarSpace } from '@/pharmacy/Shell';
import { useAuth } from '@/auth/AuthProvider';
import {
  Button,
  Card,
  Choice,
  Screen,
  SectionTitle,
  TabHeader,
  MAX_FONT_SCALE,
  useLayout,
} from '@/components/ui';
import { getData } from '@/api/client';
import { useLoad } from '@/hooks/useLoad';
import { useStaffPref } from '@/prefs/staff-pref';
import { useSync } from '@/sync/SyncProvider';
import { icons, illustrations, type Art } from '@/theme/art';
import { colors, radius, shadow, tints, type Tint } from '@/theme/colors';

interface Item {
  title: string;
  /** A picture tile; use `icon` where there is no picture yet. */
  art?: Art;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  href: Parameters<typeof router.push>[0];
  badge?: number;
  show: boolean;
}

/** Everything that is not a main tab, as picture tiles grouped by job. Hidden when the role can't use it. */
/** A medical shop gets the same screen, with a Pharmacy group of its own on top. */
export default function MoreRoute() {
  return <MoreScreen />;
}

function MoreScreen() {
  const { profile, branch, switchBranch, signOut, can, isMedical, isAgri, isFood } = useAuth();
  const endSpace = useBottomBarSpace();
  const { stats } = useSync();
  const [busy, setBusy] = useState(false);
  const layout = useLayout();
  // An owner who runs the shop alone can hide the staff options (kept on this phone, per shop).
  const isOwner = profile?.role.name === 'Owner';
  const staffPref = useStaffPref(profile?.organization.id);
  const wantsStaff = !isOwner || staffPref.pref === 'yes';
  const tileW = layout.tileWidth(layout.columns(100, 3, 6));
  const unread = useLoad(
    () =>
      getData<{ unreadCount: number }>('/notifications/unread-count')
        .then((r) => r.unreadCount)
        .catch(() => 0),
    [branch?.id],
  );

  const anyReport =
    can('report.sales') ||
    can('report.financial') ||
    can('report.profit') ||
    can('report.purchases') ||
    can('report.inventory');

  const pharmacy: { title: string; tint: Tint; items: Item[] }[] = isMedical
    ? [
        {
          title: 'Pharmacy',
          tint: 'blue',
          items: [
            {
              title: 'Insights',
              icon: 'bar-chart-outline',
              href: '/pharmacy/insights',
              show: can('pharmacy.register.read'),
            },
            {
              title: 'Add a medicine',
              icon: 'add-circle-outline',
              href: '/pharmacy/medicine-new',
              show: can('pharmacy.manage'),
            },
            {
              title: 'Add from medicine list',
              icon: 'list-outline',
              href: '/pharmacy/catalogue-add',
              show: can('pharmacy.manage'),
            },
            {
              title: 'Import medicines',
              icon: 'cloud-upload-outline',
              href: '/pharmacy/import',
              show: can('pharmacy.manage'),
            },
            {
              title: 'Order list',
              icon: 'cart-outline',
              href: '/pharmacy/reorder',
              show: can('stock.read'),
            },
            {
              title: 'Licences',
              icon: 'shield-checkmark-outline',
              href: '/pharmacy/licences',
              show: can('product.read'),
            },
            { title: 'Calculator', icon: 'calculator-outline', href: '/calculator', show: true },
            {
              title: 'Customers',
              icon: 'people-outline',
              href: '/(tabs)/khata',
              show: can('customer.read'),
            },
          ],
        },
      ]
    : [];

  const food: { title: string; tint: Tint; items: Item[] }[] = isFood
    ? [
        {
          title: 'Food counter',
          tint: 'green',
          items: [
            {
              title: 'Orders',
              icon: 'receipt-outline',
              href: '/food/orders' as Item['href'],
              show: can('order.read'),
            },
            {
              title: 'Kitchen',
              icon: 'flame-outline',
              href: '/food/kitchen' as Item['href'],
              show: can('kot.read'),
            },
            {
              title: 'Tables and QR codes',
              icon: 'qr-code-outline',
              href: '/food/tables' as Item['href'],
              show: can('table.manage'),
            },
            {
              title: 'Menu and sold out',
              icon: 'restaurant-outline',
              href: '/food/menu' as Item['href'],
              show: can('product.read'),
            },
            {
              title: 'Add menu item',
              icon: 'add-circle-outline',
              href: '/food/item-new' as Item['href'],
              show: can('product.manage'),
            },
          ],
        },
      ]
    : [];

  const agri: { title: string; tint: Tint; items: Item[] }[] = isAgri
    ? [
        {
          title: 'Agri shop',
          tint: 'green',
          items: [
            {
              title: 'Insights',
              icon: 'bar-chart-outline',
              href: '/agri/insights' as Item['href'],
              show: can('agri.register.read'),
            },
            {
              title: 'Add a product',
              icon: 'add-circle-outline',
              href: '/agri/product-new' as Item['href'],
              show: can('agri.manage'),
            },
            {
              title: 'Import products',
              icon: 'cloud-upload-outline',
              href: '/agri/import' as Item['href'],
              show: can('agri.manage'),
            },
            {
              title: 'Receive stock',
              icon: 'download-outline',
              href: '/pharmacy/receive' as Item['href'],
              show: can('purchase.create'),
            },
            {
              title: 'Order list',
              icon: 'cart-outline',
              href: '/pharmacy/reorder' as Item['href'],
              show: can('stock.read'),
            },
            {
              title: 'Crop kits',
              icon: 'leaf-outline',
              href: '/agri/kits' as Item['href'],
              show: can('product.read'),
            },
            {
              title: 'Village dues',
              icon: 'location-outline',
              href: '/agri/dues' as Item['href'],
              show: can('customer.read'),
            },
            {
              title: 'Registers',
              icon: 'journal-outline',
              href: '/agri/registers' as Item['href'],
              show: can('agri.register.read'),
            },
            {
              title: 'Stock board',
              icon: 'easel-outline',
              href: '/agri/board' as Item['href'],
              show: can('agri.register.read'),
            },
            {
              title: 'PoS stock check',
              icon: 'swap-horizontal-outline',
              href: '/agri/pos-check' as Item['href'],
              show: can('agri.register.read'),
            },
            {
              title: 'Expiry',
              icon: 'hourglass-outline',
              href: '/agri/expiry' as Item['href'],
              show: can('agri.register.read'),
            },
            {
              title: 'Licences',
              icon: 'shield-checkmark-outline',
              href: '/agri/licences' as Item['href'],
              show: can('product.read'),
            },
            {
              title: 'Agri settings',
              icon: 'settings-outline',
              href: '/agri/settings' as Item['href'],
              show: can('product.read'),
            },
          ],
        },
      ]
    : [];

  const groups: { title: string; tint: Tint; items: Item[] }[] = [
    ...pharmacy,
    ...agri,
    ...food,
    {
      title: 'Buying',
      tint: 'mango',
      items: [
        {
          title: 'Suppliers',
          art: icons.addSupplier,
          href: '/suppliers',
          show: can('supplier.read'),
        },
        {
          title: 'Purchases',
          art: icons.repPurchases,
          href: '/purchases',
          show: can('purchase.read'),
        },
        { title: 'Held bills', art: icons.hold, href: '/held-bills', show: can('sale.create') },
      ],
    },
    {
      title: 'Khata & collections',
      tint: 'tomato',
      items: [
        {
          title: 'Collections',
          art: icons.payReceived,
          href: '/collections',
          show: can('collection.read') && !isMedical,
        },
        {
          title: 'Agents',
          art: icons.roleAgent,
          href: '/collection-agents',
          show: can('collection.read') && !isMedical,
        },
        { title: 'Reports', art: icons.repSales, href: '/reports', show: anyReport },
      ],
    },
    {
      title: 'Money',
      tint: 'green',
      items: [
        { title: 'Expenses', art: icons.expenses, href: '/expenses', show: can('expense.read') },
        { title: 'Cashbook', art: icons.cashbook, href: '/cashbook', show: can('cashbook.read') },
        {
          title: 'Day closing',
          art: icons.repDayBook,
          href: '/daily-closing',
          show: can('cashbook.read') || can('closing.manage'),
        },
      ],
    },
    {
      title: 'Records',
      tint: 'blue',
      items: [
        {
          title: 'Invoice register',
          art: icons.gstInvoice,
          href: '/invoices',
          show: can('sale.read'),
        },
        {
          title: 'Returns',
          art: icons.returns,
          href: '/returns',
          show: can('sale.read') || can('purchase.read'),
        },
        {
          title: 'Supplier payments',
          art: icons.payReceived,
          href: '/supplier-payments',
          show: can('supplier.read'),
        },
        {
          title: 'Stock history',
          art: icons.stockAdjust,
          href: '/stock-history',
          show: can('stock.read'),
        },
        {
          title: 'Check my books',
          art: icons.repDayBook,
          href: '/books-check',
          show: can('system.reconcile'),
        },
        {
          title: 'Expense categories',
          art: icons.expenses,
          href: '/expense-categories',
          show: can('expense.read'),
        },
      ],
    },
    {
      title: 'My account',
      tint: 'lavender',
      items: [
        {
          title: 'My account',
          art: icons.roleOwner ?? icons.roleManager,
          href: '/account',
          show: true,
        },
        {
          title: 'My plan',
          art: icons.notification,
          href: '/plan',
          show: can('organization.manage'),
        },
        { title: 'Help & support', art: icons.reminder, href: '/help', show: true },
      ],
    },
    {
      title: 'Team',
      tint: 'mango',
      items: [
        {
          title: 'Staff',
          art: icons.roleManager,
          href: '/staff',
          show: can('employee.read') && wantsStaff,
        },
        {
          title: 'Roles',
          art: icons.roleCashier,
          href: '/roles',
          show: can('role.read') && wantsStaff,
        },
        {
          // a lost phone matters even to an owner who works alone, so this ignores the "hide staff" choice
          title: 'Phones',
          icon: 'phone-portrait-outline',
          href: '/devices',
          show: can('employee.read'),
        },
      ],
    },
    {
      title: 'Shop',
      tint: 'blue',
      items: [
        {
          title: 'Shop & bill details',
          art: icons.gstInvoice,
          href: '/gst-settings',
          show: can('organization.read'),
        },
        {
          title: 'Categories',
          art: icons.categories,
          href: '/categories',
          show: can('category.manage'),
        },
        {
          title: 'Fix buying prices',
          art: icons.stockAdjust,
          href: '/fix-costs',
          show: can('stock.adjust') && can('report.inventory'),
        },
        {
          title: 'Alerts',
          art: icons.notification,
          href: '/notifications',
          badge: unread.data ?? 0,
          show: true,
        },
        {
          title: 'Sync',
          art: illustrations.sync,
          href: '/sync',
          badge: stats.failedOutbox + stats.pendingOutbox,
          show: true,
        },
      ],
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <TabHeader title="More" />
      <Screen>
        <View style={styles.profile}>
          <Image source={icons.roleOwner} style={styles.profileArt} contentFit="contain" />
          <View style={{ flex: 1 }}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.name} numberOfLines={1}>
              {profile?.user.fullName}
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.meta} numberOfLines={2}>
              {profile?.role.name} · {profile?.organization.name}
              {branch ? ` · ${branch.name}` : ''}
            </Text>
            {profile?.user.phone ? (
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.meta}>
                {profile.user.phone}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            disabled={busy}
            onPress={() => {
              setBusy(true);
              void signOut();
            }}
            style={({ pressed }) => [styles.signOut, (pressed || busy) && { opacity: 0.7 }]}
          >
            <Ionicons name="log-out-outline" size={22} color={colors.onPrimary} />
          </Pressable>
        </View>

        {(profile?.branches.length ?? 0) > 1 ? (
          <Choice
            label="Working in branch"
            options={profile!.branches.map((b) => ({ key: b.id, label: b.name }))}
            value={branch?.id ?? ''}
            onChange={switchBranch}
          />
        ) : null}

        {isOwner && staffPref.pref === 'unset' ? (
          <Card>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.askTitle}>
              Do you work with staff?
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.askNote}>
              If you do, you can invite them and choose what each person may do. If you run the shop
              alone, we will keep those options out of your way. You can change this later.
            </Text>
            <Button title="Yes, I have staff" onPress={() => staffPref.set('yes')} />
            <Button
              title="No, I work alone"
              variant="secondary"
              onPress={() => staffPref.set('no')}
            />
          </Card>
        ) : null}

        {groups.map((g) => {
          const items = g.items.filter((i) => i.show);
          if (!items.length) return null;
          return (
            <View key={g.title}>
              <SectionTitle>{g.title}</SectionTitle>
              <View style={styles.grid}>
                {items.map((i) => (
                  <Pressable
                    key={i.title}
                    accessibilityRole="button"
                    accessibilityLabel={i.badge ? `${i.title}, ${i.badge} new` : i.title}
                    onPress={() => router.push(i.href)}
                    style={({ pressed }) => [
                      styles.tile,
                      { width: tileW },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <View style={[styles.tileArt, { backgroundColor: tints[g.tint].bg }]}>
                      {i.art ? (
                        <Image
                          source={i.art}
                          style={{ width: 40, height: 40 }}
                          contentFit="contain"
                        />
                      ) : i.icon ? (
                        <Ionicons name={i.icon} size={32} color={colors.text} />
                      ) : null}
                    </View>
                    <Text
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                      style={styles.tileText}
                      numberOfLines={2}
                    >
                      {i.title}
                    </Text>
                    {i.badge ? (
                      <View style={styles.badge}>
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.badgeText}>
                          {i.badge > 99 ? '99+' : i.badge}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
        {isOwner && staffPref.pref === 'no' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => staffPref.set('yes')}
            style={styles.staffLink}
          >
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.staffLinkText}>
              I have staff now: show staff options
            </Text>
          </Pressable>
        ) : null}
        {/* room for the medical floating bar (the page already leaves 40) */}
        {isMedical ? <View style={{ height: Math.max(endSpace - 40, 0) }} /> : null}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.primary,
    borderRadius: radius.xl,
    padding: 16,
    marginBottom: 4,
  },
  profileArt: { width: 56, height: 56 },
  name: { fontSize: 18, fontWeight: '800', color: colors.onPrimary },
  meta: { fontSize: 13, color: colors.onPrimaryMuted, marginTop: 2 },
  signOut: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#17633D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 12,
    gap: 8,
    minHeight: 112,
    ...shadow.card,
    shadowOpacity: 0.04,
  },
  tileArt: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: { fontSize: 13, fontWeight: '700', color: colors.text },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: '#E4572E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  askTitle: { fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: 4 },
  askNote: { fontSize: 14, color: colors.textMuted, marginBottom: 12, lineHeight: 20 },
  staffLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  staffLinkText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
