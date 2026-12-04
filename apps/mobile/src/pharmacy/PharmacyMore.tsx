import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { Chip, PButton, PCard, PScreen, SectionHead } from './kit';
import { pc } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
interface Row {
  title: string;
  note: string;
  icon: IconName;
  href: string;
  tone: readonly [string, string];
  show: boolean;
}

const T = {
  teal: [pc.tealSoft, pc.teal],
  blue: [pc.blueSoft, pc.blue],
  amber: [pc.amberSoft, pc.amber],
  violet: [pc.violetSoft, pc.violet],
  coral: [pc.coralSoft, pc.coral],
} as const;

/** Everything else, as grouped rows with a clear icon, a one-line note and a chevron. */
export function PharmacyMore() {
  const { profile, branch, switchBranch, signOut, can } = useAuth();
  const anyReport =
    can('report.sales') ||
    can('report.financial') ||
    can('report.profit') ||
    can('report.inventory');
  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Pharmacy',
      rows: [
        {
          title: 'Insights',
          note: 'Charts: sales, top medicines, expiry',
          icon: 'bar-chart',
          href: '/pharmacy/insights',
          tone: T.teal,
          show: can('pharmacy.register.read'),
        },
        {
          title: 'Add a medicine',
          note: 'Brand, salt, strip size, schedule',
          icon: 'add-circle',
          href: '/pharmacy/medicine-new',
          tone: T.teal,
          show: can('pharmacy.manage'),
        },
        {
          title: 'Import medicines',
          note: 'Paste a list from Excel or Sheets',
          icon: 'cloud-upload',
          href: '/pharmacy/import',
          tone: T.blue,
          show: can('pharmacy.manage'),
        },
        {
          title: 'Order list',
          note: 'Medicines running low, to send your supplier',
          icon: 'cart',
          href: '/pharmacy/reorder',
          tone: T.amber,
          show: can('stock.read'),
        },
        {
          title: 'Licences & pharmacists',
          note: 'Printed on every bill',
          icon: 'shield-checkmark',
          href: '/pharmacy/licences',
          tone: T.blue,
          show: can('product.read'),
        },
        {
          title: 'Calculator',
          note: 'GST, discount, change to give back',
          icon: 'calculator',
          href: '/calculator',
          tone: T.violet,
          show: true,
        },
        {
          title: 'Customers & khata',
          note: 'Credit and dues',
          icon: 'people',
          href: '/(tabs)/khata',
          tone: T.violet,
          show: can('customer.read'),
        },
      ],
    },
    {
      title: 'Buying',
      rows: [
        {
          title: 'Suppliers',
          note: 'Wholesalers and their licences',
          icon: 'business',
          href: '/suppliers',
          tone: T.amber,
          show: can('supplier.read'),
        },
        {
          title: 'Purchases',
          note: 'Stock bills and returns',
          icon: 'cart',
          href: '/purchases',
          tone: T.amber,
          show: can('purchase.read'),
        },
        {
          title: 'Held bills',
          note: 'Bills put on hold',
          icon: 'pause-circle',
          href: '/held-bills',
          tone: T.teal,
          show: can('sale.create'),
        },
      ],
    },
    {
      title: 'Money & reports',
      rows: [
        {
          title: 'Business reports',
          note: 'Sales, profit, dues',
          icon: 'bar-chart',
          href: '/reports',
          tone: T.blue,
          show: anyReport,
        },
        {
          title: 'Cashbook',
          note: 'Every rupee in and out',
          icon: 'wallet',
          href: '/cashbook',
          tone: T.teal,
          show: can('cashbook.read'),
        },
        {
          title: 'Expenses',
          note: 'Rent, salary, power',
          icon: 'receipt',
          href: '/expenses',
          tone: T.coral,
          show: can('expense.read'),
        },
        {
          title: 'Day closing',
          note: 'Count the cash',
          icon: 'lock-closed',
          href: '/daily-closing',
          tone: T.violet,
          show: can('cashbook.read') || can('closing.manage'),
        },
      ],
    },
    {
      title: 'Records',
      rows: [
        {
          title: 'Invoice register',
          note: 'Find any bill by number',
          icon: 'documents',
          href: '/invoices',
          tone: T.blue,
          show: can('sale.read'),
        },
        {
          title: 'Returns',
          note: 'Customer and supplier returns',
          icon: 'return-down-back',
          href: '/returns',
          tone: T.coral,
          show: can('sale.read') || can('purchase.read'),
        },
        {
          title: 'Supplier payments',
          note: 'Money paid to wholesalers',
          icon: 'cash',
          href: '/supplier-payments',
          tone: T.amber,
          show: can('supplier.read'),
        },
        {
          title: 'Stock history',
          note: 'Every movement and stock value',
          icon: 'swap-vertical',
          href: '/stock-history',
          tone: T.teal,
          show: can('stock.read'),
        },
        {
          title: 'Check my books',
          note: 'Do bills, stock and money agree?',
          icon: 'shield-checkmark',
          href: '/books-check',
          tone: T.violet,
          show: can('system.reconcile'),
        },
        {
          title: 'Expense categories',
          note: 'Rename or switch off',
          icon: 'pricetags',
          href: '/expense-categories',
          tone: T.amber,
          show: can('expense.read'),
        },
      ],
    },
    {
      title: 'Account',
      rows: [
        {
          title: 'My account',
          note: 'Password, refresh my access',
          icon: 'person-circle',
          href: '/account',
          tone: T.teal,
          show: true,
        },
        {
          title: 'My plan',
          note: 'When it ends, what it allows',
          icon: 'ribbon',
          href: '/plan',
          tone: T.blue,
          show: can('organization.manage'),
        },
        {
          title: 'Help & support',
          note: 'Call, WhatsApp or raise a ticket',
          icon: 'help-buoy',
          href: '/help',
          tone: T.violet,
          show: true,
        },
      ],
    },
    {
      title: 'Shop',
      rows: [
        {
          title: 'Staff',
          note: 'People who work here',
          icon: 'person-add',
          href: '/staff',
          tone: T.violet,
          show: can('employee.read'),
        },
        {
          title: 'Roles',
          note: 'What each person may do',
          icon: 'key',
          href: '/roles',
          tone: T.violet,
          show: can('role.read'),
        },
        {
          title: 'Shop & bill settings',
          note: 'GST, address, bill style',
          icon: 'settings',
          href: '/gst-settings',
          tone: T.blue,
          show: can('organization.read'),
        },
        {
          title: 'Categories',
          note: 'Group medicines: antibiotics, syrups...',
          icon: 'albums',
          href: '/categories',
          tone: T.violet,
          show: can('category.manage'),
        },
        {
          title: 'Fix buying prices',
          note: 'Medicines with stock but no cost',
          icon: 'pricetags',
          href: '/fix-costs',
          tone: T.coral,
          show: can('stock.adjust') && can('report.inventory'),
        },
        {
          title: 'Notifications',
          note: 'Alerts and reminders',
          icon: 'notifications',
          href: '/notifications',
          tone: T.amber,
          show: true,
        },
        {
          title: 'Sync & offline',
          note: 'What is saved on this device',
          icon: 'sync',
          href: '/sync',
          tone: T.teal,
          show: true,
        },
      ],
    },
  ];
  return (
    <PScreen title="More" subtitle={profile?.organization.name} back={false} max={760}>
      <PCard>
        <View style={s.me}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>
              {(profile?.user.fullName ?? '?').slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{profile?.user.fullName}</Text>
            <Text style={s.sub}>
              {profile?.role.name} · {branch?.name}
            </Text>
          </View>
        </View>
        {(profile?.branches.length ?? 0) > 1 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
            {profile!.branches.map((b) => (
              <Chip
                key={b.id}
                label={b.name}
                selected={b.id === branch?.id}
                onPress={() => switchBranch(b.id)}
              />
            ))}
          </View>
        ) : null}
      </PCard>
      {groups.map((g) => {
        const rows = g.rows.filter((r) => r.show);
        if (rows.length === 0) return null;
        return (
          <View key={g.title}>
            <SectionHead title={g.title} />
            <PCard style={{ padding: 4 }}>
              {rows.map((r, i) => (
                <View key={r.title}>
                  <Pressable2 onPress={() => router.push(r.href as Href)}>
                    <View style={[s.icon, { backgroundColor: r.tone[0] }]}>
                      <Ionicons name={r.icon} size={20} color={r.tone[1]} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowTitle}>{r.title}</Text>
                      <Text style={s.sub}>{r.note}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={pc.muted} />
                  </Pressable2>
                  {i < rows.length - 1 ? <View style={s.sep} /> : null}
                </View>
              ))}
            </PCard>
          </View>
        );
      })}
      <View style={{ height: 8 }} />
      <PButton
        title="Sign out"
        icon="log-out-outline"
        variant="ghost"
        onPress={() => void signOut()}
      />
      <View style={{ height: 90 }} />
    </PScreen>
  );
}

import { Pressable } from 'react-native';
function Pressable2({ children, onPress }: { children: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: pc.bg }]}
    >
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: pc.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  name: { fontSize: 18, fontWeight: '800', color: pc.ink },
  sub: { fontSize: 12.5, color: pc.muted, marginTop: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15.5, fontWeight: '800', color: pc.ink },
  sep: { height: 1, backgroundColor: pc.line, marginLeft: 64 },
});
