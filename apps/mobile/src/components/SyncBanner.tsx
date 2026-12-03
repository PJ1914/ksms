import { router } from 'expo-router';
import { MAX_FONT_SCALE, useLayout } from '@/components/ui';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSync } from '@/sync/SyncProvider';
import { colors } from '@/theme/colors';
import { formatDateTime } from '@/utils/format';

/** Compact status pill showing offline/syncing/pending/failed state. Tapping opens `/sync`. */
export function SyncBanner({
  inTopBar = false,
  always = false,
}: {
  inTopBar?: boolean;
  /** Show the calm "Synced" state too (the notifications screen); otherwise it appears only when something needs a look. */
  always?: boolean;
}) {
  const { mode } = useLayout();
  const { syncState, stats } = useSync();

  if (!always && !inTopBar && mode !== 'phone') return null;

  const hasFailed = stats.failedOutbox > 0;
  const hasPending = stats.pendingOutbox > 0;
  const isOffline = syncState === 'offline';
  const isSyncing = syncState === 'syncing';

  // Desktop: stay quiet unless a held bill is waiting or failed. The browser build has no
  // offline database, so "offline" there only means the local cache could not sync.
  if (!always && mode !== 'phone' && !hasFailed && !hasPending) return null;

  // Everything is fine: say nothing. The bar only appears when something needs a look (offline, failed or waiting bills).
  if (!always && !hasFailed && !hasPending && !isOffline) return null;

  let bg: string = colors.primarySoft;
  let border: string = colors.primarySoft;
  let fg: string = colors.success;
  let icon: React.ComponentProps<typeof Ionicons>['name'] = 'cloud-done-outline';
  let title = stats.lastSyncedAt ? `Synced · ${formatDateTime(stats.lastSyncedAt)}` : 'Online';

  if (hasFailed) {
    bg = colors.dangerSoft;
    border = colors.dangerSoft;
    fg = colors.danger;
    icon = 'alert-circle-outline';
    title = `${stats.failedOutbox} held bill${stats.failedOutbox === 1 ? '' : 's'} failed to sync · Tap to review`;
  } else if (isOffline) {
    bg = colors.warningSoft;
    border = colors.warningSoft;
    fg = colors.warning;
    icon = 'cloud-offline-outline';
    title = hasPending
      ? `Offline · ${stats.pendingOutbox} held bill${stats.pendingOutbox === 1 ? '' : 's'} waiting`
      : 'Offline · Using saved data';
  } else if (isSyncing) {
    icon = 'sync-outline';
    fg = colors.primary;
    title = 'Syncing catalog and held bills…';
  } else if (hasPending) {
    bg = colors.warningSoft;
    border = colors.warningSoft;
    fg = colors.warning;
    icon = 'cloud-upload-outline';
    title = `${stats.pendingOutbox} held bill${stats.pendingOutbox === 1 ? '' : 's'} waiting to upload`;
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/sync')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: bg,
        borderColor: border,
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 12,
        minHeight: inTopBar ? 44 : 40,
        marginBottom: inTopBar ? 0 : 14,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        <Ionicons name={icon} size={18} color={fg} />
        <Text
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={{ color: fg, fontWeight: '600', fontSize: 13, flex: 1 }}
          numberOfLines={1}
        >
          {title}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={fg} />
    </Pressable>
  );
}
