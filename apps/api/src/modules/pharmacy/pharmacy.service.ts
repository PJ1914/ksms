import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { TenantContext } from '../../common/auth/auth.types';
import { AppException } from '../../common/errors/app.exception';
import { DomainError } from '../../common/errors/domain.error';
import { startOfIndiaDay, todayInIndia } from '../../common/utils/dates';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProductsService } from '../catalog/products.service';
import type {
  CreateMedicineDto,
  DrugDetailsDto,
  LicenceDto,
  PharmacistDto,
  PharmacySettingsDto,
  UpdateBatchDto,
  UpdateLicenceDto,
  UpdatePharmacistDto,
} from './pharmacy.dto';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const branchOf = (t: TenantContext) => {
  if (!t.branchId) throw new AppException('BRANCH_REQUIRED', 'x-branch-id header is required', 400);
  return t.branchId;
};

/** Set-up of a medical branch: licences, pharmacists, medicine details, settings and the Home cards. */
@Injectable()
export class PharmacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly products: ProductsService,
  ) {}

  // ---------- licences ----------

  async licences(t: TenantContext) {
    const rows = await this.prisma.branchDrugLicence.findMany({
      where: { organizationId: t.organizationId, branchId: branchOf(t) },
      orderBy: [{ isActive: 'desc' }, { form: 'asc' }],
    });
    const today = todayInIndia();
    return rows.map((r) => ({
      id: r.id,
      form: r.form,
      number: r.number,
      validUntil: day(r.validUntil),
      isActive: r.isActive,
      expired: !!r.validUntil && day(r.validUntil)! < today,
    }));
  }

  async addLicence(t: TenantContext, dto: LicenceDto, meta: Meta) {
    const branchId = branchOf(t);
    const dup = await this.prisma.branchDrugLicence.findFirst({
      where: { branchId, form: dto.form, number: dto.number },
    });
    if (dup) throw new DomainError('LICENCE_EXISTS', 'This licence is already added');
    const row = await this.prisma.branchDrugLicence.create({
      data: {
        organizationId: t.organizationId,
        branchId,
        form: dto.form,
        number: dto.number,
        validUntil: dto.validUntil ? new Date(`${dto.validUntil}T00:00:00Z`) : null,
      },
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      branchId,
      actorId: t.userId,
      action: 'pharmacy.licence.add',
      entityType: 'branch_drug_licence',
      entityId: row.id,
      after: { form: dto.form, number: dto.number, validUntil: dto.validUntil ?? null },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id: row.id };
  }

  async updateLicence(t: TenantContext, id: string, dto: UpdateLicenceDto, meta: Meta) {
    const branchId = branchOf(t);
    const row = await this.prisma.branchDrugLicence.findFirst({
      where: { id, organizationId: t.organizationId, branchId },
    });
    if (!row) throw new AppException('NOT_FOUND', 'Licence not found', 404);
    await this.prisma.branchDrugLicence.update({
      where: { id },
      data: {
        ...(dto.number !== undefined ? { number: dto.number } : {}),
        ...(dto.validUntil !== undefined
          ? { validUntil: new Date(`${dto.validUntil}T00:00:00Z`) }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      branchId,
      actorId: t.userId,
      action: 'pharmacy.licence.update',
      entityType: 'branch_drug_licence',
      entityId: id,
      after: { ...dto },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id };
  }

  // ---------- pharmacists ----------

  async pharmacists(t: TenantContext) {
    return this.prisma.branchPharmacist.findMany({
      where: { organizationId: t.organizationId, branchId: branchOf(t) },
      orderBy: [{ isActive: 'desc' }, { isDefault: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        registrationNo: true,
        councilState: true,
        userId: true,
        isDefault: true,
        isActive: true,
      },
    });
  }

  async addPharmacist(t: TenantContext, dto: PharmacistDto, meta: Meta) {
    const branchId = branchOf(t);
    const id = await this.prisma.$transaction(async (tx) => {
      const count = await tx.branchPharmacist.count({
        where: { organizationId: t.organizationId, branchId, isActive: true },
      });
      const makeDefault = dto.isDefault === true || count === 0;
      if (makeDefault) {
        await tx.branchPharmacist.updateMany({
          where: { organizationId: t.organizationId, branchId },
          data: { isDefault: false },
        });
      }
      const row = await tx.branchPharmacist.create({
        data: {
          organizationId: t.organizationId,
          branchId,
          name: dto.name,
          registrationNo: dto.registrationNo,
          councilState: dto.councilState ?? null,
          userId: dto.userId ?? null,
          isDefault: makeDefault,
        },
      });
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        branchId,
        actorId: t.userId,
        action: 'pharmacy.pharmacist.add',
        entityType: 'branch_pharmacist',
        entityId: row.id,
        after: { name: dto.name, registrationNo: dto.registrationNo },
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
      });
      return row.id;
    });
    return { id };
  }

  async updatePharmacist(t: TenantContext, id: string, dto: UpdatePharmacistDto, meta: Meta) {
    const branchId = branchOf(t);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.branchPharmacist.findFirst({
        where: { id, organizationId: t.organizationId, branchId },
      });
      if (!row) throw new AppException('NOT_FOUND', 'Pharmacist not found', 404);
      if (dto.isDefault === true) {
        await tx.branchPharmacist.updateMany({
          where: { organizationId: t.organizationId, branchId },
          data: { isDefault: false },
        });
      }
      await tx.branchPharmacist.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.registrationNo !== undefined ? { registrationNo: dto.registrationNo } : {}),
          ...(dto.councilState !== undefined ? { councilState: dto.councilState } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        branchId,
        actorId: t.userId,
        action: 'pharmacy.pharmacist.update',
        entityType: 'branch_pharmacist',
        entityId: id,
        after: { ...dto },
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
      });
    });
    return { id };
  }

  /** The licences and default pharmacist to freeze on a bill (empty for a branch with no licence). */
  async billSnapshot(
    db: Pick<PrismaService, 'branchDrugLicence' | 'branchPharmacist'>,
    organizationId: string,
    branchId: string,
  ) {
    const [licences, pharmacist] = await Promise.all([
      db.branchDrugLicence.findMany({
        where: { organizationId, branchId, isActive: true },
        orderBy: { form: 'asc' },
      }),
      db.branchPharmacist.findFirst({
        where: { organizationId, branchId, isActive: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      }),
    ]);
    return {
      licences: licences.map((l) => ({
        form: l.form,
        number: l.number,
        validUntil: day(l.validUntil),
      })),
      pharmacist: pharmacist
        ? { name: pharmacist.name, registrationNo: pharmacist.registrationNo }
        : null,
    };
  }

  // ---------- settings ----------

  async settings(organizationId: string) {
    const org = await this.prisma.organization.findFirstOrThrow({
      where: { id: organizationId, deletedAt: null },
      select: { settings: true },
    });
    const p = ((org.settings as Record<string, unknown> | null)?.pharmacy ?? {}) as {
      scheduleXEnabled?: boolean;
    };
    return { scheduleXEnabled: p.scheduleXEnabled === true };
  }

  async updateSettings(t: TenantContext, dto: PharmacySettingsDto, meta: Meta) {
    const org = await this.prisma.organization.findFirstOrThrow({
      where: { id: t.organizationId, deletedAt: null },
      select: { settings: true },
    });
    const current = (org.settings as Record<string, unknown> | null) ?? {};
    const pharmacy = { ...((current.pharmacy as object) ?? {}), ...dto };
    await this.prisma.organization.update({
      where: { id: t.organizationId },
      data: { settings: { ...current, pharmacy } },
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      actorId: t.userId,
      action: 'pharmacy.settings.update',
      entityType: 'organization',
      entityId: t.organizationId,
      after: { ...dto },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return this.settings(t.organizationId);
  }

  // ---------- medicine details ----------

  async drugDetails(t: TenantContext, productId: string) {
    const row = await this.prisma.productDrugDetails.findFirst({
      where: { productId, organizationId: t.organizationId },
      include: { product: { select: { priceSource: true, defaultDiscountPercent: true } } },
    });
    if (!row) return null;
    return {
      productId,
      genericName: row.genericName,
      strength: row.strength,
      dosageForm: row.dosageForm,
      manufacturer: row.manufacturer,
      schedule: row.schedule,
      packSize: row.packSize,
      storage: row.storage,
      priceSource: row.product.priceSource,
      defaultDiscountPercent: row.product.defaultDiscountPercent?.toString() ?? null,
    };
  }

  /**
   * Makes a product a medicine: stores its details, switches it to batch-MRP pricing and forces batch and
   * expiry tracking (a medicine without them cannot be sold safely). Kirana products never come here.
   */
  async saveDrugDetails(t: TenantContext, productId: string, dto: DrugDetailsDto, meta: Meta) {
    await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: productId, organizationId: t.organizationId, deletedAt: null },
        select: { id: true, isTaxable: true, hsnCode: true, gstRatePercent: true },
      });
      if (!product) throw new AppException('NOT_FOUND', 'Product not found', 404);
      const schedule = dto.schedule ?? 'NONE';
      if (schedule === 'X') {
        const s = await this.settings(t.organizationId);
        if (!s.scheduleXEnabled) {
          throw new DomainError(
            'SCHEDULE_X_DISABLED',
            'Schedule X drugs are switched off for this shop. Turn them on in pharmacy settings first',
          );
        }
      }
      const data = {
        genericName: dto.genericName,
        strength: dto.strength ?? null,
        dosageForm: dto.dosageForm ?? null,
        manufacturer: dto.manufacturer ?? null,
        schedule,
        packSize: dto.packSize ?? null,
        storage: dto.storage ?? 'NORMAL',
      };
      await tx.productDrugDetails.upsert({
        where: { productId },
        create: { productId, organizationId: t.organizationId, ...data },
        update: data,
      });
      await tx.product.update({
        where: { id: productId },
        data: {
          priceSource: 'BATCH_MRP',
          trackBatch: true,
          trackExpiry: true,
          defaultDiscountPercent: dto.defaultDiscountPercent ?? null,
          // medicine defaults, only where nothing was set
          ...(product.hsnCode ? {} : { hsnCode: '3004' }),
          ...(product.gstRatePercent ? {} : { isTaxable: true, gstRatePercent: '5.0000' }),
          version: { increment: 1 },
        },
      });
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        actorId: t.userId,
        action: 'pharmacy.drug.save',
        entityType: 'product',
        entityId: productId,
        after: { ...data, defaultDiscountPercent: dto.defaultDiscountPercent ?? null },
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
      });
    });
    return this.drugDetails(t, productId);
  }

  /**
   * Adds many medicines from a pasted list. A brand name already in the shop (or repeated in the list) is
   * skipped, so running the same list twice never makes duplicates. One bad row does not stop the others.
   */
  async importMedicines(t: TenantContext, rows: CreateMedicineDto[], meta: Meta) {
    const have = await this.prisma.product.findMany({
      where: { organizationId: t.organizationId, deletedAt: null },
      select: { name: true },
    });
    const seen = new Set(have.map((p) => p.name.trim().toLowerCase()));
    const created: { row: number; name: string }[] = [];
    const skipped: { row: number; name: string }[] = [];
    const failed: { row: number; name: string; message: string }[] = [];
    for (const [i, dto] of rows.entries()) {
      const row = i + 1;
      const k = dto.name.trim().toLowerCase();
      if (seen.has(k)) {
        skipped.push({ row, name: dto.name });
        continue;
      }
      try {
        await this.createMedicine(t, dto, meta);
        seen.add(k);
        created.push({ row, name: dto.name });
      } catch (e) {
        failed.push({
          row,
          name: dto.name,
          message: e instanceof Error ? e.message : 'Could not add this medicine',
        });
      }
    }
    return { created: created.length, skipped, failed };
  }

  /**
   * Creates a medicine in one go: tablets and capsules are counted in TAB/CAP and sold by the strip or loose;
   * syrups, injections and ointments are counted in pieces. Then the drug details are saved.
   */
  async createMedicine(t: TenantContext, dto: CreateMedicineDto, meta: Meta) {
    const counted = dto.form === 'TABLET' || dto.form === 'CAPSULE';
    const baseCode = dto.form === 'TABLET' ? 'TAB' : dto.form === 'CAPSULE' ? 'CAP' : 'PCS';
    const codes = counted ? [baseCode, 'STRIP'] : [baseCode];
    const units = await this.prisma.unitOfMeasurement.findMany({ where: { code: { in: codes } } });
    const byCode = new Map(units.map((u) => [u.code, u.id]));
    const baseUnitId = byCode.get(baseCode);
    if (!baseUnitId || (counted && !byCode.get('STRIP'))) {
      throw new DomainError(
        'UNITS_MISSING',
        'Medicine units are not set up. Run the latest migration',
      );
    }
    const pack = dto.packQuantity ?? 10;
    const created = await this.products.create(
      t.organizationId,
      t.userId,
      {
        name: dto.name,
        type: 'COUNT',
        baseUnitId,
        categoryId: dto.categoryId,
        // no category chosen: sort it by name with the shop type's rules
        autoCategorize: !dto.categoryId,
        trackBatch: true,
        trackExpiry: true,
        isTaxable: new Decimal(dto.gstRatePercent ?? '5').gt(0),
        hsnCode: dto.hsnCode ?? '3004',
        gstRatePercent: dto.gstRatePercent ?? '5',
        taxMode: 'INCLUSIVE',
        minStockLevel: dto.minStockLevel,
        barcodes: dto.barcode ? [dto.barcode] : undefined,
        conversions: [
          { unitId: baseUnitId, isPurchaseUnit: !counted, isSaleUnit: true },
          ...(counted
            ? [
                {
                  unitId: byCode.get('STRIP')!,
                  factorToBase: String(pack),
                  isPurchaseUnit: true,
                  isSaleUnit: true,
                },
              ]
            : []),
        ],
      },
      meta,
    );
    const id = (created as { id: string }).id;
    await this.saveDrugDetails(
      t,
      id,
      {
        genericName: dto.genericName,
        strength: dto.strength,
        dosageForm: dto.dosageForm ?? dto.form.charAt(0) + dto.form.slice(1).toLowerCase(),
        manufacturer: dto.manufacturer,
        schedule: dto.schedule,
        packSize:
          dto.packSize ??
          (counted ? `${pack} ${baseCode === 'TAB' ? 'tablets' : 'capsules'}` : undefined),
        storage: dto.storage,
        defaultDiscountPercent: dto.defaultDiscountPercent,
      },
      meta,
    );
    return { id, name: dto.name };
  }

  /** Search by brand name, SKU or salt (generic name), with stock and the MRP of the batch that sells first. */
  async search(t: TenantContext, q: string, limit = 20, all = false) {
    const branchId = branchOf(t);
    const term = q.trim();
    // even ONE letter suggests medicines (names that start with it come first), like an autocomplete
    if (!all && term.length < 1) return [];
    const found = await this.prisma.product.findMany({
      where: {
        organizationId: t.organizationId,
        deletedAt: null,
        status: 'ACTIVE',
        ...(term.length === 1
          ? {
              OR: [
                { name: { startsWith: term, mode: 'insensitive' as const } },
                {
                  drugDetails: { genericName: { startsWith: term, mode: 'insensitive' as const } },
                },
              ],
            }
          : term
            ? {
                OR: [
                  { name: { contains: term, mode: 'insensitive' as const } },
                  { sku: { contains: term, mode: 'insensitive' as const } },
                  {
                    drugDetails: { genericName: { contains: term, mode: 'insensitive' as const } },
                  },
                  { barcodes: { some: { barcode: term } } },
                ],
              }
            : { priceSource: 'BATCH_MRP' }),
      },
      take: all ? limit : Math.min(limit * 4, 200),
      orderBy: { name: 'asc' },
      include: {
        drugDetails: true,
        baseUnit: { select: { id: true, code: true } },
        conversions: { include: { unit: { select: { id: true, code: true } } } },
      },
    });
    // best matches first: brand starts with what was typed, then the salt starts with it, then the rest (A to Z)
    const lower = term.toLowerCase();
    const rank = (p: (typeof found)[number]) =>
      p.name.toLowerCase().startsWith(lower)
        ? 0
        : (p.drugDetails?.genericName ?? '').toLowerCase().startsWith(lower)
          ? 1
          : 2;
    const products = all
      ? found
      : [...found]
          .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
          .slice(0, limit);
    const ids = products.map((p) => p.id);
    const today = new Date(`${todayInIndia()}T00:00:00Z`);
    const batches = ids.length
      ? await this.prisma.inventoryBatch.findMany({
          where: {
            organizationId: t.organizationId,
            branchId,
            productId: { in: ids },
            status: 'ACTIVE',
            quantityOnHand: { gt: 0 },
            OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
          },
          orderBy: [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
        })
      : [];
    return products.map((p) => {
      const mine = batches.filter((b) => b.productId === p.id);
      const first = mine[0];
      const onHand = mine.reduce((a, b) => a.plus(b.quantityOnHand.toString()), new Decimal(0));
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        baseUnit: p.baseUnit,
        isMedicine: p.priceSource === 'BATCH_MRP',
        gstRatePercent: p.isTaxable && p.gstRatePercent ? p.gstRatePercent.toString() : '0',
        genericName: p.drugDetails?.genericName ?? null,
        strength: p.drugDetails?.strength ?? null,
        dosageForm: p.drugDetails?.dosageForm ?? null,
        manufacturer: p.drugDetails?.manufacturer ?? null,
        schedule: p.drugDetails?.schedule ?? 'NONE',
        stockBase: onHand.toFixed(3),
        nextBatch: first
          ? {
              id: first.id,
              batchNumber: first.batchNumber,
              expiry: day(first.expiryDate),
              mrp: first.mrp?.toString() ?? null,
              mrpFactor: first.mrpFactor?.toString() ?? null,
            }
          : null,
        units: p.conversions.map((c) => ({
          unitId: c.unitId,
          code: c.unit.code,
          factorToBase: c.factorToBase.toString(),
          isSaleUnit: c.isSaleUnit,
          isPurchaseUnit: c.isPurchaseUnit,
        })),
      };
    });
  }

  /** Every medicine of the shop, compact, for the phone's offline copy (search works without a connection). */
  catalogue(t: TenantContext) {
    return this.search(t, '', 2000, true);
  }

  /** Every batch of one medicine in this branch (for the "change batch" picker and batch stock screen). */
  async batches(t: TenantContext, productId: string) {
    const branchId = branchOf(t);
    const rows = await this.prisma.inventoryBatch.findMany({
      where: { organizationId: t.organizationId, branchId, productId },
      orderBy: [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
    });
    const today = todayInIndia();
    return rows.map((b) => ({
      id: b.id,
      batchNumber: b.batchNumber,
      expiry: day(b.expiryDate),
      expired: !!b.expiryDate && day(b.expiryDate)! < today,
      quantityBase: b.quantityOnHand.toString(),
      mrp: b.mrp?.toString() ?? null,
      mrpFactor: b.mrpFactor?.toString() ?? null,
      manufacturedOn: day(b.manufacturedOn),
      status: b.status,
    }));
  }

  /** Fixes a wrong MRP on one batch of this branch. Only batches received with an MRP (medicines) can change. */
  async updateBatchMrp(t: TenantContext, id: string, dto: UpdateBatchDto, meta: Meta) {
    const branchId = branchOf(t);
    const row = await this.prisma.inventoryBatch.findFirst({
      where: { id, organizationId: t.organizationId, branchId },
    });
    if (!row) throw new AppException('NOT_FOUND', 'Batch not found', 404);
    if (row.mrp === null) {
      throw new AppException('BATCH_HAS_NO_MRP', 'This batch has no MRP to change', 422);
    }
    const mrp = new Decimal(dto.mrp);
    if (mrp.lte(0)) throw new AppException('VALIDATION_ERROR', 'MRP must be more than 0', 400);
    await this.prisma.inventoryBatch.update({ where: { id }, data: { mrp: mrp.toFixed(2) } });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      branchId,
      actorId: t.userId,
      action: 'pharmacy.batch.mrp',
      entityType: 'inventory_batch',
      entityId: id,
      before: { mrp: row.mrp.toString() },
      after: { mrp: mrp.toFixed(2) },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id, mrp: mrp.toString() };
  }

  async prescribers(t: TenantContext, q?: string) {
    return this.prisma.prescriber.findMany({
      where: {
        organizationId: t.organizationId,
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      orderBy: { name: 'asc' },
      take: 20,
      select: { id: true, name: true, registrationNo: true, clinic: true },
    });
  }

  // ---------- Home ----------

  /** Pharmacy Home cards: expiring this month, expired stock to return, licence warnings. */
  async home(t: TenantContext) {
    const branchId = branchOf(t);
    const todayIso = todayInIndia();
    const today = new Date(`${todayIso}T00:00:00Z`);
    const monthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
    const [expired, expiring, licences, rxToday] = await Promise.all([
      this.prisma.$queryRaw<{ n: bigint; v: string | null }[]>`
        SELECT count(*)::bigint AS n, sum(quantity_on_hand * unit_cost)::text AS v
        FROM inventory_batches
        WHERE organization_id = ${t.organizationId}::uuid AND branch_id = ${branchId}::uuid
          AND quantity_on_hand > 0 AND expiry_date IS NOT NULL AND expiry_date < ${today}::date`,
      this.prisma.$queryRaw<{ n: bigint; v: string | null }[]>`
        SELECT count(*)::bigint AS n, sum(quantity_on_hand * unit_cost)::text AS v
        FROM inventory_batches
        WHERE organization_id = ${t.organizationId}::uuid AND branch_id = ${branchId}::uuid
          AND quantity_on_hand > 0 AND expiry_date >= ${today}::date AND expiry_date <= ${monthEnd}::date`,
      this.licences(t),
      this.prisma.prescription.count({
        where: {
          organizationId: t.organizationId,
          branchId,
          createdAt: { gte: startOfIndiaDay(todayIso) },
        },
      }),
    ]);
    const money = (v: string | null | undefined) => new Decimal(v ?? 0).toFixed(2);
    return {
      expiredBatches: Number(expired[0]?.n ?? 0),
      expiredValue: money(expired[0]?.v),
      expiringThisMonthBatches: Number(expiring[0]?.n ?? 0),
      expiringThisMonthValue: money(expiring[0]?.v),
      prescriptionsToday: rxToday,
      licenceWarnings: licences.filter((l) => l.isActive && l.expired),
      hasLicence: licences.some((l) => l.isActive),
    };
  }
}
