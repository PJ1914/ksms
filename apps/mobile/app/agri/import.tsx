import { router, Stack } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Text } from 'react-native';
import { newKey, postData } from '@/api/client';
import { Button, Card, ErrorText, Field, LinkText, Screen, SectionTitle } from '@/components/ui';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { IMPORT_COLUMNS, parseAgriList, SAMPLE_LIST } from '@/agri/import-text';

interface Result {
  created: number;
  skipped: unknown[];
  failed: { row: number; name: string; message: string }[];
}

/** Add many products at once: paste a list from Excel or Google Sheets, or start from the sample. */
export default function AgriImportScreen() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const key = useRef(newKey());
  const parsed = useMemo(() => parseAgriList(text), [text]);
  const tooMany = parsed.rows.length > 300;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      setResult(
        await postData<Result>('/agri/products/import', { rows: parsed.rows }, key.current),
      );
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      key.current = newKey();
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        result ? (
          <Button title="Done" onPress={() => router.back()} />
        ) : (
          <Button
            title={`Add ${parsed.rows.length} ${parsed.rows.length === 1 ? 'product' : 'products'}`}
            busy={busy}
            disabled={parsed.rows.length === 0 || tooMany}
            onPress={() => void send()}
          />
        )
      }
    >
      <Stack.Screen options={{ title: 'Import products' }} />
      <ErrorText message={error} />
      {result ? (
        <Card>
          <Text style={{ fontWeight: '800', color: colors.text }}>
            {result.created} added, {result.skipped.length} already there, {result.failed.length}{' '}
            could not be added
          </Text>
          {result.failed.map((f) => (
            <Text key={f.row} style={{ color: colors.danger, marginTop: 4 }}>
              Row {f.row} · {f.name}: {f.message}
            </Text>
          ))}
        </Card>
      ) : (
        <>
          <Card>
            <Text style={{ color: colors.textMuted, marginBottom: 8 }}>
              Columns: {IMPORT_COLUMNS.join(', ')}. Only name and kind are needed. Separate several
              crops with a semicolon. Names already in your shop are skipped.
            </Text>
            <LinkText
              title="Fill in a sample list of 40 common items"
              onPress={() => setText(SAMPLE_LIST)}
            />
            <Text style={{ color: colors.textMuted, marginTop: 6 }}>
              The sample has no brand names. Check the GST rates before you add it.
            </Text>
          </Card>
          <Field
            label="Your list"
            value={text}
            onChangeText={setText}
            multiline
            autoCapitalize="none"
          />
          {text.trim() ? (
            <>
              <SectionTitle>{`${parsed.rows.length} ready, ${parsed.problems.length} with problems`}</SectionTitle>
              {tooMany ? <ErrorText message="Paste at most 300 at a time." /> : null}
              {parsed.problems.slice(0, 8).map((p) => (
                <Text key={p.line} style={{ color: colors.danger, marginBottom: 2 }}>
                  Line {p.line}: {p.message}
                </Text>
              ))}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
