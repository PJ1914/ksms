import { useEffect, useState } from 'react';
import { PButton } from './kit';

/** Long lists draw this many rows first; the rest come on demand, so the screen opens fast. */
export const PAGE_ROWS = 50;

/** How many rows of a long list to draw; starts again at one page whenever `resetKey` changes. */
export function useShown(resetKey: unknown) {
  const [shown, setShown] = useState(PAGE_ROWS);
  useEffect(() => setShown(PAGE_ROWS), [resetKey]);
  return { shown, more: () => setShown((n) => n + PAGE_ROWS) };
}

export function ShowMore({
  total,
  shown,
  onPress,
}: {
  total: number;
  shown: number;
  onPress: () => void;
}) {
  if (shown >= total) return null;
  return (
    <PButton
      title={`Show ${Math.min(PAGE_ROWS, total - shown)} more (${total - shown} left)`}
      variant="soft"
      onPress={onPress}
    />
  );
}
