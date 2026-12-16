# Research — 001 Pilotage des agents

Décisions techniques de la phase 0. Chaque section : **Décision**, **Justification**,
**Alternatives écartées**. Les versions sont celles publiées au 2026-12-16.

## R1. Serveur : Fastify 5 + `@fastify/websocket`

- **Décision** : Node.js 24 (LTS, déjà installé), TypeScript `strict`, Fastify 5.x et
  `@fastify/websocket` 11.x, exécuté avec `tsx` en développement (comme `resumeur`).
  Le serveur écoute sur `127.0.0.1` uniquement (constitution III, FR-032).
- **Justification** : choix de l'utilisateur. Fastify valide les corps de requête par schéma
  JSON (FR-003, US6-AC2), se teste par `app.inject()` sans ouvrir de port, et son plugin
  WebSocket officiel suffit pour le flux d'événements.
- **Alternatives** : NestJS (proche d'ASP.NET mais trop de cérémonie pour ce serveur),
  Express (moins typé, pas de validation intégrée).

## R2. Pilotage d'un agent avec le Claude Agent SDK

- **Décision** : un agent = **un seul appel `query()` de longue durée** en mode « entrée en
  flux » : `prompt` est un itérable asynchrone (file de messages) alimenté par le serveur.
  - Premier message = la tâche ; chaque réponse de l'utilisateur est poussée dans la file et
    démarre un nouveau tour (US4-AC2) ; le contexte de conversation est conservé par le SDK.
  - Un message `result` marque la fin d'un tour → statut « en attente d'une réponse » ;
    `num_turns`, `duration_ms` et `total_cost_usd` alimentent l'élément « fin de tour »
    (US1-AC6, FR-012). `subtype: 'error_max_turns'` → fin de tour signalée comme limite atteinte
    (cas limite de la spec), `error_during_execution` → statut « erreur ».
  - **Terminer** (US4-AC3) : fermer la file d'entrée puis laisser le flux se clore.
    **Arrêter** (US5) : `query.interrupt()` puis `query.close()` ; l'`AbortController` passé
    en option couvre le cas où le processus ne répond plus.
  - Options fixes pour tous les agents : `settingSources: []` (FR-007), `systemPrompt` de la
    définition (chaîne, pas le prompt de Claude Code), `cwd` = dossier de travail,
    `tools` = outils de la définition (seuls outils visibles par le modèle), `maxTurns`,
    `model`, `env` construit par le fournisseur (R4), `persistSession: false` (l'historique
    est celui du pilote, R6).
- **Justification** : c'est le mode prévu par le SDK pour une conversation multi-tours ; il
  garde un seul processus et le contexte entre les tours, et donne accès à `interrupt()`.
- **Alternatives** : un `query()` par tour avec `resume: sessionId` (relance un processus à
  chaque tour, dépend des transcriptions du SDK sur disque) ; écarté.

## R3. Politique d'outils : une seule fonction de décision

- **Décision** : toute décision sur un appel d'outil passe par une fonction pure
  `decider(appel, politique) → autoriser | refuser(motif) | demander`, testée unitairement.
  Règles, dans l'ordre :
  1. outil absent de la définition → refuser (US3-AC4) ;
  2. outil de fichiers dont un chemin, résolu (`path.resolve` depuis `cwd` puis `realpath`
     du plus long ancêtre existant, pour couvrir `..` et les liens), sort du dossier de travail
     → refuser avec la raison (FR-019a, US3-AC8) ; champs examinés : `file_path`, `path`,
     `notebook_path`, et le préfixe fixe de `pattern` pour Glob/Grep ;
  3. outil automatique, ou autorisé « pour la suite » sur cet agent → autoriser ;
  4. sinon → demander à l'utilisateur (US3-AC1).
  Branchement dans le SDK : un **hook `PreToolUse`** (appelé pour chaque appel d'outil) applique
  `decider` ; « demander » attend la décision de l'interface sans délai (FR-010) et renvoie
  `permissionDecision: 'allow' | 'deny'`. `canUseTool` est aussi fourni et applique la même
  fonction, par sécurité, pour tout appel qui n'aurait pas été tranché par le hook.
  `permissionMode: 'default'` et **aucun** `allowedTools` : rien n'est autorisé hors de `decider`.
- **Justification** : le mode par défaut du SDK autorise de lui-même certaines lectures dans le
  dossier courant sans appeler `canUseTool` ; or un outil « soumis à validation » doit être
  demandé même dans le dossier. Le hook voit tous les appels. Garder la règle dans une fonction
  pure la rend testable sans modèle (constitution II).
- **Point à vérifier en premier (tâche d'exploration)** : par un test manuel avec Ollama,
  confirmer que le hook `PreToolUse` reçoit bien chaque appel (Read dans le dossier, Write,
  Bash) et que son `deny` est respecté ; sinon, se rabattre sur `canUseTool` seul avec
  `permissionMode: 'default'` et documenter l'écart.
- **Bash** : jamais automatique (FR-019b), validé par le schéma de la définition.
- **Alternatives** : `allowedTools` + `canUseTool` (ne garantit ni la demande pour un outil
  soumis à validation dans le dossier, ni le refus hors du dossier pour un outil automatique) ;
  `permissionMode: 'dontAsk'` (refuse au lieu de demander).

## R4. Fournisseurs de modèles

- **Décision** : une interface `Fournisseur` à deux implémentations :
  - **Ollama** : liste des modèles par `GET {OLLAMA_URL}/api/tags` (US7-AC1) ; `env` de l'agent =
    `ANTHROPIC_BASE_URL={OLLAMA_URL}`, `ANTHROPIC_AUTH_TOKEN=ollama`, `ANTHROPIC_API_KEY=""`,
    `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` (repris de `resumeur`). Ollama injoignable →
    erreur « Ollama injoignable à {url} » (US7-AC4).
  - **Claude** : disponible si `ANTHROPIC_API_KEY` est défini côté serveur ; liste des modèles
    lue dans la configuration (`CLAUDE_MODELES`, par défaut `claude-sonnet-5-5,claude-opus-5-5,
    claude-haiku-5-5`) ; `env` sans `ANTHROPIC_BASE_URL`. Indisponible → raison « clé d'API
    absente » (US7-AC3).
  - L'`env` passé au SDK part de `process.env` **filtré** : la clé n'est transmise qu'aux
    agents Claude, et n'est jamais renvoyée au front ni journalisée (constitution VI).
- **Justification** : ajouter un fournisseur reste une affaire de configuration (constitution IV).
- **Alternatives** : saisir la clé dans l'interface (interdit par FR-027).

## R5. Temps réel : REST pour les commandes, WebSocket pour les événements

- **Décision** : les commandes (créer une définition, lancer, répondre, décider, arrêter…)
  sont des requêtes REST ; un WebSocket unique `/ws` diffuse les événements à toutes les
  interfaces connectées. À la connexion, le serveur envoie un **instantané** (liste des agents) ;
  la vue d'un agent charge sa conversation par REST puis applique les événements suivants,
  ordonnés par un numéro de séquence par agent (`seq`) pour éliminer doublons et trous.
  Reconnexion automatique côté front avec resynchronisation (cas limite « serveur arrêté »).
- **Justification** : REST donne des réponses d'erreur simples et testables ; le WebSocket ne
  sert qu'à pousser. Plusieurs onglets reçoivent les mêmes événements (FR-011, FR-021).
- **Alternatives** : tout en WebSocket (gestion des erreurs et des réponses plus lourde) ;
  SSE (aussi possible, mais l'architecture annoncée et le plugin Fastify vont au WebSocket).

## R6. Persistance : `node:sqlite`

- **Décision** : module intégré `node:sqlite` (`DatabaseSync`), fichier `data/pilote.db` (ignoré
  par Git), SQL écrit à la main dans un module de dépôt ; schéma créé par des scripts SQL
  numérotés appliqués au démarrage (table `schema_version`). Mode WAL. Chaque élément de
  conversation est inséré au moment où il est produit (FR-029), donc rien n'est perdu au-delà
  du dernier élément si le serveur s'arrête.
  Au démarrage : tout agent dans un statut actif passe « interrompu » (FR-030).
- **Justification** : choix de l'utilisateur ; aucune dépendance native à compiler sous Windows.
  Les tests utilisent une base `:memory:`.
- **Alternatives** : better-sqlite3 (module natif), fichiers JSON (cohérence à la main).

## R7. File d'attente des agents locaux

- **Décision** : un `Ordonnanceur` en mémoire, FIFO, avec `PILOTE_MAX_AGENTS_LOCAUX` (défaut 1).
  Une place est prise au début d'un tour d'agent local et rendue à la fin du tour, à l'arrêt,
  à l'erreur (FR-033 à FR-035). Concrètement, un agent en file n'a pas encore son message poussé
  dans la file d'entrée du SDK (ou n'a pas encore son `query()` démarré pour le premier tour).
- **Justification** : Ollama sur CPU traite mal plusieurs requêtes à la fois ; la file rend
  l'attente visible au lieu d'un agent « en cours » qui n'avance pas.

## R8. Tests sans modèle : agent simulé

- **Décision** : le service d'agents dépend d'un **port** `MoteurAgent` (démarrer, pousser un
  message, interrompre, fermer, flux d'événements normalisés). Deux implémentations :
  `MoteurSdk` (Claude Agent SDK) et `MoteurSimule` piloté par un scénario (suite de messages,
  appels d'outils, demandes de permission, erreurs, durées contrôlées par une horloge factice).
  `MoteurSdk` traduit les messages du SDK en événements normalisés : cette traduction est testée
  à partir de messages SDK enregistrés (fichiers de fixtures), sans processus ni modèle.
- **Justification** : constitution II ; un seul point de dépendance au SDK.
- **Tests** : Vitest 5 partout. Serveur : unitaires (`decider`, ordonnanceur, traduction) et
  intégration via `app.inject()` + client WebSocket réel sur port éphémère `127.0.0.1`.
  Front : Vitest via le builder Angular, services testés avec un faux serveur, composants testés
  avec `TestBed`.

## R9. Front : Angular 22 + Angular Material

- **Décision** : Angular 22 (composants autonomes, signaux, contrôle de flux `@if/@for`),
  Angular Material 22, TypeScript `strict`. Deux services d'accès : `ApiService` (HTTP) et
  `EvenementsService` (WebSocket + reconnexion) ; l'état affiché est dans des signaux d'un
  `AgentsStore` alimenté uniquement par ces services (constitution V). Le serveur de
  développement Angular redirige `/api` et `/ws` vers le serveur (proxy), donc pas de CORS.
- **Alternatives** : PrimeNG, aucune bibliothèque (choix de l'utilisateur).

## R10. Contrat partagé

- **Décision** : workspace npm à trois paquets : `backend`, `frontend`, `shared`. `shared`
  contient uniquement des types TypeScript et constantes (statuts, événements, corps de
  requêtes) importés par les deux côtés (constitution V).
- **Alternatives** : générer les types depuis OpenAPI (outillage en plus, non nécessaire).
