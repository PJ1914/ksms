import { DateField } from '@/components/DatePicker';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type CartPrescription, prescriptionProblem } from '@ksms/validation';
import { getData, query } from '@/api/client';
import { Button, ErrorText, Field } from '@/components/ui';
import { colors } from '@/theme/colors';
import { todayInIndia } from '@/utils/today';
import { Sheet } from './kit';

const blank = (): CartPrescription => ({
  prescriberName: '',
  prescriberRegNo: '',
  patientName: '',
  patientAddress: '',
  prescriptionDate: todayInIndia(),
});

/**
 * The doctor and patient for a bill with Schedule C, H, H1 or X medicines. Doctors seen before are offered as
 * you type, so a regular doctor is one tap.
 */
export function RxSheet({
  visible,
  value,
  onSave,
  onClose,
}: {
  visible: boolean;
  value: CartPrescription | null | undefined;
  onSave: (rx: CartPrescription) => void;
  onClose: () => void;
}) {
  const [rx, setRx] = useState<CartPrescription>(value ?? blank());
  const [problem, setProblem] = useState<string | null>(null);
  const [docs, setDocs] = useState<{ id: string; name: string; registrationNo: string | null }[]>(
    [],
  );

  useEffect(() => {
    if (visible) {
      setRx(value ?? blank());
      setProblem(null);
    }
  }, [visible]); // only when it opens: typing must not be reset

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      getData<typeof docs>(
        `/pharmacy/prescribers${query({ q: rx.prescriberName.trim() || undefined })}`,
      )
        .then(setDocs)
        .catch(() => setDocs([]));
    }, 250);
    return () => clearTimeout(t);
  }, [visible, rx.prescriberName]);

  const set = (k: keyof CartPrescription) => (v: string) => {
    setProblem(null);
    setRx((r) => ({ ...r, [k]: v }));
  };
  const save = () => {
    const bad = prescriptionProblem(rx, todayInIndia());
    if (bad) return setProblem(bad);
    onSave(rx);
  };
  const suggestions = docs.filter(
    (d) => d.name.toLowerCase() !== rx.prescriberName.trim().toLowerCase(),
  );

  return (
    <Sheet
      visible={visible}
      title="Prescription"
      onClose={onClose}
      footer={<Button title="Save prescription" icon="checkmark" onPress={save} />}
    >
      <Text style={styles.note}>
        Needed for Schedule C, H, H1 and X medicines. It is written to the registers with the bill.
      </Text>
      <Field
        label="Doctor's name"
        value={rx.prescriberName}
        onChangeText={set('prescriberName')}
        autoCapitalize="words"
        placeholder="e.g. Dr. Rao"
      />
      {suggestions.length > 0 ? (
        <View style={styles.chips}>
          {suggestions.slice(0, 6).map((d) => (
            <Pressable
              key={d.id}
              accessibilityRole="button"
              onPress={() =>
                setRx((r) => ({
                  ...r,
                  prescriberName: d.name,
                  prescriberRegNo: d.registrationNo ?? '',
                }))
              }
              style={styles.chip}
            >
              <Text style={styles.chipText}>{d.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field
        label="Doctor's registration no. (optional)"
        value={rx.prescriberRegNo}
        onChangeText={set('prescriberRegNo')}
      />
      <Field
        label="Patient's name"
        value={rx.patientName}
        onChangeText={set('patientName')}
        autoCapitalize="words"
      />
      <Field
        label="Patient's address"
        value={rx.patientAddress}
        onChangeText={set('patientAddress')}
        multiline
      />
      <DateField
        label="Prescription date"
        value={rx.prescriptionDate}
        onChange={set('prescriptionDate')}
        max={todayInIndia()}
        quick="past"
      />
      <ErrorText message={problem} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { color: colors.textMuted, fontSize: 13, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -4, marginBottom: 12 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  chipText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
