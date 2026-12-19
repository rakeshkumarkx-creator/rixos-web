import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAuditLogs(params: {
    actorId?: string;
    targetType?: string;
    targetId?: string;
    from?: string;
    to?: string;
    take?: number;
  }) {
    const from = params.from ? new Date(params.from) : undefined;
    const to = params.to ? new Date(params.to) : undefined;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      throw new BadRequestException('Invalid from/to date.');
    }
    const rows = await this.prisma.auditLog.findMany({
      where: {
        ...(params.actorId ? { actorId: params.actorId } : {}),
        ...(params.targetType ? { targetType: params.targetType } : {}),
        ...(params.targetId ? { targetId: params.targetId } : {}),
        ...(from || to
          ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(params.take ?? 100, 1), 500),
      include: {
        actor: { select: { id: true, username: true, role: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      actorId: r.actorId,
      actorUsername: r.actor.username,
      actorRole: r.actor.role,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      beforeState: r.beforeState ?? null,
      afterState: r.afterState ?? null,
      reason: r.reason,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt,
    }));
  }
}
