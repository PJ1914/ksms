import { Stack } from 'expo-router';
import { getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Card,
  EmptyState,
  ErrorText,
  KeyValue,
  Loading,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useLoad } from '@/hooks/useLoad';
import { formatDate } from '@/utils/format';

interface PlanDetail {
  state: 'ACTIVE' | 'TRIAL' | 'GRACE' | 'EXPIRED' | 'LOCKED';
  planName: string | null;
  endsAt: string | null;
  daysLeft: number | null;
  graceDaysLeft: number | null;
  limits: { maxBranches: number | null; maxUsers: number | null };
  events: {
    id: string;
    type: string;
    months: number | null;
    oldEndsAt: string | null;
    newEndsAt: string | null;
    createdAt: string;
    plan: { name: string } | null;
  }[];
}

const TONE = {
  ACTIVE: 'good',
  TRIAL: 'warn',
  GRACE: 'warn',
  EXPIRED: 'bad',
  LOCKED: 'bad',
} as const;
const LABEL: Record<string, string> = {
  GRANTED: 'Plan given',
  EXTENDED: 'Extended',
  PLAN_CHANGED: 'Plan changed',
  LOCKED: 'Locked',
  UNLOCKED: 'Unlocked',
  TRIAL_STARTED: 'Free trial started',
  PAYMENT: 'Payment received',
  REFUND: 'Refund',
};

/** My plan: which plan, when it ends, what it allows, and its history. Read from the server. */
export default function PlanScreen() {
  const { can } = useAuth();
  const plan = useLoad(() => getData<PlanDetail>('/subscription'), []);
  const p = plan.data;
  return (
    <Screen onRefresh={() => void plan.reload(true)} refreshing={plan.refreshing}>
      <Stack.Screen options={{ title: 'My plan' }} />
      {!can('organization.manage') ? (
        <EmptyState
          icon="lock-closed-outline"
          title="Only the owner can see the plan"
          note="Ask the shop owner."
        />
      ) : plan.loading && !p ? (
        <Loading />
      ) : !p ? (
        <ErrorText message={plan.error ?? 'Could not load the plan.'} />
      ) : (
        <>
          <Card>
            <Badge
              text={
                p.state === 'GRACE' ? 'Grace period' : p.state[0] + p.state.slice(1).toLowerCase()
              }
              tone={TONE[p.state]}
            />
            <KeyValue label="Plan" value={p.planName ?? 'No plan'} bold />
            <KeyValue label="Ends on" value={p.endsAt ? formatDate(p.endsAt.slice(0, 10)) : '-'} />
            <KeyValue
              label="Days left"
              value={p.daysLeft === null ? '-' : String(Math.max(p.daysLeft, 0))}
              tone={p.daysLeft !== null && p.daysLeft <= 7 ? 'danger' : undefined}
            />
            {p.state === 'GRACE' ? (
              <KeyValue
                label="Grace days left"
                value={String(p.graceDaysLeft ?? 0)}
                tone="danger"
              />
            ) : null}
          </Card>
          <SectionTitle>What the plan allows</SectionTitle>
          <Card>
            <KeyValue
              label="Branches"
              value={p.limits.maxBranches === null ? 'Unlimited' : String(p.limits.maxBranches)}
            />
            <KeyValue
              label="People who can sign in"
              value={p.limits.maxUsers === null ? 'Unlimited' : String(p.limits.maxUsers)}
            />
          </Card>
          <SectionTitle>History</SectionTitle>
          {p.events.length === 0 ? (
            <EmptyState icon="time-outline" title="No history yet" />
          ) : (
            p.events.map((e) => (
              <Card key={e.id}>
                <KeyValue
                  label={LABEL[e.type] ?? e.type}
                  value={formatDate(e.createdAt.slice(0, 10))}
                  bold
                />
                {e.plan ? <KeyValue label="Plan" value={e.plan.name} tone="muted" /> : null}
                {e.newEndsAt ? (
                  <KeyValue
                    label="Now ends"
                    value={formatDate(e.newEndsAt.slice(0, 10))}
                    tone="muted"
                  />
                ) : null}
              </Card>
            ))
          )}
        </>
      )}
    </Screen>
  );
}
