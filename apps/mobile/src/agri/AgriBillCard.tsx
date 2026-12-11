import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData, patchData } from '@/api/client';
import { Badge, Button, Card, ErrorText, Field, LinkText } from '@/components/ui';
import { DateField } from '@/components/DatePicker';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';
import { todayInIndia } from '@/utils/today';
import { posReceiptProblem } from './rules';

interface Farmer {
  id: string;
  name: string;
  village: string | null;
  balance: string;
  seasonEnds: string;
}
interface Kit {
  id: string;
  name: string;
  crop: string | null;
  isActive: boolean;
  items: { productName: string; quantity: string; unitCode: string }[];
}
interface KitLines {
  name: string;
  lines: {
    productId: string;
    productName: string;
    unitId: string;
    unitCode: string;
    quantity: string;
    inStock: boolean;
  }[];
}

export interface AgriBillInfo {
  posReceiptNo: string;
  harvestDueDate: string;
}

/**
 * What a farmer's bill needs beyond the items: the farmer's village, the government PoS receipt number for
 * subsidised fertilizer, when the credit falls due, and a shortcut to add a whole crop kit. The server checks
 * every one of these again; this card only makes them easy to fill in.
 */
export function AgriBillCard({
  customerId,
  onCredit,
  info,
  onInfo,
  onAddKit,
}: {
  customerId: string | null;
  /** Part of the bill is unpaid, so a harvest due date applies. */
  onCredit: boolean;
  info: AgriBillInfo;
  onInfo: (patch: Partial<AgriBillInfo>) => void;
  onAddKit: (lines: KitLines['lines']) => void;
}) {
  const today = todayInIndia();
  const farmer = useLoad<Farmer | null>(
    () => (customerId ? getData<Farmer>(`/agri/farmers/${customerId}`) : Promise.resolve(null)),
    [customerId],
  );
  const [village, setVillage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kitsOpen, setKitsOpen] = useState(false);
  const kits = useLoad<Kit[]>(
    () => (kitsOpen ? getData<Kit[]>('/agri/kits') : Promise.resolve([])),
    [kitsOpen],
  );
  const f = farmer.data;
  const posProblem = posReceiptProblem(info.posReceiptNo);

  async function saveVillage() {
    if (!customerId || village.trim().length < 2) return;
    setSaving(true);
    setError(null);
    try {
      await patchData(`/customers/${customerId}`, { village: village.trim() });
      setVillage('');
      await farmer.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function useKit(id: string) {
    setError(null);
    try {
      const k = await getData<KitLines>(`/agri/kits/${id}/lines`);
      onAddKit(k.lines);
      setKitsOpen(false);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <Card>
      <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text, marginBottom: 8 }}>
        Farmer and receipt
      </Text>

      {customerId ? (
        f ? (
          f.village ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 }}>
              <Badge text={`Village: ${f.village}`} tone="good" />
            </View>
          ) : (
            <View style={{ marginBottom: 8 }}>
              <Text style={{ color: colors.warning, marginBottom: 6 }}>
                This farmer has no village yet. Subsidised fertilizer and pesticide bills need it.
              </Text>
              <Field label="Village" value={village} onChangeText={setVillage} />
              <Button
                title="Save village"
                variant="secondary"
                busy={saving}
                disabled={village.trim().length < 2}
                onPress={() => void saveVillage()}
              />
            </View>
          )
        ) : null
      ) : (
        <Text style={{ color: colors.textMuted, marginBottom: 8 }}>
          Choose the farmer above to put the village on the bill and to give credit.
        </Text>
      )}

      <Field
        label="PoS receipt no. (subsidised fertilizer)"
        value={info.posReceiptNo}
        onChangeText={(t) => onInfo({ posReceiptNo: t })}
        autoCapitalize="characters"
        error={posProblem}
        hint="From the government PoS machine. Never type an Aadhaar number."
      />

      {onCredit ? (
        <DateField
          label="Credit due on (harvest)"
          value={info.harvestDueDate}
          onChange={(d) => onInfo({ harvestDueDate: d })}
          min={today}
          quick="future"
          optional
          hint={
            f
              ? `Leave empty for the end of the season (${f.seasonEnds}).`
              : 'Leave empty for the end of the season.'
          }
        />
      ) : null}

      <ErrorText message={error} />

      <LinkText
        title={kitsOpen ? 'Hide crop kits' : '+ Add a crop kit'}
        onPress={() => setKitsOpen((v) => !v)}
      />
      {kitsOpen ? (
        <View style={{ gap: 8, marginTop: 6 }}>
          {kits.loading ? <Text style={{ color: colors.textMuted }}>Loading kits...</Text> : null}
          {!kits.loading && (kits.data ?? []).filter((k) => k.isActive).length === 0 ? (
            <Text style={{ color: colors.textMuted }}>
              No kits yet. Make one in More, Crop kits.
            </Text>
          ) : null}
          {(kits.data ?? [])
            .filter((k) => k.isActive)
            .map((k) => (
              <View
                key={k.id}
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  padding: 10,
                }}
              >
                <Text style={{ fontWeight: '800', color: colors.text }}>{k.name}</Text>
                <Text style={{ color: colors.textMuted, marginBottom: 6 }} numberOfLines={2}>
                  {k.items.map((i) => `${i.productName} ${i.quantity} ${i.unitCode}`).join(' · ')}
                </Text>
                <Button
                  title="Put on the bill"
                  variant="secondary"
                  onPress={() => void useKit(k.id)}
                />
              </View>
            ))}
        </View>
      ) : null}
    </Card>
  );
}
