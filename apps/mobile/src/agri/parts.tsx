import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData } from '@/api/client';
import { Button, Card, ErrorText, ListRow, SearchBox } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { openServerPdf } from '@/pharmacy/open-pdf';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { kindLabel } from './rules';
import type { SearchHit } from './types';

/** "Print or share" for a server-made PDF, with its own error line. */
export function PdfButton({
  path,
  name,
  disabled,
}: {
  path: string;
  name: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setError(null);
    try {
      if (!(await openServerPdf(path, name))) setError('This device cannot share files.');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ marginBottom: 10 }}>
      <ErrorText message={error} />
      <Button
        title="Print or share PDF"
        icon="print-outline"
        variant="secondary"
        busy={busy}
        disabled={disabled}
        onPress={() => void open()}
      />
    </View>
  );
}

/** Search the shop's agri products by name, composition or crop, and pick one. */
export function ProductPicker({ onPick }: { onPick: (p: SearchHit) => void }) {
  const [text, setText] = useState('');
  const q = text.trim();
  const found = useLoad<SearchHit[]>(
    () =>
      q.length < 2
        ? Promise.resolve([])
        : getData<SearchHit[]>(`/agri/search?q=${encodeURIComponent(q)}&limit=8`),
    [q],
  );
  return (
    <View>
      <SearchBox value={text} onChangeText={setText} placeholder="Name, composition or crop" />
      <ErrorText message={found.error} />
      {q.length >= 2 && !found.loading && (found.data ?? []).length === 0 ? (
        <Card>
          <Text style={{ color: colors.textMuted }}>No product matches.</Text>
        </Card>
      ) : null}
      {(found.data ?? []).map((p) => (
        <ListRow
          key={p.id}
          title={p.name}
          subtitle={[kindLabel(p.kind), p.genericName].filter(Boolean).join(' · ')}
          icon="leaf-outline"
          onPress={() => {
            setText('');
            onPick(p);
          }}
        />
      ))}
    </View>
  );
}

/** A quantity string without trailing zeros: "45.000" shows as "45". */
export const qty = (v: string) => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);
