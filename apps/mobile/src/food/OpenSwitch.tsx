import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { getData, putData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Card, ErrorText } from '@/components/ui';
import { colors } from '@/theme/colors';
import { friendlyError } from '@/utils/errors';

interface Open {
  open: boolean;
  switchOn: boolean;
}

/** Home switch for the admin: Taking orders / Closed. A shop whose plan has expired shows Closed whatever this says. */
export function OpenSwitch() {
  const { can, isFood } = useAuth();
  const [state, setState] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allowed = isFood && can('table.manage');

  useEffect(() => {
    if (!allowed) return;
    getData<Open>('/ordering/open')
      .then(setState)
      .catch((e) => setError(friendlyError(e)));
  }, [allowed]);

  if (!allowed || !state) return error ? <ErrorText message={error} /> : null;

  async function flip(on: boolean) {
    setState((s) => (s ? { ...s, switchOn: on } : s));
    setError(null);
    try {
      setState(await putData<Open>('/ordering/open', { open: on }));
    } catch (e) {
      setError(friendlyError(e));
      setState((s) => (s ? { ...s, switchOn: !on } : s));
    }
  }

  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={styles.title}>{state.switchOn ? 'Taking orders' : 'Closed'}</Text>
          {state.switchOn && !state.open ? (
            <Text style={styles.note}>Closed for now: the shop plan needs attention.</Text>
          ) : null}
        </View>
        <Switch
          value={state.switchOn}
          onValueChange={(v) => void flip(v)}
          accessibilityLabel="Taking orders"
        />
      </View>
      <ErrorText message={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  note: { fontSize: 13, color: colors.danger },
});
