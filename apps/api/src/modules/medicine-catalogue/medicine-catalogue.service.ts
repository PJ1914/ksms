import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../../common/auth/auth.types';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { fitJoined, searchKey } from './domain/clean';
import { type ScheduleMatch, scheduleForComposition } from './domain/schedules';

/** One catalogue medicine as the shop app sees it. Reference data only: no price, batch or expiry. */
export interface CatalogueMedicine {
  id: number;
  name: string;
  company: string | null;
  form: string;
  dosageForm: string | null;
  packLabel: string | null;
  /** Tablets or capsules in one strip (TABLET and CAPSULE only). */
  packQuantity: number | null;
  salts: { name: string; strength: string | null }[];
  /** Salt names joined with " + ", ready for the medicine's generic name (max 160). Null when unknown. */
  genericName: string | null;
  /** Strengths joined with " + " (max 60). */
  strength: string | null;
  /** The source had only two salts for this medicine; a third may be missing. */
  compositionIncomplete: boolean;
  /** External-use pack (cream, lotion, ...): often outside Schedule H unless it has a steroid. */
  topical: boolean;
  discontinued: boolean;
  /** Suggestion from the official lists. The shop confirms the schedule printed on the pack. */
  scheduleSuggestion: ScheduleMatch | null;
  /** This shop already has a product with exactly this name. */
  inShop: boolean;
}

interface Row {
  id: number;
  name: string;
  form: string;
  dosage_form: string | null;
  pack_quantity: number | null;
  topical: boolean;
  discontinued: boolean;
  company: string | null;
  pack_label: string | null;
  incomplete: boolean | null;
  salts: { name: string; strength: string | null }[];
}

/** Trigram indexes need 3 characters; shorter input would scan the whole table. */
const MIN_KEY = 3;
const STATUS_TTL_MS = 10 * 60_000;
/** Matching ids are the same for every shop (reference data), so they are remembered briefly. */
const IDS_TTL_MS = 5 * 60_000;
const IDS_MAX = 500;

/**
 * Shared, read-only medicine catalogue (ADR-002). Rows carry no organization_id: they are reference data.
 * The only tenant data touched is the shop's own product names (inShop), always filtered by organization_id.
 */
@Injectable()
export class MedicineCatalogueService {
  private statusCache: { at: number; medicines: number } | null = null;
  /** query -> matching ids only. Never holds shop data: inShop is worked out per shop after the lookup. */
  private readonly idsCache = new Map<string, { at: number; ids: number[] }>();

  constructor(private readonly prisma: PrismaService) {}

