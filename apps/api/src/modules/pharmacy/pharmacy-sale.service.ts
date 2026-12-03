import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { AppException } from '../../common/errors/app.exception';
import { DomainError } from '../../common/errors/domain.error';
import { todayInIndia } from '../../common/utils/dates';
import type { Db } from '../../database/db.types';
import { needsPrescription, mrpPerBaseUnit, proRataPrice, specialRegisterFor } from './domain/mrp';
import type { PrescriptionDto } from './pharmacy.dto';

export interface BatchPricing {
  /** Batch that sells first (or the one the counter chose). */
  batchId: string;
  /** MRP of ONE base unit of the cheapest batch this line draws from: the line is never priced above any batch's MRP. */
  mrpPerBase: Decimal;
}

export interface SoldLine {
  itemId: string;
  productId: string;
  name: string;
  baseQuantity: Decimal;
  batchId: string | null;
}

/** Batch-MRP pricing at the counter and the prescription and register writes of a bill. */
@Injectable()
export class PharmacySaleService {
  /**
   * Which batches a line will draw from (FEFO, same order as the stock engine, or the chosen one) and the
   * lowest MRP per base unit among them. Throws when a batch has no MRP: a medicine cannot be priced without it.
   */
  async priceBatches(
    db: Db,
    org: { organizationId: string; branchId: string },
    productId: string,
    productName: string,
    baseQuantity: Decimal,
    chosenBatchId?: string,
  ): Promise<BatchPricing> {
    const today = new Date(`${todayInIndia()}T00:00:00Z`);
    const batches = await db.inventoryBatch.findMany({
      where: {
        organizationId: org.organizationId,
        branchId: org.branchId,
        productId,
        status: 'ACTIVE',
        quantityOnHand: { gt: 0 },
        ...(chosenBatchId ? { id: chosenBatchId } : {}),
        OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
      },
      orderBy: [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
    });
    if (batches.length === 0) {
      throw new DomainError(
        'NO_SALEABLE_BATCH',
        chosenBatchId
          ? `${productName}: that batch is not available (empty, expired or blocked)`
          : `${productName} has no saleable stock (nothing in stock, or all of it has expired)`,
        { productId },
      );
    }
    let need = baseQuantity;
    let lowest: Decimal | null = null;
    for (const b of batches) {
      if (need.lte(0)) break;
      if (!b.mrp || !b.mrpFactor) {
        throw new DomainError(
          'BATCH_MRP_MISSING',
          `${productName}: batch ${b.batchNumber} has no MRP. Add the MRP on the purchase or stock entry`,
          { productId, batchId: b.id },
        );
      }
      const per = mrpPerBaseUnit(b.mrp.toString(), b.mrpFactor.toString());
      if (!lowest || per.lt(lowest)) lowest = per;
      need = need.minus(b.quantityOnHand.toString());
    }
    return { batchId: batches[0]!.id, mrpPerBase: lowest! };
  }

  /**
   * A medicine line that would draw from batches with DIFFERENT MRPs is split into one bill line per batch, so
   * every line is priced at its own batch MRP (DPCO: never above the MRP of what was handed over). Lines in
   * one batch, lines with a chosen batch, and lines whose batch boundary falls inside a pack are left alone
   * (those are priced at the lowest MRP among the batches, which is never above any of them).
   * `sourceIndex` remembers which cart line each bill line came from so the app can total them back.
   */
  async splitByBatch<
    T extends { productId: string; unitId: string; quantity: string; batchId?: string },
  >(
    db: Db,
    org: { organizationId: string; branchId: string },
    items: T[],
    factorOf: (productId: string, unitId: string) => Decimal | null,
  ): Promise<(T & { sourceIndex: number })[]> {
    const out: (T & { sourceIndex: number })[] = [];
    const today = new Date(`${todayInIndia()}T00:00:00Z`);
    for (const [index, item] of items.entries()) {
      const factor = factorOf(item.productId, item.unitId);
      const keep = () => out.push({ ...item, sourceIndex: index });
      if (item.batchId || !factor) {
        keep();
        continue;
      }
      const batches = await db.inventoryBatch.findMany({
        where: {
          organizationId: org.organizationId,
          branchId: org.branchId,
          productId: item.productId,
          status: 'ACTIVE',
          quantityOnHand: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
        },
        orderBy: [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
      });
      // not a medicine, or no batch with an MRP: the normal path reports the problem
      if (batches.length === 0 || batches.some((b) => !b.mrp || !b.mrpFactor)) {
        keep();
        continue;
      }
      let need = new Decimal(item.quantity).times(factor);
      const parts: { batchId: string; base: Decimal; per: Decimal }[] = [];
      for (const b of batches) {
        if (need.lte(0)) break;
        const take = Decimal.min(need, new Decimal(b.quantityOnHand.toString()));
        parts.push({
          batchId: b.id,
          base: take,
          per: mrpPerBaseUnit(b.mrp!.toString(), b.mrpFactor!.toString()),
        });
        need = need.minus(take);
      }
      const distinct = new Set(parts.map((p) => p.per.toFixed(8)));
      // every part must be a whole number of sale units, or the split cannot be written as bill lines
      const whole = parts.every(
        (p) => p.base.div(factor).isInteger() || p.base.div(factor).mul(1000).isInteger(),
      );
      if (parts.length < 2 || distinct.size < 2 || !whole || need.gt(0)) {
        keep();
        continue;
      }
      for (const p of parts) {
        out.push({
          ...item,
          quantity: p.base.div(factor).toFixed(3),
          batchId: p.batchId,
          sourceIndex: index,
        });
      }
    }
    return out;
  }

  /** Drug details of the medicines on a bill (schedule, salt, manufacturer), one query. */
  async medicalInfo(db: Db, organizationId: string, productIds: string[]) {
    const rows = productIds.length
      ? await db.productDrugDetails.findMany({
          where: { organizationId, productId: { in: [...new Set(productIds)] } },
          select: { productId: true, schedule: true, genericName: true, manufacturer: true },
        })
      : [];
    return new Map(rows.map((r) => [r.productId, r]));
  }

  async scheduleXEnabled(db: Db, organizationId: string): Promise<boolean> {
    const org = await db.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { settings: true },
    });
    const p = (org.settings as { pharmacy?: { scheduleXEnabled?: boolean } } | null)?.pharmacy;
    return p?.scheduleXEnabled === true;
  }

