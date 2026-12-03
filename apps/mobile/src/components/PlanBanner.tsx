import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/colors';

/**
 * Tells the owner when the plan is about to end or has ended. Uses the server's own count of days left (from
 * sign-in or "Refresh my account"), never the phone's clock. Silent for healthy plans.
 */
export function PlanBanner() {
  const { profile, can } = useAuth();
  const s = profile?.subscription;
  if (!s || !can('organization.manage')) return null;
  const days = s.daysLeft;
  let text: string | null = null;
  let bad = false;
  if (s.state === 'GRACE') {
    text = `Your plan has ended. ${s.graceDaysLeft ?? 0} day(s) left before the app locks.`;
    bad = true;
  } else if (s.state === 'EXPIRED') {
    text = 'Your plan has ended. Renew to keep billing.';
    bad = true;
  } else if (s.state === 'TRIAL' && days !== null && days <= 5) {
    text = `Free trial ends in ${Math.max(days, 0)} day(s).`;
  } else if (s.state === 'ACTIVE' && days !== null && days <= 7) {
    text = `Your plan ends in ${Math.max(days, 0)} day(s).`;
  }
  if (!text) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/plan')}
      style={{
        backgroundColor: bad ? colors.dangerSoft : colors.warningSoft,
        borderRadius: 14,
        padding: 12,
        marginBottom: 12,
      }}
    >
      <Text
        style={{ color: bad ? colors.danger : colors.warning, fontWeight: '700', fontSize: 14 }}
      >
        {text} Tap to see your plan.
      </Text>
    </Pressable>
  );
}
