import { router, type Href } from 'expo-router';
import { Text } from 'react-native';
import { getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import {
  Card,
  ErrorText,
  Hero,
  LinkText,
  ListRow,
  Loading,
  QuickActions,
  Screen,
  SectionTitle,
  Stats,
  TabHeader,
} from '@/components/ui';
import { PlanBanner } from '@/components/PlanBanner';
import { useLoad } from '@/hooks/useLoad';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { todayInIndia } from '@/utils/today';
import { dueLabel, farmersLabel } from './rules';
import type { AgriHomeData } from './types';

const go = (href: string) => router.push(href as Href);

/** Home of a fertilizer, seeds and pesticides shop: today's sales, dues at harvest and what needs attention. */
export function AgriHome() {
  const { profile, branch, can } = useAuth();
  const today = todayInIndia();
  const h = useLoad<AgriHomeData | null>(
    () => (can('stock.read') ? getData<AgriHomeData>('/agri/home') : Promise.resolve(null)),
    [branch?.id],
    `agri-home:${branch?.id}`,
  );
  const d = h.data;
  return (
    <>
      <TabHeader title={profile?.organization.name ?? 'Home'} subtitle={branch?.name} />
      <Screen onRefresh={() => void h.reload(true)} refreshing={h.refreshing}>
        <PlanBanner />
        <ErrorText message={h.error} />
        {h.loading && !d && can('stock.read') ? <Loading /> : null}
        {d ? (
          <Hero
            label="Today's sales"
            value={formatINR(d.todaySales)}
            sub={`${d.todayBills} ${d.todayBills === 1 ? 'bill' : 'bills'}`}
          />
        ) : null}
        <QuickActions
          actions={[
            {
              label: 'New bill',
              icon: 'add',
              primary: true,
              hidden: !can('sale.create'),
              onPress: () => go('/sale/new'),
            },
            {
              label: 'Receive stock',
              icon: 'download-outline',
              hidden: !can('purchase.create'),
              onPress: () => go('/pharmacy/receive'),
            },
            {
              label: 'Crop kits',
              icon: 'leaf-outline',
              hidden: !can('product.read'),
              onPress: () => go('/agri/kits'),
            },
            {
              label: 'Dues',
              icon: 'cash-outline',
              hidden: !can('customer.read'),
              onPress: () => go('/agri/dues'),
            },
            {
              label: 'Stock board',
              icon: 'easel-outline',
              hidden: !can('agri.register.read'),
              onPress: () => go('/agri/board'),
            },
          ]}
        />
        {d && !d.hasLicence ? (
          <ListRow
            title="Add your licence numbers"
            subtitle="They are printed on every bill."
            icon="shield-checkmark-outline"
            tint="mango"
            onPress={() => go('/agri/licences')}
          />
        ) : null}
        {d && d.licenceWarnings.length > 0 ? (
          <ListRow
            title={
              d.licenceWarnings.some((l) => l.expired)
                ? 'A licence has expired'
                : 'A licence expires soon'
            }
            subtitle={d.licenceWarnings
              .map((l) => (l.validUntil ? `${l.number} · valid to ${l.validUntil}` : l.number))
              .join(', ')}
            icon="alert-circle-outline"
            tint="tomato"
            onPress={() => go('/agri/licences')}
          />
        ) : null}
        {d ? (
          <>
            <Stats
              items={[
                {
                  label: 'Due at harvest this month',
                  value: formatINR(d.duesAtHarvestThisMonth),
                  tint: 'mango',
                },
                { label: 'Low stock items', value: String(d.lowStockCount), tint: 'blue' },
                {
                  label: 'Expiring this month',
                  value: String(d.expiringThisMonthBatches),
                  tint: 'mango',
                },
                { label: 'Expired batches', value: String(d.expiredBatches), tint: 'tomato' },
              ]}
            />
            {can('agri.register.read') && d.returnWindow.batches > 0 ? (
              <ListRow
                title={`${d.returnWindow.batches} batches can still go back to the company`}
                subtitle={`${formatINR(d.returnWindow.value)} at cost. The return window closes soon.`}
                icon="return-down-back-outline"
                tint="mango"
                onPress={() => go('/agri/expiry?months=3')}
              />
            ) : null}
            {can('agri.register.read') && d.expiredBatches > 0 ? (
              <ListRow
                title="Expired stock on the shelf"
                subtitle={`${formatINR(d.expiredValue)} at cost. Return or write off.`}
                icon="hourglass-outline"
                tint="tomato"
                onPress={() => go('/agri/expiry?months=0')}
              />
            ) : null}
            {can('customer.read') ? (
              <>
                <SectionTitle
                  action={<LinkText title="All villages" onPress={() => go('/agri/dues')} />}
                >
                  Villages with the most due
                </SectionTitle>
                {d.topVillages.length === 0 ? (
                  <Card>
                    <Text style={{ color: colors.textMuted }}>No farmer owes anything.</Text>
                  </Card>
                ) : (
                  d.topVillages.map((v) => (
                    <ListRow
                      key={v.village}
                      title={v.village}
                      subtitle={`${farmersLabel(v.farmers)} · ${dueLabel(v.nextDueDate, today)}`}
                      right={formatINR(v.totalDue)}
                      icon="location-outline"
                      tint={v.overdue ? 'tomato' : 'green'}
                      onPress={() => go(`/agri/dues?village=${encodeURIComponent(v.village)}`)}
                    />
                  ))
                )}
              </>
            ) : null}
          </>
        ) : null}
      </Screen>
    </>
  );
}
