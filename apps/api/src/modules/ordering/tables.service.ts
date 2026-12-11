import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ENV, type Env } from '../../config/config.module';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { hashToken, newTableToken } from './domain/tokens';
import type { CreateTableDto, UpdateTableDto } from './ordering.dto';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

interface Scope {
  organizationId: string;
  branchId: string;
  actorId: string;
}

const SELECT = { id: true, label: true, isActive: true, createdAt: true, updatedAt: true } as const;

/** Tables and their QR links. Only a hash of the secret is stored, so a link is shown once: on create and on rotate. */
@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private link(token: string): string {
    return `${(this.env.PUBLIC_SITE_URL ?? '').replace(/\/$/, '')}/m/${token}`;
  }

  list(s: Pick<Scope, 'organizationId' | 'branchId'>) {
    return this.prisma.foodTable.findMany({
      where: { organizationId: s.organizationId, branchId: s.branchId },
      select: SELECT,
      orderBy: { label: 'asc' },
    });
  }

  async create(s: Scope, dto: CreateTableDto, meta: Meta) {
    const token = newTableToken();
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.foodTable.create({
          data: {
            organizationId: s.organizationId,
            branchId: s.branchId,
            label: dto.label,
            tokenHash: hashToken(token),
          },
          select: SELECT,
        });
        await this.audit.record(tx, {
          organizationId: s.organizationId,
          branchId: s.branchId,
          actorId: s.actorId,
          action: 'food_table.create',
          entityType: 'food_table',
          entityId: created.id,
          after: { label: created.label },
          ...meta,
        });
        return created;
      });
      return { ...row, qrLink: this.link(token) };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppException('DUPLICATE', `A table called "${dto.label}" already exists`, 409);
      }
      throw e;
    }
  }

  async update(s: Scope, id: string, dto: UpdateTableDto, meta: Meta) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const hit = await tx.foodTable.updateMany({
          where: { id, organizationId: s.organizationId, branchId: s.branchId },
          data: { label: dto.label, isActive: dto.isActive },
        });
        if (hit.count === 0) throw new AppException('NOT_FOUND', 'Table not found', 404);
        await this.audit.record(tx, {
          organizationId: s.organizationId,
          branchId: s.branchId,
          actorId: s.actorId,
          action: 'food_table.update',
          entityType: 'food_table',
          entityId: id,
          after: { label: dto.label, isActive: dto.isActive },
          ...meta,
        });
        return tx.foodTable.findUniqueOrThrow({ where: { id }, select: SELECT });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppException('DUPLICATE', 'Another table already has this name', 409);
      }
      throw e;
    }
  }

  /** A new link. The old one stops working at once: its hash is overwritten in the same statement. */
  async rotate(s: Scope, id: string, meta: Meta) {
    const token = newTableToken();
    return this.prisma.$transaction(async (tx) => {
      const hit = await tx.foodTable.updateMany({
        where: { id, organizationId: s.organizationId, branchId: s.branchId },
        data: { tokenHash: hashToken(token) },
      });
      if (hit.count === 0) throw new AppException('NOT_FOUND', 'Table not found', 404);
      await this.audit.record(tx, {
        organizationId: s.organizationId,
        branchId: s.branchId,
        actorId: s.actorId,
        action: 'food_table.rotate_token',
        entityType: 'food_table',
        entityId: id,
        ...meta,
      });
      const row = await tx.foodTable.findUniqueOrThrow({ where: { id }, select: SELECT });
      return { ...row, qrLink: this.link(token) };
    });
  }
}
