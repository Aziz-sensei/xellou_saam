# Xellou Sam — plateforme Web

Suivi du bétail par colliers connectés (Sénégal). Espace Éleveur (pensé pour les éleveurs qui ne lisent pas) et Espace Admin.

## Démarrer

Prérequis : Node.js 20.19 ou plus récent.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # règles métier (packages/shared)
npm run typecheck
npm run build
```

## Organisation

| Dossier | Rôle |
|---|---|
| `apps/web` | Application Web React (Vite, Tailwind, React Router, i18next) |
| `packages/shared` | Types du domaine et règles du cahier des charges (fièvre, paliers, impayés…), testés |
| `apps/api` | API NestJS — arrive au lot 1 |
| `docs/` | Analyse, architecture, risques, principes KISS, plan d'implémentation |
| `design/` | Maquettes HTML de référence |

Avancement : voir `docs/06-plan-implementation.md`.
