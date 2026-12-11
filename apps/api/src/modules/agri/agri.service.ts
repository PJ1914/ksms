import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { AGRI_LICENCE_FORMS } from '@ksms/constants';
import type { TenantContext } from '../../common/auth/auth.types';
import { AppException } from '../../common/errors/app.exception';
import { DomainError } from '../../common/errors/domain.error';
import { todayInIndia } from '../../common/utils/dates';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { ProductsService } from '../catalog/products.service';
import type {
  AgriDetailsDto,
  AgriLicenceDto,
  AgriSettingsDto,
  CreateAgriProductDto,
  KitDto,
  UpdateAgriLicenceDto,
  UpdateKitDto,
} from './agri.dto';
import {
  DEFAULT_REMINDER_TEMPLATE,
  DEFAULT_SEASONS,
  KIND_RULES,
  harvestDueDate,
  isAgriKind,
  isFertilizerKind,
  isPesticide,
  normaliseCrop,
  normaliseCrops,
  renderReminder,
  validSeasons,
  type SeasonSettings,
} from './domain/agri-rules';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const branchOf = (t: TenantContext) => {
  if (!t.branchId) throw new AppException('BRANCH_REQUIRED', 'x-branch-id header is required', 400);
  return t.branchId;
};
const forms = [...AGRI_LICENCE_FORMS] as string[];

export interface AgriSettings {
  requirePosReceipt: boolean;
  requireFarmer: boolean;
  seasons: SeasonSettings;
  reminderTemplate: string;
}

