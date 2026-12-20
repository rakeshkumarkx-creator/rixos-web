import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SupportService, UpdateSupportTicketInput } from './support.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('support/tickets')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  createTicket(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { subject?: string; category?: string; priority?: string; message?: string },
  ) {
    return this.supportService.createTicket(req.user.userId, body ?? {});
  }

  @Get('support/tickets')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  listMyTickets(@Req() req: { user: AuthenticatedUser }) {
    return this.supportService.listMyTickets(req.user.userId);
  }

  @Get('admin/support/tickets')
  @Roles(Role.SUPER_ADMIN)
  listAllTickets() {
    return this.supportService.listAllTickets();
  }

  @Patch('admin/support/tickets/:id')
  @Roles(Role.SUPER_ADMIN)
  updateTicket(@Param('id') id: string, @Body() body: UpdateSupportTicketInput) {
    return this.supportService.updateTicket(id, body ?? {});
  }
}
