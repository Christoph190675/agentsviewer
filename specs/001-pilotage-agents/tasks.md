---

description: "Tâches d'implémentation de la feature 001 Pilotage des agents"
---

# Tasks: Pilotage des agents

**Input**: Design documents from `specs/001-pilotage-agents/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: obligatoires (constitution II). Chaque critère `USx-ACy` a au moins un test nommé
`it('USx-ACy : ...')`. Aucun test n'appelle un vrai modèle : le serveur est testé avec
`MoteurSimule` et une base `:memory:`, le front avec un faux serveur. Les tests d'une story sont
écrits avant son implémentation et doivent d'abord échouer.

**Organization**: une phase par user story, dans l'ordre des priorités de la spec.

## Format: `[ID] [P?] [Story] Description`

- **[P]** : parallélisable (fichiers différents, aucune dépendance sur une tâche non terminée)
- **[Story]** : user story concernée (US1 à US8)

## Path Conventions

Workspace npm : `shared/src/`, `backend/src/`, `backend/tests/`, `frontend/src/app/`
(voir [plan.md](plan.md#project-structure)).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: initialisation du workspace et de l'outillage

- [ ] T001 Créer le workspace npm racine `package.json` (workspaces `shared`, `backend`, `frontend` ; scripts `test`, `dev`, `build`) et `.env.example` avec `PILOTE_PORT=3000`, `OLLAMA_URL=http://localhost:11434`, `ANTHROPIC_API_KEY=`, `CLAUDE_MODELES=claude-sonnet-5-5,claude-opus-5-5,claude-haiku-5-5`, `PILOTE_MAX_AGENTS_LOCAUX=1`
- [ ] T002 [P] Initialiser le paquet `shared/` (TypeScript strict, `shared/package.json`, `shared/tsconfig.json`, export de `shared/src/index.ts`)
- [ ] T003 [P] Initialiser le paquet `backend/` : `backend/package.json` (Fastify 5, `@fastify/websocket` 11, `@anthropic-ai/claude-agent-sdk` 0.3.x, `tsx`, Vitest 5, `ws` pour les tests), `backend/tsconfig.json` strict, `backend/vitest.config.ts`
- [ ] T004 [P] Générer le front Angular 22 dans `frontend/` (composants autonomes, TypeScript strict, Vitest), ajouter Angular Material 22, configurer `frontend/proxy.conf.json` (`/api` et `/ws` → `127.0.0.1:3000`)
- [ ] T005 [P] Configurer ESLint et Prettier communs (`eslint.config.js`, `.prettierrc`) et le script `lint` racine

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: socle commun à toutes les stories

**⚠️ CRITICAL**: aucune story ne commence avant la fin de cette phase

