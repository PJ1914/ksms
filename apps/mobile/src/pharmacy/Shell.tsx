import { Ionicons } from '@expo/vector-icons';
import { router, usePathname, type Href } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/AuthProvider';
import { NavigationWidth } from '@/components/ui';
import { useShortcut } from '@/hooks/useShortcut';
import { pc } from './theme';
import { useWide } from './kit';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface NavItem {
  label: string;
  icon: IconName;
  active: IconName;
  href: Href;
  match: RegExp;
  perm?: string;
}

/** Every place a pharmacist goes, in the order they are used during a day. */
export const NAV: NavItem[] = [
  { label: 'Home', icon: 'home-outline', active: 'home', href: '/(tabs)', match: /^\/$|^\/index$/ },
  {
    label: 'Sales',
    icon: 'receipt-outline',
    active: 'receipt',
    href: '/(tabs)/billing',
    match: /^\/(billing|pharmacy\/receipt|sale)/,
    perm: 'sale.read',
  },
  {
    label: 'Insights',
    icon: 'bar-chart-outline',
    active: 'bar-chart',
    href: '/pharmacy/insights' as Href,
    match: /^\/pharmacy\/insights/,
    perm: 'pharmacy.register.read',
  },
  {
    label: 'Medicines',
    icon: 'medkit-outline',
    active: 'medkit',
    href: '/(tabs)/stock',
    match: /^\/(stock|pharmacy\/medicine)/,
    perm: 'stock.read',
  },
  {
    label: 'Receive',
    icon: 'download-outline',
    active: 'download',
    href: '/pharmacy/receive' as Href,
    match: /^\/pharmacy\/receive/,
    perm: 'purchase.create',
  },
  {
    label: 'Registers',
    icon: 'journal-outline',
    active: 'journal',
    href: '/pharmacy/registers' as Href,
    match: /^\/pharmacy\/registers/,
    perm: 'pharmacy.register.read',
  },
  {
    label: 'Expiry',
    icon: 'hourglass-outline',
    active: 'hourglass',
    href: '/pharmacy/expiry' as Href,
    match: /^\/pharmacy\/expiry/,
    perm: 'pharmacy.register.read',
  },
  {
    label: 'Reports',
    icon: 'stats-chart-outline',
    active: 'stats-chart',
    href: '/pharmacy/reports' as Href,
    match: /^\/pharmacy\/reports/,
    perm: 'pharmacy.register.read',
  },
  {
    label: 'Calculator',
    icon: 'calculator-outline',
    active: 'calculator',
    href: '/calculator' as Href,
    match: /^\/calculator/,
  },
  {
    label: 'More',
    icon: 'grid-outline',
    active: 'grid',
    href: '/(tabs)/more',
    match:
      /^\/(more|suppliers|supplier|purchases|purchase|khata|customer|cashbook|expenses|staff|roles|reports|pharmacy\/licences|gst-settings)/,
  },
];

const BILL = '/sale/new' as Href;

