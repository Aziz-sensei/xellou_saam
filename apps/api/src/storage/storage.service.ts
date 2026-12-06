import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';
const EXT: Record<ImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MIME: Record<string, ImageType> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/**
 * Reconnaît le format réel d'une image par ses premiers octets
 * (on ne fait pas confiance au type annoncé par le navigateur).
 */
export function sniffImage(buf: Buffer): ImageType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/**
 * Stockage des fichiers sur disque (développement et petit déploiement).
 * Une clé = « dossier/nom.ext » générée côté serveur : jamais un chemin fourni par l'utilisateur.
 * Remplaçable plus tard par un stockage objet (S3 compatible) derrière la même interface.
 */
@Injectable()
export class StorageService {
  private readonly root: string;

  constructor(config: ConfigService<Env, true>) {
    this.root = resolve(config.get('STORAGE_DIR', { infer: true }));
  }

  async saveImage(folder: string, type: ImageType, data: Buffer): Promise<string> {
    const key = `${folder}/${randomBytes(16).toString('hex')}.${EXT[type]}`;
    const path = this.pathOf(key);
    await mkdir(resolve(path, '..'), { recursive: true });
    await writeFile(path, data);
    return key;
  }

  async read(key: string): Promise<{ data: Buffer; type: ImageType } | null> {
    const type = MIME[key.split('.').pop() ?? ''];
    if (!type) return null;
    try {
      return { data: await readFile(this.pathOf(key)), type };
    } catch {
      return null;
    }
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string): string {
    if (!/^[a-z0-9-]+\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(key)) throw new Error('clé invalide');
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) throw new Error('clé invalide');
    return path;
  }
}
