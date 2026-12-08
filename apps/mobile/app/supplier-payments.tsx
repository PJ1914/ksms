import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { getData, query } from '@/api/client';
import type { SupplierRow } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorText,
  Field,
  ListRow,
  Loading,
  Page,
} from '@/components/ui';
import { FilterBar } from '@/components/Filters';
import { ListFooter } from '@/components/ListFooter';
import { useLoad, usePagedList } from '@/hooks/useLoad';
import { useSubmit } from '@/hooks/useSubmit';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { type FilterSection, type FilterValues, filterDefaults } from '@/utils/filters';
import { formatDateTime } from '@/utils/format';
import { supplierPaymentQuery } from '@/utils/list-queries';
import { todayInIndia } from '@/utils/today';
import { FlatList } from 'react-native';

interface Row {
  id: string;
  receiptNumber: string | null;
  direction: 'IN' | 'OUT';
  status: string;
  method: string;
  amount: string;
  referenceNo: string | null;
  supplier: { id: string; name: string } | null;
  reversalOfId: string | null;
  paidAt: string;
}

const METHODS = [
  { key: 'all', label: 'All' },
  { key: 'CASH', label: 'Cash' },
  { key: 'UPI', label: 'UPI' },
  { key: 'CARD', label: 'Card' },
  { key: 'BANK_TRANSFER', label: 'Bank transfer' },
  { key: 'OTHER', label: 'Other' },
] as const;

/** Supplier, date and how it was paid. Suppliers come from the shop. */
function paymentSections(suppliers: SupplierRow[]): FilterSection[] {
  return [
    { kind: 'date', key: 'date', title: 'Date' },
    ...(suppliers.length
      ? [
          {
            kind: 'choice' as const,
            key: 'supplier',
            title: 'Supplier',
            default: 'all',
            options: [
              { key: 'all', label: 'All' },
              ...suppliers.map((x) => ({ key: x.id, label: x.name })),
            ],
          },
        ]
      : []),
    { kind: 'choice', key: 'method', title: 'Paid by', default: 'all', options: METHODS },
  ];
}

/** Money paid to suppliers, newest first. A payment made by mistake is reversed with an opposite entry. */
export default function SupplierPaymentsScreen() {
  const { can } = useAuth();
  const [filters, setFilters] = useState<FilterValues>({});
  const suppliers = useLoad(
    () =>
      can('supplier.read')
        ? getData<SupplierRow[]>('/suppliers?pageSize=100&sort=name&order=asc')
        : Promise.resolve([]),
    [],
  );
  const sections = useMemo(() => paymentSections(suppliers.data ?? []), [suppliers.data]);
  const values = { ...filterDefaults(sections), ...filters };
  const list = usePagedList<Row>(
    can('supplier.read')
      ? `/supplier-payments${query(supplierPaymentQuery(values, todayInIndia()))}`
      : null,
    25,
  );
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const reverse = useSubmit();

  async function doReverse(id: string) {
    // the idempotency key is kept by useSubmit, so a double tap never reverses twice
    const r = await reverse.run(`/supplier-payments/${id}/reverse`, { reason: reason.trim() });
    if (r) {
      setOpen(null);
      setReason('');
      void list.reload();
    }
  }

  return (
    <Page>
      <Stack.Screen options={{ title: 'Supplier payments' }} />
      <FilterBar sections={sections} values={values} onChange={setFilters} />
      <ErrorText message={list.error} />
      {list.loading && list.items.length === 0 ? (
        <Loading />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(p) => p.id}
          refreshing={list.refreshing}
          onRefresh={() => void list.reload(true)}
          onEndReached={() => void list.loadMore()}
          ListEmptyComponent={
            <EmptyState
              icon="cash-outline"
              title="No payments yet"
              note="Payments you make to suppliers appear here."
            />
          }
          ListFooterComponent={
            <ListFooter
              shown={list.items.length}
              total={list.meta?.total}
              loadingMore={list.loadingMore}
              onLoadMore={() => void list.loadMore()}
            />
          }
          renderItem={({ item: p }) => {
            const isReversal = !!p.reversalOfId;
            const reversed = p.status !== 'COMPLETED' && !isReversal;
            return (
              <View>
                <ListRow
                  title={p.supplier?.name ?? 'Supplier'}
                  subtitle={`${p.method.replace('_', ' ')} · ${formatDateTime(p.paidAt)}${p.receiptNumber ? ` · ${p.receiptNumber}` : ''}`}
                  right={formatINR(p.amount)}
                  rightSub={isReversal ? 'Reversal' : reversed ? 'Reversed' : undefined}
                  icon={isReversal ? 'return-down-back-outline' : 'cash-outline'}
                  onPress={
                    can('supplier.payment') && !isReversal && !reversed
                      ? () => {
                          setOpen(open === p.id ? null : p.id);
                          reverse.setError(null);
                        }
                      : undefined
                  }
                />
                {reversed ? <Badge text="Reversed" tone="bad" /> : null}
                {open === p.id ? (
                  <Card>
                    <Text style={{ color: colors.textMuted, marginBottom: 8 }}>
                      Paid by mistake? Reversing {formatINR(p.amount)} to{' '}
                      {p.supplier?.name ?? 'this supplier'} adds an opposite entry: what you owe
                      them goes back up by this amount, any bills it paid show as unpaid again, and
                      the cashbook gets a reversing line. Nothing is deleted, and it cannot be
                      reversed twice.
                    </Text>
                    <Field
                      label="Why? (at least 5 letters)"
                      value={reason}
                      onChangeText={setReason}
                    />
                    <ErrorText message={reverse.error} />
                    <Button
                      title="Reverse this payment"
                      variant="danger"
                      busy={reverse.busy}
                      disabled={reason.trim().length < 5}
                      onPress={() => doReverse(p.id)}
                    />
                  </Card>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </Page>
  );
}