/** Wide screens: a slim dark rail with a big New bill button. Replaces the old sidebar for medical shops. */
export function PharmacyShell({ children }: { children: React.ReactNode }) {
  const { status, can, signOut, profile } = useAuth();
  const w = useWide();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const wide = w.width >= 768 && status === 'signedIn';
  useShortcut('Ctrl+n', wide && can('sale.create') ? () => router.navigate(BILL) : undefined);
  if (!wide) return <>{children}</>;
  const RAIL = 96;
  return (
    <NavigationWidth.Provider value={RAIL}>
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: pc.bg }}>
        <View style={[s.rail, { width: RAIL, paddingTop: Math.max(insets.top, 14) + 6 }]}>
          <View style={s.logo}>
            <Ionicons name="medkit" size={22} color={pc.teal} />
          </View>
          {can('sale.create') ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New bill"
              onPress={() => router.navigate(BILL)}
              style={({ pressed }) => [s.billBtn, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name="add" size={26} color={pc.onTeal} />
              <Text style={s.billText}>New bill</Text>
            </Pressable>
          ) : null}
          <ScrollView
            style={{ flex: 1, width: '100%' }}
            contentContainerStyle={{ gap: 4, paddingVertical: 10, alignItems: 'center' }}
          >
            {NAV.filter((n) => !n.perm || can(n.perm)).map((n) => {
              const on = n.match.test(path === '' ? '/' : path);
              return (
                <Pressable
                  key={n.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => router.navigate(n.href)}
                  style={[s.railItem, on && s.railItemOn]}
                >
                  <Ionicons
                    name={on ? n.active : n.icon}
                    size={22}
                    color={on ? pc.tealDark : pc.inkSoft}
                  />
                  <Text style={[s.railLabel, on && { color: pc.tealDark }]}>{n.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            onPress={() => void signOut()}
            style={[s.railItem, { marginBottom: Math.max(insets.bottom, 12) }]}
          >
            <View style={s.avatar}>
              <Text style={s.avatarText}>
                {(profile?.user.fullName ?? '?').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <Text style={s.railLabel}>Sign out</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      </View>
    </NavigationWidth.Provider>
  );
}

/** Phones: a floating pill bar with a raised New bill button in the middle. */
interface BarProps {
  state: { index: number; routes: { name: string }[] };
}

const TAB_HREF: Record<string, Href> = {
  index: '/(tabs)',
  stock: '/(tabs)/stock',
  billing: '/(tabs)/billing',
  more: '/(tabs)/more',
};

/**
 * Empty space a tab's list needs at its end. The medical bar floats over the page (with the New bill button
 * sticking up out of it), so without this the last rows sit under the bar and can't be reached. The kirana tab
 * bar takes its own space, so a little breathing room is enough there.
 */
export function useBottomBarSpace(): number {
  const { isMedical } = useAuth();
  const insets = useSafeAreaInsets();
  const w = useWide();
  // the bar is only drawn below 768 px (see PharmacyBottomBar)
  return isMedical && w.width < 768 ? 112 + Math.max(insets.bottom, 10) : 24;
}

export function PharmacyBottomBar({ state }: BarProps) {
  const insets = useSafeAreaInsets();
  const { can } = useAuth();
  const w = useWide();
  const current = state.routes[state.index]?.name;
  // a computer has the side rail with every place in it; the floating bar would only cover the page
  if (w.width >= 768) return null;
  const tab = (name: string, label: string, icon: IconName, active: IconName) => {
    const on = current === name;
    return (
      <Pressable
        key={name}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: on }}
        onPress={() => router.navigate(TAB_HREF[name] ?? '/(tabs)')}
        style={s.tab}
      >
        <View style={[s.tabIcon, on && { backgroundColor: pc.tealSoft }]}>
          <Ionicons name={on ? active : icon} size={22} color={on ? pc.tealDark : pc.muted} />
        </View>
        <Text style={[s.tabLabel, on && { color: pc.tealDark }]}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View
      pointerEvents="box-none"
      style={[s.barWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}
    >
      <View style={s.bar}>
        {tab('index', 'Home', 'home-outline', 'home')}
        {tab('stock', 'Medicines', 'medkit-outline', 'medkit')}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New bill"
          onPress={() =>
            can('sale.create') ? router.push(BILL) : router.navigate(TAB_HREF.billing!)
          }
          style={s.fabWrap}
        >
          <View style={s.fab}>
            <Ionicons name="add" size={32} color={pc.onTeal} />
          </View>
          <Text style={[s.tabLabel, { color: pc.teal, fontWeight: '800' }]}>New bill</Text>
        </Pressable>
        {tab('billing', 'Sales', 'receipt-outline', 'receipt')}
        {tab('more', 'More', 'grid-outline', 'grid')}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  rail: {
    backgroundColor: pc.tealSoft,
    borderRightWidth: 1,
    borderRightColor: pc.line,
    alignItems: 'center',
    paddingBottom: 6,
  },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: pc.mint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  billBtn: {
    width: 72,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: pc.mint,
    alignItems: 'center',
    marginBottom: 6,
  },
  billText: { fontSize: 11, fontWeight: '800', color: pc.onTeal, marginTop: 1 },
  railItem: { width: 76, paddingVertical: 9, borderRadius: 16, alignItems: 'center', gap: 3 },
  railItemOn: { backgroundColor: pc.card },
  railLabel: { fontSize: 11, fontWeight: '700', color: pc.inkSoft },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '800' },
  barWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: pc.card,
    borderRadius: 30,
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: pc.line,
    ...Platform.select({
      web: { boxShadow: '0 12px 30px rgba(15,42,74,0.16)' } as object,
      default: {
        shadowColor: '#0F2A4A',
        shadowOpacity: 0.18,
        shadowRadius: 20,
        shadowOffset: { width: 0, height: 10 },
        elevation: 12,
      },
    }),
  },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  tabIcon: {
    width: 46,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: { fontSize: 10.5, fontWeight: '700', color: pc.muted },
  fabWrap: { flex: 1, alignItems: 'center', marginTop: -34, gap: 2 },
  fab: {
    width: 62,
    height: 62,
    borderRadius: 22,
    backgroundColor: pc.teal,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: pc.card,
  },
});
