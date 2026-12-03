import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { query } from '@/api/client';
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
import { ListFooter } from '@/components/ListFooter';
import { usePagedList } from '@/hooks/useLoad';
import { useSubmit } from '@/hooks/useSubmit';
import { colors } from '@/theme/colors';
import { formatINR } from '@/utils/currency';
import { formatDateTime } from '@/utils/format';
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

/** Money paid to suppliers, newest first. A payment made by mistake is reversed with an opposite entry. */
export default function SupplierPaymentsScreen() {
  const { can } = useAuth();
  const list = usePagedList<Row>(
    can('supplier.read') ? `/supplier-payments${query({})}` : null,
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
                      Paid by mistake? This adds an opposite entry and puts the amount back on what
                      you owe. Nothing is deleted.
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
