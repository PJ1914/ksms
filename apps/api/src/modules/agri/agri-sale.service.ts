import { Injectable } from '@nestjs/common';
import { DomainError } from '../../common/errors/domain.error';
import { todayInIndia } from '../../common/utils/dates';
import type { Db } from '../../database/db.types';
import type { Prisma } from '../../generated/prisma/client';
import { readAgriSettings } from './agri.service';
import { checkPosReceipt, harvestDueDate, needsFarmer } from './domain/agri-rules';

export interface AgriLineInfo {
  kind: string;
  composition: string | null;
  manufacturer: string | null;
  isSubsidised: boolean;
}

export interface AgriBill {
  /** Details of the agri products on the bill, by product id. */
  info: Map<string, AgriLineInfo>;
  /** The cleaned PoS receipt number (upper case), or null. */
  posReceiptNo: string | null;
  /** When the credit on this bill falls due; null when the bill is fully paid. */
  harvestDueDate: Date | null;
  /** The farmer's village, frozen on the invoice. */
  village: string | null;
}

/**
 * The agri rules of a bill, run inside the bill's own transaction: who must be named, the PoS receipt number
 * (never an Aadhaar number), the harvest due date of the credit, and the details frozen on each line.
 * A shop that is not an agri shop never reaches this.
 */
@Injectable()
export class AgriSaleService {
  async prepare(
    tx: Db,
    org: { id: string; settings: Prisma.JsonValue | null },
    bill: {
      productIds: string[];
      customer: { id: string; village: string | null } | null;
      credit: { gt(n: number): boolean };
      posReceiptNo?: string;
      harvestDueDate?: string;
    },
  ): Promise<AgriBill> {
    const settings = readAgriSettings(org.settings);
    const today = todayInIndia();

    const rows = bill.productIds.length
      ? await tx.productAgriDetails.findMany({
          where: { organizationId: org.id, productId: { in: [...new Set(bill.productIds)] } },
          select: {
            productId: true,
            kind: true,
            composition: true,
            manufacturer: true,
            isSubsidised: true,
          },
        })
      : [];
    const info = new Map<string, AgriLineInfo>(rows.map((r) => [r.productId, r]));

    // the PoS receipt: never an Aadhaar number; required for subsidised fertilizer when the shop says so
    const pos = checkPosReceipt(bill.posReceiptNo);
    if (!pos.ok) throw new DomainError(pos.code, pos.message);
    const subsidised = rows.filter((r) => r.isSubsidised);
    if (subsidised.length > 0 && settings.requirePosReceipt && !pos.value) {
      throw new DomainError(
        'POS_RECEIPT_REQUIRED',
        'Enter the government PoS receipt number for the subsidised fertilizer on this bill',
        { products: subsidised.length },
      );
    }

    // a named farmer with a village for the lines the inspector asks about
    const restricted = rows.filter(needsFarmer);
    if (restricted.length > 0 && settings.requireFarmer) {
      if (!bill.customer) {
        throw new DomainError(
          'FARMER_REQUIRED',
          'Choose the farmer (name and village) for subsidised fertilizer and pesticide bills',
        );
      }
      if (!bill.customer.village || !bill.customer.village.trim()) {
        throw new DomainError(
          'FARMER_VILLAGE_REQUIRED',
          'Add the farmer’s village before billing subsidised fertilizer or pesticide',
          { customerId: bill.customer.id },
        );
      }
    }

    // harvest due date: only for credit; defaults to the end of the season; never in the past
    let due: Date | null = null;
    if (bill.credit.gt(0)) {
      const wanted = bill.harvestDueDate ?? harvestDueDate(today, settings.seasons);
      if (wanted < today) {
        throw new DomainError('DUE_DATE_IN_PAST', 'The harvest due date cannot be in the past');
      }
      due = new Date(`${wanted}T00:00:00Z`);
    }

    return {
      info,
      posReceiptNo: pos.value,
      harvestDueDate: due,
      village: bill.customer?.village?.trim() || null,
    };
  }
}
