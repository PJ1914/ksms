import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { getData } from '@/api/client';
import { Badge, Button, Card, ErrorText, Field, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { useSubmit } from '@/hooks/useSubmit';
import { colors } from '@/theme/colors';
import { formatDateTime } from '@/utils/format';

interface Thread {
  id: string;
  label: string;
  subject: string;
  status: string;
  messages: { id: string; senderType: string; body: string; createdAt: string }[];
}

/** One support ticket: the whole conversation, and a box to reply. */
export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useLoad(() => getData<Thread>(`/support/tickets/${id}`), [id]);
  const [body, setBody] = useState('');
  const reply = useSubmit();
  const d = t.data;
  const closed = d?.status === 'CLOSED';

  async function send() {
    const r = await reply.run(`/support/tickets/${id}/messages`, { body: body.trim() });
    if (r) {
      setBody('');
      void t.reload();
    }
  }

  return (
    <Screen onRefresh={() => void t.reload(true)} refreshing={t.refreshing}>
      <Stack.Screen options={{ title: d?.label ?? 'Ticket' }} />
      {!d ? (
        t.loading ? (
          <Loading />
        ) : (
          <ErrorText message={t.error} />
        )
      ) : (
        <>
          <Card>
            <Text style={{ fontWeight: '800', fontSize: 17, color: colors.text }}>{d.subject}</Text>
            <View style={{ flexDirection: 'row', marginTop: 8 }}>
              <Badge
                text={d.status.replace('_', ' ').toLowerCase()}
                tone={d.status === 'RESOLVED' ? 'good' : d.status === 'CLOSED' ? 'neutral' : 'warn'}
              />
            </View>
          </Card>
          {d.messages.map((m) => {
            const mine = m.senderType === 'VENDOR' || m.senderType === 'STAFF';
            return (
              <View
                key={m.id}
                style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '88%' }}
              >
                <Card tint={mine ? 'green' : undefined}>
                  <Text style={{ color: colors.text }}>{m.body}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
                    {mine ? 'You' : 'Support'} · {formatDateTime(m.createdAt)}
                  </Text>
                </Card>
              </View>
            );
          })}
          {closed ? (
            <Text style={{ color: colors.textMuted, textAlign: 'center' }}>
              This ticket is closed. Please raise a new one.
            </Text>
          ) : (
            <Card>
              <Field label="Your reply" value={body} onChangeText={setBody} multiline />
              <ErrorText message={reply.error} />
              <Button
                title="Send reply"
                icon="send"
                onPress={send}
                busy={reply.busy}
                disabled={body.trim().length === 0}
              />
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
