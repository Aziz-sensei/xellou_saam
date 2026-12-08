import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isStaffRole } from '@xellou/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { PassportService } from '../passport/passport.service.js';
import { TransfersService } from './transfers.service.js';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });
const ProposeBody = z.object({ buyerPhone: z.string().trim().min(6, 'Numéro de l’acheteur obligatoire').max(25) });
const CheckoutBody = z.object({ provider: z.enum(['wave', 'orange_money']), farmId: z.uuid().optional() });
const IdemKey = z.string().trim().min(8).max(100).optional();

const breederOnly = (user: AuthUser) => {
  if (isStaffRole(user.role)) {
    throw new ForbiddenException({ message: 'Seuls les éleveurs vendent et achètent des bêtes.', code: 'forbidden' });
  }
};

@ApiTags('Passeport & transferts')
@ApiBearerAuth()
@Controller()
export class TransfersController {
  constructor(
    private readonly transfers: TransfersService,
    private readonly passports: PassportService,
  ) {}

  // ───────────── passeport ─────────────

  @Get('animals/:id/passport.pdf')
  @ApiOperation({ summary: 'Passeport de la bête en PDF (avec code QR de vérification)' })
  async pdf(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Res() res: Response) {
    const file = await this.passports.pdf(user, id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'Cache-Control': 'no-store',
    });
    res.send(file.data);
  }

  @Get('passports/verify/:code')
  @Public()
  @ApiOperation({ summary: 'Vérification publique d’un passeport (authentique, volé ou non), sans donnée personnelle' })
  verify(@Param('code') code: string) {
    return this.passports.verify(code);
  }

  // ───────────── vendeur ─────────────

  @Post('animals/:id/transfers')
  @ApiOperation({ summary: 'RG‑13 : proposer la vente de la bête à un éleveur inscrit (son numéro)' })
  propose(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ProposeBody)) body: z.infer<typeof ProposeBody>,
  ) {
    breederOnly(user);
    return this.transfers.propose(user, id, body.buyerPhone);
  }

  @Post('transfers/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Le vendeur annule la vente (tant qu’elle n’est pas payée)' })
  cancel(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.transfers.cancel(user, id);
  }

  // ───────────── acheteur ─────────────

  @Get('transfers')
  @ApiOperation({ summary: 'Mes achats proposés et mes ventes récentes' })
  mine(@CurrentUser() user: AuthUser) {
    return this.transfers.mine(user);
  }

  @Get('transfers/:id')
  @ApiOperation({ summary: 'Une vente (vendeur, acheteur ou équipe)' })
  view(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.transfers.view(user, id);
  }

  @Post('transfers/:id/decline')
  @HttpCode(200)
  @ApiOperation({ summary: 'L’acheteur refuse la vente' })
  decline(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.transfers.decline(user, id);
  }

  @Post('transfers/:id/checkout')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'L’acheteur accepte et paie les frais (Wave ou Orange Money) ; la bête change de propriétaire au paiement' })
  checkout(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(CheckoutBody)) body: z.infer<typeof CheckoutBody>,
    @Headers('idempotency-key') key: string | undefined,
  ) {
    breederOnly(user);
    const idem = IdemKey.safeParse(key);
    if (!idem.success) throw new BadRequestException({ message: 'Idempotency-Key invalide.', code: 'validation_failed' });
    return this.transfers.checkout(user, id, body.provider, body.farmId, idem.data);
  }
}
