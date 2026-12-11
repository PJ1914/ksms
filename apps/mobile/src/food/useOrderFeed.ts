import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getData } from '@/api/client';
import { mergeOrders, nextSince, type KitchenOrder, type StaffOrder } from '@/food/order-logic';

const REFRESH_MS = 5000;

/** Runs `tick` now and every few seconds while the screen is in front. Stops when it is not. */
function useWhileFocused(tick: () => Promise<void>, ms: number) {
  const run = useRef(tick);
  run.current = tick;
  useFocusEffect(
    useCallback(() => {
      let stop = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const loop = async () => {
        await run.current();
        if (!stop) timer = setTimeout(() => void loop(), ms);
      };
      void loop();
      return () => {
        stop = true;
        if (timer) clearTimeout(timer);
      };
    }, [ms]),
  );
}

export interface Feed<T> {
  orders: T[];
  /** False after a refresh failed: the screen shows a red "Not connected" banner. */
  connected: boolean;
  loaded: boolean;
  reload: () => Promise<void>;
}

/** The counter list: the first load gets today's orders, then only what changed since (GET /orders?since=). */
export function useCounterFeed(): Feed<StaffOrder> {
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [connected, setConnected] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const since = useRef<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const q = since.current ? `?since=${encodeURIComponent(since.current)}` : '';
      const rows = await getData<StaffOrder[]>(`/orders${q}`);
      setOrders((cur) => {
        const merged = mergeOrders(cur, rows);
        since.current = nextSince([...cur, ...rows]);
        return merged;
      });
      setConnected(true);
      setLoaded(true);
    } catch {
      setConnected(false);
    }
  }, []);

  useWhileFocused(reload, REFRESH_MS);
  return { orders, connected, loaded, reload };
}

/**
 * The kitchen list is small, so every refresh replaces it. That way an order that was cancelled or served
 * elsewhere disappears, and a phone that was offline catches up with one answer.
 */
export function useKitchenFeed(): Feed<KitchenOrder> {
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [connected, setConnected] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      setOrders(await getData<KitchenOrder[]>('/kitchen/orders'));
      setConnected(true);
      setLoaded(true);
    } catch {
      setConnected(false);
    }
  }, []);

  useWhileFocused(reload, 4000);
  return { orders, connected, loaded, reload };
}

/** Re-renders every 30 seconds so "4 min" keeps counting. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
