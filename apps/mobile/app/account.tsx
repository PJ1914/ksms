import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, ErrorText, Field, KeyValue, Screen, SectionTitle } from '@/components/ui';
import { useSubmit } from '@/hooks/useSubmit';
import { colors } from '@/theme/colors';
import { showAlert } from '@/utils/alert';

/** My account: who I am, refresh my role and plan, and change my password. */
export default function AccountScreen() {
  const { profile, retry, signOut } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const change = useSubmit();

  const problem =
    next.length < 8
      ? 'The new password needs at least 8 characters.'
      : next !== again
        ? 'The two new passwords do not match.'
        : next === current
          ? 'The new password must be different from the old one.'
          : null;

  async function save() {
    if (problem) return change.setError(problem);
    const r = await change.run('/auth/change-password', {
      currentPassword: current,
      newPassword: next,
    });
    if (r !== null) {
      // the server signs this person out everywhere after a password change
      showAlert('Password changed', 'Please sign in again with the new password.');
      await signOut();
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'My account' }} />
      <Card>
        <KeyValue label="Name" value={profile?.user.fullName ?? ''} bold />
        <KeyValue label="Mobile" value={profile?.user.phone ?? '-'} />
        <KeyValue label="Role" value={profile?.role.name ?? ''} />
        <KeyValue label="Shop" value={profile?.organization.name ?? ''} />
      </Card>
      <Card>
        <Text style={{ color: colors.textMuted, marginBottom: 10 }}>
          If the owner changed your role, or your plan changed, refresh to see the new access now.
        </Text>
        <Button title="Refresh my account" variant="secondary" icon="refresh" onPress={retry} />
      </Card>

      <SectionTitle>Change password</SectionTitle>
      <Card>
        <Field
          label="Current password"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
        />
        <Field
          label="New password"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          hint="At least 8 characters"
        />
        <Field
          label="New password again"
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          autoCapitalize="none"
        />
        <ErrorText message={change.error} />
        <Button
          title="Change password"
          onPress={save}
          busy={change.busy}
          disabled={current.length === 0}
        />
        <Text style={{ color: colors.textMuted, marginTop: 10, fontSize: 12 }}>
          You will be signed out on every phone and sign in again with the new password.
        </Text>
      </Card>
    </Screen>
  );
}
