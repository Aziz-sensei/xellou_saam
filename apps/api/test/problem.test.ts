import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { toProblem } from '../src/common/problem.filter.js';

describe('erreurs au format problem+json', () => {
  it('404', () => {
    const p = toProblem(new NotFoundException('Bête introuvable'), '/api/v1/animals/x');
    expect(p).toMatchObject({
      status: 404,
      code: 'not_found',
      detail: 'Bête introuvable',
      instance: '/api/v1/animals/x',
    });
  });
  it('messages de validation multiples', () => {
    const p = toProblem(new BadRequestException(['name requis', 'species invalide']));
    expect(p.detail).toBe('name requis ; species invalide');
    expect(p.code).toBe('bad_request');
  });
  it('code métier explicite', () => {
    const p = toProblem(
      new ConflictException({ message: 'Collier déjà associé', code: 'device_already_assigned' }),
    );
    expect(p).toMatchObject({ status: 409, code: 'device_already_assigned' });
  });
  it('erreur inconnue : 500 sans fuite de détail interne', () => {
    const p = toProblem(new Error('mot de passe de la base : secret'));
    expect(p).toMatchObject({ status: 500, code: 'internal_error' });
    expect(JSON.stringify(p)).not.toContain('secret');
  });
});
