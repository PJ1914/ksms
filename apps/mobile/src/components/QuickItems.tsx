import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getData, query } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button, IconTile, MAX_FONT_SCALE } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { categoryArt } from '@/theme/art';
import { colors, radius } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { trimZeros } from '@/utils/format';

/** What a counter shortcut needs to put a product on the bill. */
export interface QuickProduct {
  id: string;
  name: string;
  baseUnit: { id: string; code: string };
  basePrice: string | null;
  /** Also sold in a pack: a tap opens the unit picker instead of adding one base unit. */
  hasSalePacks?: boolean;
}

export interface LastBillLine {
  productId: string;
  name: string;
  unitId: string;
  unitCode: string;
  quantity: string;
}

/**
 * "Sold most often": this branch's top products of the last 30 days as one row of big buttons, so the usual items
 * go on the bill with one tap. Hidden when there is nothing yet (a new shop) or no connection.
 */
export function FrequentItems({
  onPick,
  inBill,
}: {
  onPick: (item: QuickProduct) => void;
  /** How much of each product is already on the bill, e.g. "2 PCS". */
  inBill?: Map<string, string>;
}) {
  const { branch } = useAuth();
  const { data } = useLoad(
    () => getData<{ items: QuickProduct[] }>('/sales/quick-items'),
    [branch?.id],
    branch ? `quick-items:${branch.id}` : undefined,
  );
  const items = data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <View style={{ marginBottom: 12 }}>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
        Sold most often
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8, paddingRight: 8 }}
      >
        {items.map((p) => {
          const on = inBill?.get(p.id);
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Add ${p.name}${on ? `, ${on} on the bill` : ''}`}
              onPress={() => onPick(p)}
              style={({ pressed }) => [
                styles.chip,
                on ? styles.chipOn : null,
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={styles.chipTop}>
                <IconTile art={categoryArt(p.name)} tint="mango" size={34} />
                {on ? (
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.onBill}>
                    {on}
                  </Text>
                ) : (
                  <Ionicons name="add-circle" size={22} color={colors.primary} />
                )}
              </View>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.name} numberOfLines={2}>
                {p.name}
              </Text>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.price} numberOfLines={1}>
                {p.basePrice ? `${formatINR(p.basePrice)} / ${p.baseUnit.code}` : 'No price set'}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/**
 * "Same as last time": the chosen customer's latest bill in this branch, added again with one tap. Today's prices
 * apply (the bill is priced again by the server), and items no longer sold are left out.
 */
export function LastBillCard({
  customerId,
  customerName,
  onAddAll,
}: {
  customerId: string;
  customerName: string;
  onAddAll: (lines: LastBillLine[]) => void;
}) {
  const { data } = useLoad(
    () =>
      getData<{ saleNumber: string | null; lines: LastBillLine[] }>(
        `/sales/quick-items/last-bill${query({ customerId })}`,
      ),
    [customerId],
  );
  const lines = data?.lines ?? [];
  if (lines.length === 0) return null;
  const shown = lines.slice(0, 3).map((l) => `${l.name} × ${trimZeros(l.quantity)}`);
  const more = lines.length - shown.length;
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Ionicons name="repeat" size={20} color={colors.primary} />
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cardTitle}>
          Same as last time?
        </Text>
      </View>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cardText}>
        {customerName}&apos;s last bill: {shown.join(', ')}
        {more > 0 ? ` and ${more} more` : ''}.
      </Text>
      <Button
        title={`Add these ${lines.length} item${lines.length === 1 ? '' : 's'}`}
        icon="add"
        variant="secondary"
        onPress={() => onAddAll(lines)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 8 },
  chip: {
    width: 128,
    padding: 10,
    gap: 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  onBill: { fontSize: 12, fontWeight: '800', color: colors.primary },
  name: { fontSize: 14, fontWeight: '700', color: colors.text, minHeight: 36 },
  price: { fontSize: 12, color: colors.textMuted },
  card: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  cardText: { color: colors.text, marginBottom: 4 },
});
