import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { expiryFromTyped } from '@/pharmacy/stock-text';
import { pc } from '@/pharmacy/theme';
import { colors, radius } from '@/theme/colors';
import { todayInIndia } from '@/utils/today';
import { MAX_FONT_SCALE, useLayout } from './ui';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
/** "2027-07-15" plus n months, clamped to the month's last day. */
function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12);
  const nm = (t % 12) + 1;
  return iso(ny, nm, Math.min(d, daysIn(ny, nm)));
}
const addDays = (day: string, n: number) => {
  const t = new Date(`${day}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const friendlyDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/**
 * The look of the box, so a date sits level with the text boxes next to it:
 * `app` matches `Field` (every kirana screen and the shared medical forms), `pharmacy` matches `PField`.
 */
type Look = 'app' | 'pharmacy';

function Box({
  look,
  label,
  shown,
  placeholder,
  hint,
  error,
  onPress,
  style,
}: {
  look: Look;
  label: string;
  shown: string;
  placeholder: string;
  hint?: string;
  error?: string | null;
  onPress: () => void;
  style?: ViewStyle;
}) {
  const ph = look === 'pharmacy';
  return (
    <View style={[{ marginBottom: 16 }, style]}>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={ph ? s.phLabel : s.label}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown || 'not chosen'}. Tap to choose`}
        onPress={onPress}
        style={({ pressed }) => [
          ph ? s.phBox : s.box,
          error ? { borderColor: ph ? pc.coral : colors.danger } : null,
          pressed && { opacity: 0.8 },
        ]}
      >
        <Text
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          numberOfLines={1}
          style={[s.value, ph && { color: pc.ink }, !shown && { color: colors.textMuted }]}
        >
          {shown || placeholder}
        </Text>
        <Ionicons name="calendar-outline" size={20} color={colors.primary} />
      </Pressable>
      {error ? (
        <Text style={[s.hint, { color: colors.danger, fontWeight: '600' }]}>{error}</Text>
      ) : hint ? (
        <Text style={s.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** Bottom sheet on phones, centred card on wide screens, coloured by the shop's theme. */
function PickerSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { mode } = useLayout();
  const phone = mode === 'phone';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[s.scrim, phone ? null : { justifyContent: 'center' }]}
        onPress={onClose}
        accessibilityLabel="Close"
      >
        <Pressable
          onPress={() => undefined}
          style={[
            s.sheet,
            phone
              ? { paddingBottom: Math.max(insets.bottom, 16) }
              : { borderRadius: 24, alignSelf: 'center', width: 420, maxWidth: '92%' },
          ]}
        >
          {phone ? <View style={s.grabber} /> : null}
          <View style={s.head}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={s.title}>
              {title}
            </Text>
            <Pressable accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={s.close}>
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Quick({ items }: { items: { label: string; on: boolean; onPress: () => void }[] }) {
  return (
    <View style={s.quickRow}>
      {items.map((q) => (
        <Pressable
          key={q.label}
          accessibilityRole="button"
          onPress={q.onPress}
          style={({ pressed }) => [
            s.quick,
            q.on && s.quickOn,
            pressed && !q.on && { opacity: 0.7 },
          ]}
        >
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[s.quickText, q.on && { color: colors.onPrimary }]}
          >
            {q.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Stepper({
  text,
  onPrev,
  onNext,
  prevOff,
  nextOff,
  onTitle,
}: {
  text: string;
  onPrev: () => void;
  onNext: () => void;
  prevOff?: boolean;
  nextOff?: boolean;
  onTitle?: () => void;
}) {
  return (
    <View style={s.stepper}>
      <Pressable
        accessibilityLabel="Previous"
        disabled={prevOff}
        onPress={onPrev}
        style={[s.stepBtn, prevOff && { opacity: 0.3 }]}
      >
        <Ionicons name="chevron-back" size={22} color={colors.primary} />
      </Pressable>
      <Pressable
        accessibilityRole={onTitle ? 'button' : undefined}
        disabled={!onTitle}
        onPress={onTitle}
        style={s.stepTitle}
      >
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={s.stepText}>
          {text}
        </Text>
        {onTitle ? <Ionicons name="chevron-down" size={16} color={colors.textMuted} /> : null}
      </Pressable>
      <Pressable
        accessibilityLabel="Next"
        disabled={nextOff}
        onPress={onNext}
        style={[s.stepBtn, nextOff && { opacity: 0.3 }]}
      >
        <Ionicons name="chevron-forward" size={22} color={colors.primary} />
      </Pressable>
    </View>
  );
}

/** 12 month tiles for one year. */
function MonthGrid({
  year,
  selected,
  current,
  disabled,
  onPick,
}: {
  year: number;
  selected?: { y: number; m: number } | null;
  current?: { y: number; m: number };
  disabled?: (m: number) => boolean;
  onPick: (m: number) => void;
}) {
  return (
    <View style={s.mGrid}>
      {MONTHS.map((name, i) => {
        const m = i + 1;
        const on = selected?.y === year && selected.m === m;
        const now = current?.y === year && current.m === m;
        const off = disabled?.(m) ?? false;
        return (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={`${FULL[i]} ${year}`}
            accessibilityState={{ selected: on, disabled: off }}
            disabled={off}
            onPress={() => onPick(m)}
            style={({ pressed }) => [
              s.mTile,
              now && !on && s.tileNow,
              on && s.tileOn,
              pressed && !on && { backgroundColor: colors.primarySoft },
              off && { opacity: 0.3 },
            ]}
          >
            <Text
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={[s.mText, on && { color: colors.onPrimary }]}
            >
              {name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A month and year chosen by touch (medicine expiry and manufacture). The value is the MM/YYYY text the stock
 * forms already validate. `kind="expiry"` opens on the coming year with 1/2/3-year quick picks;
 * `kind="made"` opens on this year and offers no future months.
 */
export function MonthField({
  label,
  value,
  onChange,
  kind = 'expiry',
  optional,
  placeholder,
  hint,
  error,
  look = 'app',
  style,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  kind?: 'expiry' | 'made';
  optional?: boolean;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  look?: Look;
  style?: ViewStyle;
}) {
  const today = todayInIndia();
  const now = { y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) };
  const parsed = expiryFromTyped(value);
  const picked = parsed ? { y: Number(parsed.slice(0, 4)), m: Number(parsed.slice(5, 7)) } : null;
  const start = () => picked?.y ?? (kind === 'expiry' ? now.y + 1 : now.y);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(start);
  const min = kind === 'expiry' ? now.y - 2 : now.y - 8;
  const max = kind === 'expiry' ? now.y + 10 : now.y;
  const choose = (m: number, y: number) => {
    onChange(`${pad(m)}/${y}`);
    setOpen(false);
  };
  const shown = picked ? `${MONTHS[picked.m - 1]} ${picked.y}` : value.trim();

  return (
    <>
      <Box
        look={look}
        label={label}
        shown={shown}
        placeholder={placeholder ?? 'Choose month'}
        hint={hint}
        error={error}
        style={style}
        onPress={() => {
          setYear(start());
          setOpen(true);
        }}
      />
      <PickerSheet visible={open} title={label} onClose={() => setOpen(false)}>
        {kind === 'expiry' ? (
          <Quick
            items={[1, 2, 3].map((n) => ({
              label: `In ${n} year${n > 1 ? 's' : ''}`,
              on: picked?.y === now.y + n && picked.m === now.m,
              onPress: () => choose(now.m, now.y + n),
            }))}
          />
        ) : null}
        <Stepper
          text={String(year)}
          prevOff={year <= min}
          nextOff={year >= max}
          onPrev={() => setYear(year - 1)}
          onNext={() => setYear(year + 1)}
        />
        <MonthGrid
          year={year}
          selected={picked}
          current={now}
          disabled={(m) => kind === 'made' && year === now.y && m > now.m}
          onPick={(m) => choose(m, year)}
        />
        {optional && value ? (
          <Pressable
            accessibilityRole="button"
            style={s.clear}
            onPress={() => {
              onChange('');
              setOpen(false);
            }}
          >
            <Text style={s.clearText}>Clear</Text>
          </Pressable>
        ) : null}
      </PickerSheet>
    </>
  );
}

/**
 * A calendar date chosen by touch. The value is "YYYY-MM-DD" (what the API takes). Tap the month name to jump
 * to another month or year. `min`/`max` (YYYY-MM-DD) grey out days outside the range; `quick` adds one-tap
 * choices ("past": Today, Yesterday; "future": +3 months, +6 months, +1 year).
 */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  quick,
  optional,
  placeholder,
  hint,
  error,
  look = 'app',
  style,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  min?: string;
  max?: string;
  quick?: 'past' | 'future';
  optional?: boolean;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  look?: Look;
  style?: ViewStyle;
}) {
  const today = todayInIndia();
  const sel = isIso(value.trim()) ? value.trim() : null;
  const base = sel ?? (max && today > max ? max : min && today < min ? min : today);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) });
  const [months, setMonths] = useState(false);
  const out = (day: string) => (!!min && day < min) || (!!max && day > max);
  const choose = (day: string) => {
    onChange(day);
    setOpen(false);
  };

  const first = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
  const cells: (number | null)[] = [
    ...Array<null>(first).fill(null),
    ...Array.from({ length: daysIn(view.y, view.m) }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const step = (n: number) => {
    const t = view.y * 12 + (view.m - 1) + n;
    setView({ y: Math.floor(t / 12), m: (t % 12) + 1 });
  };
  const prevOff = !!min && iso(view.y, view.m, 1) <= min.slice(0, 8) + '01';
  const nextOff = !!max && iso(view.y, view.m, 1) >= max.slice(0, 8) + '01';

  const quickItems =
    quick === 'past'
      ? [
          { label: 'Today', day: today },
          { label: 'Yesterday', day: addDays(today, -1) },
        ]
      : quick === 'future'
        ? [
            { label: '+3 months', day: addMonths(today, 3) },
            { label: '+6 months', day: addMonths(today, 6) },
            { label: '+1 year', day: addMonths(today, 12) },
          ]
        : [];

  return (
    <>
      <Box
        look={look}
        label={label}
        shown={sel ? friendlyDay(sel) : value.trim()}
        placeholder={placeholder ?? 'Choose date'}
        hint={hint}
        error={error}
        style={style}
        onPress={() => {
          setView({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) });
          setMonths(false);
          setOpen(true);
        }}
      />
      <PickerSheet visible={open} title={label} onClose={() => setOpen(false)}>
        {quickItems.length ? (
          <Quick
            items={quickItems
              .filter((q) => !out(q.day))
              .map((q) => ({ label: q.label, on: sel === q.day, onPress: () => choose(q.day) }))}
          />
        ) : null}
        {months ? (
          <>
            <Stepper
              text={String(view.y)}
              prevOff={!!min && view.y <= Number(min.slice(0, 4))}
              nextOff={!!max && view.y >= Number(max.slice(0, 4))}
              onPrev={() => setView({ ...view, y: view.y - 1 })}
              onNext={() => setView({ ...view, y: view.y + 1 })}
            />
            <MonthGrid
              year={view.y}
              selected={{ y: view.y, m: view.m }}
              current={{ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }}
              disabled={(m) =>
                (!!min && iso(view.y, m, daysIn(view.y, m)) < min) ||
                (!!max && iso(view.y, m, 1) > max)
              }
              onPick={(m) => {
                setView({ y: view.y, m });
                setMonths(false);
              }}
            />
          </>
        ) : (
          <>
            <Stepper
              text={`${FULL[view.m - 1]} ${view.y}`}
              prevOff={prevOff}
              nextOff={nextOff}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onTitle={() => setMonths(true)}
            />
            <View style={s.week}>
              {WEEK.map((w) => (
                <Text key={w} maxFontSizeMultiplier={MAX_FONT_SCALE} style={s.weekText}>
                  {w}
                </Text>
              ))}
            </View>
            <View style={s.days}>
              {cells.map((d, i) => {
                if (!d) return <View key={`e${i}`} style={s.dayCell} />;
                const day = iso(view.y, view.m, d);
                const on = day === sel;
                const isToday = day === today;
                const off = out(day);
                return (
                  <View key={day} style={s.dayCell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={friendlyDay(day)}
                      accessibilityState={{ selected: on, disabled: off }}
                      disabled={off}
                      onPress={() => choose(day)}
                      style={({ pressed }) => [
                        s.day,
                        isToday && !on && s.tileNow,
                        on && s.tileOn,
                        pressed && !on && { backgroundColor: colors.primarySoft },
                        off && { opacity: 0.25 },
                      ]}
                    >
                      <Text
                        maxFontSizeMultiplier={MAX_FONT_SCALE}
                        style={[
                          s.dayText,
                          on && { color: colors.onPrimary },
                          isToday && !on && { color: colors.primary },
                        ]}
                      >
                        {d}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </>
        )}
        {optional && value ? (
          <Pressable
            accessibilityRole="button"
            style={s.clear}
            onPress={() => {
              onChange('');
              setOpen(false);
            }}
          >
            <Text style={s.clearText}>Clear</Text>
          </Pressable>
        ) : null}
      </PickerSheet>
    </>
  );
}

const s = StyleSheet.create({
  // the same label and box size as Field (ui.tsx) so a date sits level with a text box beside it
  label: { fontSize: 13, fontWeight: '700', color: '#3D4C43', marginBottom: 8 },
  box: {
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    minHeight: 53,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  // the same as PField (pharmacy kit)
  phLabel: { fontSize: 13, fontWeight: '700', color: pc.inkSoft, marginBottom: 8 },
  phBox: {
    minHeight: 53,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  value: { flex: 1, fontSize: 16, color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 6 },

  scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 8,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    marginTop: 4,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  close: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },

  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  quick: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  quickOn: { backgroundColor: colors.primary },
  quickText: { fontSize: 13.5, fontWeight: '700', color: colors.primary },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  stepBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  stepTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stepText: { fontSize: 17, fontWeight: '800', color: colors.text },

  mGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  mTile: {
    width: '31.5%',
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mText: { fontSize: 15, fontWeight: '700', color: colors.text },
  tileNow: { borderColor: colors.primary, borderWidth: 1.5 },
  tileOn: { backgroundColor: colors.primary, borderColor: colors.primary },

  week: { flexDirection: 'row', marginBottom: 4 },
  weekText: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  days: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  day: {
    flex: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  dayText: { fontSize: 15, fontWeight: '600', color: colors.text },

  clear: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 18, marginTop: 4 },
  clearText: { color: colors.danger, fontWeight: '700', fontSize: 14 },
});
