import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { getData, patchData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, ErrorText, Field, KeyValue, SectionTitle } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';

interface SupplierAgri {
  sourceCertificateRef: string | null;
  returnWindowDays: number | null;
}

/** The company's source certificate (Form O) and how long before expiry it takes stock back. */
export function SupplierAgriCard({ supplierId }: { supplierId: string }) {
  const { can } = useAuth();
  const s = useLoad<SupplierAgri>(
    () => getData<SupplierAgri>(`/agri/suppliers/${supplierId}`),
    [supplierId],
  );
  const [ref, setRef] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setRef(s.data?.sourceCertificateRef ?? '');
    setDays(s.data?.returnWindowDays?.toString() ?? '');
  }, [s.data]);

  const daysOk = days === '' || (/^\d{1,3}$/.test(days) && Number(days) <= 730);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await patchData(`/agri/suppliers/${supplierId}`, {
        sourceCertificateRef: ref.trim() || null,
        returnWindowDays: days === '' ? null : Number(days),
      });
      setSaved(true);
      await s.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (!s.data) return <ErrorText message={s.error} />;
  return (
    <>
      <SectionTitle>Certificate and returns</SectionTitle>
      <Card>
        {can('agri.manage') ? (
          <>
            <Field
              label="Source certificate (Form O) reference"
              value={ref}
              onChangeText={setRef}
              maxLength={80}
            />
            <Field
              label="Takes stock back up to how many days before expiry"
              value={days}
              onChangeText={setDays}
              keyboardType="number-pad"
              error={daysOk ? null : 'Enter days from 0 to 730'}
              hint="For example 60. Leave empty if they do not take returns."
            />
            <ErrorText message={error} />
            {saved ? (
              <Text style={{ color: colors.success, fontWeight: '700' }}>Saved.</Text>
            ) : null}
            <Button
              title="Save"
              variant="secondary"
              busy={busy}
              disabled={!daysOk}
              onPress={() => void save()}
            />
          </>
        ) : (
          <>
            <KeyValue label="Source certificate" value={s.data.sourceCertificateRef ?? '-'} />
            <KeyValue
              label="Return window"
              value={
                s.data.returnWindowDays === null
                  ? '-'
                  : `${s.data.returnWindowDays} days before expiry`
              }
            />
          </>
        )}
      </Card>
    </>
  );
}
