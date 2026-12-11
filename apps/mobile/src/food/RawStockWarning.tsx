import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { getData } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Card } from '@/components/ui';
import { colors } from '@/theme/colors';

interface Warning {
  productId: string;
  message: string;
}

/** Home warning: a raw item went below zero, so a purchase was probably not entered. */
export function RawStockWarning() {
  const { isFood, can } = useAuth();
  const [rows, setRows] = useState<Warning[]>([]);
  const allowed = isFood && can('stock.read');
  useEffect(() => {
    if (!allowed) return;
    getData<Warning[]>('/food/warnings')
      .then(setRows)
      .catch(() => setRows([]));
  }, [allowed]);
  if (!allowed || rows.length === 0) return null;
  return (
    <Card tint="tomato">
      {rows.slice(0, 3).map((w) => (
        <Text key={w.productId} style={{ color: colors.danger, fontWeight: '700', fontSize: 15 }}>
          {w.message}
        </Text>
      ))}
    </Card>
  );
}