  /** Whether the catalogue has been loaded on this server (it is empty until the import command runs). */
  async status() {
    if (!this.statusCache || Date.now() - this.statusCache.at > STATUS_TTL_MS) {
      const [row] = await this.prisma.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM medicine_catalogue`;
      this.statusCache = { at: Date.now(), medicines: Number(row?.n ?? 0) };
    }
    const medicines = this.statusCache.medicines;
    return { available: medicines > 0, medicines };
  }

  /**
   * Brand names that start with what was typed come first, then brands that contain it, then medicines whose
   * salt matches. Case, spaces and hyphens are ignored ("dolo 650" finds "Dolo-650"). Discontinued last.
   */
  async search(t: TenantContext, q: string, limit = 20): Promise<CatalogueMedicine[]> {
    const key = searchKey(q);
    if (key.length < MIN_KEY) return [];
    const take = Math.min(Math.max(limit, 1), 50);
    const cacheKey = `${q.trim().toLowerCase()}|${take}`;
    const hit = this.idsCache.get(cacheKey);
    if (hit && Date.now() - hit.at < IDS_TTL_MS) return this.load(t, hit.ids);
    const ids = await this.findIds(q, key, take);
    if (ids.length > 0 && this.idsCache.size >= IDS_MAX) {
      const oldest = this.idsCache.keys().next().value;
      if (oldest !== undefined) this.idsCache.delete(oldest);
    }
    // nothing found is not remembered: the list may be loaded a moment later
    if (ids.length > 0) this.idsCache.set(cacheKey, { at: Date.now(), ids });
    return this.load(t, ids);
  }

  /** The three ranked passes; no tenant data. */
  private async findIds(q: string, key: string, take: number): Promise<number[]> {
    const ids: number[] = [];
    const add = (rows: { id: number }[]) => {
      for (const r of rows) if (!ids.includes(r.id)) ids.push(r.id);
    };

    // "pan" should show "Pan 40 Tablet" before "Pany Tablet": whole-word matches first
    const word = `${q
      .trim()
      .toLowerCase()
      .replace(/[\\%_]/g, (c) => `\\${c}`)} %`;
    add(
      await this.prisma.$queryRaw<{ id: number }[]>`
        SELECT m.id FROM medicine_catalogue m
        WHERE regexp_replace(lower(m.name), '[^a-z0-9]+', '', 'g') LIKE ${`${key}%`}
        ORDER BY m.discontinued, (lower(m.name) LIKE ${word}) DESC, length(m.name), m.name
        LIMIT ${take}`,
    );
    if (ids.length < take) {
      add(
        await this.prisma.$queryRaw<{ id: number }[]>`
          SELECT m.id FROM medicine_catalogue m
          WHERE regexp_replace(lower(m.name), '[^a-z0-9]+', '', 'g') LIKE ${`%${key}%`}
            AND m.id <> ALL(${ids}::int[])
          ORDER BY m.discontinued, length(m.name), m.name
          LIMIT ${take - ids.length}`,
      );
    }
    if (ids.length < take) {
      add(
        await this.prisma.$queryRaw<{ id: number }[]>`
          SELECT m.id FROM medicine_catalogue m
          WHERE m.composition_id IN (
            SELECT cs.composition_id FROM medicine_catalogue_composition_substances cs
            JOIN medicine_catalogue_substances s ON s.id = cs.substance_id
            WHERE regexp_replace(lower(s.name), '[^a-z0-9]+', '', 'g') LIKE ${`%${key}%`})
            AND m.id <> ALL(${ids}::int[])
          ORDER BY m.discontinued, length(m.name), m.name
          LIMIT ${take - ids.length}`,
      );
    }
    return ids;
  }

  async get(t: TenantContext, id: number): Promise<CatalogueMedicine> {
    const [m] = await this.load(t, [id]);
    if (!m) throw new AppException('NOT_FOUND', 'Medicine not found in the catalogue', 404);
    return m;
  }

  /** Full rows for the given ids, in the given order. */
  private async load(t: TenantContext, ids: number[]): Promise<CatalogueMedicine[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT m.id, m.name, m.form, m.dosage_form, m.pack_quantity, m.topical, m.discontinued,
             c.name AS company, p.label AS pack_label, co.incomplete,
             COALESCE(
               json_agg(json_build_object('name', s.name, 'strength', cs.strength) ORDER BY cs.position)
                 FILTER (WHERE s.id IS NOT NULL),
               '[]'::json) AS salts
      FROM medicine_catalogue m
      LEFT JOIN medicine_catalogue_companies c ON c.id = m.company_id
      LEFT JOIN medicine_catalogue_packs p ON p.id = m.pack_id
      LEFT JOIN medicine_catalogue_compositions co ON co.id = m.composition_id
      LEFT JOIN medicine_catalogue_composition_substances cs ON cs.composition_id = m.composition_id
      LEFT JOIN medicine_catalogue_substances s ON s.id = cs.substance_id
      WHERE m.id = ANY(${ids}::int[])
      GROUP BY m.id, c.name, p.label, co.incomplete`;

    // tenant data: only this shop's own product names
    const owned = await this.prisma.product.findMany({
      where: {
        organizationId: t.organizationId,
        deletedAt: null,
        name: { in: rows.map((r) => r.name), mode: 'insensitive' },
      },
      select: { name: true },
    });
    const have = new Set(owned.map((p) => p.name.trim().toLowerCase()));

    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is Row => !!r)
      .map((r) => {
        const names = r.salts.map((s) => s.name);
        const strengths = r.salts.map((s) => s.strength).filter((s): s is string => !!s);
        return {
          id: r.id,
          name: r.name,
          company: r.company,
          form: r.form,
          dosageForm: r.dosage_form,
          packLabel: r.pack_label,
          packQuantity: r.pack_quantity,
          salts: r.salts,
          genericName: names.length ? fitJoined(names, 160) : null,
          strength: strengths.length ? fitJoined(strengths, 60) : null,
          compositionIncomplete: !!r.incomplete,
          topical: r.topical,
          discontinued: r.discontinued,
          scheduleSuggestion: scheduleForComposition(names, r.form),
          inShop: have.has(r.name.trim().toLowerCase()),
        };
      });
  }
}
