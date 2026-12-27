import { Controller, Get, NotFoundException, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

class IncidentFilters {
  @IsOptional() @IsUUID()
  cameraId?: string;

  @IsOptional() @IsIn(['open', 'recovered', 'removed'])
  state?: 'open' | 'recovered' | 'removed';

  @IsOptional() @IsIn(['pending', 'acknowledged'])
  ack?: 'pending' | 'acknowledged';

  @Type(() => Number) @IsInt() @Min(1) @Max(1000000)
  page = 1;
}

const include = { operator: { select: { name: true } } };

@Controller('incidents')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.OPERATOR)
export class IncidentsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(@Query() filters: IncidentFilters) {
    const { cameraId, state, ack, page } = filters;
    const where: Prisma.StreamIncidentWhereInput = {
      cameraId,
      ...(state === 'open' && { endedAt: null }),
      ...(state === 'recovered' && { endedAt: { not: null }, removed: false }),
      ...(state === 'removed' && { removed: true }),
      ...(ack && { acknowledgedAt: ack === 'pending' ? null : { not: null } }),
    };
    const take = 20;
    const [items, total, active, pending] = await this.prisma.$transaction([
      this.prisma.streamIncident.findMany({
        where, include,
        orderBy: [{ endedAt: { sort: 'desc', nulls: 'first' } }, { startedAt: 'desc' }, { id: 'asc' }],
        take, skip: (page - 1) * take,
      }),
      this.prisma.streamIncident.count({ where }),
      this.prisma.streamIncident.count({ where: { endedAt: null } }),
      this.prisma.streamIncident.count({ where: { endedAt: null, acknowledgedAt: null } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items, total, active, pending, pages: Math.ceil(total / take) };
  }

  @Patch(':id/ack')
  async acknowledge(@Param('id') id: string, @Req() req: { user: { userId: string } }) {
    // The first responder owns the acknowledgement, including on retries.
    await this.prisma.streamIncident.updateMany({
      where: { id, acknowledgedAt: null },
      data: { acknowledgedAt: new Date(), acknowledgedBy: req.user.userId },
    });
    const incident = await this.prisma.streamIncident.findUnique({ where: { id }, include });
    if (!incident) throw new NotFoundException('Incident not found');
    return incident;
  }
}
