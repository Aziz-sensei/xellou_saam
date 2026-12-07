import { z } from 'zod';

/**
 * Secrets de développement : pratiques en local, interdits en production (vérifié ci-dessous).
 * Ne jamais les réutiliser ailleurs.
 */
export const DEV_SECRETS = {
  JWT_ACCESS_SECRET: 'dev-only-jwt-secret-change-me-0123456789abcdef',
  OTP_PEPPER: 'dev-only-otp-pepper-change-me',
  TOTP_ENC_KEY: '0'.repeat(64),
  INGEST_KEY: 'dev-only-ingest-key-change-me',
} as const;

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** Variables d'environnement, validées au démarrage : l'API refuse de démarrer si une valeur manque. */
const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    CORS_ORIGINS: z.string().default(''),
    /** Signature des jetons d'accès (HS256) — 32 caractères minimum. */
    JWT_ACCESS_SECRET: z.string().min(32).default(DEV_SECRETS.JWT_ACCESS_SECRET),
    /** Clé secrète mêlée aux codes SMS avant stockage. */
    OTP_PEPPER: z.string().min(16).default(DEV_SECRETS.OTP_PEPPER),
    /** Clé AES-256 (64 caractères hexadécimaux) pour chiffrer les secrets 2FA en base. */
    TOTP_ENC_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i, '64 caractères hexadécimaux attendus')
      .default(DEV_SECRETS.TOTP_ENC_KEY),
    /** Fournisseur SMS : « dev » = simulation (aucun SMS envoyé, code visible en développement). */
    SMS_PROVIDER: z.enum(['dev']).default('dev'),
    /** Cookie de session « Secure » (HTTPS obligatoire) — true en production. */
    COOKIE_SECURE: bool,
    /**
     * Mode test (développement uniquement) : n'importe quel e-mail + mot de passe ouvre
     * l'administration, sans double authentification. Interdit en production.
     */
    DEV_LOGIN_ANY: bool,
    /** Dossier des fichiers déposés (photos des bêtes). Relatif au dossier de lancement de l'API. */
    STORAGE_DIR: z.string().min(1).default('storage'),
    /** Clé partagée exigée des messages de colliers (en-tête X-Ingest-Key) — 24 caractères minimum. */
    INGEST_KEY: z.string().min(24).default(DEV_SECRETS.INGEST_KEY),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    for (const key of Object.keys(DEV_SECRETS) as (keyof typeof DEV_SECRETS)[]) {
      if (env[key] === DEV_SECRETS[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'secret de développement interdit en production',
        });
      }
    }
    if (env.SMS_PROVIDER === 'dev') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_PROVIDER'],
        message: 'la simulation SMS est interdite en production',
      });
    }
    if (env.DEV_LOGIN_ANY) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_LOGIN_ANY'],
        message: 'le mode test de connexion est interdit en production',
      });
    }
    if (!env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'doit valoir true en production',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Configuration invalide :\n${lines.join('\n')}`);
  }
  return parsed.data;
}
