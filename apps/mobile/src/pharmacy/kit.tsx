import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow } from '@/theme/colors';
import { pc, pr, scheduleTone } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Width classes for the pharmacy screens: one column on phones, two from 900 dp, three from 1280 dp. */
export function useWide() {
  const { width } = useWindowDimensions();
  return { width, wide: width >= 900, huge: width >= 1280, phone: width < 640 };
}

/**
 * A pharmacy page: coloured title band, back arrow, optional action on the right, scrolling body that is
 * centred and width-capped on computers.
 */
export function PScreen({
  title,
  subtitle,
  back = true,
  right,
  children,
  onRefresh,
  refreshing,
  scroll = true,
  footer,
  max = 1100,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  scroll?: boolean;
  footer?: ReactNode;
  max?: number;
}) {
  const insets = useSafeAreaInsets();
  const w = useWide();
  const body = (
    <View style={[s.bodyInner, { maxWidth: max, paddingHorizontal: w.phone ? 14 : 24 }]}>
      {children}
    </View>
  );
  return (
    <View style={s.screen}>
      <View style={[s.band, { paddingTop: Math.max(insets.top, 12) + 4 }]}>
        <View style={[s.bandInner, { maxWidth: max, paddingHorizontal: w.phone ? 14 : 24 }]}>
          {back ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={s.backBtn}
            >
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={s.bandTitle}>
              {title}
            </Text>
            {subtitle ? (
              <Text numberOfLines={1} style={s.bandSub}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
      </View>
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingBottom: footer ? 110 : back ? 40 : 130,
            alignItems: 'center',
          }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={pc.teal} />
            ) : undefined
          }
        >
          {body}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: 'center' }}>{body}</View>
      )}
      {footer ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>{footer}</View>
      ) : null}
    </View>
  );
}

export function PCard({
  children,
  style,
  onPress,
  tone,
}: {
  children: ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  tone?: 'warn' | 'bad' | 'good';
}) {
  const toneStyle =
    tone === 'warn'
      ? { backgroundColor: pc.amberSoft, borderColor: '#F0D9A6' }
      : tone === 'bad'
        ? { backgroundColor: pc.coralSoft, borderColor: '#F3C2B9' }
        : tone === 'good'
          ? { backgroundColor: pc.tealSoft, borderColor: '#BCDCFB' }
          : null;
  const Wrapper = onPress ? Pressable : View;
  return (
    <Wrapper
      {...(onPress ? { onPress, accessibilityRole: 'button' as const } : {})}
      style={[s.card, toneStyle, style]}
    >
      {children}
    </Wrapper>
  );
}

export function SectionHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={s.sectionHead}>
      <Text accessibilityRole="header" style={s.sectionTitle}>
        {title}
      </Text>
      {action}
    </View>
  );
}

export function Stat({
  label,
  value,
  note,
  icon,
  tone = 'teal',
  onPress,
}: {
  label: string;
  value: string;
  note?: string;
  icon: IconName;
  tone?: 'teal' | 'coral' | 'amber' | 'violet' | 'blue';
  onPress?: () => void;
}) {
  const t = {
    teal: [pc.tealSoft, pc.teal],
    coral: [pc.coralSoft, pc.coral],
    amber: [pc.amberSoft, pc.amber],
    violet: [pc.violetSoft, pc.violet],
    blue: [pc.blueSoft, pc.blue],
  }[tone];
  return (
    <PCard onPress={onPress} style={{ flex: 1, minWidth: 150 }}>
      <View style={[s.statIcon, { backgroundColor: t[0] }]}>
        <Ionicons name={icon} size={20} color={t[1]} />
      </View>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      {note ? <Text style={s.statNote}>{note}</Text> : null}
    </PCard>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: { bg: string; fg: string };
}) {
  const bg = selected ? pc.teal : (tone?.bg ?? pc.card);
  const fg = selected ? pc.onTeal : (tone?.fg ?? pc.inkSoft);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        s.chip,
        { backgroundColor: bg, borderColor: selected ? pc.teal : tone ? bg : pc.line },
      ]}
    >
      <Text style={[s.chipText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function ScheduleChip({ schedule }: { schedule: string | null | undefined }) {
  const t = scheduleTone(schedule);
  return <Chip label={t.label} tone={t} />;
}

export function PButton({
  title,
  onPress,
  busy,
  disabled,
  variant = 'primary',
  icon,
  small,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'soft' | 'ghost' | 'danger';
  icon?: IconName;
  small?: boolean;
}) {
  const bg =
    variant === 'primary'
      ? pc.teal
      : variant === 'danger'
        ? pc.coral
        : variant === 'soft'
          ? pc.tealSoft
          : 'transparent';
  const fg = variant === 'primary' || variant === 'danger' ? pc.onTeal : pc.tealDark;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: pc.line },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
          <Text style={[s.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function PField({
  label,
  hint,
  error,
  style,
  accessory,
  ...input
}: TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  style?: ViewStyle;
  /** Something small inside the right edge of the box, such as a ₹ / % switch. */
  accessory?: ReactNode;
}) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ marginBottom: 16 }, style]}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor={pc.muted}
          {...input}
          onFocus={(e) => {
            setFocus(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            input.onBlur?.(e);
          }}
          style={[
            s.input,
            focus && { borderColor: pc.teal, backgroundColor: '#fff' },
            error ? { borderColor: pc.coral } : null,
            input.multiline && { minHeight: 80, textAlignVertical: 'top' },
            accessory ? { paddingRight: 96 } : null,
          ]}
        />
        {accessory ? (
          <View
            style={{ position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' }}
          >
            {accessory}
          </View>
        ) : null}
      </View>
      {error ? (
        <Text style={s.fieldError}>{error}</Text>
      ) : hint ? (
        <Text style={s.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function PSearch({
  value,
  onChangeText,
  placeholder,
  autoFocus,
  onScan,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  onScan?: () => void;
}) {
  return (
    <View style={s.search}>
      <Ionicons name="search" size={20} color={pc.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={pc.muted}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        style={s.searchInput}
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable accessibilityLabel="Clear search" onPress={() => onChangeText('')} hitSlop={10}>
          <Ionicons name="close-circle" size={20} color={pc.muted} />
        </Pressable>
      ) : null}
      {onScan ? (
        <Pressable accessibilityLabel="Scan barcode" onPress={onScan} hitSlop={10}>
          <Ionicons name="barcode-outline" size={22} color={pc.teal} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A bottom sheet on phones, a centred dialog on computers. */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const w = useWide();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[s.scrim, w.phone ? null : { justifyContent: 'center' }]}>
        {/* the dim area closes the sheet; it is a sibling, so it never competes with the scrolling form */}
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            s.sheet,
            w.phone
              ? {
                  borderTopLeftRadius: 24,
                  borderTopRightRadius: 24,
                  paddingBottom: Math.max(insets.bottom, 14),
                }
              : { borderRadius: 24, alignSelf: 'center', width: 560, maxWidth: '92%' },
          ]}
        >
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title}</Text>
            <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={pc.inkSoft} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={{ paddingBottom: 12 }}
          >
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingTop: 10 }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

export function PEmpty({
  icon = 'medkit-outline',
  title,
  note,
  action,
}: {
  icon?: IconName;
  title: string;
  note?: string;
  action?: ReactNode;
}) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Ionicons name={icon} size={30} color={pc.teal} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      {note ? <Text style={s.emptyNote}>{note}</Text> : null}
      {action}
    </View>
  );
}

export function PError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View accessibilityLiveRegion="polite" style={s.err}>
      <Ionicons name="alert-circle" size={18} color={pc.coral} />
      <Text style={s.errText}>{message}</Text>
    </View>
  );
}

