import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData } from '@/api/client';
import { Card, Choice, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { PdfButton, qty } from '@/agri/parts';
import { kindLabel } from '@/agri/rules';
import type { BoardRow } from '@/agri/types';

const SHOW = [
  { key: 'fertilizer', label: 'Fertilizer only' },
  { key: 'seeds', label: '+ Seeds' },
  { key: 'all', label: '+ Seeds and pesticides' },
] as const;

/** Today's opening stock and price of each fertilizer, which the shop must display (FCO clause 4). */
export default function StockBoardScreen() {
  const [show, setShow] = useState<(typeof SHOW)[number]['key']>('fertilizer');
  const params =
    show === 'fertilizer' ? '' : show === 'seeds' ? '?seeds=true' : '?seeds=true&pesticides=true';
  const r = useLoad(
    () => getData<{ date: string; rows: BoardRow[] }>(`/agri/board${params}`),
    [params],
  );
  const rows = r.data?.rows ?? [];
  return (
    <Screen onRefresh={() => void r.reload(true)} refreshing={r.refreshing}>
      <Stack.Screen options={{ title: 'Stock board' }} />
      <Choice options={SHOW} value={show} onChange={setShow} />
      <PdfButton
        path={`/agri/board/pdf${params}`}
        name={`stock-board-${r.data?.date ?? 'today'}.pdf`}
      />
      <ErrorText message={r.error} />
      {r.loading && !r.data ? <Loading /> : null}
      {r.data && rows.length === 0 ? (
        <EmptyState
          icon="easel-outline"
          title="Nothing to show"
          note="Add your fertilizers and receive stock first."
        />
      ) : null}
      {rows.map((x) => (
        <Card key={x.productId}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{x.name}</Text>
              <Text style={{ color: colors.textMuted }}>{kindLabel(x.kind)}</Text>
              <Text style={{ color: colors.text, marginTop: 4 }}>
                Opening today: {qty(x.openingStock)} {x.unit} · now {qty(x.inStock)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.primary }}>
                {x.mrp ? formatINR(x.mrp) : x.pricePerUnit ? formatINR(x.pricePerUnit) : '-'}
              </Text>
              <Text style={{ color: colors.textMuted }}>
                {x.mrp && x.mrpPack
                  ? `MRP per ${qty(x.mrpPack)} ${x.unit}`
                  : x.pricePerUnit
                    ? `per ${x.unit}`
                    : 'No price'}
              </Text>
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