/** Set-up of an agri branch: licences, settings, product details, kits, farmers' dues and the Home cards. */
@Injectable()
export class AgriService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly products: ProductsService,
  ) {}

  // ---------- licences (the same table as drug licences; agri forms only) ----------

  async licences(t: TenantContext) {
    const rows = await this.prisma.branchDrugLicence.findMany({
      where: { organizationId: t.organizationId, branchId: branchOf(t), form: { in: forms } },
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

  async addLicence(t: TenantContext, dto: AgriLicenceDto, meta: Meta) {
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
      action: 'agri.licence.add',
      entityType: 'branch_licence',
      entityId: row.id,
      after: { form: dto.form, number: dto.number, validUntil: dto.validUntil ?? null },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id: row.id };
  }

  async updateLicence(t: TenantContext, id: string, dto: UpdateAgriLicenceDto, meta: Meta) {
    const branchId = branchOf(t);
    const row = await this.prisma.branchDrugLicence.findFirst({
      where: { id, organizationId: t.organizationId, branchId, form: { in: forms } },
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
      action: 'agri.licence.update',
      entityType: 'branch_licence',
      entityId: id,
      after: { ...dto },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id };
  }

  // ---------- settings ----------

  async settings(organizationId: string): Promise<AgriSettings> {
    const org = await this.prisma.organization.findFirstOrThrow({
      where: { id: organizationId, deletedAt: null },
      select: { settings: true },
    });
    return readAgriSettings(org.settings);
  }

  async updateSettings(t: TenantContext, dto: AgriSettingsDto, meta: Meta) {
    const org = await this.prisma.organization.findFirstOrThrow({
      where: { id: t.organizationId, deletedAt: null },
      select: { settings: true },
    });
    const current = (org.settings as Record<string, unknown> | null) ?? {};
    const before = readAgriSettings(org.settings);
    const plain = (r: { from: number; to: number }) => ({ from: r.from, to: r.to });
    const seasons: SeasonSettings = {
      kharif: plain(dto.kharif ?? before.seasons.kharif),
      rabi: plain(dto.rabi ?? before.seasons.rabi),
    };
    if (!validSeasons(seasons)) {
      throw new AppException('VALIDATION_ERROR', 'Season months must be 1 to 12', 400);
    }
    const next = {
      requirePosReceipt: dto.requirePosReceipt ?? before.requirePosReceipt,
      requireFarmer: dto.requireFarmer ?? before.requireFarmer,
      kharif: seasons.kharif,
      rabi: seasons.rabi,
      reminderTemplate: dto.reminderTemplate ?? before.reminderTemplate,
    };
    await this.prisma.organization.update({
      where: { id: t.organizationId },
      data: { settings: { ...current, agri: next } },
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      actorId: t.userId,
      action: 'agri.settings.update',
      entityType: 'organization',
      entityId: t.organizationId,
      before: settingsSnapshot(before),
      after: next,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return this.settings(t.organizationId);
  }

  // ---------- product details ----------

  async details(t: TenantContext, productId: string) {
    const row = await this.prisma.productAgriDetails.findFirst({
      where: { productId, organizationId: t.organizationId },
      include: {
        product: { select: { priceSource: true, hsnCode: true, gstRatePercent: true } },
      },
    });
    if (!row) return null;
    return {
      productId,
      kind: row.kind,
      composition: row.composition,
      formulation: row.formulation,
      manufacturer: row.manufacturer,
      registrationNo: row.registrationNo,
      toxicityLabel: row.toxicityLabel,
      crop: row.crop,
      variety: row.variety,
      seedClass: row.seedClass,
      isSubsidised: row.isSubsidised,
      packSize: row.packSize,
      cropsUsedFor: row.cropsUsedFor,
      usesMrp: row.product.priceSource === 'BATCH_MRP',
      hsnCode: row.product.hsnCode,
      gstRatePercent: row.product.gstRatePercent?.toString() ?? null,
    };
  }

  /** Field rules that depend on the kind. Throws a clear message when a field does not belong. */
  private checkDetails(dto: AgriDetailsDto) {
    if (dto.toxicityLabel && !isPesticide(dto.kind)) {
      throw new DomainError('TOXICITY_ONLY_PESTICIDES', 'A toxicity colour is only for pesticides');
    }
    if ((dto.crop || dto.variety || dto.seedClass) && dto.kind !== 'SEED') {
      throw new DomainError(
        'SEED_FIELDS_ONLY_SEEDS',
        'Crop, variety and seed class are only for seeds',
      );
    }
    if (dto.isSubsidised && dto.kind !== 'FERTILIZER') {
      throw new DomainError(
        'SUBSIDY_ONLY_FERTILIZER',
        'Only a fertilizer can be a subsidised (government PoS) product',
      );
    }
    if (dto.kind === 'SEED' && !dto.crop) {
      throw new DomainError('SEED_NEEDS_CROP', 'A seed needs its crop (for example Paddy)');
    }
  }

  /**
   * Makes a product an agri product: stores its details and sets batch, expiry and price rules by kind (a
   * pesticide or seed cannot be sold safely without a batch and expiry). Kirana products never come here.
   */
  async saveDetails(t: TenantContext, productId: string, dto: AgriDetailsDto, meta: Meta) {
    this.checkDetails(dto);
    const rules = KIND_RULES[dto.kind];
    const batchMrp = dto.usesMrp ?? rules.batchMrp;
    if (batchMrp && !rules.trackBatch) {
      throw new DomainError(
        'KIND_HAS_NO_BATCH',
        'A tool or other item has no batch, so it is sold at the catalogue price',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: productId, organizationId: t.organizationId, deletedAt: null },
        select: { id: true, isTaxable: true, hsnCode: true, gstRatePercent: true },
      });
      if (!product) throw new AppException('NOT_FOUND', 'Product not found', 404);
      const data = {
        kind: dto.kind,
        composition: dto.composition ?? null,
        formulation: dto.formulation ?? null,
        manufacturer: dto.manufacturer ?? null,
        registrationNo: dto.registrationNo ?? null,
        toxicityLabel: dto.toxicityLabel ?? null,
        crop: dto.crop ? normaliseCrop(dto.crop) : null,
        variety: dto.variety ?? null,
        seedClass: dto.seedClass ?? null,
        isSubsidised: dto.isSubsidised ?? false,
        packSize: dto.packSize ?? null,
        cropsUsedFor: normaliseCrops(dto.cropsUsedFor),
      };
      await tx.productAgriDetails.upsert({
        where: { productId },
        create: { productId, organizationId: t.organizationId, ...data },
        update: data,
      });
      const gst = dto.gstRatePercent ?? (product.gstRatePercent ? null : rules.gstRatePercent);
      const hsn = dto.hsnCode ?? (product.hsnCode ? null : rules.hsnCode);
      await tx.product.update({
        where: { id: productId },
        data: {
          priceSource: batchMrp ? 'BATCH_MRP' : 'CATALOGUE',
          trackBatch: rules.trackBatch,
          trackExpiry: rules.trackExpiry,
          ...(hsn ? { hsnCode: hsn } : {}),
          ...(gst !== null && gst !== undefined
            ? { isTaxable: new Decimal(gst).gt(0), gstRatePercent: new Decimal(gst).toFixed(4) }
            : {}),
          version: { increment: 1 },
        },
      });
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        actorId: t.userId,
        action: 'agri.details.save',
        entityType: 'product',
        entityId: productId,
        after: { ...data, usesMrp: batchMrp },
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress,
      });
    });
    return this.details(t, productId);
  }

  /** Creates the product with its pack unit and agri details in one call. */
  async createProduct(t: TenantContext, dto: CreateAgriProductDto, meta: Meta) {
    this.checkDetails(dto);
    const codes = [dto.baseUnit, ...(dto.packUnit ? [dto.packUnit] : [])];
    const units = await this.prisma.unitOfMeasurement.findMany({ where: { code: { in: codes } } });
    const byCode = new Map(units.map((u) => [u.code, u]));
    const base = byCode.get(dto.baseUnit);
    const pack = dto.packUnit ? byCode.get(dto.packUnit) : undefined;
    if (!base || (dto.packUnit && !pack)) {
      throw new DomainError('UNITS_MISSING', 'Agri units are not set up. Run the latest migration');
    }
    if (dto.packUnit && (!dto.packQuantity || new Decimal(dto.packQuantity).lte(0))) {
      throw new DomainError('PACK_QUANTITY_REQUIRED', 'Say how much one pack holds (45 for 45 kg)');
    }
    const rules = KIND_RULES[dto.kind];
    const gst = dto.gstRatePercent ?? rules.gstRatePercent;
    const hsn = dto.hsnCode ?? rules.hsnCode;
    const created = await this.products.create(
      t.organizationId,
      t.userId,
      {
        name: dto.name,
        type: base.dimension,
        baseUnitId: base.id,
        categoryId: dto.categoryId,
        // no category chosen: sort it by name with the shop type's rules
        autoCategorize: !dto.categoryId,
        trackBatch: rules.trackBatch,
        trackExpiry: rules.trackExpiry,
        isTaxable: !!gst && new Decimal(gst).gt(0),
        hsnCode: hsn ?? undefined,
        gstRatePercent: gst ?? undefined,
        taxMode: 'INCLUSIVE',
        minStockLevel: dto.minStockLevel,
        barcodes: dto.barcode ? [dto.barcode] : undefined,
        conversions: [
          { unitId: base.id, isPurchaseUnit: !pack, isSaleUnit: true },
          ...(pack
            ? [
                {
                  unitId: pack.id,
                  factorToBase: new Decimal(dto.packQuantity!).toFixed(6),
                  isPurchaseUnit: true,
                  isSaleUnit: true,
                },
              ]
            : []),
        ],
      } as never,
      meta,
    );
    const id = (created as { id: string }).id;
    await this.saveDetails(
      t,
      id,
      {
        ...dto,
        packSize:
          dto.packSize ??
          (pack
            ? `${new Decimal(dto.packQuantity!).toString()} ${base.code.toLowerCase()}`
            : undefined),
      },
      meta,
    );
    return { id, name: dto.name };
  }

  /** Adds many products from a pasted list. A name already in the shop (or repeated) is skipped. */
  async importProducts(t: TenantContext, rows: CreateAgriProductDto[], meta: Meta) {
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
        await this.createProduct(t, dto, meta);
        seen.add(k);
        created.push({ row, name: dto.name });
      } catch (e) {
        failed.push({
          row,
          name: dto.name,
          message: e instanceof Error ? e.message : 'Could not add this product',
        });
      }
    }
    return { created: created.length, skipped, failed };
  }

  // ---------- search ----------

  /**
   * Find a product by name, brand, SKU, barcode, composition (the chemical), manufacturer, or crop. The answer has
   * the same shape as the medicine search (composition in `genericName`), so the counter screens are shared.
   */
  async search(t: TenantContext, q: string, limit = 20, all = false, kind?: string) {
    const branchId = branchOf(t);
    const term = q.trim();
    if (!all && term.length < 1) return [];
    const ci = (v: string) => ({ contains: v, mode: 'insensitive' as const });
    const found = await this.prisma.product.findMany({
      where: {
        organizationId: t.organizationId,
        deletedAt: null,
        status: 'ACTIVE',
        agriDetails: kind ? { kind } : { isNot: null },
        ...(term
          ? term.length === 1
            ? {
                OR: [
                  { name: { startsWith: term, mode: 'insensitive' as const } },
                  {
                    agriDetails: {
                      composition: { startsWith: term, mode: 'insensitive' as const },
                    },
                  },
                ],
              }
            : {
                OR: [
                  { name: ci(term) },
                  { sku: ci(term) },
                  { barcodes: { some: { barcode: term } } },
                  { agriDetails: { composition: ci(term) } },
                  { agriDetails: { manufacturer: ci(term) } },
                  { agriDetails: { crop: ci(term) } },
                  { agriDetails: { variety: ci(term) } },
                  { agriDetails: { cropsUsedFor: { has: normaliseCrop(term) } } },
                ],
              }
          : {}),
      },
      take: all ? limit : Math.min(limit * 4, 200),
      orderBy: { name: 'asc' },
      include: {
        agriDetails: true,
        baseUnit: { select: { id: true, code: true } },
        conversions: { include: { unit: { select: { id: true, code: true } } } },
      },
    });
    const lower = term.toLowerCase();
    const rank = (p: (typeof found)[number]) =>
      p.name.toLowerCase().startsWith(lower)
        ? 0
        : (p.agriDetails?.composition ?? '').toLowerCase().startsWith(lower)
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
      const d = p.agriDetails!;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        baseUnit: p.baseUnit,
        isMedicine: p.priceSource === 'BATCH_MRP', // "priced from the batch MRP": the counter's shared flag
        gstRatePercent: p.isTaxable && p.gstRatePercent ? p.gstRatePercent.toString() : '0',
        genericName: d.composition,
        strength: d.packSize,
        dosageForm: d.formulation,
        manufacturer: d.manufacturer,
        schedule: 'NONE',
        kind: d.kind,
        isSubsidised: d.isSubsidised,
        toxicityLabel: d.toxicityLabel,
        crop: d.crop,
        variety: d.variety,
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

  /** Every agri product of the shop, for the phone's offline copy. */
  catalogue(t: TenantContext) {
    return this.search(t, '', 2000, true);
  }

  // ---------- kits ----------

  async kits(t: TenantContext) {
    const rows = await this.prisma.cropKit.findMany({
      where: { organizationId: t.organizationId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    const names = await this.itemNames(
      t.organizationId,
      rows.flatMap((k) => k.items),
    );
    return rows.map((k) => ({
      id: k.id,
      name: k.name,
      crop: k.crop,
      notes: k.notes,
      isActive: k.isActive,
      items: k.items.map((i) => ({
        productId: i.productId,
        unitId: i.unitId,
        quantity: i.quantity.toString(),
        productName: names.products.get(i.productId) ?? 'Removed product',
        unitCode: names.units.get(i.unitId) ?? '',
      })),
    }));
  }

  private async itemNames(organizationId: string, items: { productId: string; unitId: string }[]) {
    const [products, units] = await Promise.all([
      this.prisma.product.findMany({
        where: { organizationId, id: { in: [...new Set(items.map((i) => i.productId))] } },
        select: { id: true, name: true },
      }),
      this.prisma.unitOfMeasurement.findMany({
        where: { id: { in: [...new Set(items.map((i) => i.unitId))] } },
        select: { id: true, code: true },
      }),
    ]);
    return {
      products: new Map(products.map((p) => [p.id, p.name])),
      units: new Map(units.map((u) => [u.id, u.code])),
    };
  }

  /** Every item must be an active agri product of this shop and the unit one the product can be sold in. */
  private async checkKitItems(t: TenantContext, items: KitDto['items']) {
    const ids = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: {
        organizationId: t.organizationId,
        id: { in: ids },
        deletedAt: null,
        agriDetails: { isNot: null },
      },
      include: { conversions: true },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const i of items) {
      const p = byId.get(i.productId);
      if (!p)
        throw new DomainError('KIT_ITEM_INVALID', 'A kit item is not an agri product of this shop');
      if (!p.conversions.some((c) => c.unitId === i.unitId && c.isSaleUnit)) {
        throw new DomainError(
          'KIT_UNIT_INVALID',
          `${p.name} cannot be sold in that unit. Pick one of its selling units`,
        );
      }
      if (new Decimal(i.quantity).lte(0)) {
        throw new DomainError('KIT_QUANTITY_INVALID', 'A kit quantity must be more than 0');
      }
    }
  }

  async createKit(t: TenantContext, dto: KitDto, meta: Meta) {
    await this.checkKitItems(t, dto.items);
    const dup = await this.prisma.cropKit.findFirst({
      where: { organizationId: t.organizationId, name: dto.name },
      select: { id: true },
    });
    if (dup) throw new DomainError('KIT_EXISTS', 'A kit with this name already exists');
    const kit = await this.prisma.cropKit.create({
      data: {
        organizationId: t.organizationId,
        name: dto.name,
        crop: dto.crop ? normaliseCrop(dto.crop) : null,
        notes: dto.notes ?? null,
        items: {
          create: dto.items.map((i, n) => ({
            productId: i.productId,
            unitId: i.unitId,
            quantity: new Decimal(i.quantity).toFixed(3),
            sortOrder: n,
          })),
        },
      },
      select: { id: true },
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      actorId: t.userId,
      action: 'agri.kit.create',
      entityType: 'crop_kit',
      entityId: kit.id,
      after: { name: dto.name, items: dto.items.length },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id: kit.id };
  }

  async updateKit(t: TenantContext, id: string, dto: UpdateKitDto, meta: Meta) {
    const kit = await this.prisma.cropKit.findFirst({
      where: { id, organizationId: t.organizationId },
      select: { id: true },
    });
    if (!kit) throw new AppException('NOT_FOUND', 'Kit not found', 404);
    if (dto.items) await this.checkKitItems(t, dto.items);
    if (dto.name) {
      const dup = await this.prisma.cropKit.findFirst({
        where: { organizationId: t.organizationId, name: dto.name, id: { not: id } },
        select: { id: true },
      });
      if (dup) throw new DomainError('KIT_EXISTS', 'A kit with this name already exists');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.cropKit.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.crop !== undefined ? { crop: dto.crop ? normaliseCrop(dto.crop) : null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      if (dto.items) {
        await tx.cropKitItem.deleteMany({ where: { kitId: id } });
        await tx.cropKitItem.createMany({
          data: dto.items.map((i, n) => ({
            kitId: id,
            productId: i.productId,
            unitId: i.unitId,
            quantity: new Decimal(i.quantity).toFixed(3),
            sortOrder: n,
          })),
        });
      }
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      actorId: t.userId,
      action: 'agri.kit.update',
      entityType: 'crop_kit',
      entityId: id,
      after: { ...dto, items: dto.items?.length },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return { id };
  }

  /**
   * The lines to put on the bill for a kit, each with what is in stock now. The bill preview and checkout price
   * them again on the server; this only tells the counter what to add and what is short.
   */
  async kitLines(t: TenantContext, id: string) {
    const branchId = branchOf(t);
    const kit = await this.prisma.cropKit.findFirst({
      where: { id, organizationId: t.organizationId, isActive: true },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!kit) throw new AppException('NOT_FOUND', 'Kit not found', 404);
    const names = await this.itemNames(t.organizationId, kit.items);
    const [balances, conv] = await Promise.all([
      this.prisma.inventoryBalance.findMany({
        where: {
          organizationId: t.organizationId,
          branchId,
          productId: { in: kit.items.map((i) => i.productId) },
        },
        select: { productId: true, quantityOnHand: true },
      }),
      this.prisma.productUnitConversion.findMany({
        where: {
          organizationId: t.organizationId,
          productId: { in: kit.items.map((i) => i.productId) },
        },
        select: { productId: true, unitId: true, factorToBase: true },
      }),
    ]);
    const onHand = new Map(
      balances.map((b) => [b.productId, new Decimal(b.quantityOnHand.toString())]),
    );
    const factor = new Map(
      conv.map((c) => [`${c.productId}:${c.unitId}`, new Decimal(c.factorToBase.toString())]),
    );
    return {
      id: kit.id,
      name: kit.name,
      lines: kit.items.map((i) => {
        const need = new Decimal(i.quantity.toString()).times(
          factor.get(`${i.productId}:${i.unitId}`) ?? 1,
        );
        const have = onHand.get(i.productId) ?? new Decimal(0);
        return {
          productId: i.productId,
          productName: names.products.get(i.productId) ?? 'Removed product',
          unitId: i.unitId,
          unitCode: names.units.get(i.unitId) ?? '',
          quantity: i.quantity.toString(),
          inStock: have.gte(need),
        };
      }),
    };
  }

  // ---------- farmers, dues ----------

  /** Dues grouped by village: farmers, total due and the earliest harvest due date. Collection route view. */
  async villageDues(t: TenantContext, overdueOnly = false) {
    const today = todayInIndia();
    const rows = await this.prisma.$queryRaw<
      { village: string; farmers: bigint; due: string; next_due: Date | null }[]
    >`
      SELECT COALESCE(NULLIF(trim(c.village), ''), 'No village') AS village,
             count(*)::bigint AS farmers, sum(c.balance)::text AS due,
             min(d.due_date) AS next_due
      FROM customers c
      LEFT JOIN LATERAL (
        SELECT min(s.harvest_due_date) AS due_date FROM sales s
        WHERE s.organization_id = c.organization_id AND s.customer_id = c.id
          AND s.status = 'COMPLETED' AND s.credit_amount > 0 AND s.harvest_due_date IS NOT NULL
      ) d ON true
      WHERE c.organization_id = ${t.organizationId}::uuid AND c.deleted_at IS NULL AND c.balance > 0
      GROUP BY 1
      ORDER BY sum(c.balance) DESC, 1`;
    const list = rows
      .map((r) => ({
        village: r.village,
        farmers: Number(r.farmers),
        totalDue: new Decimal(r.due).toFixed(2),
        nextDueDate: day(r.next_due),
        overdue: !!r.next_due && day(r.next_due)! < today,
      }))
      .filter((r) => !overdueOnly || r.overdue);
    return {
      totalDue: list.reduce((a, r) => a.plus(r.totalDue), new Decimal(0)).toFixed(2),
      villages: list,
    };
  }

  /** The farmers of one village with what each owes and when it falls due, biggest first. */
  async villageFarmers(t: TenantContext, village: string) {
    const today = todayInIndia();
    const none = village === 'No village';
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        phone: string | null;
        balance: string;
        credit_limit: string | null;
        next_due: Date | null;
      }[]
    >`
      SELECT c.id, c.name, c.phone, c.balance::text AS balance, c.credit_limit::text AS credit_limit,
             (SELECT min(s.harvest_due_date) FROM sales s
               WHERE s.organization_id = c.organization_id AND s.customer_id = c.id
                 AND s.status = 'COMPLETED' AND s.credit_amount > 0
                 AND s.harvest_due_date IS NOT NULL) AS next_due
      FROM customers c
      WHERE c.organization_id = ${t.organizationId}::uuid AND c.deleted_at IS NULL AND c.balance > 0
        AND (CASE WHEN ${none}::boolean THEN COALESCE(trim(c.village), '') = ''
                  ELSE lower(trim(c.village)) = lower(${village.trim()}) END)
      ORDER BY c.balance DESC, c.name
      LIMIT 500`;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      balance: new Decimal(r.balance).toFixed(2),
      creditLimit: r.credit_limit ? new Decimal(r.credit_limit).toFixed(2) : null,
      nextDueDate: day(r.next_due),
      overdue: !!r.next_due && day(r.next_due)! < today,
    }));
  }

  /** One farmer: village, what is due, due date, and this season's credit bills. */
  async farmer(t: TenantContext, customerId: string) {
    const c = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId: t.organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        phone: true,
        village: true,
        balance: true,
        creditLimit: true,
        isDealer: true,
        dealerLicenceNo: true,
      },
    });
    if (!c) throw new AppException('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    const s = await this.settings(t.organizationId);
    const today = todayInIndia();
    const seasonEnd = harvestDueDate(today, s.seasons);
    const bills = await this.prisma.sale.findMany({
      where: {
        organizationId: t.organizationId,
        customerId,
        status: 'COMPLETED',
        creditAmount: { gt: 0 },
        soldAt: { gte: new Date(Date.now() - 400 * 24 * 3600 * 1000) },
      },
      orderBy: { soldAt: 'desc' },
      take: 60,
      select: {
        id: true,
        saleNumber: true,
        soldAt: true,
        total: true,
        creditAmount: true,
        harvestDueDate: true,
      },
    });
    const dues = bills.map((b) => day(b.harvestDueDate)).filter((x): x is string => !!x);
    const nextDue = dues.length ? [...dues].sort()[0]! : null;
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      village: c.village,
      balance: new Decimal(c.balance.toString()).toFixed(2),
      creditLimit: c.creditLimit ? new Decimal(c.creditLimit.toString()).toFixed(2) : null,
      isDealer: c.isDealer,
      dealerLicenceNo: c.dealerLicenceNo,
      nextDueDate: nextDue,
      overdue: !!nextDue && nextDue < today,
      seasonEnds: seasonEnd,
      bills: bills.map((b) => ({
        saleId: b.id,
        saleNumber: b.saleNumber,
        date: b.soldAt.toISOString().slice(0, 10),
        total: new Decimal(b.total.toString()).toFixed(2),
        credit: new Decimal(b.creditAmount.toString()).toFixed(2),
        dueDate: day(b.harvestDueDate),
      })),
    };
  }

  /** The reminder text for one farmer (what the app puts into WhatsApp or SMS). */
  async reminder(t: TenantContext, customerId: string) {
    const [f, s, org] = await Promise.all([
      this.farmer(t, customerId),
      this.settings(t.organizationId),
      this.prisma.organization.findUniqueOrThrow({
        where: { id: t.organizationId },
        select: { name: true },
      }),
    ]);
    if (new Decimal(f.balance).lte(0)) {
      throw new DomainError('NOTHING_DUE', 'This farmer has nothing due');
    }
    return {
      phone: f.phone,
      message: renderReminder(s.reminderTemplate, {
        name: f.name,
        amount: f.balance,
        date: f.nextDueDate,
        shop: org.name,
      }),
    };
  }

  // ---------- Home ----------

  /** Agri Home cards in one call (everything computed on the server). */
  async home(t: TenantContext) {
    const branchId = branchOf(t);
    const org = t.organizationId;
    const todayIso = todayInIndia();
    const today = new Date(`${todayIso}T00:00:00Z`);
    const monthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
    const in30Days = new Date(today.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const [expired, expiring, returnSoon, low, dueMonth, sales, licences, villages] =
      await Promise.all([
        this.prisma.$queryRaw<{ n: bigint; v: string | null }[]>`
          SELECT count(*)::bigint AS n, sum(quantity_on_hand * unit_cost)::text AS v
          FROM inventory_batches
          WHERE organization_id = ${org}::uuid AND branch_id = ${branchId}::uuid
            AND quantity_on_hand > 0 AND expiry_date IS NOT NULL AND expiry_date < ${today}::date`,
        this.prisma.$queryRaw<{ n: bigint; v: string | null }[]>`
          SELECT count(*)::bigint AS n, sum(quantity_on_hand * unit_cost)::text AS v
          FROM inventory_batches
          WHERE organization_id = ${org}::uuid AND branch_id = ${branchId}::uuid
            AND quantity_on_hand > 0 AND expiry_date >= ${today}::date
            AND expiry_date <= ${monthEnd}::date`,
        this.returnWindowSoon(org, branchId, todayIso),
        this.prisma.$queryRaw<{ n: bigint }[]>`
          SELECT count(*)::bigint AS n
          FROM inventory_balances b JOIN products p ON p.id = b.product_id
          WHERE b.organization_id = ${org}::uuid AND b.branch_id = ${branchId}::uuid
            AND p.deleted_at IS NULL AND p.status = 'ACTIVE' AND p.min_stock_level > 0
            AND b.quantity_on_hand <= p.min_stock_level`,
        this.prisma.$queryRaw<{ v: string | null }[]>`
          SELECT sum(s.credit_amount)::text AS v FROM sales s
          WHERE s.organization_id = ${org}::uuid AND s.status = 'COMPLETED' AND s.credit_amount > 0
            AND s.harvest_due_date BETWEEN ${monthStart}::date AND ${monthEnd}::date`,
        this.prisma.$queryRaw<{ total: string | null; bills: bigint }[]>`
          SELECT sum(total)::text AS total, count(*)::bigint AS bills FROM sales
          WHERE organization_id = ${org}::uuid AND branch_id = ${branchId}::uuid
            AND status = 'COMPLETED'
            AND (sold_at AT TIME ZONE 'Asia/Kolkata')::date = ${todayIso}::date`,
        this.licences(t),
        this.villageDues(t),
      ]);
    const money = (v: string | null | undefined) => new Decimal(v ?? 0).toFixed(2);
    return {
      todaySales: money(sales[0]?.total),
      todayBills: Number(sales[0]?.bills ?? 0),
      expiredBatches: Number(expired[0]?.n ?? 0),
      expiredValue: money(expired[0]?.v),
      expiringThisMonthBatches: Number(expiring[0]?.n ?? 0),
      expiringThisMonthValue: money(expiring[0]?.v),
      returnWindow: returnSoon,
      lowStockCount: Number(low[0]?.n ?? 0),
      duesAtHarvestThisMonth: money(dueMonth[0]?.v),
      topVillages: villages.villages.slice(0, 3),
      // expired, or expiring within 30 days
      licenceWarnings: licences.filter(
        (l) => l.isActive && !!l.validUntil && l.validUntil <= in30Days,
      ),
      hasLicence: licences.some((l) => l.isActive),
    };
  }

  /**
   * Batches that can still go back to the company but only for a little longer: the supplier's return window
   * (days before expiry) is about to close, or has just closed. Counts and value at cost.
   */
  private async returnWindowSoon(org: string, branchId: string, todayIso: string) {
    const rows = await this.prisma.$queryRaw<{ n: bigint; v: string | null }[]>`
      SELECT count(*)::bigint AS n, sum(b.quantity_on_hand * b.unit_cost)::text AS v FROM (
        SELECT b.*, (SELECT s.return_window_days FROM purchase_items pi
                      JOIN purchases pu ON pu.id = pi.purchase_id AND pu.status <> 'CANCELLED'
                      JOIN suppliers s ON s.id = pu.supplier_id
                     WHERE pi.product_id = b.product_id AND pi.batch_number = b.batch_number
                       AND pu.branch_id = b.branch_id
                     ORDER BY pu.purchase_date DESC LIMIT 1) AS win
        FROM inventory_batches b
        WHERE b.organization_id = ${org}::uuid AND b.branch_id = ${branchId}::uuid
          AND b.quantity_on_hand > 0 AND b.expiry_date IS NOT NULL
          AND b.expiry_date >= ${todayIso}::date
      ) b
      WHERE b.win IS NOT NULL
        AND (b.expiry_date - b.win) <= (${todayIso}::date + 14)
        AND (b.expiry_date - b.win) >= ${todayIso}::date`;
    return { batches: Number(rows[0]?.n ?? 0), value: new Decimal(rows[0]?.v ?? 0).toFixed(2) };
  }

  // ---------- suppliers (agri fields) ----------

  /** Supplier set-up for agri: source certificate reference and the company's return window. */
  async supplierAgri(t: TenantContext, supplierId: string) {
    const s = await this.prisma.supplier.findFirst({
      where: { id: supplierId, organizationId: t.organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        drugLicenceNumber: true,
        sourceCertificateRef: true,
        returnWindowDays: true,
      },
    });
    if (!s) throw new AppException('SUPPLIER_NOT_FOUND', 'Supplier not found', 404);
    return {
      id: s.id,
      name: s.name,
      licenceNumber: s.drugLicenceNumber,
      sourceCertificateRef: s.sourceCertificateRef,
      returnWindowDays: s.returnWindowDays,
    };
  }

  async updateSupplierAgri(
    t: TenantContext,
    supplierId: string,
    dto: { sourceCertificateRef?: string | null; returnWindowDays?: number | null },
    meta: Meta,
  ) {
    const s = await this.prisma.supplier.findFirst({
      where: { id: supplierId, organizationId: t.organizationId, deletedAt: null },
      select: { id: true, sourceCertificateRef: true, returnWindowDays: true },
    });
    if (!s) throw new AppException('SUPPLIER_NOT_FOUND', 'Supplier not found', 404);
    await this.prisma.supplier.update({
      where: { id: supplierId },
      data: {
        ...(dto.sourceCertificateRef !== undefined
          ? { sourceCertificateRef: dto.sourceCertificateRef }
          : {}),
        ...(dto.returnWindowDays !== undefined ? { returnWindowDays: dto.returnWindowDays } : {}),
        version: { increment: 1 },
      },
    });
    await this.audit.record(this.prisma, {
      organizationId: t.organizationId,
      actorId: t.userId,
      action: 'agri.supplier.update',
      entityType: 'supplier',
      entityId: supplierId,
      before: {
        sourceCertificateRef: s.sourceCertificateRef,
        returnWindowDays: s.returnWindowDays,
      },
      after: { ...dto },
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
    });
    return this.supplierAgri(t, supplierId);
  }
}

