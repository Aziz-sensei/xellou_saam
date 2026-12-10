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
  PAYMENT_WEBHOOK_SECRET: 'dev-only-payment-webhook-secret-change-me',
} as const;

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** Variables d'environnement, validées au démarrage : l'API refuse de démarrer si une valeur manque. */
const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /**
     * Où tourne l'API (lot 10) : « local » (poste de développement), « staging » (préproduction en
     * ligne : vraies sécurités, mais SMS et paiement simulés, bandeau « Démonstration » visible) ou
     * « production » (fournisseurs réels obligatoires).
     */
    APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Adresse d'écoute : 127.0.0.1 en local, 0.0.0.0 dans un conteneur (derrière Caddy). */
    HOST: z.string().min(1).default('127.0.0.1'),
    /** Derrière un proxy (Caddy) : lire l'adresse du visiteur dans X-Forwarded-For (1 proxy de confiance). */
    TRUST_PROXY: bool,
    /** Documentation OpenAPI (/api/docs) : active par défaut, sauf en production. */
    API_DOCS: z.enum(['true', 'false']).optional(),
    /** Limite globale de requêtes par adresse IP et par minute (hors réception des colliers). */
    RATE_LIMIT_PER_MIN: z.coerce.number().int().min(10).max(100_000).default(600),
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
    /**
     * Démonstration en ligne (préproduction seulement) : côté éleveur, n'importe quel code est accepté ;
     * un numéro non inscrit ouvre le compte de démonstration. La connexion de l'équipe reste protégée.
     * Interdit en production.
     */
    DEMO_ANY_CODE: bool,
    /** Dossier des fichiers déposés (photos des bêtes). Relatif au dossier de lancement de l'API. */
    STORAGE_DIR: z.string().min(1).default('storage'),
    /** Clé partagée exigée des messages de colliers (en-tête X-Ingest-Key) — 24 caractères minimum. */
    INGEST_KEY: z.string().min(24).default(DEV_SECRETS.INGEST_KEY),
    /**
     * Paiements Mobile Money : « sandbox » = bac à sable (aucun argent ne circule ; l'écran propose
     * « Simuler la validation »). Les adaptateurs Wave / Orange Money se brancheront ici (R‑10).
     */
    PAYMENT_PROVIDER: z.enum(['sandbox']).default('sandbox'),
    /** Secret de signature des notifications de paiement (HMAC-SHA256 du corps brut). */
    PAYMENT_WEBHOOK_SECRET: z.string().min(24).default(DEV_SECRETS.PAYMENT_WEBHOOK_SECRET),
    /** Adresse publique de l'application Web (lien de paiement dans les SMS). */
    PUBLIC_WEB_URL: z.url().default('http://127.0.0.1:5173'),
  })
  .superRefine((env, ctx) => {
    const issue = (key: string, message: string) => ctx.addIssue({ code: 'custom', path: [key], message });
    if (env.NODE_ENV !== 'production') {
      if (env.APP_ENV !== 'local') issue('NODE_ENV', 'doit valoir production en préproduction et en production');
      return;
    }
    // ── En ligne (préproduction comme production) : vraies sécurités ──
    if (env.APP_ENV === 'local') issue('APP_ENV', 'indiquez staging (préproduction) ou production');
    for (const key of Object.keys(DEV_SECRETS) as (keyof typeof DEV_SECRETS)[]) {
      if (env[key] === DEV_SECRETS[key]) issue(key, 'secret de développement interdit en ligne');
    }
    if (env.DEV_LOGIN_ANY) issue('DEV_LOGIN_ANY', 'le mode test de connexion est interdit en ligne');
    if (!env.COOKIE_SECURE) issue('COOKIE_SECURE', 'doit valoir true en ligne (HTTPS)');
    if (!env.PUBLIC_WEB_URL.startsWith('https://')) issue('PUBLIC_WEB_URL', 'adresse https:// attendue en ligne');
    // ── Production : aucun service simulé ──
    if (env.APP_ENV === 'production') {
      if (env.SMS_PROVIDER === 'dev') issue('SMS_PROVIDER', 'la simulation SMS est interdite en production');
      if (env.DEMO_ANY_CODE) issue('DEMO_ANY_CODE', 'la connexion de démonstration est interdite en production');
      if (env.PAYMENT_PROVIDER === 'sandbox') {
        issue('PAYMENT_PROVIDER', 'le bac à sable des paiements est interdit en production');
      }
    }
  })
  .transform((env) => ({
    ...env,
    API_DOCS: env.API_DOCS ? env.API_DOCS === 'true' : env.APP_ENV !== 'production',
  }));

export type Env = z.infer<typeof EnvSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Configuration invalide :\n${lines.join('\n')}`);
  }
  return parsed.data;
}