export function PLoading() {
  return <ActivityIndicator style={{ marginTop: 40 }} color={pc.teal} />;
}

export function KV({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={s.kv}>
      <Text style={[s.kvLabel, bold && { color: pc.ink, fontWeight: '800' }]}>{label}</Text>
      <Text style={[s.kvValue, bold && { fontSize: 20 }]}>{value}</Text>
    </View>
  );
}

/** Expiry "2027-07-31" as "07/2027". */
export const monthYear = (iso: string | null | undefined) =>
  iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '-';

const s = StyleSheet.create({
  // the same plain header and page colour as the rest of the app
  screen: { flex: 1, backgroundColor: colors.background },
  band: {
    backgroundColor: colors.background,
    alignItems: 'center',
    paddingBottom: 8,
  },
  bandInner: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' },
  backBtn: {
    width: 40,
    height: 40,
    marginLeft: -8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bandTitle: { color: colors.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.2 },
  bandSub: { color: colors.textMuted, fontSize: 13, marginTop: 1 },
  bodyInner: { width: '100%', paddingTop: 8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 12,
    ...shadow.card,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: pc.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  statValue: { fontSize: 26, fontWeight: '800', color: pc.ink, letterSpacing: -0.5 },
  statLabel: { fontSize: 13, fontWeight: '700', color: pc.inkSoft, marginTop: 2 },
  statNote: { fontSize: 12, color: pc.muted, marginTop: 2 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: pr.pill,
    borderWidth: 1,
    marginRight: 6,
    marginBottom: 6,
  },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  btn: {
    minHeight: 48,
    borderRadius: pr.md,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSmall: { minHeight: 38, paddingHorizontal: 12, borderRadius: 12 },
  btnText: { fontSize: 15.5, fontWeight: '800' },
  // same size as the app's other text boxes, so forms line up everywhere
  fieldLabel: { fontSize: 13, fontWeight: '700', color: pc.inkSoft, marginBottom: 8 },
  input: {
    minHeight: 53,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    fontSize: 16,
    color: pc.ink,
  },
  fieldHint: { fontSize: 12, color: pc.muted, marginTop: 4 },
  fieldError: { fontSize: 12.5, color: pc.coral, marginTop: 4, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: pc.card,
    borderRadius: pr.md,
    borderWidth: 1.5,
    borderColor: pc.line,
    paddingHorizontal: 14,
    minHeight: 50,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: pc.ink,
    paddingVertical: 10,
    outlineStyle: 'none' as never,
  },
  scrim: { flex: 1, backgroundColor: pc.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: pc.card, padding: 18, maxHeight: '90%' },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: pc.ink },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: pc.card,
    borderTopWidth: 1,
    borderTopColor: pc.line,
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: pc.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: pc.ink, textAlign: 'center' },
  emptyNote: { fontSize: 14, color: pc.muted, textAlign: 'center', marginTop: 4, marginBottom: 14 },
  err: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: pc.coralSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errText: { flex: 1, color: '#8C2A1B', fontSize: 14, fontWeight: '600' },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
  },
  kvLabel: { fontSize: 14, color: pc.inkSoft },
  kvValue: { fontSize: 15, fontWeight: '800', color: pc.ink },
});
