import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { Dashboard, HomeInsights, HomeMood, RecentBill } from '@/api/types';
import { MAX_FONT_SCALE } from '@/components/ui';
import { categoryArt, illustrations } from '@/theme/art';
import { colors, radius, shadow } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import {
  type AttentionRow,
  MOOD_TEXT,
  PAID_TEXT,
  billWhen,
  changeChip,
  paidTone,
  weekBars,
} from '@/utils/home';

/** The picture for each kind of day. */
const MOOD_ART = {
  open: illustrations.shopfront,
  quiet: illustrations.shopkeeper,
  steady: illustrations.basket,
  good: illustrations.reports,
  record: illustrations.billSaved,
} as const;

const MOOD_ALT: Record<HomeMood, string> = {
  open: 'A shop ready to open',
  quiet: 'A shopkeeper waiting at the counter',
  steady: 'A basket of groceries',
  good: 'A sales chart going up',
  record: 'A celebration',
};

const T = { maxFontSizeMultiplier: MAX_FONT_SCALE } as const;

/**
 * The green sales card. The whole card opens the reports. The picture follows how the day is going; money roles see
 * today's sales and profit, others see the number of bills.
 */
export function MoodHero({
  d,
  billsToday,
  insights,
}: {
  d: Dashboard | null | undefined;
  billsToday: number | null | undefined;
  insights: HomeInsights | null | undefined;
}) {
  const mood: HomeMood = insights?.mood ?? 'steady';
  const text = insights ? MOOD_TEXT[mood] : null;
  const chip = insights ? changeChip(mood, insights.changePercent) : null;
  const money = !!d?.sales;
  const cash = d?.cashToday.byMethod?.find((m) => m.method === 'CASH')?.net;
  const stats: { label: string; value: string }[] = [
    ...(d?.profit ? [{ label: 'Profit', value: formatINR(d.profit.today.netProfit) }] : []),
    ...(money ? [{ label: 'Bills', value: String(billsToday ?? '…') }] : []),
    ...(d && cash !== undefined ? [{ label: 'Cash today', value: formatINR(cash) }] : []),
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${money ? "Today's sales" : 'Bills today'}. Open reports`}
      onPress={() => router.push('/reports')}
      style={({ pressed }) => [styles.hero, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.heroHead}>
        <Text {...T} style={styles.heroLabel}>
          {money ? "Today's sales" : 'Bills today'}
        </Text>
        <View style={styles.heroLink}>
          <Text {...T} style={styles.heroLabel}>
            Reports
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.onPrimaryMuted} />
        </View>
      </View>
      <View style={styles.heroBody}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text {...T} style={styles.heroValue} adjustsFontSizeToFit numberOfLines={1}>
            {money ? formatINR(d!.sales!.netSales) : (billsToday ?? '…')}
          </Text>
          {chip ? (
            <View style={styles.chip}>
              <Text {...T} style={styles.chipText}>
                {chip}
              </Text>
            </View>
          ) : null}
          {text ? (
            <>
              <Text {...T} style={styles.heroTitle}>
                {text.title}
              </Text>
              <Text {...T} style={styles.heroSub}>
                {text.sub}
              </Text>
            </>
          ) : null}
        </View>
        <View
          style={styles.heroPic}
          accessible
          accessibilityLabel={MOOD_ALT[mood]}
          accessibilityRole="image"
        >
          <Image source={MOOD_ART[mood]} style={{ width: 96, height: 96 }} contentFit="contain" />
        </View>
      </View>
      {stats.length ? (
        <View style={styles.heroStats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.heroStat}>
              <Text {...T} style={styles.heroStatLabel}>
                {s.label}
              </Text>
              <Text {...T} style={styles.heroStatValue} numberOfLines={1} adjustsFontSizeToFit>
                {s.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

/** One big "New bill" button and a scan button beside it. */
export function BillButtons({ lines }: { lines: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lines ? `Continue the bill, ${lines} items` : 'New bill'}
        onPress={() => router.push('/sale/new')}
        style={({ pressed }) => [styles.newBill, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name={lines ? 'receipt-outline' : 'add'} size={26} color={colors.text} />
        <Text {...T} style={styles.newBillText}>
          {lines ? `Continue bill · ${lines} item${lines === 1 ? '' : 's'}` : 'New bill'}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan and sell"
        onPress={() => router.push('/sale/scan')}
        style={({ pressed }) => [styles.scan, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="barcode-outline" size={28} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}

/** The smaller shortcuts under the New bill button; whatever the role may not do is left out. */
export function ShortcutRow({
  items,
}: {
  items: {
    label: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
    onPress: () => void;
  }[];
}) {
  if (!items.length) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={a.onPress}
          style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name={a.icon} size={19} color={colors.primary} />
          <Text {...T} style={styles.shortcutText} numberOfLines={1}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Sales for the last 7 days as bars, today in yellow. */
export function WeekStrip({ week }: { week: { date: string; netSales: string }[] }) {
  const { bars, total } = weekBars(week);
  return (
    <View
      style={styles.card}
      accessibilityLabel={`Sales in the last 7 days, ${formatINR(total)} in all`}
    >
      <View style={styles.cardHead}>
        <Text {...T} style={styles.cardTitle}>
          Last 7 days
        </Text>
        <Text {...T} style={styles.cardNote}>
          {formatINR(total)} in all
        </Text>
      </View>
      <View style={styles.bars}>
        {bars.map((b) => (
          <View
            key={b.date}
            style={styles.barCol}
            accessible
            accessibilityLabel={`${b.label}, ${formatINR(b.amount)}`}
          >
            <View
              style={{
                width: '100%',
                height: b.height,
                borderRadius: 8,
                backgroundColor: b.today ? colors.accent : '#CFE5D6',
              }}
            />
            <Text
              {...T}
              style={{
                fontSize: 12,
                color: b.today ? colors.text : colors.textMuted,
                fontWeight: b.today ? '700' : '400',
              }}
            >
              {b.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The things to do today. One calm line when there is nothing. */
export function AttentionList({
  rows,
  allGood,
  onOpen,
}: {
  rows: AttentionRow[];
  allGood: boolean;
  onOpen: (key: AttentionRow['key']) => void;
}) {
  if (!rows.length && !allGood) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text {...T} style={styles.section}>
        Needs attention
      </Text>
      {allGood ? (
        <View style={styles.allGood}>
          <Ionicons name="checkmark-circle" size={28} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text {...T} style={{ fontSize: 16, fontWeight: '700', color: colors.success }}>
              All good today
            </Text>
            <Text {...T} style={{ fontSize: 14, color: colors.textMuted }}>
              Nothing is low, expiring or missing a price.
            </Text>
          </View>
        </View>
      ) : (
        <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
          {rows.map((r, i) => (
            <Pressable
              key={r.key}
              accessibilityRole="button"
              accessibilityLabel={r.sub ? `${r.text}. ${r.sub}` : r.text}
              onPress={() => onOpen(r.key)}
              style={({ pressed }) => [
                styles.attention,
                i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                r.urgent && { backgroundColor: colors.dangerSoft },
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={[styles.attentionIcon, r.urgent && { backgroundColor: colors.surface }]}>
                <Ionicons
                  name={
                    r.key === 'costs'
                      ? 'warning'
                      : r.key === 'low'
                        ? 'cube-outline'
                        : 'time-outline'
                  }
                  size={20}
                  color={
                    r.urgent ? colors.danger : r.key === 'low' ? colors.warning : colors.danger
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  {...T}
                  style={{
                    fontSize: 16,
                    fontWeight: r.urgent ? '700' : '500',
                    color: r.urgent ? colors.danger : colors.text,
                  }}
                >
                  {r.text}
                </Text>
                {r.sub ? (
                  <Text {...T} style={{ fontSize: 13, color: colors.textMuted }}>
                    {r.sub}
                  </Text>
                ) : null}
              </View>
              {r.urgent ? (
                <Text {...T} style={{ fontSize: 15, fontWeight: '700', color: colors.danger }}>
                  Fix
                </Text>
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              )}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** Two cards: what customers owe the shop and what the shop owes suppliers (counts only for roles without money). */
export function OwedCards({
  collect,
  pay,
  customers,
  suppliers,
}: {
  collect: string | null;
  pay: string | null;
  customers: number | null | undefined;
  suppliers: number | null | undefined;
}) {
  const showCollect = collect !== null || (customers ?? null) !== null;
  const showPay = pay !== null || (suppliers ?? null) !== null;
  if (!showCollect && !showPay) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {showCollect ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(collect !== null ? '/reports/dues' : '/(tabs)/khata')}
          style={({ pressed }) => [styles.owed, pressed && { opacity: 0.85 }]}
        >
          <Text {...T} style={styles.owedLabel}>
            {collect !== null ? 'To collect' : 'Customers owing'}
          </Text>
          <Text
            {...T}
            style={[styles.owedValue, { color: colors.danger }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {collect !== null ? formatINR(collect) : (customers ?? '…')}
          </Text>
          {collect !== null && customers !== null && customers !== undefined ? (
            <Text {...T} style={styles.owedNote}>
              from {customers} customer{customers === 1 ? '' : 's'}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      {showPay ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(pay !== null ? '/reports/dues' : '/suppliers')}
          style={({ pressed }) => [styles.owed, pressed && { opacity: 0.85 }]}
        >
          <Text {...T} style={styles.owedLabel}>
            {pay !== null ? 'To pay' : 'Suppliers you owe'}
          </Text>
          <Text {...T} style={styles.owedValue} numberOfLines={1} adjustsFontSizeToFit>
            {pay !== null ? formatINR(pay) : (suppliers ?? '…')}
          </Text>
          {pay !== null && suppliers !== null && suppliers !== undefined ? (
            <Text {...T} style={styles.owedNote}>
              to {suppliers} supplier{suppliers === 1 ? '' : 's'}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

/** The latest bills, each with the pictures of what was sold. */
export function RecentBills({ bills, today }: { bills: RecentBill[]; today: string }) {
  if (!bills.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.cardHead}>
        <Text {...T} style={styles.section}>
          Recent bills
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/(tabs)/billing')}
          hitSlop={8}
        >
          <Text {...T} style={styles.link}>
            See all
          </Text>
        </Pressable>
      </View>
      <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
        {bills.map((b, i) => {
          const tone = paidTone(b.paidHow);
          const more = b.itemCount - b.items.length;
          return (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`Bill ${b.saleNumber}, ${b.customerName ?? 'walk-in'}, ${formatINR(b.total)}, ${PAID_TEXT[b.paidHow]}`}
              onPress={() => router.push({ pathname: '/sale/[id]', params: { id: b.id } })}
              style={({ pressed }) => [
                styles.billRow,
                i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={styles.pics}>
                {b.items.map((it, k) => (
                  <View key={k} style={[styles.pic, k > 0 && { marginLeft: -10 }]}>
                    <Image
                      source={categoryArt(`${it.category ?? ''} ${it.name}`)}
                      style={{ width: 26, height: 26 }}
                      contentFit="contain"
                    />
                  </View>
                ))}
                {more > 0 ? (
                  <View style={[styles.pic, styles.picMore, { marginLeft: -10 }]}>
                    <Text {...T} style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                      +{more}
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  {...T}
                  style={{ fontSize: 15, fontWeight: '700', color: colors.text }}
                  numberOfLines={1}
                >
                  {b.customerName ?? 'Walk-in'}
                </Text>
                <Text {...T} style={{ fontSize: 13, color: colors.textMuted }} numberOfLines={1}>
                  {b.saleNumber} · {billWhen(b.soldAt, today)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text {...T} style={{ fontSize: 16, fontWeight: '900', color: colors.text }}>
                  {formatINR(b.total)}
                </Text>
                <View style={[styles.tag, TAG[tone]]}>
                  <Text {...T} style={[styles.tagText, { color: TAG_TEXT[tone] }]}>
                    {PAID_TEXT[b.paidHow]}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const TAG = {
  cash: { backgroundColor: colors.successSoft },
  upi: { backgroundColor: colors.infoSoft },
  khata: { backgroundColor: colors.warningSoft },
} as const;
const TAG_TEXT = { cash: colors.success, upi: colors.info, khata: colors.warning } as const;

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.primary, borderRadius: radius.xl, padding: 20, gap: 12 },
  heroHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  heroLabel: { color: colors.onPrimaryMuted, fontSize: 15, fontWeight: '700' },
  heroBody: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroValue: { color: colors.onPrimary, fontSize: 42, fontWeight: '900', letterSpacing: -1 },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 6,
  },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  heroTitle: { color: colors.onPrimary, fontSize: 16, fontWeight: '700', marginTop: 10 },
  heroSub: { color: colors.onPrimaryMuted, fontSize: 14, marginTop: 2 },
  heroPic: {
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStats: { flexDirection: 'row', gap: 8 },
  heroStat: { flex: 1, backgroundColor: '#155C39', borderRadius: 14, padding: 10 },
  heroStatLabel: { color: '#CDE8D7', fontSize: 13 },
  heroStatValue: { color: colors.onPrimary, fontSize: 18, fontWeight: '700' },
  newBill: {
    flex: 1,
    minHeight: 60,
    borderRadius: 16,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    ...shadow.raised,
  },
  newBillText: { fontSize: 19, fontWeight: '900', color: colors.text },
  scan: {
    width: 60,
    minHeight: 60,
    borderRadius: 16,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcut: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 6,
  },
  shortcutText: { fontSize: 14, fontWeight: '700', color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 16, ...shadow.card },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardNote: { fontSize: 14, color: colors.textMuted },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 110, marginTop: 12 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  section: { fontSize: 18, fontWeight: '900', color: colors.text },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  allGood: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.successSoft,
    borderRadius: radius.md,
    padding: 16,
  },
  attention: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 60 },
  attentionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  owed: { flex: 1, backgroundColor: colors.surface, borderRadius: 18, padding: 14, ...shadow.card },
  owedLabel: { fontSize: 14, color: colors.textMuted },
  owedValue: { fontSize: 22, fontWeight: '900', color: colors.text },
  owedNote: { fontSize: 13, color: colors.textMuted },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64 },
  pics: { flexDirection: 'row', alignItems: 'center', width: 92 },
  pic: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  picMore: { backgroundColor: colors.primarySoft },
  tag: { marginTop: 2, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 12, fontWeight: '700' },
});
