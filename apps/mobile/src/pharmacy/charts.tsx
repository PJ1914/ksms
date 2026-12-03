import { StyleSheet, Text, View } from 'react-native';
import { pc } from './theme';

/** Charts drawn with plain views, so they look the same on web, Android and iOS and add no dependency. */

const compact = (n: number): string =>
  n >= 10_000_000
    ? `${(n / 10_000_000).toFixed(1)}Cr`
    : n >= 100_000
      ? `${(n / 100_000).toFixed(1)}L`
      : n >= 1000
        ? `${(n / 1000).toFixed(1)}k`
        : String(Math.round(n));

export interface BarDatum {
  label: string;
  value: number;
  /** Shown above the tallest bar and under the touch target; defaults to the compact value. */
  note?: string;
}

/** Vertical bars, one per period. The best bar is the strong colour and today (the last bar) is outlined. */
export function BarChart({
  data,
  height = 130,
  tone = pc.teal,
}: {
  data: BarDatum[];
  height?: number;
  tone?: string;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const best = data.reduce((b, d, i) => (d.value > (data[b]?.value ?? -1) ? i : b), 0);
  const dense = data.length > 14;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Bar chart. ${data.map((d) => `${d.label} ${d.note ?? compact(d.value)}`).join(', ')}`}
    >
      <View style={[s.plot, { height }]}>
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <View key={g} style={[s.grid, { bottom: g * (height - 18) + 18 }]} />
        ))}
        <View style={s.bars}>
          {data.map((d, i) => {
            const h = d.value <= 0 ? 3 : Math.max(6, (d.value / max) * (height - 38));
            return (
              <View key={`${d.label}-${i}`} style={s.col}>
                {!dense && d.value > 0 ? (
                  <Text style={[s.val, i === best && { color: pc.tealDark, fontWeight: '800' }]}>
                    {compact(d.value)}
                  </Text>
                ) : (
                  <View style={{ height: 14 }} />
                )}
                <View
                  style={{
                    width: dense ? '70%' : '62%',
                    height: h,
                    borderRadius: 8,
                    backgroundColor: d.value <= 0 ? pc.line : i === best ? tone : pc.mint,
                    borderWidth: i === data.length - 1 && d.value > 0 ? 2 : 0,
                    borderColor: pc.tealDark,
                  }}
                />
              </View>
            );
          })}
        </View>
      </View>
      <View style={s.axis}>
        {data.map((d, i) => (
          <Text
            key={`${d.label}-${i}`}
            style={[
              s.tick,
              dense && i % 5 !== 0 && i !== data.length - 1 && { opacity: 0 },
              i === data.length - 1 && { color: pc.tealDark, fontWeight: '800' },
            ]}
          >
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

export interface RankDatum {
  label: string;
  value: number;
  right: string;
  sub?: string;
}

/** Horizontal bars ranked from the biggest, each with its amount on the right. */
export function RankBars({ data, tone = pc.teal }: { data: RankDatum[]; tone?: string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <View style={{ gap: 12 }}>
      {data.map((d, i) => (
        <View key={`${d.label}-${i}`}>
          <View style={s.rankHead}>
            <Text numberOfLines={1} style={s.rankLabel}>
              <Text style={s.rankNo}>{i + 1} </Text>
              {d.label}
            </Text>
            <Text style={s.rankRight}>{d.right}</Text>
          </View>
          <View style={s.track}>
            <View
              style={{
                width: `${Math.max(3, (d.value / max) * 100)}%`,
                height: '100%',
                borderRadius: 6,
                backgroundColor: i === 0 ? tone : pc.mint,
              }}
            />
          </View>
          {d.sub ? <Text style={s.sub}>{d.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

export interface Segment {
  label: string;
  value: number;
  color: string;
  right?: string;
}

/** One stacked bar for a split (how people paid, prescription versus over the counter), with a legend. */
export function SplitBar({ data, total }: { data: Segment[]; total?: number }) {
  const sum = total ?? data.reduce((a, d) => a + d.value, 0);
  const live = data.filter((d) => d.value > 0);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Split. ${live.map((d) => `${d.label} ${Math.round((d.value / (sum || 1)) * 100)} percent`).join(', ')}`}
    >
      <View style={s.split}>
        {live.length === 0 ? (
          <View style={{ flex: 1, backgroundColor: pc.line }} />
        ) : (
          live.map((d) => (
            <View key={d.label} style={{ flex: d.value, backgroundColor: d.color }} />
          ))
        )}
      </View>
      <View style={{ marginTop: 12, gap: 8 }}>
        {(live.length > 0 ? live : data).map((d) => (
          <View key={d.label} style={s.legendRow}>
            <View style={[s.dot, { backgroundColor: d.color }]} />
            <Text style={s.legendLabel}>{d.label}</Text>
            <Text style={s.legendPct}>
              {sum > 0 ? `${Math.round((d.value / sum) * 100)}%` : '0%'}
            </Text>
            {d.right ? <Text style={s.legendRight}>{d.right}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A small up or down arrow with the change against the period before. */
export function Delta({ percent }: { percent: string | null }) {
  if (percent === null) return <Text style={s.deltaNone}>No earlier period to compare</Text>;
  const p = Number(percent);
  const up = p >= 0;
  return (
    <View style={[s.delta, { backgroundColor: up ? pc.tealSoft : pc.coralSoft }]}>
      <Text style={{ color: up ? pc.tealDark : pc.coral, fontWeight: '800', fontSize: 12.5 }}>
        {up ? '▲' : '▼'} {Math.abs(p).toFixed(1)}% vs earlier
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  plot: { position: 'relative', justifyContent: 'flex-end' },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: pc.line },
  bars: { flexDirection: 'row', alignItems: 'flex-end', flex: 1, paddingBottom: 18 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  val: { fontSize: 10.5, color: pc.muted, fontWeight: '700', marginBottom: 3, height: 14 },
  axis: { flexDirection: 'row', marginTop: 4 },
  tick: { flex: 1, textAlign: 'center', fontSize: 10.5, color: pc.muted, fontWeight: '700' },
  rankHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
    gap: 8,
  },
  rankLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: pc.ink },
  rankNo: { color: pc.muted, fontWeight: '800' },
  rankRight: { fontSize: 14, fontWeight: '800', color: pc.ink },
  track: { height: 10, borderRadius: 6, backgroundColor: pc.bg, overflow: 'hidden' },
  sub: { fontSize: 11.5, color: pc.muted, marginTop: 3 },
  split: { flexDirection: 'row', height: 18, borderRadius: 9, overflow: 'hidden', gap: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { flex: 1, fontSize: 13.5, fontWeight: '700', color: pc.ink },
  legendPct: { fontSize: 13, color: pc.muted, fontWeight: '700', width: 40, textAlign: 'right' },
  legendRight: {
    fontSize: 13.5,
    fontWeight: '800',
    color: pc.ink,
    minWidth: 80,
    textAlign: 'right',
  },
  delta: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  deltaNone: { fontSize: 12, color: pc.muted },
});
