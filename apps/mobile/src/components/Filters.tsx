import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, ErrorText, Field, MAX_FONT_SCALE } from '@/components/ui';
import { colors, radius } from '@/theme/colors';
import {
  DATE_PRESETS,
  type FilterSection,
  type FilterValues,
  activeFilterCount,
  amountProblem,
  clearAllFilters,
  clearFilter,
  customDateProblem,
  filterChips,
  multiKeys,
  toggleMulti,
} from '@/utils/filters';
import { haptic } from '@/utils/haptics';

/**
 * The filter row under a search box: a "Filters" button (with how many are on) and a chip for each active filter
 * that removes it with one tap. The button opens a sheet with every option; nothing changes until "Show results".
 */
export function FilterBar({
  sections,
  values,
  onChange,
}: {
  sections: readonly FilterSection[];
  values: FilterValues;
  onChange: (values: FilterValues) => void;
}) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(sections, values);
  const chips = filterChips(sections, values);
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.bar}
        contentContainerStyle={styles.barContent}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={count ? `Filters, ${count} on` : 'Sort and filter'}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [
            styles.filterBtn,
            count > 0 && styles.filterBtnOn,
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="options-outline" size={18} color={count ? colors.surface : colors.text} />
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.filterText, count > 0 && { color: colors.surface }]}
          >
            {count ? `Filters · ${count}` : 'Sort & filter'}
          </Text>
        </Pressable>
        {chips.map((c) => (
          <Pressable
            key={c.key}
            accessibilityRole="button"
            accessibilityLabel={`Remove filter ${c.label}`}
            onPress={() => {
              haptic('tap');
              onChange(clearFilter(sections, values, c.key));
            }}
            style={({ pressed }) => [styles.chip, pressed && { opacity: 0.8 }]}
          >
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.chipText} numberOfLines={1}>
              {c.label}
            </Text>
            <Ionicons name="close" size={16} color={colors.primary} />
          </Pressable>
        ))}
      </ScrollView>
      {open ? (
        <FilterSheet
          sections={sections}
          values={values}
          onClose={() => setOpen(false)}
          onApply={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function FilterSheet({
  sections,
  values,
  onApply,
  onClose,
}: {
  sections: readonly FilterSection[];
  values: FilterValues;
  onApply: (v: FilterValues) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<FilterValues>(values);
  // typed dates for "Choose dates", per date section
  const [custom, setCustom] = useState<Record<string, { from: string; to: string }>>(() => {
    const out: Record<string, { from: string; to: string }> = {};
    for (const s of sections) {
      if (s.kind !== 'date') continue;
      const v = values[s.key] ?? 'any';
      const [, from = '', to = ''] = v.startsWith('custom:') ? v.split(':') : [];
      out[s.key] = { from, to };
    }
    return out;
  });
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: string, v: string) => {
    setProblem(null);
    setDraft((d) => ({ ...d, [key]: v }));
  };
  const isCustom = (key: string) => (draft[key] ?? '').startsWith('custom');

  function apply() {
    const out = { ...draft };
    for (const s of sections) {
      if (s.kind === 'date' && isCustom(s.key)) {
        const c = custom[s.key] ?? { from: '', to: '' };
        const bad = customDateProblem(c.from, c.to);
        if (bad) return setProblem(`${s.title}: ${bad}`);
        out[s.key] = `custom:${c.from.trim()}:${c.to.trim()}`;
      }
      if (s.kind === 'amount') {
        const bad = amountProblem(out[s.key] ?? '');
        if (bad) return setProblem(`${s.title}: ${bad}`);
        out[s.key] = (out[s.key] ?? '').trim();
      }
    }
    haptic('tap');
    onApply(out);
  }

  // the sort order comes first, as in shopping apps
  const rank = (s: FilterSection) => (s.kind === 'choice' && s.sort ? 0 : 1);
  const sorted = [...sections].sort((a, b) => rank(a) - rank(b));
  const anyOn =
    activeFilterCount(sections, draft) > 0 ||
    sections.some((s) => s.kind === 'date' && isCustom(s.key));

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Close filters" style={{ flex: 1 }} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: 12 + insets.bottom }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
              Sort & filter
            </Text>
            {anyOn ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  setProblem(null);
                  setDraft(clearAllFilters(sections, draft));
                  setCustom((c) =>
                    Object.fromEntries(Object.keys(c).map((k) => [k, { from: '', to: '' }])),
                  );
                }}
              >
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.clear}>
                  Clear all
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={10}
              onPress={onClose}
            >
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 8 }}
          >
            {sorted.map((s) => (
              <View key={s.key} style={styles.section}>
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionTitle}>
                  {s.title}
                  {s.kind === 'multi' ? '  (choose one or more)' : ''}
                </Text>
                {s.kind === 'amount' ? (
                  <Field
                    label=""
                    prefix="₹"
                    value={draft[s.key] ?? ''}
                    onChangeText={(v) => set(s.key, v)}
                    keyboardType="decimal-pad"
                    placeholder={s.placeholder ?? 'Any amount'}
                    accessibilityLabel={s.title}
                  />
                ) : (
                  <View style={styles.options}>
                    {(s.kind === 'date' ? DATE_PRESETS : s.options).map((o) => {
                      const v = draft[s.key] ?? '';
                      const multi = s.kind === 'multi';
                      const on = multi
                        ? multiKeys(v).includes(o.key)
                        : s.kind === 'date' && o.key === 'custom'
                          ? isCustom(s.key)
                          : v === o.key;
                      return (
                        <Pressable
                          key={o.key}
                          accessibilityRole={multi ? 'checkbox' : 'radio'}
                          accessibilityState={multi ? { checked: on } : { selected: on }}
                          onPress={() => set(s.key, multi ? toggleMulti(v, o.key) : o.key)}
                          style={[styles.option, on && styles.optionOn]}
                        >
                          {on ? (
                            <Ionicons name="checkmark" size={16} color={colors.surface} />
                          ) : null}
                          <Text
                            maxFontSizeMultiplier={MAX_FONT_SCALE}
                            style={[styles.optionText, on && { color: colors.surface }]}
                          >
                            {o.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {s.kind === 'date' && isCustom(s.key) ? (
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    {(['from', 'to'] as const).map((end) => (
                      <View key={end} style={{ flex: 1 }}>
                        <Field
                          label={end === 'from' ? 'From' : 'To'}
                          value={custom[s.key]?.[end] ?? ''}
                          onChangeText={(t) => {
                            setProblem(null);
                            setCustom((c) => ({
                              ...c,
                              [s.key]: { from: '', to: '', ...c[s.key], [end]: t },
                            }));
                          }}
                          placeholder="YYYY-MM-DD"
                          keyboardType="numbers-and-punctuation"
                          maxLength={10}
                        />
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>

          <ErrorText message={problem} />
          <Button title="Show results" icon="checkmark" onPress={apply} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, flexShrink: 0, minHeight: 46, marginBottom: 12 },
  barContent: { gap: 8, alignItems: 'center', paddingRight: 8 },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterBtnOn: { backgroundColor: colors.text, borderColor: colors.text },
  filterText: { fontSize: 14, fontWeight: '700', color: colors.text },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 10,
    minHeight: 40,
    maxWidth: 240,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.primary, flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '88%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: colors.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginBottom: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 6 },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.text },
  clear: { fontSize: 15, fontWeight: '700', color: colors.primary },
  section: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 10 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { fontSize: 14, fontWeight: '600', color: colors.text },
});
