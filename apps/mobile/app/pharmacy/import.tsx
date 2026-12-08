import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { newKey, postData } from '@/api/client';
import { PButton, PCard, PError, PScreen, SectionHead } from '@/pharmacy/kit';
import { parseMedicineList } from '@/pharmacy/import-text';
import { pc } from '@/pharmacy/theme';
import { friendlyError } from '@/utils/errors';

interface Result {
  created: number;
  skipped: { row: number; name: string }[];
  failed: { row: number; name: string; message: string }[];
}

const EXAMPLE =
  'Brand\tSalt\tStrength\tForm\tPack\tSchedule\tGST\nCrocin 650\tParacetamol\t650 mg\tTablet\t15\tOTC\t12';

/** Add many medicines at once: copy the list from Excel or Google Sheets and paste it here. */
export default function ImportMedicinesScreen() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const key = useRef(newKey());
  const parsed = useMemo(() => parseMedicineList(text), [text]);
  const tooMany = parsed.rows.length > 300;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await postData<Result>(
        '/pharmacy/medicines/import',
        { rows: parsed.rows },
        key.current,
      );
      key.current = newKey();
      setResult(r);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PScreen
      title="Import medicines"
      subtitle="Paste a list from Excel or Google Sheets"
      max={880}
      footer={
        result ? (
          <PButton title="Done" icon="checkmark" onPress={() => router.back()} />
        ) : (
          <PButton
            title={`Add ${parsed.rows.length} medicine${parsed.rows.length === 1 ? '' : 's'}`}
            icon="cloud-upload"
            disabled={parsed.rows.length === 0 || tooMany}
            busy={busy}
            onPress={send}
          />
        )
      }
    >
      <PError message={error} />
      {result ? (
        <>
          <PCard tone="good">
            <Text style={{ color: pc.tealDark, fontWeight: '800', fontSize: 16 }}>
              {result.created} added
              {result.skipped.length ? `, ${result.skipped.length} already there` : ''}
              {result.failed.length ? `, ${result.failed.length} could not be added` : ''}
            </Text>
            <Text style={{ color: pc.muted, marginTop: 4 }}>
              Receive stock against them from the Medicines tab.
            </Text>
          </PCard>
          {result.failed.length > 0 ? (
            <>
              <SectionHead title="Could not be added" />
              <PCard>
                {result.failed.map((f) => (
                  <Text key={f.row} style={{ color: pc.coral, fontSize: 13, marginBottom: 4 }}>
                    Row {f.row} · {f.name}: {f.message}
                  </Text>
                ))}
              </PCard>
            </>
          ) : null}
        </>
      ) : (
        <>
          <PCard onPress={() => router.replace('/pharmacy/catalogue-add' as never)} tone="good">
            <Text style={{ color: pc.tealDark, fontWeight: '800' }}>
              No list to paste? Pick from the medicine list
            </Text>
            <Text style={{ color: pc.inkSoft, fontSize: 13, marginTop: 2 }}>
              Search by brand or salt and add many at once, with company, salt and pack filled in.
            </Text>
          </PCard>
          <PCard>
            <Text style={{ color: pc.inkSoft, fontSize: 13.5, lineHeight: 20 }}>
              Columns: Brand, Salt, Strength, Form, Pack, Manufacturer, Schedule, GST, HSN. A header
              row lets you use any order. Only Brand and Salt are needed. Names already in your shop
              are skipped, so pasting the same list twice is safe. Up to 300 at a time.
            </Text>
            <Text selectable style={{ color: pc.muted, fontSize: 12, marginTop: 8 }}>
              Example:{'\n'}
              {EXAMPLE}
            </Text>
          </PCard>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="Paste here"
            placeholderTextColor={pc.muted}
            autoCapitalize="none"
            autoCorrect={false}
            textAlignVertical="top"
            style={{
              minHeight: 200,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: pc.line,
              backgroundColor: '#fff',
              padding: 12,
              color: pc.ink,
              fontSize: 14,
            }}
          />
          {text.trim() ? (
            <PCard>
              <Text style={{ color: pc.ink, fontWeight: '800' }}>
                {parsed.rows.length} ready
                {parsed.problems.length ? ` · ${parsed.problems.length} with problems` : ''}
              </Text>
              {tooMany ? (
                <Text style={{ color: pc.coral, marginTop: 4 }}>Paste at most 300 at a time.</Text>
              ) : null}
              <View style={{ marginTop: 6 }}>
                {parsed.problems.slice(0, 8).map((p) => (
                  <Text key={p.line} style={{ color: pc.coral, fontSize: 13, marginBottom: 2 }}>
                    Line {p.line}: {p.message}
                  </Text>
                ))}
                {parsed.problems.length > 8 ? (
                  <Text style={{ color: pc.muted, fontSize: 13 }}>
                    and {parsed.problems.length - 8} more
                  </Text>
                ) : null}
              </View>
            </PCard>
          ) : null}
        </>
      )}
    </PScreen>
  );
}
