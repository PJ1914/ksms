import Decimal from 'decimal.js';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors } from '@/theme/colors';
import { PField } from '@/pharmacy/kit';
import { Field, MAX_FONT_SCALE } from './ui';

type Mode = 'amt' | 'pct';

const rupees = (pct: string, base: Decimal) => {
  const p = Decimal.min(new Decimal(pct || '0'), 100);
  return p.lte(0) ? '' : base.mul(p).div(100).toDecimalPlaces(2).toFixed(2);
};

/**
 * A discount the shopkeeper can type as rupees or as a percent of `base`.
 * The bill always carries rupees (the server recalculates), so a percent is turned into rupees here
 * and follows `base` when the quantity or price changes.
 */
export function DiscountField({
  label,
  value,
  onChange,
  base,
  hint,
  look = 'app',
  style,
}: {
  /** Shown under the box in rupee mode. */
  hint?: string;
  /** 'pharmacy' matches the medical screens' fields. */
  look?: 'app' | 'pharmacy';
  style?: ViewStyle;
  label: string;
  /** The discount in rupees, as the cart stores it. */
  value: string;
  onChange: (rupees: string) => void;
  /** What a percent is taken of; null until the server has priced the bill. */
  base: string | null;
}) {
  const [mode, setMode] = useState<Mode>('amt');
  const [pct, setPct] = useState('');
  const baseDec = base && /^\d+(\.\d+)?$/.test(base) ? new Decimal(base) : null;

  // keep the rupees in step with the percent while the amount it is taken of moves
  useEffect(() => {
    if (mode !== 'pct' || !baseDec) return;
    const next = rupees(pct, baseDec);
    if (next !== value) onChange(next);
  }, [mode, pct, base]);

  function pick(m: Mode) {
    if (m === mode) return;
    if (m === 'pct') {
      const v = new Decimal(value || '0');
      setPct(
        baseDec && baseDec.gt(0) && v.gt(0)
          ? v.div(baseDec).mul(100).toDecimalPlaces(2).toString()
          : '',
      );
    }
    setMode(m);
  }

  const toggle = (
    <View style={styles.toggle}>
      {(['amt', 'pct'] as const).map((m) => (
        <Pressable
          key={m}
          accessibilityRole="button"
          accessibilityState={{ selected: mode === m }}
          accessibilityLabel={m === 'amt' ? 'Discount in rupees' : 'Discount in percent'}
          onPress={() => pick(m)}
          style={[styles.seg, mode === m && styles.segOn]}
        >
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.segText, mode === m && styles.segTextOn]}
          >
            {m === 'amt' ? '₹' : '%'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  const pctOver = mode === 'pct' && new Decimal(pct || '0').gt(100);
  const Box = look === 'pharmacy' ? PField : Field;
  return mode === 'amt' ? (
    <Box
      style={style}
      label={label}
      value={value}
      onChangeText={(v) => onChange(v.replace(/[^0-9.]/g, ''))}
      keyboardType="decimal-pad"
      placeholder="0"
      accessory={toggle}
      hint={hint}
    />
  ) : (
    <Box
      style={style}
      label={label}
      value={pct}
      onChangeText={(v) => setPct(v.replace(/[^0-9.]/g, ''))}
      keyboardType="decimal-pad"
      placeholder="0"
      accessory={toggle}
      error={pctOver ? 'A discount cannot be more than 100%' : null}
      hint={baseDec && value ? `= ₹${value} off` : hint}
    />
  );
}

const styles = StyleSheet.create({
  toggle: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  seg: { minWidth: 38, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.primary },
  segText: { fontSize: 14, fontWeight: '800', color: colors.textMuted },
  segTextOn: { color: colors.onPrimary },
});
