# Implementation Plan: Pilotage des agents

**Branch**: `feat/#2` | **Date**: 2026-12-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-pilotage-agents/spec.md`

## Summary

Application web locale qui lance des agents du Claude Agent SDK à partir de définitions
enregistrées, affiche leur travail en temps réel, fait valider par l'utilisateur les appels
d'outils soumis à validation, permet de leur répondre, de les arrêter, et conserve leur
historique. Un serveur Fastify (Node 24, TypeScript) héberge le SDK : chaque agent est un
`query()` de longue durée en entrée en flux, avec une limite d'étapes par tour appliquée par le
serveur ; une fonction de décision unique applique la politique d'outils (refus hors du dossier
de travail) : un hook `PreToolUse` tranche immédiatement et bloque en cas d'échec, `canUseTool`
attend sans délai la décision de l'utilisateur ; un
ordonnanceur limite les agents locaux simultanés. Le serveur publie ses événements sur un
WebSocket et persiste tout dans SQLite (`node:sqlite`). Le front Angular 22 + Material affiche
tableau de bord, vue chat, définitions et lancement. Détails : [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7 (`strict`) sur Node.js 24 LTS (serveur) ; Angular 22 (front).

**Primary Dependencies**: `@anthropic-ai/claude-agent-sdk` 0.3.x, Fastify 5, `@fastify/websocket` 11,
Angular 22, Angular Material 22, `tsx` (exécution en dev).

**Storage**: SQLite via le module intégré `node:sqlite`, fichier `data/pilote.db` (ignoré par Git).

**Testing**: Vitest 5 (serveur et front) ; agent simulé, aucun modèle réel dans les tests.

**Target Platform**: poste Windows 11 de développement, navigateur desktop récent ; Ollama local
sur CPU, Claude via l'API en option.

**Project Type**: application web (serveur + front) dans un workspace npm, avec un paquet de
contrat partagé.

**Performance Goals**: événement d'agent visible dans l'interface en moins d'1 s (SC-002) ;
tableau de bord fluide avec quelques centaines d'agents dans l'historique.

**Constraints**: écoute sur `127.0.0.1` uniquement ; aucun délai d'expiration sur un agent ou une
permission ; tours de 1 à 10 min ; 15 Go de RAM partagés avec Ollama (serveur léger, un
processus SDK par agent actif) ; aucun secret versionné ni renvoyé au front.

**Scale/Scope**: un utilisateur ; quelques agents actifs à la fois (1 local par défaut) ;
4 écrans (tableau de bord, vue agent, définitions, lancement).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principe | Vérification | Statut |
|---|---|---|
| I. Spec d'abord | Spec 001 validée le 2026-12-16 ; le plan n'ajoute aucun comportement. | ✅ |
| II. Critères testés, sans modèle réel | Port `MoteurAgent` + `MoteurSimule` (R8) ; chaque `USx-ACy` aura un test nommé ; vérifications Ollama/Claude dans [quickstart.md](quickstart.md). | ✅ |
| III. Local et sûr | Écoute `127.0.0.1` (R1) ; `decider` unique, aucun `allowedTools`, refus hors dossier, Bash jamais automatique ; hook `PreToolUse` avec `onFailure: 'block'` (une panne du hook bloque l'outil), attente de l'utilisateur dans `canUseTool` seulement (R3) ; `settingSources: []` (R2). | ✅ (corrigé après analyse : C1) |
| IV. Indépendance du modèle, agents lents | Interface `Fournisseur` Ollama/Claude (R4) ; aucun délai d'expiration (`canUseTool` sans échéance, limite d'étapes appliquée par le serveur et non par `maxTurns`, R2) ; file d'attente visible (R7). | ✅ |
| V. Serveur source de vérité | État et historique côté serveur ; front = services `ApiService`/`EvenementsService` + store alimenté par eux ; contrat dans `shared/` (R5, R9, R10). | ✅ |
| VI. Aucun secret versionné | Clé lue dans l'environnement / `.env` ignoré ; transmise aux seuls agents Claude ; jamais renvoyée ni journalisée (R4). | ✅ |
| VII. Simplicité | Pas d'ORM, pas de bus de messages, pas de framework d'état front ; deux abstractions justifiées ci-dessous. | ✅ (voir Complexity Tracking) |

**Re-check post-design (phase 1)** : le modèle de données, les contrats et le quickstart ne
contredisent aucun principe. Le contrat est défini une seule fois dans `shared/` ; aucun
endpoint n'expose de secret (`GET /api/modeles` renvoie la disponibilité, pas la clé). ✅

## Project Structure

### Documentation (this feature)

```text
specs/001-pilotage-agents/
├── plan.md              # Ce fichier
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── rest-api.md      # Commandes et lectures REST
│   └── evenements-ws.md # Événements poussés sur le WebSocket
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
package.json             # workspace npm : shared, backend, frontend
.env.example             # OLLAMA_URL, ANTHROPIC_API_KEY=, CLAUDE_MODELES, PILOTE_MAX_AGENTS_LOCAUX, PILOTE_PORT