  /** The price of a line: pro-rata MRP less the product's default discount; a typed price may only go DOWN. */
  priceLine(
    pricing: BatchPricing,
    baseQuantity: Decimal,
    defaultDiscountPercent: Decimal | null,
    typedGross: Decimal | null,
  ) {
    const { atMrp, price } = proRataPrice(pricing.mrpPerBase, baseQuantity, defaultDiscountPercent);
    if (typedGross && typedGross.gt(atMrp)) {
      throw new DomainError(
        'PRICE_ABOVE_MRP',
        `A medicine cannot be sold above its MRP (${atMrp.toFixed(2)} for this quantity)`,
        { mrpTotal: atMrp.toFixed(2), typed: typedGross.toFixed(2) },
      );
    }
    return { atMrp, price: typedGross ?? price };
  }

  /** Refuses Schedule X unless the branch switched it on and the biller may sell it. */
  assertMayDispense(
    schedules: string[],
    may: (key: string) => boolean,
    scheduleXEnabled: boolean,
  ): void {
    if (schedules.some(needsPrescription) && !may('pharmacy.dispense')) {
      throw new AppException(
        'FORBIDDEN',
        'Only a pharmacist may sell prescription medicines',
        403,
        {
          required: ['pharmacy.dispense'],
        },
      );
    }
    if (schedules.includes('X')) {
      if (!scheduleXEnabled) {
        throw new DomainError(
          'SCHEDULE_X_DISABLED',
          'Schedule X drugs are switched off for this shop',
        );
      }
      if (!may('pharmacy.schedule_x')) {
        throw new AppException('FORBIDDEN', 'You may not sell Schedule X drugs', 403, {
          required: ['pharmacy.schedule_x'],
        });
      }
    }
  }

  /** Next gap-free serial of a register. The counter row stays locked until the bill commits. */
  private async nextSerial(
    db: Db,
    organizationId: string,
    branchId: string,
    register: string,
  ): Promise<number> {
    const rows = await db.$queryRaw<{ n: number }[]>`
      INSERT INTO pharmacy_register_counters (organization_id, branch_id, register, next_number)
      VALUES (${organizationId}::uuid, ${branchId}::uuid, ${register}, 2)
      ON CONFLICT (branch_id, register)
      DO UPDATE SET next_number = pharmacy_register_counters.next_number + 1
      RETURNING next_number - 1 AS n`;
    return rows[0]!.n;
  }

