import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { SupportService } from './support.service';

interface FakeTicket {
  id: string;
  userId: string;
  subject: string;
  category: string;
  priority: string;
  message: string;
  status: string;
  adminReply: string | null;
  createdAt: Date;
}

function makeFakePrisma(seed: FakeTicket[] = []) {
  const tickets = [...seed];
  let seq = tickets.length;
  const prisma = {
    supportTicket: {
      create: async ({ data }: { data: Omit<FakeTicket, 'id' | 'status' | 'adminReply' | 'createdAt'> }) => {
        seq += 1;
        const ticket: FakeTicket = {
          id: `ticket-${seq}`,
          ...data,
          status: 'OPEN',
          adminReply: null,
          createdAt: new Date(),
        };
        tickets.push(ticket);
        return ticket;
      },
      findMany: async ({ where }: { where?: { userId?: string } } = {}) =>
        tickets.filter((tk) => !where?.userId || tk.userId === where.userId),
      findUnique: async ({ where }: { where: { id: string } }) =>
        tickets.find((tk) => tk.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<FakeTicket> }) => {
        const found = tickets.find((tk) => tk.id === where.id);
        if (!found) return null;
        Object.assign(found, data);
        return found;
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, tickets };
}

describe('SupportService (member tickets)', () => {
  it('creates a ticket scoped to the member with validated fields', async () => {
    const { prisma } = makeFakePrisma();
    const service = new SupportService(prisma);
    const ticket = await service.createTicket('member-1', {
      subject: 'Wallet balance not updating',
      category: 'Wallet & Payments',
      priority: 'High',
      message: 'My main wallet balance did not change after spin.',
    });
    assert.equal(ticket.userId, 'member-1');
    assert.equal(ticket.status, 'OPEN');
    assert.equal(ticket.priority, 'High');
  });

  it('rejects invalid category, priority and short message', async () => {
    const { prisma } = makeFakePrisma();
    const service = new SupportService(prisma);
    await assert.rejects(
      () => service.createTicket('member-1', { subject: 'Valid subject', category: 'Other', message: 'Long enough message here' }),
      BadRequestException,
    );
    await assert.rejects(
      () => service.createTicket('member-1', { subject: 'Valid subject', category: 'Account', priority: 'Urgent', message: 'Long enough message here' }),
      BadRequestException,
    );
    await assert.rejects(
      () => service.createTicket('member-1', { subject: 'Valid subject', category: 'Account', message: 'short' }),
      BadRequestException,
    );
  });

  it('lists only the tickets of the requesting member', async () => {
    const { prisma } = makeFakePrisma();
    const service = new SupportService(prisma);
    await service.createTicket('member-1', { subject: 'Mine one', category: 'Account', message: 'Mine message long enough' });
    await service.createTicket('member-2', { subject: 'Theirs one', category: 'Account', message: 'Theirs message long enough' });
    const mine = await service.listMyTickets('member-1');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].subject, 'Mine one');
    const all = await service.listAllTickets();
    assert.equal(all.length, 2);
  });

  it('admin update validates status and stores reply; missing ticket 404s', async () => {
    const { prisma } = makeFakePrisma();
    const service = new SupportService(prisma);
    const created = await service.createTicket('member-1', {
      subject: 'Login issue',
      category: 'Account',
      message: 'I cannot sign in since morning.',
    });
    const updated = await service.updateTicket(created.id, { status: 'RESOLVED', adminReply: 'Fixed, please retry.' });
    assert.equal(updated.status, 'RESOLVED');
    assert.equal(updated.adminReply, 'Fixed, please retry.');
    await assert.rejects(() => service.updateTicket(created.id, { status: 'WAITING' }), BadRequestException);
    await assert.rejects(() => service.updateTicket('missing-id', { status: 'CLOSED' }), NotFoundException);
  });
});
