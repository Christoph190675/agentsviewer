# Pilote

Application web locale pour lancer, suivre et piloter des agents construits avec le Claude Agent SDK
(modèle local via Ollama par défaut, Claude via l'API en option). Développée en Spec-Driven
Development avec Spec Kit.

## Règles

- Lire `.specify/memory/constitution.md` et la spec active (`.specify/feature.json` → `specs/<feature>/`)
  avant toute implémentation. Aucun code sans spec validée ; un changement de comportement amende
  d'abord la spec.
- Chaque critère d'acceptation a au moins un test nommé d'après lui : `it('US2-AC3 : ...')`.
- Les tests automatisés n'appellent jamais un vrai modèle : ils utilisent un agent simulé.
- Le serveur n'écoute que sur `localhost`. Aucun secret dans un fichier versionné (`.env` est ignoré).
- Messages de commit : `ft(#<n°>) : <résumé>`.

## Contexte machine

- Pas de GPU : Ollama tourne sur le CPU, un tour d'agent prend de 1 à 4 minutes. Ne jamais supposer
  un modèle rapide ni couper un agent sur délai.
- Modèle local : `qwen3-8b-16k` (voir `../resumeur/Modelfile`), servi par Ollama sur
  `http://localhost:11434` au format de l'API Anthropic (`ANTHROPIC_BASE_URL`,
  `ANTHROPIC_AUTH_TOKEN=ollama`, `ANTHROPIC_API_KEY=""`).
- Agent de référence : `../resumeur/src/resumeur.ts` (ne pas le modifier).

## Stack (plan 001)

- Workspace npm : `shared/` (contrat typé front/serveur), `backend/`, `frontend/`.
- Serveur : Node 24, TypeScript strict, Fastify 5 + `@fastify/websocket`, Claude Agent SDK,
  SQLite via `node:sqlite` (`data/pilote.db`). Écoute sur `127.0.0.1` uniquement.
- Front : Angular 22 + Angular Material ; appels HTTP/WebSocket uniquement dans
  `frontend/src/app/services/`.
- Tests : Vitest ; `MoteurSimule` remplace le SDK (port `MoteurAgent`).
- Politique d'outils : une seule fonction `decider` (refus hors dossier de travail, Bash jamais
  automatique). Le hook `PreToolUse` tranche sans attendre (`allow`/`deny`/`ask`) avec
  `onFailure: 'block'` ; seul `canUseTool` attend l'utilisateur. Pas de `maxTurns` du SDK : la
  limite d'étapes par tour est appliquée par le serveur. Voir `specs/001-pilotage-agents/research.md`.

## Commandes

```powershell
npm install
npm test                        # shared (typecheck) + backend + frontend, sans modèle réel
npm run lint                    # ESLint sur tout le workspace
npm run dev                     # serveur 127.0.0.1:3000 + front http://localhost:4200
npm test -w backend             # Vitest serveur seul
npm test -w frontend -- --watch=false
```

Scripts manuels (jamais en test, `backend/scripts/`) :
- `npx tsx scripts/explorer-sdk.ts <dossier>` : exploration du SDK avec le vrai Ollama, enregistre
  les messages bruts dans `tests/fixtures/sdk/` (à nettoyer des chemins locaux avant commit).
- `npx tsx scripts/base-volumineuse.ts <base.db> [n]` : base de démonstration avec un agent de
  n éléments (fluidité de la vue) ; lancer le serveur avec `PILOTE_BASE=<base.db>`.

## Pièges rencontrés

- Après `interrupt()`, le SDK termine le tour par un `result` `error_during_execution` : ce n'est
  pas une erreur quand le pilote l'a demandé (`interruptionDemandee`).
- Un message du modèle arrive en plusieurs morceaux de même `message.id` (réflexion, puis texte
  ou outil) : une étape = un `message.id`.
- `total_cost_usd` est cumulé sur la session ; Ollama renvoie aussi un coût, ignoré.
- La limite d'étapes est appliquée au début de l'étape N+1 (pas à la N-ième, dont l'outil serait
  annulé) : `interrupt()` est demandé et la politique refuse tout outil de cette étape, car un
  appel déjà émis peut encore passer par le hook après `interrupt()`.
- Le rang dans la file n'est pas persisté : il est lu dans l'`Ordonnanceur` (agents en file
  interrompus au redémarrage).
- Front zoneless : les specs attendent `fixture.whenStable()` puis `detectChanges()` ; un
  `@switch` qui couvre tous les types d'éléments ne doit pas avoir de `@default` (type `never`).
- Les tests US7 remplacent Ollama par un faux serveur HTTP local (`/api/tags`) ; aucun test ne
  doit joindre le vrai Ollama.
