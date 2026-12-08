import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { getData } from '@/api/client';
import { colors } from '@/theme/colors';
import {
  type CatalogueMedicine,
  catalogueReady,
  saltLine,
  searchPath,
  subtitle,
} from './catalogue';

const DEBOUNCE_MS = 150;
const CACHE_MS = 2 * 60_000;
const CACHE_MAX = 60;
/** Recent searches kept on the phone so retyping or backspacing is instant. Cleared when the app restarts. */
const recent = new Map<string, { at: number; results: CatalogueMedicine[] }>();

/** Call after adding medicines: cached results would still say "not in your shop". */
export const clearCatalogueCache = () => recent.clear();

/** Wakes the server and database (they sleep when idle) while the shop is still typing the first letters. */
export function warmCatalogue() {
  getData('/medicine-catalogue/status').catch(() => undefined);
}

/**
 * Debounced search of the shared medicine list. `failed` is set when the server could not search (for example
 * the list is not set up on this server yet), so the screen can say so instead of showing nothing.
 */
export function useCatalogueSearch(query: string, enabled = true, limit = 12) {
  const [results, setResults] = useState<CatalogueMedicine[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [searched, setSearched] = useState(false);
  useEffect(() => {
    setSearched(false);
    if (!enabled || !catalogueReady(query)) {
      setResults([]);
      setLoading(false);
      setFailed(false);
      return;
    }
    let stale = false;
    const cacheKey = `${query.trim().toLowerCase()}|${limit}`;
    const hit = recent.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      setResults(hit.results);
      setFailed(false);
      setSearched(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      getData<CatalogueMedicine[]>(searchPath(query, limit))
        .then((r) => {
          if (stale) return;
          if (recent.size >= CACHE_MAX) {
            const oldest = recent.keys().next().value;
            if (oldest !== undefined) recent.delete(oldest);
          }
          recent.set(cacheKey, { at: Date.now(), results: r });
          setResults(r);
          setFailed(false);
          setSearched(true);
        })
        .catch(() => {
          if (stale) return;
          setResults([]);
          setFailed(true);
          setSearched(true);
        })
        .finally(() => {
          if (!stale) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, enabled, limit]);
  return { results, loading, failed, searched };
}

/**
 * Suggestions under the brand-name box of New medicine: pick one to fill salt, strength, company, form and
 * pack. Nothing is saved until the shop presses Save.
 */
export function CatalogueSuggest({
  query,
  hidden,
  onPick,
}: {
  query: string;
  hidden?: boolean;
  onPick: (m: CatalogueMedicine) => void;
}) {
  const { results, loading, failed, searched } = useCatalogueSearch(query, !hidden, 6);
  useEffect(() => {
    if (!hidden) warmCatalogue();
  }, [hidden]);
  if (hidden || !catalogueReady(query)) return null;
  if (loading && results.length === 0) {
    return <ActivityIndicator style={{ marginTop: -6, marginBottom: 10 }} color={colors.primary} />;
  }
  if (failed) {
    return (
      <Text style={styles.empty}>
        The medicine list is not available right now. Type the details yourself.
      </Text>
    );
  }
  if (results.length === 0) {
    return searched ? (
      <Text style={styles.empty}>Not in the medicine list. Type the details yourself.</Text>
    ) : null;
  }
  return (
    <View style={styles.box} accessibilityLabel="Medicines from the medicine list">
      <Text style={styles.head}>From the medicine list — tap to fill the details</Text>
      {results.map((m) => (
        <Pressable
          key={m.id}
          accessibilityRole="button"
          accessibilityLabel={`Use ${m.name}`}
          onPress={() => onPick(m)}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primarySoft }]}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>
              {m.name}
            </Text>
            {m.salts.length ? (
              <Text style={styles.salt} numberOfLines={1}>
                {saltLine(m)}
              </Text>
            ) : null}
            <Text style={styles.sub} numberOfLines={1}>
              {subtitle(m)}
              {m.discontinued ? ' · discontinued' : ''}
            </Text>
          </View>
          {m.inShop ? (
            <Text style={styles.have}>In shop</Text>
          ) : m.scheduleSuggestion ? (
            <Text style={styles.sched}>{m.scheduleSuggestion.schedule}?</Text>
          ) : null}
          <Ionicons name="arrow-down-circle-outline" size={20} color={colors.primary} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: -8,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  head: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    minHeight: 48,
  },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  salt: { fontSize: 13, color: colors.text, marginTop: 1 },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  have: { fontSize: 12, fontWeight: '700', color: colors.success },
  sched: { fontSize: 12, fontWeight: '800', color: colors.warning },
  empty: { fontSize: 13, color: colors.textMuted, marginTop: -6, marginBottom: 12 },
});