shared/
└── src/
    ├── statuts.ts       # StatutAgent, transitions autorisées
    ├── modeles.ts       # Definition, Agent, ElementConversation, DemandePermission…
    ├── api.ts           # corps de requêtes / réponses REST, format d'erreur
    └── evenements.ts    # union des événements WebSocket

backend/
├── src/
│   ├── main.ts                  # démarrage, écoute 127.0.0.1
│   ├── app.ts                   # construction de l'app Fastify (testable)
│   ├── config.ts                # lecture de l'environnement
│   ├── routes/                  # definitions.ts, agents.ts, modeles.ts, ws.ts
│   ├── agents/
│   │   ├── service-agents.ts    # cycle de vie, statuts, conversation, permissions
│   │   ├── ordonnanceur.ts      # file d'attente des agents locaux
│   │   ├── decider.ts           # politique d'outils (fonction pure)
│   │   └── diffuseur.ts         # publication des événements aux clients WS
│   ├── moteur/
│   │   ├── moteur-agent.ts      # port : démarrer, pousser, interrompre, fermer, événements
│   │   ├── moteur-sdk.ts        # implémentation Claude Agent SDK, compteur d'étapes par tour
│   │   ├── hooks.ts             # hook PreToolUse (decider → allow/deny/ask, onFailure: 'block')
│   │   └── traduction-sdk.ts    # messages SDK → événements normalisés
│   ├── fournisseurs/            # ollama.ts, claude.ts, fournisseur.ts
│   └── stockage/
│       ├── base.ts              # ouverture node:sqlite, scripts de schéma
│       ├── schema/001-initial.sql
│       └── depots.ts            # définitions, agents, éléments, permissions
└── tests/
    ├── unit/                    # decider, ordonnanceur, traduction-sdk (fixtures SDK)
    ├── integration/             # routes + WebSocket avec MoteurSimule et base :memory:
    └── support/moteur-simule.ts # agent simulé piloté par scénario

frontend/
└── src/app/
    ├── services/                # api.service.ts, evenements.service.ts, agents.store.ts
    ├── tableau-de-bord/
    ├── vue-agent/               # conversation, demande de permission, saisie, arrêt
    ├── definitions/             # liste + formulaire
    └── lancement/               # formulaire pré-rempli depuis une définition
```

**Structure Decision**: application web en workspace npm (`shared`, `backend`, `frontend`),
conforme à la constitution (« contrat partagé dans un dossier commun »). Les tests serveur sont
dans `backend/tests/`, ceux du front à côté des composants (`*.spec.ts`).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Port `MoteurAgent` avec deux implémentations | Constitution II : tester tous les critères sans modèle réel. | Appeler le SDK directement depuis le service rendrait chaque test dépendant d'Ollama (minutes par test). |
| Hook `PreToolUse` **et** `canUseTool` | Le mode par défaut du SDK ne consulte pas toujours `canUseTool` (lectures dans le dossier) : le hook voit chaque appel et tranche ou renvoie `ask` ; `canUseTool` porte l'attente de l'utilisateur, qui n'a pas d'échéance. | `canUseTool` seul ne garantit ni US3-AC1 pour un outil soumis à validation dans le dossier, ni FR-019a pour un outil automatique ; le hook seul ne peut pas attendre (délai, et outil exécuté en cas d'échec). À confirmer par T038 (R3). |
| Compteur d'étapes côté serveur | Limite par tour (FR-002) sans arrêter la conversation. | L'option `maxTurns` du SDK arrête toute la requête et compte sur la conversation (R2). |
| Interface `Fournisseur` | Constitution IV : Ollama et Claude interchangeables par configuration. | Des `if` dispersés dans le service mélangeraient configuration, liste des modèles et environnement de l'agent. |
