import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export const SUPPORT_CATEGORIES = ['Account', 'Wallet & Payments', 'Investment', 'Team & Referral', 'Technical'] as const;
export const SUPPORT_PRIORITIES = ['Low', 'Normal', 'High'] as const;
export const SUPPORT_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED'] as const;

export interface CreateSupportTicketInput {
  subject?: string;
  category?: string;
  priority?: string;
  message?: string;
}

export interface UpdateSupportTicketInput {
  status?: string;
  adminReply?: string | null;
}

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async createTicket(userId: string, input: CreateSupportTicketInput) {
    const subject = (input.subject ?? '').trim();
    const message = (input.message ?? '').trim();
    const category = (input.category ?? '').trim();
    const priority = (input.priority ?? 'Normal').trim();

    if (subject.length < 3 || subject.length > 120) {
      throw new BadRequestException('Subject must be 3-120 characters.');
    }
    if (message.length < 10 || message.length > 2000) {
      throw new BadRequestException('Message must be 10-2000 characters.');
    }
    if (!(SUPPORT_CATEGORIES as readonly string[]).includes(category)) {
      throw new BadRequestException(`Category must be one of: ${SUPPORT_CATEGORIES.join(', ')}.`);
    }
    if (!(SUPPORT_PRIORITIES as readonly string[]).includes(priority)) {
      throw new BadRequestException(`Priority must be one of: ${SUPPORT_PRIORITIES.join(', ')}.`);
    }

    return this.prisma.supportTicket.create({
      data: { userId, subject, category, priority, message },
    });
  }

  async listMyTickets(userId: string) {
    return this.prisma.supportTicket.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listAllTickets() {
    return this.prisma.supportTicket.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { username: true, email: true } } },
    });
  }

  async updateTicket(ticketId: string, input: UpdateSupportTicketInput) {
    const existing = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!existing) throw new NotFoundException(`Support ticket ${ticketId} not found.`);

    const data: { status?: string; adminReply?: string | null } = {};
    if (input.status !== undefined) {
      const status = input.status.trim().toUpperCase();
      if (!(SUPPORT_STATUSES as readonly string[]).includes(status)) {
        throw new BadRequestException(`Status must be one of: ${SUPPORT_STATUSES.join(', ')}.`);
      }
      data.status = status;
    }
    if (input.adminReply !== undefined) {
      const reply = input.adminReply?.trim() ?? '';
      if (reply.length > 2000) throw new BadRequestException('Admin reply must be at most 2000 characters.');
      data.adminReply = reply || null;
    }

    return this.prisma.supportTicket.update({
      where: { id: ticketId },
      data,
      include: { user: { select: { username: true, email: true } } },
    });
  }
}
