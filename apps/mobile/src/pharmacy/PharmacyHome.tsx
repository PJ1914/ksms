import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getData, getPage } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { SyncBanner } from '@/components/SyncBanner';
import { PlanBanner } from '@/components/PlanBanner';
import { useLoad } from '@/hooks/useLoad';
import { useSync } from '@/sync/SyncProvider';
import { refreshCatalogue } from './offline';
import { formatINR } from '@/utils/currency';
import { todayInIndia } from '@/utils/today';
import { PError, SectionHead, useWide } from './kit';
import { pc } from './theme';
import type { Insights, PharmacyHomeData } from './types';
import { BarChart, Delta } from './charts';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TILES: {
  title: string;
  icon: IconName;
  href: string;
  bg: string;
  fg: string;
  perm?: string;
}[] = [
  {
    title: 'Medicines',
    icon: 'medkit',
    href: '/(tabs)/stock',
    bg: pc.tealSoft,
    fg: pc.teal,
    perm: 'stock.read',
  },
  {
    title: 'Receive stock',
    icon: 'download',
    href: '/pharmacy/receive',
    bg: pc.blueSoft,
    fg: pc.blue,
    perm: 'purchase.create',
  },
  {
    title: 'Registers',
    icon: 'journal',
    href: '/pharmacy/registers',
    bg: pc.amberSoft,
    fg: pc.amber,
    perm: 'pharmacy.register.read',
  },
  {
    title: 'Expiry',
    icon: 'hourglass',
    href: '/pharmacy/expiry',
    bg: pc.coralSoft,
    fg: pc.coral,
    perm: 'pharmacy.register.read',
  },
  {
    title: 'Insights',
    icon: 'bar-chart',
    href: '/pharmacy/insights',
    bg: pc.tealSoft,
    fg: pc.teal,
    perm: 'pharmacy.register.read',
  },
  {
    title: 'Reports',
    icon: 'stats-chart',
    href: '/pharmacy/reports',
    bg: pc.tealSoft,
    fg: pc.teal,
    perm: 'pharmacy.register.read',
  },
];

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/** Pharmacy Home: today at a glance, what needs attention, one big New bill action, and the shortcuts. */
export function PharmacyHome() {
  const { profile, branch, can } = useAuth();
  const w = useWide();
  const insets = useSafeAreaInsets();
  const today = todayInIndia();
  const { db, syncState, stats } = useSync();
  // a red dot on the bell when the sync status (inside Notifications) needs a look
  const syncNeedsLook =
    syncState === 'offline' || stats.failedOutbox > 0 || stats.pendingOutbox > 0;

  const { data, error, refreshing, reload } = useLoad(
    async () => {
      const [home, bills, week] = await Promise.all([
        can('stock.read') ? getData<PharmacyHomeData>('/pharmacy/home') : Promise.resolve(null),
        can('sale.read')
          ? getPage(`/sales?from=${today}&to=${today}&status=COMPLETED&pageSize=1`)
              .then((r) => r.meta.total)
              .catch(() => null)
          : Promise.resolve(null),
        can('pharmacy.register.read')
          ? getData<Insights>('/pharmacy/insights?days=7').catch(() => null)
          : Promise.resolve(null),
      ]);
      // keep a copy of the medicine list on the phone so search works offline (quietly, never blocks Home)
      if (can('product.read')) void refreshCatalogue(db).catch(() => undefined);
      return { home, bills, week };
    },
    [branch?.id],
    `pharmacy-home:${branch?.id}`,
  );
  const h = data?.home ?? null;
  const pad = w.phone ? 16 : 28;
  const go = (href: string) => router.push(href as Href);

  const alerts: {
    key: string;
    icon: IconName;
    tone: 'bad' | 'warn' | 'info';
    title: string;
    note: string;
    href: string;
  }[] = [];
  if (h && !h.hasLicence)
    alerts.push({
      key: 'lic',
      icon: 'shield-checkmark',
      tone: 'warn',
      title: 'Add your drug licence',
      note: 'It prints on every bill. Takes a minute.',
      href: '/pharmacy/licences',
    });
  h?.licenceWarnings.forEach((l) =>
    alerts.push({
      key: l.id,
      icon: 'alert-circle',
      tone: 'bad',
      title: `Licence ${l.number} expired`,
      note: `Valid until ${l.validUntil}. Renew it soon.`,
      href: '/pharmacy/licences',
    }),
  );
  if (h && h.expiredBatches > 0)
    alerts.push({
      key: 'exp0',
      icon: 'trash',
      tone: 'bad',
      title: `${h.expiredBatches} expired batch${h.expiredBatches > 1 ? 'es' : ''}`,
      note: `${formatINR(h.expiredValue)} at cost. Return to supplier.`,
      href: '/pharmacy/expiry?months=0',
    });
  if (h && h.expiringThisMonthBatches > 0)
    alerts.push({
      key: 'exp1',
      icon: 'hourglass',
      tone: 'warn',
      title: `${h.expiringThisMonthBatches} expiring this month`,
      note: `${formatINR(h.expiringThisMonthValue)} at cost. Sell or return soon.`,
      href: '/pharmacy/expiry?months=1',
    });

  const tone = {
    bad: [pc.coralSoft, pc.coral],
    warn: [pc.amberSoft, pc.amber],
    info: [pc.tealSoft, pc.teal],
  } as const;

  return (
    <View style={{ flex: 1, backgroundColor: pc.bg }}>
      <ScrollView
        contentContainerStyle={{ alignItems: 'center', paddingBottom: 130 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void reload(true)}
            tintColor={pc.teal}
          />
        }
      >
        <View style={[s.hero, { paddingTop: Math.max(insets.top, 14) + 10 }]}>
          <View style={s.circleA} />
          <View style={s.circleB} />
          <View style={[s.heroInner, { paddingHorizontal: pad }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              onPress={() => router.push('/notifications')}
              style={s.bell}
            >
              <Ionicons name="notifications-outline" size={22} color="#fff" />
              {syncNeedsLook ? <View style={s.bellDot} /> : null}
            </Pressable>
            <Text style={s.hello}>
              {greeting()}, {profile?.user.fullName.split(' ')[0]}
            </Text>
            <Text style={s.shop}>{profile?.organization.name}</Text>
            <View style={s.branchPill}>
              <Ionicons name="location" size={12} color={pc.ink} />
              <Text style={s.branchText}>{branch?.name}</Text>
            </View>
          </View>
        </View>

        <View style={[s.body, { paddingHorizontal: pad }]}>
          {/* Today strip, floating over the hero */}
          <View style={s.today}>
            <Metric
              label="Bills today"
              value={data?.bills === null || data?.bills === undefined ? '-' : String(data.bills)}
              onPress={() => router.navigate('/(tabs)/billing')}
            />
            <View style={s.vr} />
            <Metric label="Prescriptions" value={h ? String(h.prescriptionsToday) : '-'} />
            <View style={s.vr} />
            <Metric
              label="Expiring"
              value={h ? String(h.expiringThisMonthBatches) : '-'}
              tone={h && h.expiringThisMonthBatches > 0 ? pc.amber : undefined}
              onPress={() => go('/pharmacy/expiry?months=1')}
            />
          </View>

          {can('sale.create') ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => go('/sale/new')}
              style={({ pressed }) => [s.cta, pressed && { opacity: 0.92 }]}
            >
              <View style={s.ctaIcon}>
                <Ionicons name="add" size={30} color={pc.onTeal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.ctaTitle}>New bill</Text>
                <Text style={s.ctaNote}>Search · pick batch · collect</Text>
              </View>
              <Ionicons name="arrow-forward-circle" size={32} color={pc.teal} />
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Calculator"
            onPress={() => go('/calculator')}
            style={({ pressed }) => [s.calc, pressed && { opacity: 0.9 }]}
          >
            <View style={[s.alertIcon, { backgroundColor: pc.violetSoft }]}>
              <Ionicons name="calculator" size={22} color={pc.violet} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.alertTitle}>Calculator</Text>
              <Text style={s.alertNote}>GST, discount, change to give back</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={pc.muted} />
          </Pressable>

          <SyncBanner />
          <PlanBanner />
          <PError message={error} />

          {alerts.length > 0 ? (
            <>
              <SectionHead title="Needs attention" />
              {alerts.map((a) => (
                <Pressable
                  key={a.key}
                  accessibilityRole="button"
                  onPress={() => go(a.href)}
                  style={({ pressed }) => [s.alert, pressed && { opacity: 0.9 }]}
                >
                  <View style={[s.alertIcon, { backgroundColor: tone[a.tone][0] }]}>
                    <Ionicons name={a.icon} size={20} color={tone[a.tone][1]} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.alertTitle}>{a.title}</Text>
                    <Text style={s.alertNote}>{a.note}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={pc.muted} />
                </Pressable>
              ))}
            </>
          ) : null}

          {data?.week ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => go('/pharmacy/insights')}
              style={s.weekCard}
            >
              <View style={s.weekHead}>
                <Text style={s.alertTitle}>Last 7 days</Text>
                <Text style={s.weekTotal}>{formatINR(data.week.revenue)}</Text>
              </View>
              <Delta percent={data.week.changePercent} />
              <View style={{ marginTop: 12 }}>
                <BarChart
                  height={110}
                  data={data.week.series.map((p) => ({
                    label: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][
                      new Date(`${p.date}T00:00:00Z`).getUTCDay()
                    ]!,
                    value: Number(p.total),
                  }))}
                />
              </View>
            </Pressable>
          ) : null}

          <SectionHead title="Shortcuts" />
          <View style={s.grid}>
            {TILES.filter((t) => !t.perm || can(t.perm)).map((t) => (
              <Pressable
                key={t.title}
                accessibilityRole="button"
                accessibilityLabel={t.title}
                onPress={() => go(t.href)}
                style={({ pressed }) => [
                  s.tile,
                  { width: w.phone ? '33.3%' : w.wide ? '12.5%' : '16.6%' },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={[s.tileIcon, { backgroundColor: t.bg }]}>
                  <Ionicons name={t.icon} size={26} color={t.fg} />
                </View>
                <Text style={s.tileLabel} numberOfLines={2}>
                  {t.title}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function Metric({
  label,
  value,
  onPress,
  tone,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  tone?: string;
}) {
  const body = (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={[s.metric, tone ? { color: tone } : null]}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flex: 1 }}>
      {body}
    </Pressable>
  ) : (
    <View style={{ flex: 1 }}>{body}</View>
  );
}

const s = StyleSheet.create({
  hero: {
    width: '100%',
    backgroundColor: pc.teal,
    alignItems: 'center',
    paddingBottom: 78,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    overflow: 'hidden',
  },
  circleA: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(255,255,255,0.09)',
    right: -70,
    top: -90,
  },
  circleB: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(255,255,255,0.07)',
    left: -50,
    bottom: -70,
  },
  heroInner: { width: '100%', maxWidth: 1100 },
  bell: {
    position: 'absolute',
    top: 0,
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ef4444',
  },
  hello: { color: 'rgba(255,255,255,0.82)', fontSize: 14, fontWeight: '700' },
  shop: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: -0.6, marginTop: 2 },
  branchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: pc.mint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginTop: 10,
  },
  branchText: { color: pc.ink, fontSize: 12, fontWeight: '800' },
  body: { width: '100%', maxWidth: 1100, marginTop: -52 },
  today: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: pc.card,
    borderRadius: 24,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: pc.line,
  },
  vr: { width: 1, height: 34, backgroundColor: pc.line },
  metric: { fontSize: 28, fontWeight: '800', color: pc.ink, letterSpacing: -0.8 },
  metricLabel: { fontSize: 11.5, fontWeight: '700', color: pc.muted, marginTop: 1 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: pc.card,
    borderRadius: 24,
    padding: 14,
    marginTop: 12,
    borderWidth: 1.5,
    borderColor: pc.teal,
  },
  ctaIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: pc.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaTitle: { fontSize: 20, fontWeight: '800', color: pc.ink },
  ctaNote: { fontSize: 13, color: pc.muted, marginTop: 1 },
  calc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: pc.card,
    borderRadius: 20,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: pc.line,
  },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: pc.card,
    borderRadius: 20,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: pc.line,
  },
  alertIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekCard: {
    backgroundColor: pc.card,
    borderRadius: 24,
    padding: 16,
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: pc.line,
  },
  weekHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  weekTotal: { fontSize: 22, fontWeight: '800', color: pc.ink, letterSpacing: -0.5 },
  alertTitle: { fontSize: 15, fontWeight: '800', color: pc.ink },
  alertNote: { fontSize: 12.5, color: pc.muted, marginTop: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  tile: { alignItems: 'center', paddingHorizontal: 4, marginBottom: 14, gap: 6 },
  tileIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: { fontSize: 11.5, fontWeight: '700', color: pc.inkSoft, textAlign: 'center' },
});
