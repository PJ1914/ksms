import { useRef } from 'react';
import type { PurchaseLineForm } from '@ksms/validation';
import { getData, newKey, query } from '@/api/client';
import type { ProductDetail, ProductRow } from '@/api/types';
import { expiryFromTyped } from '@/pharmacy/stock-text';
import { matchProducts, type VoiceCommand } from './parse';
import type { VoiceLine, VoiceProduct } from './receive-voice';
import { useLineVoice } from './useLineVoice';

export interface PurchaseMeta {
  units: { unitId: string; unitCode: string; factorToBase: string }[];
  baseUnitCode: string;
  tracked: boolean;
}
interface PurchaseVoiceProduct extends VoiceProduct {
  meta: PurchaseMeta;
}
type Line = VoiceLine<PurchaseVoiceProduct>;

/** This form has no MRP, free or GST box; "price" here means what was paid. */
function forPurchase(commands: VoiceCommand[]): VoiceCommand[] {
  return commands.flatMap((c): VoiceCommand[] => {
    if (c.type !== 'number') return [c];
    if (c.field === 'sell') return [{ ...c, field: 'cost' }];
    return c.field === 'quantity' || c.field === 'cost' || c.field === 'discount' ? [c] : [];
  });
}

/** Voice for "New purchase": the shared line filling, translated to and from this form's lines. */
export function usePurchaseVoice({
  lines,
  setLines,
  meta,
  setMeta,
  onError,
}: {
  lines: PurchaseLineForm[];
  setLines: (lines: PurchaseLineForm[]) => void;
  meta: Record<string, PurchaseMeta>;
  setMeta: (update: (m: Record<string, PurchaseMeta>) => Record<string, PurchaseMeta>) => void;
  onError: (message: string) => void;
}) {
  const metaRef = useRef(meta);
  metaRef.current = { ...metaRef.current, ...meta };

  const toVoice = (l: PurchaseLineForm): Line => {
    const m = metaRef.current[l.key];
    return {
      uid: l.key,
      med: {
        id: l.productId,
        name: l.name,
        units: (m?.units ?? []).map((u) => ({
          unitId: u.unitId,
          code: u.unitCode,
          isPurchaseUnit: true,
        })),
        meta: m ?? { units: [], baseUnitCode: '', tracked: false },
      },
      unitId: l.unitId,
      unitCode: l.unitCode,
      quantity: l.quantity,
      free: '',
      cost: l.unitCost,
      mrp: '',
      batch: l.batchNumber,
      expiry: l.expiryDate,
      mfd: '',
      discount: l.discount,
      gst: '',
    };
  };

  const fromVoice = (v: Line): PurchaseLineForm => ({
    key: v.uid,
    productId: v.med.id,
    name: v.med.name,
    unitId: v.unitId,
    unitCode: v.unitCode,
    quantity: v.quantity,
    unitCost: v.cost,
    discount: v.discount,
    // an item without batches keeps these empty, whatever was said
    batchNumber: v.med.meta.tracked ? v.batch : '',
    expiryDate: !v.med.meta.tracked
      ? ''
      : /^\d{2}\/\d{4}$/.test(v.expiry)
        ? (expiryFromTyped(v.expiry) ?? '')
        : v.expiry,
  });

  return useLineVoice<PurchaseVoiceProduct, Line>({
    lines: lines.map(toVoice),
    setLines: (next) => {
      const added = Object.fromEntries(next.map((v) => [v.uid, v.med.meta]));
      metaRef.current = { ...metaRef.current, ...added };
      setMeta((m) => ({ ...m, ...added }));
      setLines(next.map(fromVoice));
    },
    onError,
    adjust: forPurchase,
    deps: {
      find: async (name) => {
        const word = name.split(' ').find((x) => /^[a-z]{2,}$/.test(x)) ?? name;
        const rows = await getData<ProductRow[]>(
          `/products${query({ q: word, status: 'ACTIVE', pageSize: 30 })}`,
        );
        const matched = matchProducts(name, rows).slice(0, 8);
        return Promise.all(
          matched.map(async (row) => {
            const d = await getData<ProductDetail>(`/products/${row.id}`);
            const units = d.conversions.filter((c) => c.isPurchaseUnit);
            return {
              id: d.id,
              name: d.name,
              units: units.map((u) => ({
                unitId: u.unitId,
                code: u.unitCode,
                isPurchaseUnit: true,
              })),
              meta: {
                units: units.map((u) => ({
                  unitId: u.unitId,
                  unitCode: u.unitCode,
                  factorToBase: u.factorToBase,
                })),
                baseUnitCode: d.baseUnit.code,
                tracked: d.trackBatch || d.trackExpiry,
              },
            };
          }),
        );
      },
      newLine: (p) => {
        const first = p.units[0];
        if (!first) return null;
        return {
          uid: newKey(),
          med: p,
          unitId: first.unitId,
          unitCode: first.code,
          quantity: '',
          free: '',
          cost: '',
          mrp: '',
          batch: '',
          expiry: '',
          mfd: '',
          discount: '',
          gst: '',
        };
      },
    },
  });
}