  /**
   * Writes the prescription and the register entries of a finished bill, in the bill's own transaction.
   * Prescription register (RX) for every C/H/H1/X line, plus the H1 or X register for those lines.
   */
  async recordSale(
    tx: Db,
    ctx: { organizationId: string; branchId: string; actorId: string },
    sale: { id: string; saleNumber: string; date: string },
    lines: (SoldLine & {
      schedule: string;
      genericName: string | null;
      manufacturer: string | null;
      batchNumber: string | null;
      expiry: string | null;
    })[],
    prescription: PrescriptionDto | undefined,
  ): Promise<void> {
    const regulated = lines.filter((l) => needsPrescription(l.schedule));
    if (regulated.length === 0) return;
    if (!prescription) {
      throw new DomainError(
        'PRESCRIPTION_REQUIRED',
        'Enter the doctor, patient name and address and the prescription date for this bill',
        { products: regulated.map((l) => l.name) },
      );
    }
    const rxDate = prescription.prescriptionDate;
    if (rxDate > sale.date) {
      throw new DomainError(
        'PRESCRIPTION_DATE_INVALID',
        'The prescription date cannot be in the future',
      );
    }

    const pharmacist = await tx.branchPharmacist.findFirst({
      where: { organizationId: ctx.organizationId, branchId: ctx.branchId, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    let prescriber = await tx.prescriber.findFirst({
      where: {
        organizationId: ctx.organizationId,
        name: prescription.prescriberName,
        registrationNo: prescription.prescriberRegNo ?? null,
      },
      select: { id: true },
    });
    prescriber ??= await tx.prescriber.create({
      data: {
        organizationId: ctx.organizationId,
        name: prescription.prescriberName,
        registrationNo: prescription.prescriberRegNo ?? null,
      },
      select: { id: true },
    });
    await tx.prescription.create({
      data: {
        organizationId: ctx.organizationId,
        branchId: ctx.branchId,
        saleId: sale.id,
        prescriberId: prescriber.id,
        prescriberName: prescription.prescriberName,
        prescriberRegNo: prescription.prescriberRegNo ?? null,
        patientName: prescription.patientName,
        patientAddress: prescription.patientAddress,
        patientAge: prescription.patientAge ?? null,
        prescriptionDate: new Date(`${rxDate}T00:00:00Z`),
        pharmacistId: pharmacist?.id ?? null,
        createdById: ctx.actorId,
      },
    });

    // Fixed order (register, then line) so concurrent bills take the counter locks the same way.
    for (const register of ['RX', 'H1', 'X'] as const) {
      for (const l of regulated) {
        const special = specialRegisterFor(l.schedule);
        if (register !== 'RX' && special !== register) continue;
        const serial = await this.nextSerial(tx, ctx.organizationId, ctx.branchId, register);
        await tx.pharmacyRegisterEntry.create({
          data: {
            organizationId: ctx.organizationId,
            branchId: ctx.branchId,
            register,
            serial,
            kind: 'SUPPLY',
            entryDate: new Date(`${sale.date}T00:00:00Z`),
            saleId: sale.id,
            saleItemId: l.itemId,
            productId: l.productId,
            productName: l.name,
            genericName: l.genericName,
            batchNumber: l.batchNumber,
            expiryDate: l.expiry ? new Date(`${l.expiry}T00:00:00Z`) : null,
            manufacturer: l.manufacturer,
            quantity: l.baseQuantity.toFixed(3),
            prescriberName: prescription.prescriberName,
            patientName: prescription.patientName,
            patientAddress: prescription.patientAddress,
            billNumber: sale.saleNumber,
            createdById: ctx.actorId,
          },
        });
      }
    }
  }

  /**
   * A cancelled or returned bill adds REVERSAL entries (negative quantity) beside the original ones; nothing is
   * edited or deleted. `fraction` limits a return to the returned base quantity of one item.
   */
  async reverseSale(
    tx: Db,
    ctx: { organizationId: string; branchId: string; actorId: string },
    saleId: string,
    only?: { saleItemId: string; baseQuantity: Decimal }[],
  ): Promise<void> {
    const originals = await tx.pharmacyRegisterEntry.findMany({
      where: {
        organizationId: ctx.organizationId,
        branchId: ctx.branchId,
        saleId,
        kind: 'SUPPLY',
        ...(only ? { saleItemId: { in: only.map((o) => o.saleItemId) } } : {}),
      },
      orderBy: [{ register: 'asc' }, { serial: 'asc' }],
    });
    const today = new Date(`${todayInIndia()}T00:00:00Z`);
    for (const e of originals) {
      const qty = only
        ? only.find((o) => o.saleItemId === e.saleItemId)!.baseQuantity
        : new Decimal(e.quantity.toString());
      const serial = await this.nextSerial(tx, ctx.organizationId, ctx.branchId, e.register);
      await tx.pharmacyRegisterEntry.create({
        data: {
          organizationId: ctx.organizationId,
          branchId: ctx.branchId,
          register: e.register,
          serial,
          kind: 'REVERSAL',
          entryDate: today,
          saleId: e.saleId,
          saleItemId: e.saleItemId,
          productId: e.productId,
          productName: e.productName,
          genericName: e.genericName,
          batchNumber: e.batchNumber,
          expiryDate: e.expiryDate,
          manufacturer: e.manufacturer,
          quantity: qty.negated().toFixed(3),
          prescriberName: e.prescriberName,
          patientName: e.patientName,
          patientAddress: e.patientAddress,
          billNumber: e.billNumber,
          createdById: ctx.actorId,
        },
      });
    }
  }
}
