import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators.js';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

interface Check {
  status: 'up' | 'down';
  latencyMs: number;
}

async function timed(fn: () => Promise<boolean>): Promise<Check> {
  const start = performance.now();
  const ok = await fn().catch(() => false);
  return { status: ok ? 'up' : 'down', latencyMs: Math.round(performance.now() - start) };
}

@Public()
@ApiTags('Système')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'État de l’API, de la base de données et de Redis' })
  async check(@Res({ passthrough: true }) res: Response) {
    const [database, redis] = await Promise.all([
      timed(
        async () => (await this.prisma.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`).length === 1,
      ),
      timed(() => this.redis.ping()),
    ]);
    const ok = database.status === 'up' && redis.status === 'up';
    res.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: ok ? 'ok' : 'degraded',
      checks: { database, redis },
      time: new Date().toISOString(),
    };
  }
}