- [ ] T006 [P] Définir les statuts dans `shared/src/statuts.ts` : `StatutAgent` = `en_file | en_cours | attente_permission | attente_reponse | termine | arrete | erreur | interrompu`, ensembles « actifs » / « définitifs » / « attend l'utilisateur », table des transitions autorisées de [data-model.md](data-model.md#statutagent-et-transitions-fr-013-fr-014) et libellés français
- [ ] T007 [P] Définir les types de `shared/src/modeles.ts` : `Definition`, `OutilDefinition { nom; mode: 'automatique' | 'validation' }`, `ChoixModele { fournisseur: 'ollama' | 'claude'; nom }`, `ParametresLancement`, `Agent`, `AgentResume`, `ElementConversation` (union des 11 types de [data-model.md](data-model.md#elementconversation-table-elements)), `DemandePermission`, `ModeleDisponible`
- [ ] T008 [P] Définir `shared/src/api.ts` (corps de requêtes/réponses et `ErreurApi { code; message; champs? }` de [contracts/rest-api.md](contracts/rest-api.md)) et `shared/src/evenements.ts` (union `instantane | agent_cree | agent_mis_a_jour | agent_supprime | element_ajoute | definitions_modifiees` de [contracts/evenements-ws.md](contracts/evenements-ws.md))
- [ ] T009 Écrire le test unitaire des transitions de statut dans `backend/tests/unit/statuts.test.ts` (toute transition hors table rejetée, aucune sortie d'un statut définitif)
- [ ] T010 Lire et valider la configuration dans `backend/src/config.ts` (variables de T001, valeurs par défaut, `PILOTE_MAX_AGENTS_LOCAUX` entier ≥ 1) ; la clé n'est jamais journalisée
- [ ] T011 Créer le stockage dans `backend/src/stockage/base.ts` (ouverture `node:sqlite` `DatabaseSync`, fichier `data/pilote.db` ou `:memory:`, mode WAL, table `schema_version`, application des scripts numérotés) et le schéma `backend/src/stockage/schema/001-initial.sql` (tables `definitions`, `agents`, `elements` clé `(agentId, seq)`, `demandes`)
- [ ] T012 Implémenter les dépôts dans `backend/src/stockage/depots.ts` : définitions (CRUD, unicité du nom sans casse), agents (créer, mettre à jour, lister du plus récent au plus ancien, supprimer avec éléments et demandes), éléments (ajout avec `seq` suivant sans trou, lecture ordonnée), demandes ; test `backend/tests/unit/depots.test.ts` sur base `:memory:`
- [ ] T013 Définir le port `MoteurAgent` dans `backend/src/moteur/moteur-agent.ts` : `demarrer(parametres, tache, politique)`, `pousserMessage(texte)`, `interrompre()`, `fermer()`, flux d'événements normalisés (`message_agent`, `appel_outil`, `resultat_outil`, `fin_tour`, `erreur`) et callback de décision d'outil `(appel) => Promise<Decision>`
- [ ] T014 Implémenter l'agent simulé `backend/tests/support/moteur-simule.ts` piloté par scénario (messages, appels d'outils passant par le callback de décision, fin de tour, erreur, attente contrôlée) avec horloge factice
- [ ] T015 Créer l'app Fastify dans `backend/src/app.ts` (injection de la config, des dépôts, de la fabrique de `MoteurAgent` ; gestion d'erreurs au format `ErreurApi` sans pile d'appels) et `backend/src/main.ts` (écoute sur `127.0.0.1` uniquement, chargement de `.env`)
- [ ] T016 Implémenter le diffuseur WebSocket `backend/src/agents/diffuseur.ts` et la route `backend/src/routes/ws.ts` (`/ws`, envoi de `instantane` à chaque connexion, diffusion à tous les clients)
- [ ] T017 Implémenter `POST /api/definitions` et `GET /api/definitions` minimaux dans `backend/src/routes/definitions.ts` (la validation complète vient en US6) pour que US1 puisse être testée
- [ ] T018 [P] Créer les services front `frontend/src/app/services/api.service.ts` (seul usage de `HttpClient`) et `frontend/src/app/services/evenements.service.ts` (WebSocket `/ws`, reconnexion à délai croissant plafonné à 5 s, signal « connecté ») avec leurs tests `*.spec.ts`
- [ ] T019 Créer `frontend/src/app/services/agents.store.ts` (signaux : liste d'agents remplacée par `instantane`, mise à jour par événements ; conversation de l'agent ouvert avec dédoublonnage par `seq` et rechargement si trou) et son test
- [ ] T020 Créer la coquille du front `frontend/src/app/app.ts`, `app.routes.ts` (routes `/`, `/agents/:id`, `/definitions`, `/lancer`), barre de navigation Material et bandeau « Connexion au serveur perdue »

**Checkpoint**: socle prêt ; les stories peuvent commencer

---

## Phase 3: User Story 1 - Lancer un agent et suivre son travail en temps réel (Priority: P1) 🎯 MVP

**Goal**: lancer un agent depuis une définition et voir au fil de l'eau messages, appels d'outils et résultats.

**Independent Test**: avec `MoteurSimule`, lancer un agent et vérifier que chaque élément arrive sur le WebSocket et dans la vue.

### Tests for User Story 1 ⚠️

- [ ] T021 [P] [US1] Tests d'intégration `backend/tests/integration/us1-lancement.test.ts` : `US1-AC1` (POST `/api/agents` → `en_cours`, tâche = élément `seq` 1), `US1-AC2`, `US1-AC3` (appel puis résultat, `tronque` au-delà de 200 000 caractères), `US1-AC4` (aucune erreur ni délai après une longue attente simulée ; `debutTourLe` et `derniereActiviteLe` exposés), `US1-AC5` (un client WS connecté après coup reçoit l'`instantane` et `GET /api/agents/:id` rend toute la conversation), `US1-AC6` (élément `fin_tour` avec `nbEtapes`, `dureeMs`, `coutUsd` **du tour**, y compris au deuxième tour), cas limite « limite d'étapes » (à `maxEtapesParTour` étapes : `interrompre` appelé, `fin_tour` avec `limiteAtteinte: true`, statut `attente_reponse`, compteur remis à zéro au tour suivant)
- [ ] T022 [P] [US1] Test unitaire `backend/tests/unit/traduction-sdk.test.ts` de la traduction des messages SDK (fixtures `backend/tests/fixtures/sdk/*.json` : `assistant` text/tool_use, `user` tool_result, `result` success / `error_during_execution`, résultat après `interrupt()`) vers les événements normalisés, et calcul des valeurs du tour par différence avec la fin de tour précédente
- [ ] T023 [P] [US1] Tests de composants `frontend/src/app/vue-agent/vue-agent.spec.ts` et `frontend/src/app/lancement/lancement.spec.ts` : `US1-AC1` (navigation vers la vue après lancement), `US1-AC2`, `US1-AC3` (résultat long replié/dépliable), `US1-AC4` (durée du tour en cours et « dernière activité il y a … »), `US1-AC6`

### Implementation for User Story 1

- [ ] T024 [US1] Implémenter `backend/src/moteur/traduction-sdk.ts` (messages SDK → événements normalisés ; une étape par message `assistant` ; `num_turns`, `duration_ms`, `total_cost_usd` ramenés au tour par différence avec la fin de tour précédente — research R2)
- [ ] T025 [US1] Implémenter `backend/src/moteur/moteur-sdk.ts` : un `query()` de longue durée avec `prompt` itérable asynchrone (file de messages), options `settingSources: []`, `systemPrompt`, `cwd`, `tools`, `model`, `env`, `persistSession: false`, `permissionMode: 'default'`, **sans `maxTurns`** ni `allowedTools` ; compteur d'étapes par tour qui appelle `interrupt()` à `maxEtapesParTour` (défaut 20) en gardant la requête ouverte ; `arreter()` = `interrupt()` puis `close()` (research R2)
- [ ] T026 [US1] Implémenter le fournisseur Ollama minimal `backend/src/fournisseurs/fournisseur.ts` et `backend/src/fournisseurs/ollama.ts` (`env` : `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN=ollama`, `ANTHROPIC_API_KEY=""`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, à partir d'un `process.env` filtré sans clé)
- [ ] T027 [US1] Implémenter `backend/src/agents/service-agents.ts` (lancement : copie figée des paramètres, statut `en_cours`, `debutTourLe`, `derniereActiviteLe` mis à jour à chaque élément, `nbTours` / `nbEtapes`, enregistrement de chaque élément au fil de l'eau, `fin_tour` → `attente_reponse`, `erreur` → statut `erreur` + `finiLe`, diffusion `agent_cree` / `agent_mis_a_jour` / `element_ajoute`)
- [ ] T028 [US1] Implémenter `POST /api/agents`, `GET /api/agents`, `GET /api/agents/:id` dans `backend/src/routes/agents.ts` (refus `422 dossier_introuvable` si le dossier n'existe plus)
- [ ] T029 [US1] Créer l'écran de lancement `frontend/src/app/lancement/` (choix de la définition, tâche, bouton Lancer : 3 actions, SC-001)
- [ ] T030 [US1] Créer la vue agent `frontend/src/app/vue-agent/` (en-tête statut/modèle/durée, liste des éléments par type, résultats repliés, indicateur d'activité avec durée du tour en cours et « dernière activité il y a … », élément de fin de tour avec étapes, durée, coût et limite atteinte)
- [ ] T031 [US1] Tâche d'exploration manuelle : lancer un vrai agent Ollama via `MoteurSdk`, enregistrer les messages SDK obtenus comme fixtures de T022 et consigner dans [research.md](research.md) (R2) : qu'après `interrupt()` la requête accepte un nouveau message (sinon appliquer le repli `resume`), si `num_turns` et le coût sont cumulés ou par tour, et le délai avant erreur quand Ollama est arrêté pendant un tour (US7-AC4)

**Checkpoint**: MVP — lancer et suivre un agent fonctionne

---

## Phase 4: User Story 2 - Voir tous les agents sur un tableau de bord (Priority: P1)

**Goal**: liste temps réel des agents avec statut, modèle, durée, signalement des attentes et file d'attente des agents locaux.

**Independent Test**: plusieurs agents simulés dans des statuts différents, dont deux locaux avec une limite de 1.

### Tests for User Story 2 ⚠️

- [ ] T032 [P] [US2] Tests unitaires `backend/tests/unit/ordonnanceur.test.ts` : FIFO, limite configurable, libération à fin de tour / arrêt / erreur / terminer, agents Claude non concernés
- [ ] T033 [P] [US2] Tests d'intégration `backend/tests/integration/us2-tableau-de-bord.test.ts` : `US2-AC1` (tri du plus récent, `debutTache` 120 caractères), `US2-AC2` (`agent_mis_a_jour` diffusé), `US2-AC3` (`attendUtilisateur`), `US2-AC4` (`finiLe` posé au statut définitif), `US2-AC7` (second agent local → `en_file`, `rangFile` 1), `US2-AC8` (démarrage automatique et rangs mis à jour)
- [ ] T034 [P] [US2] Tests de composant `frontend/src/app/tableau-de-bord/tableau-de-bord.spec.ts` : `US2-AC1`, `US2-AC2`, `US2-AC3` (mise en évidence), `US2-AC4` (durée qui avance puis figée), `US2-AC5` (clic → vue), `US2-AC6` (état vide), `US2-AC7` (« en file d'attente (rang n) »)

### Implementation for User Story 2

- [ ] T035 [US2] Implémenter `backend/src/agents/ordonnanceur.ts` (`PILOTE_MAX_AGENTS_LOCAUX`, défaut 1 ; place prise en début de tour, rendue en fin de tour, à l'arrêt, à l'erreur ; seuls les agents `ollama`)
- [ ] T036 [US2] Brancher l'ordonnanceur dans `backend/src/agents/service-agents.ts` (lancement ou message en file → `en_file`, démarrage du premier de la file quand une place se libère, `rangFile` recalculé et diffusé)
- [ ] T037 [US2] Créer le tableau de bord `frontend/src/app/tableau-de-bord/` (table Material : nom, début de tâche, statut, fournisseur + modèle, durée calculée depuis `lanceLe`/`finiLe` ; mise en évidence des agents qui attendent l'utilisateur ; état vide avec lien « Lancer un agent »)

**Checkpoint**: US1 et US2 fonctionnent ensemble

---

## Phase 5: User Story 3 - Valider ou refuser les demandes de permission (Priority: P1)

**Goal**: politique d'outils complète et décisions depuis l'interface.

**Independent Test**: agent simulé qui appelle un outil automatique, un outil soumis à validation, un outil absent et un fichier hors du dossier.

- [ ] T038 [US3] **Exploration préalable (bloquante)** : avec Ollama, vérifier que le hook `PreToolUse` reçoit chaque appel (Read dans le dossier, Write, Bash), que `deny` est respecté, que `ask` déclenche `canUseTool` même pour une lecture dans le dossier, et qu'un hook qui lève une exception **bloque** l'outil avec `onFailure: 'block'` ; consigner le résultat dans [research.md](research.md) (section R3) et ajuster T043 si nécessaire

### Tests for User Story 3 ⚠️

- [ ] T039 [P] [US3] Tests unitaires `backend/tests/unit/decider.test.ts` : `US3-AC4` (outil absent → refus `outil_non_disponible`), `US3-AC6` (automatique dans le dossier → autoriser), `US3-AC8` (`file_path`, `path`, `notebook_path`, préfixe de `pattern` hors dossier, `..`, lien symbolique → refus `hors_dossier`, y compris pour un outil autorisé pour la suite), outil soumis à validation → demander, `Bash` jamais automatique ; adaptateur du hook (`backend/src/moteur/hooks.ts`) : `refuser` → `deny`, `autoriser` → `allow`, `demander` → `ask` sans attendre, exception de `decider` → `deny`, matcher déclaré avec `onFailure: 'block'` (constitution III)
- [ ] T040 [P] [US3] Tests d'intégration `backend/tests/integration/us3-permissions.test.ts` : `US3-AC1` (`attente_permission` + élément `demande_permission` avec paramètres complets), `US3-AC2`, `US3-AC3` (motif transmis à l'agent), `US3-AC5` (aucune expiration après une longue attente simulée), `US3-AC7` (appel suivant du même outil sans demande, définition inchangée, autre agent non affecté), décision en double → `{ ignoree: true }` (FR-021)
- [ ] T041 [P] [US3] Tests de composant `frontend/src/app/vue-agent/demande-permission.spec.ts` : `US3-AC1` (outil, paramètres, trois actions), `US3-AC2`, `US3-AC3` (motif optionnel), `US3-AC7`, disparition de la demande après décision reçue d'un autre onglet

### Implementation for User Story 3

- [ ] T042 [US3] Implémenter `backend/src/agents/decider.ts` (fonction pure, règles 1 à 4 de research R3, résolution `path.resolve` + `realpath` du plus long ancêtre existant)
- [ ] T043 [US3] Brancher `decider` dans `backend/src/moteur/hooks.ts` et `backend/src/moteur/moteur-sdk.ts` : hook `PreToolUse` qui répond immédiatement `deny` / `allow` / `ask` et n'attend jamais l'utilisateur, déclaré avec `onFailure: 'block'` ; `canUseTool` qui réapplique `decider` puis, pour « demander », attend la décision sans délai et abandonne l'attente sur le `signal` d'annulation (research R3) ; même logique dans `MoteurSimule`
- [ ] T044 [US3] Gérer les demandes dans `backend/src/agents/service-agents.ts` (une demande en attente par agent créée depuis `canUseTool`, statut `attente_permission`, attente sans délai, décision unique, `outilsAutorisesPourLaSuite`, éléments `decision_permission` et `refus_automatique`) et la route `POST /api/agents/:id/permissions/:demandeId` dans `backend/src/routes/agents.ts`
- [ ] T045 [US3] Créer le composant `frontend/src/app/vue-agent/demande-permission/` (outil et paramètres complets, « Autoriser », « Toujours autoriser cet outil pour cet agent », « Refuser » avec motif optionnel ; affichage des refus automatiques et des décisions dans la conversation)

**Checkpoint**: les trois stories P1 sont livrées

---

## Phase 6: User Story 4 - Converser avec un agent (Priority: P2)

**Goal**: répondre à un agent en fin de tour, ou le terminer.

**Independent Test**: agent simulé qui termine un tour, reçoit une réponse puis est terminé.

### Tests for User Story 4 ⚠️

- [ ] T046 [P] [US4] Tests d'intégration `backend/tests/integration/us4-conversation.test.ts` : `US4-AC1`, `US4-AC2` (nouveau tour dans la même conversation, passage par la file si la limite est atteinte), `US4-AC3` (`termine`, `finiLe`, message suivant → `409 transition_invalide`), `US4-AC4` (message en `en_cours`, `en_file`, `attente_permission` → 409)
- [ ] T047 [P] [US4] Tests de composant `frontend/src/app/vue-agent/saisie.spec.ts` : `US4-AC1`, `US4-AC2`, `US4-AC3`, `US4-AC4` (champ désactivé hors `attente_reponse`)

### Implementation for User Story 4

- [ ] T048 [US4] Implémenter `POST /api/agents/:id/messages` et `POST /api/agents/:id/terminer` dans `backend/src/routes/agents.ts` et le service (pousser le message dans la file d'entrée du `query()`, fermer l'entrée pour terminer)
- [ ] T049 [US4] Créer le composant de saisie `frontend/src/app/vue-agent/saisie/` (champ + Envoyer + Terminer, actifs seulement en `attente_reponse`)

---

## Phase 7: User Story 5 - Arrêter un agent (Priority: P2)

**Goal**: arrêter un agent actif, quel que soit son statut actif.

**Independent Test**: arrêter un agent simulé en cours, en file, en attente de permission.

### Tests for User Story 5 ⚠️

- [ ] T050 [P] [US5] Tests d'intégration `backend/tests/integration/us5-arret.test.ts` : `US5-AC1` (depuis `en_cours`, `en_file`, `attente_permission`, `attente_reponse` → `arrete`, `finiLe`, conversation conservée, place libérée), `US5-AC2` (demande refusée avec `origine: 'arret'`, outil non exécuté), `US5-AC3` (arrêt d'un agent définitif → 409), élément `arret` avec `outilEnCours` si un outil s'exécutait
- [ ] T051 [P] [US5] Tests de composant `frontend/src/app/vue-agent/arret.spec.ts` : `US5-AC1` (dialogue de confirmation), `US5-AC3` (actions absentes en statut définitif)

### Implementation for User Story 5

- [ ] T052 [US5] Implémenter `POST /api/agents/:id/arreter` dans `backend/src/routes/agents.ts` et le service (retrait de la file, refus de la demande en attente, `interrompre()`, statut `arrete`)
- [ ] T053 [US5] Ajouter le bouton « Arrêter » et son dialogue de confirmation Material dans `frontend/src/app/vue-agent/`

---

## Phase 8: User Story 6 - Gérer les définitions d'agents (Priority: P2)

**Goal**: CRUD complet et validé des définitions, ajustements au lancement.

**Independent Test**: créer, modifier, lancer avec un ajustement, supprimer.

### Tests for User Story 6 ⚠️

- [ ] T054 [P] [US6] Tests d'intégration `backend/tests/integration/us6-definitions.test.ts` : `US6-AC1`, `US6-AC2` (nom vide ou > 80 caractères, dossier inexistant ou relatif, modèle absent, aucun outil, `Bash` automatique, `maxEtapesParTour` hors 1 à 200 → 400 avec `champs`), `US6-AC3` (agent déjà lancé inchangé), `US6-AC4` (`ajustements` appliqués, définition inchangée), `US6-AC5` (agents existants consultables), `US6-AC6` (nom en double, casse ignorée → 409 `nom_deja_utilise`)
- [ ] T055 [P] [US6] Tests de composants `frontend/src/app/definitions/definitions.spec.ts` et `frontend/src/app/lancement/ajustements.spec.ts` : `US6-AC1`, `US6-AC2` (erreurs par champ), `US6-AC4`, `US6-AC5` (confirmation)

### Implementation for User Story 6

- [ ] T056 [US6] Compléter `backend/src/routes/definitions.ts` : schémas de validation Fastify, `GET /:id`, `PUT /:id`, `DELETE /:id`, vérification d'existence du dossier, diffusion `definitions_modifiees`, et `GET /api/outils` (`Bash` : `automatiquePossible: false`)
- [ ] T057 [US6] Gérer `ajustements` dans `POST /api/agents` (`backend/src/routes/agents.ts` et service) avec la même validation que les définitions
- [ ] T058 [US6] Créer l'écran `frontend/src/app/definitions/` (liste, formulaire réactif : nom, prompt système, outils avec mode automatique/validation, dossier, modèle, nombre maximal d'étapes par tour ; suppression avec confirmation)
- [ ] T059 [US6] Ajouter au lancement `frontend/src/app/lancement/` le formulaire pré-rempli et modifiable pour ce seul lancement

---

## Phase 9: User Story 7 - Choisir le modèle de chaque agent (Priority: P2)

**Goal**: modèles Ollama installés et modèles Claude configurés, avec disponibilité.

**Independent Test**: fournisseurs Ollama et Claude simulés (faux serveur HTTP Ollama, présence/absence de clé).

### Tests for User Story 7 ⚠️

- [ ] T060 [P] [US7] Tests d'intégration `backend/tests/integration/us7-modeles.test.ts` : `US7-AC1` (`GET /api/modeles` liste les modèles de `/api/tags` d'un faux Ollama), `US7-AC2` (avec clé : modèles de `CLAUDE_MODELES`, agent lancé avec un `env` sans `ANTHROPIC_BASE_URL`), `US7-AC3` (sans clé : `disponible: false`, raison, lancement → 422 `fournisseur_indisponible`), `US7-AC4` (Ollama injoignable au lancement ou en cours → `erreur` « Ollama injoignable à … »), `US7-AC5` ; aucune réponse ni événement ne contient la clé
- [ ] T061 [P] [US7] Tests de composant `frontend/src/app/definitions/choix-modele.spec.ts` : `US7-AC1`, `US7-AC3` (modèles grisés avec raison), `US7-AC5` (fournisseur + nom affichés)

### Implementation for User Story 7

- [ ] T062 [US7] Compléter `backend/src/fournisseurs/ollama.ts` (liste via `GET {OLLAMA_URL}/api/tags`, message « Ollama injoignable à {url} ») et créer `backend/src/fournisseurs/claude.ts` (disponible si `ANTHROPIC_API_KEY`, `CLAUDE_MODELES`, `env` avec clé réservé aux agents Claude)
- [ ] T063 [US7] Implémenter `GET /api/modeles` dans `backend/src/routes/modeles.ts` et le refus de lancement sur fournisseur indisponible dans le service ; cumul de `coutUsd` pour Claude
- [ ] T064 [US7] Créer le composant de choix de modèle `frontend/src/app/definitions/choix-modele/` (groupes Local / Claude, modèles indisponibles grisés avec la raison), utilisé par les définitions et le lancement

---

## Phase 10: User Story 8 - Retrouver l'historique après un redémarrage (Priority: P3)

**Goal**: historique durable, agents actifs interrompus au redémarrage, suppression.

**Independent Test**: base fichier temporaire, arrêt puis recréation de l'app.

### Tests for User Story 8 ⚠️

- [ ] T065 [P] [US8] Tests d'intégration `backend/tests/integration/us8-historique.test.ts` (base dans un fichier temporaire, app recréée) : `US8-AC1` (agents définitifs et conversations complètes, lecture seule), `US8-AC2` (agents `en_cours`, `en_file`, `attente_permission`, `attente_reponse` → `interrompu`, conversation jusqu'au dernier élément), `US8-AC3` (suppression d'un agent définitif, absent après redémarrage ; agent actif → 409)
- [ ] T066 [P] [US8] Test de composant `frontend/src/app/vue-agent/suppression.spec.ts` : `US8-AC3` (confirmation, retour au tableau de bord), `US8-AC1` (aucune action pour un agent `interrompu`)

### Implementation for User Story 8

- [ ] T067 [US8] Au démarrage, passer les agents actifs à `interrompu` avec `finiLe` (`backend/src/agents/service-agents.ts`, appelé depuis `backend/src/app.ts`)
- [ ] T068 [US8] Implémenter `DELETE /api/agents/:id` dans `backend/src/routes/agents.ts` (seulement en statut définitif) avec diffusion `agent_supprime`
- [ ] T069 [US8] Ajouter « Supprimer » avec confirmation dans `frontend/src/app/vue-agent/` et le traitement de `agent_supprime` dans `frontend/src/app/services/agents.store.ts`

---

## Phase 11: Polish & Cross-Cutting Concerns

- [ ] T070 [P] Test d'intégration `backend/tests/integration/acces-local.test.ts` : le serveur écoute sur `127.0.0.1` uniquement (FR-032)
- [ ] T071 [P] Test d'intégration `backend/tests/integration/multi-onglets.test.ts` : deux clients WS reçoivent les mêmes événements ; reconnexion et resynchronisation après coupure (cas limites)
- [ ] T072 [P] Vérifier la fluidité de la vue avec 5 000 éléments et des résultats de plusieurs milliers de lignes (`frontend/src/app/vue-agent/`, liste virtuelle Material CDK si nécessaire)
- [ ] T073 Vérifier qu'aucun secret n'apparaît dans les journaux, réponses et événements (revue de `backend/src/`), et que `.env` et `data/` sont ignorés
- [ ] T074 Dérouler les 12 scénarios manuels de [quickstart.md](quickstart.md) avec Ollama (et Claude si une clé est disponible), dont les mesures SC-002 (délai d'affichage < 1 s) et SC-005 (tour de 10 min sans erreur) ; consigner les écarts
- [ ] T075 Mettre à jour `CLAUDE.md` (commandes réelles, pièges rencontrés) et vérifier que chaque `USx-ACy` de [spec.md](spec.md) a au moins un test (`grep` des noms de tests)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)** → **Foundational (Phase 2)** → stories → **Polish (Phase 11)**.
- **US1** dépend du socle seulement ; c'est le MVP.
- **US2** dépend de US1 (service d'agents) pour l'ordonnanceur.
- **US3** dépend de US1 (moteur SDK) ; **T038 bloque T042–T043**.
- **T031** (exploration US1) conditionne T025 : si `interrupt()` ferme la requête, appliquer le repli `resume` de research R2 avant de poursuivre.
- **US4**, **US5** dépendent de US1 ; US5 utilise les demandes de US3 pour `US5-AC2`.
- **US6** dépend du socle (T017) ; peut avancer en parallèle de US2–US5 côté serveur.
- **US7** dépend de US1 (T026) ; indépendante des autres.
- **US8** dépend de US1 ; indépendante des autres.

### Within Each User Story

- Tests d'abord (ils échouent), puis serveur, puis front.
- Les routes d'une story touchent `backend/src/routes/agents.ts` et `service-agents.ts` : ne pas
  mener en parallèle deux stories qui modifient ces fichiers.

### Parallel Opportunities

- Phase 1 : T002, T003, T004, T005.
- Phase 2 : T006, T007, T008 ; puis T018 en parallèle du serveur.
- Dans chaque story, les tâches de test marquées [P] (serveur unitaire, intégration, front).
- Après US1 : US6 (définitions) et US7 (modèles) touchent des fichiers distincts et peuvent avancer en parallèle.

## Parallel Example: User Story 1

```text
T021 backend/tests/integration/us1-lancement.test.ts
T022 backend/tests/unit/traduction-sdk.test.ts
T023 frontend/src/app/vue-agent/vue-agent.spec.ts + lancement.spec.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phases 1 et 2.
2. Phase 3 (US1), dont l'exploration T031 avec un vrai agent Ollama.
3. **Stop et validation** : lancer un agent avec une définition créée par `POST /api/definitions`
   et le suivre dans la vue.

### Incremental Delivery

1. US1 → US2 → US3 : les trois P1 donnent une application utilisable et sûre.
2. US4, US5, US6, US7 (P2), dans cet ordre conseillé.
3. US8 (P3), puis Polish.
4. Un commit par story : `ft(#2) : <résumé> (USx)`.

## Notes

- Chaque test porte le nom du critère qu'il couvre : `it('US3-AC8 : ...')`.
- Aucune tâche n'introduit de délai d'expiration sur un agent ou une demande.
- Arrêter à chaque checkpoint pour valider la story isolément.