/** The settings as plain JSON (what is stored and audited). */
function settingsSnapshot(s: AgriSettings) {
  return {
    requirePosReceipt: s.requirePosReceipt,
    requireFarmer: s.requireFarmer,
    kharif: { from: s.seasons.kharif.from, to: s.seasons.kharif.to },
    rabi: { from: s.seasons.rabi.from, to: s.seasons.rabi.to },
    reminderTemplate: s.reminderTemplate,
  };
}

/** Reads the agri block of the organization settings with defaults, tolerating missing or odd values. */
export function readAgriSettings(settings: Prisma.JsonValue | null | undefined): AgriSettings {
  const a = ((settings as Record<string, unknown> | null)?.agri ?? {}) as Record<string, unknown>;
  const month = (v: unknown, d: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12 ? v : d;
  const range = (v: unknown, d: { from: number; to: number }) => {
    const r = (v ?? {}) as { from?: unknown; to?: unknown };
    return { from: month(r.from, d.from), to: month(r.to, d.to) };
  };
  return {
    requirePosReceipt: a.requirePosReceipt === true,
    requireFarmer: a.requireFarmer !== false,
    seasons: {
      kharif: range(a.kharif, DEFAULT_SEASONS.kharif),
      rabi: range(a.rabi, DEFAULT_SEASONS.rabi),
    },
    reminderTemplate:
      typeof a.reminderTemplate === 'string' && a.reminderTemplate.trim()
        ? a.reminderTemplate
        : DEFAULT_REMINDER_TEMPLATE,
  };
}

export { isAgriKind, isFertilizerKind };
