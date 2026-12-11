import { useMemo } from 'react';
import { View } from 'react-native';
import { qrMatrix } from '@/food/qr';

/** A QR code drawn as rows of squares. Black on white with a quiet zone, so any phone camera reads it. */
export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const matrix = useMemo(() => qrMatrix(value), [value]);
  const quiet = 4;
  const cells = matrix.length + quiet * 2;
  const cell = size / cells;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="QR code for this table"
      style={{ width: size, height: size, backgroundColor: '#fff', padding: cell * quiet }}
    >
      {matrix.map((row, y) => (
        <View key={y} style={{ flexDirection: 'row', height: cell }}>
          {row.map((on, x) => (
            <View
              key={x}
              style={{ width: cell, height: cell, backgroundColor: on ? '#000' : '#fff' }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
