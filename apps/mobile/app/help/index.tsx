import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Text } from 'react-native';
import { getData } from '@/api/client';
import {
  Badge,
  Button,
  Card,
  Choice,
  EmptyState,
  ErrorText,
  Field,
  ListRow,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { useSubmit } from '@/hooks/useSubmit';
import { colors } from '@/theme/colors';
import { formatDateTime } from '@/utils/format';

interface Contact {
  phone: string | null;
  whatsapp: string | null;
  hours: string | null;
  whatsappUrl: string | null;
}
export interface Ticket {
  id: string;
  label: string;
  category: string;
  status: string;
  subject: string;
  lastMessageAt: string;
}

const CATEGORIES = [
  { key: 'HOW_TO', label: 'How do I…' },
  { key: 'BUG', label: 'Something is wrong' },
  { key: 'BILLING', label: 'Plan / payment' },
  { key: 'OTHER', label: 'Other' },
] as const;
const TONE: Record<string, 'good' | 'warn' | 'bad' | 'neutral'> = {
  OPEN: 'warn',
  IN_PROGRESS: 'warn',
  WAITING_CUSTOMER: 'bad',
  RESOLVED: 'good',
  CLOSED: 'neutral',
};

/** Help & support: call or WhatsApp us, ask for a call back, raise a ticket and follow its replies. */
export default function HelpScreen() {
  const contact = useLoad(() => getData<Contact>('/support/contact'), []);
  const tickets = useLoad(() => getData<Ticket[]>('/support/tickets'), []);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['key']>('HOW_TO');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [window, setWindow] = useState('');
  const create = useSubmit();
  const call = useSubmit();
  const [notice, setNotice] = useState<string | null>(null);
  const c = contact.data;

  async function send() {
    if (subject.trim().length < 3 || message.trim().length < 1)
      return create.setError('Add a short subject and your message.');
    const r = await create.run('/support/tickets', {
      category,
      subject: subject.trim(),
      message: message.trim(),
    });
    if (r) {
      setSubject('');
      setMessage('');
      setNotice('Sent. We will reply here.');
      void tickets.reload();
    }
  }
  async function callback() {
    const r = await call.run('/support/callback', { phone: phone.trim(), window: window.trim() });
    if (r) {
      setNotice('Done. We will call you back.');
      void tickets.reload();
    }
  }

  return (
    <Screen onRefresh={() => void tickets.reload(true)} refreshing={tickets.refreshing}>
      <Stack.Screen options={{ title: 'Help & support' }} />
      {notice ? (
        <Card tint="green">
          <Text style={{ color: colors.success, fontWeight: '700' }}>{notice}</Text>
        </Card>
      ) : null}
      <Card>
        {contact.loading && !c ? (
          <Loading />
        ) : (
          <>
            {c?.hours ? (
              <Text style={{ color: colors.textMuted, marginBottom: 10 }}>{c.hours}</Text>
            ) : null}
            {c?.phone ? (
              <Button
                title={`Call ${c.phone}`}
                icon="call"
                onPress={() => void Linking.openURL(`tel:${c.phone}`)}
              />
            ) : null}
            {c?.whatsappUrl ? (
              <>
                <Text style={{ height: 8 }} />
                <Button
                  title="WhatsApp us"
                  icon="logo-whatsapp"
                  variant="secondary"
                  onPress={() => void Linking.openURL(c.whatsappUrl!)}
                />
              </>
            ) : null}
            {!c?.phone && !c?.whatsappUrl ? (
              <Text style={{ color: colors.textMuted }}>Send us a message below.</Text>
            ) : null}
          </>
        )}
      </Card>

      <SectionTitle>Ask a question</SectionTitle>
      <Card>
        <Choice options={CATEGORIES} value={category} onChange={setCategory} />
        <Field label="Subject" value={subject} onChangeText={setSubject} />
        <Field label="Your message" value={message} onChangeText={setMessage} multiline />
        <ErrorText message={create.error} />
        <Button title="Send" icon="send" onPress={send} busy={create.busy} />
      </Card>

      <SectionTitle>Call me back</SectionTitle>
      <Card>
        <Field
          label="Mobile number"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
        <Field
          label="Good time to call"
          value={window}
          onChangeText={setWindow}
          hint="For example: today 4 to 6 pm"
        />
        <ErrorText message={call.error} />
        <Button
          title="Request a call"
          variant="secondary"
          onPress={callback}
          busy={call.busy}
          disabled={phone.length < 10 || window.trim().length < 2}
        />
      </Card>

      <SectionTitle>My tickets</SectionTitle>
      <ErrorText message={tickets.error} />
      {(tickets.data ?? []).length === 0 && !tickets.loading ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="No tickets yet"
          note="Your questions and our replies appear here."
        />
      ) : (
        (tickets.data ?? []).map((t) => (
          <ListRow
            key={t.id}
            title={t.subject}
            subtitle={`${t.label} · ${formatDateTime(t.lastMessageAt)}`}
            right={
              <Badge
                text={t.status.replace('_', ' ').toLowerCase()}
                tone={TONE[t.status] ?? 'neutral'}
              />
            }
            onPress={() => router.push({ pathname: '/help/[id]', params: { id: t.id } })}
          />
        ))
      )}
    </Screen>
  );
}
