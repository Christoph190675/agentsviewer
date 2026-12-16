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
    `num_turns` (nombre d'**étapes** au sens de la spec), `duration_ms` et `total_cost_usd`
    alimentent l'élément « fin de tour » (US1-AC6, FR-012). Comme ces valeurs peuvent être
    cumulées sur la session, le serveur calcule les valeurs **du tour** par différence avec la
    fin de tour précédente. `error_during_execution` → statut « erreur ».
  - **Limite d'étapes par tour (FR-002, cas limite)** : l'option `maxTurns` du SDK n'est **pas**
    utilisée, car elle arrête toute la requête (« before the query stops ») et compte
    probablement sur toute la conversation ; une requête arrêtée ne peut plus recevoir de
    message. Le serveur compte lui-même les étapes du tour (un message `assistant` = une étape) ;
    à la limite, il appelle `query.interrupt()`, qui arrête le tour en gardant la requête
    ouverte, enregistre une `fin_tour` avec `limiteAtteinte: true` et passe l'agent « en attente
    d'une réponse ». Le compteur repart à zéro au tour suivant.
  - **Terminer** (US4-AC3) : fermer la file d'entrée puis laisser le flux se clore.
    **Arrêter** (US5) : `query.interrupt()` puis `query.close()` ; l'`AbortController` passé
    en option couvre le cas où le processus ne répond plus.
  - Options fixes pour tous les agents : `settingSources: []` (FR-007), `systemPrompt` de la
    définition (chaîne, pas le prompt de Claude Code), `cwd` = dossier de travail,
    `tools` = outils de la définition (seuls outils visibles par le modèle), `model`, `env`
    construit par le fournisseur (R4), `persistSession: false` (l'historique est celui du
    pilote, R6).
- **À vérifier pendant l'exploration T031** : qu'après `interrupt()` la requête accepte bien un
  nouveau message (sinon : repli sur `persistSession: true` + nouveau `query()` avec
  `resume: sessionId` pour le tour suivant, à consigner ici) ; si `num_turns` et le coût sont
  cumulés ou par tour ; combien de temps le SDK réessaie avant de signaler une erreur quand
  Ollama tombe pendant un tour (US7-AC4 — attente acceptée, le pilote ne coupe rien).
- **Justification** : c'est le mode prévu par le SDK pour une conversation multi-tours ; il
  garde un seul processus et le contexte entre les tours, et donne accès à `interrupt()`.
- **Alternatives** : un `query()` par tour avec `resume: sessionId` (relance un processus à
  chaque tour, dépend des transcriptions du SDK sur disque) ; gardé comme repli seulement.
  `maxTurns` du SDK : écarté (voir ci-dessus).

- **Résultats de l'exploration T031 (2026-12-16, Qwen3 8B sur Ollama, SDK 0.3.348)** —
  script `backend/scripts/explorer-sdk.ts`, enregistrement nettoyé dans
  `backend/tests/fixtures/sdk/enregistrement-ollama.json` (rejoué par un test) :
  - après `interrupt()`, le tour se termine par un `result` `error_during_execution` et la
    requête **accepte un nouveau message** : le tour suivant s'est déroulé normalement. Le repli
    `resume` n'est pas nécessaire ;
  - `num_turns` et `duration_ms` sont **par tour** (4, 2, 3, 2) ; `total_cost_usd` est **cumulé**
    sur la session (0,059 → 0,072 → 0,101 → 0,119). Le service garde donc la différence pour le
    coût du tour et compte lui-même les étapes. Ollama renvoie aussi un coût, qui est ignoré ;
  - chaque message du modèle arrive en deux morceaux de même `message.id` (réflexion, puis texte
    ou appel d'outil) : on compte une étape par `message.id` ;
  - une interruption demandée pendant la réflexion n'empêche pas l'appel d'outil déjà émis : un
    appel (autorisé par la politique) a encore été exécuté après `interrupt()`. La limite
    d'étapes peut donc être dépassée d'un appel d'outil, toujours soumis à la politique ;
  - Qwen sur CPU : 1 min 10 à 2 min 30 par étape ; tour 1 (4 étapes) en 8 min 23 s ;
  - non mesuré : le délai avant erreur quand Ollama tombe pendant un tour (US7-AC4) — à faire
    pendant la story 7.

## R3. Politique d'outils : une seule fonction de décision, deux points de branchement

- **Décision** : toute décision sur un appel d'outil passe par une fonction pure
  `decider(appel, politique) → autoriser | refuser(motif) | demander`, testée unitairement.
  Règles, dans l'ordre :
  1. outil absent de la définition → refuser (US3-AC4) ;
  2. outil de fichiers (`Read`, `Write`, `Edit`, `Glob`, `Grep`, `NotebookEdit`) dont un chemin,
     résolu (`path.resolve` depuis `cwd` puis `realpath` du plus long ancêtre existant, pour
     couvrir `..` et les liens), sort du dossier de travail → refuser avec la raison (FR-019a,
     US3-AC8) ; champs examinés : `file_path`, `path`, `notebook_path`, et la partie fixe de
     `pattern` pour Glob/Grep ; sans chemin, l'outil travaille dans `cwd` ;
  3. outil automatique, ou autorisé « pour la suite » sur cet agent → autoriser ;
  4. sinon → demander à l'utilisateur (US3-AC1).
- **Branchement** :
  - **Hook `PreToolUse`** (voit chaque appel) : applique `decider` et répond **immédiatement** :
    `deny` (règles 1-2), `allow` (règle 3) ou `ask` (règle 4). Il n'attend **jamais**
    l'utilisateur. Il est déclaré avec **`onFailure: 'block'`** : par défaut, un hook qui
    échoue ou dépasse son `timeout` laisse l'action se faire (`'continue'`), ce qui violerait
    la constitution (III) ; avec `'block'`, une panne du hook bloque l'outil.
  - **`canUseTool`** (appelé quand le hook répond `ask`) : réapplique `decider` (défense en
    profondeur), crée la demande de permission et **attend la décision sans délai** — le SDK
    précise que les demandes de permission n'ont pas d'échéance (FR-010, US3-AC5). Le `signal`
    d'annulation reçu sert à abandonner l'attente quand l'agent est arrêté (FR-022).
  - `permissionMode: 'default'` et **aucun** `allowedTools` : rien n'est autorisé hors de
    `decider`.
- **Justification** : le mode par défaut du SDK autorise de lui-même certaines lectures dans le
  dossier courant sans appeler `canUseTool` ; le hook voit tous les appels et force `ask` pour un
  outil soumis à validation. Attendre l'utilisateur dans le hook est exclu : son délai le
  couperait, et en échec il laisserait passer l'outil. Garder la règle dans une fonction pure la
  rend testable sans modèle (constitution II).
- **Point à vérifier en premier (tâche d'exploration T038)** : avec Ollama, confirmer que le hook
  reçoit chaque appel (Read dans le dossier, Write, Bash), que `deny` est respecté, que `ask`
  déclenche bien `canUseTool` même pour une lecture dans le dossier, et qu'un hook qui lève une
  exception bloque l'outil avec `onFailure: 'block'`. Consigner le résultat ici.
- **Résultats de l'exploration T038 (2026-12-16)** — le hook `PreToolUse` a reçu **chaque**
  appel : Glob et Read dans le dossier, Write, Read hors du dossier. Son `deny` est respecté (le
  modèle a reçu le motif et l'a reformulé). Sa réponse `ask` a bien déclenché `canUseTool`, y
  compris pour Write dans le dossier. Un hook qui lève une exception, déclaré avec
  `onFailure: 'block'`, a **bloqué** l'outil (Glob non exécuté). Pour un `ask`, la politique est
  appelée deux fois (hook puis `canUseTool`), ce qui est voulu. Aucun repli n'est nécessaire.
- **Bash** : jamais automatique (FR-019b), validé par le schéma de la définition.
- **Alternatives** : attendre la décision dans le hook (coupé par son délai, et outil exécuté en
  cas d'échec) ; `allowedTools` + `canUseTool` seul (ne garantit ni la demande pour un outil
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
- **Mesure T072 (2026-12-16)** — base de démonstration de 5 000 éléments
  (`backend/scripts/base-volumineuse.ts`, dont 25 résultats de 3 000 lignes repliés), vue ouverte
  dans le navigateur : rendu complet en 0,57 s (≈ 15 000 nœuds), défilement de bout en bout sans
  image de plus de 7 ms, dépliage d'un résultat de 3 000 lignes en 76 ms. Le repli des longs
  résultats suffit : pas de liste virtuelle (CDK) pour cette feature.

## Vérification manuelle du quickstart (T074, 2026-12-16)

Vrai Ollama (`qwen3-8b-16k`, CPU), dossier de travail copié depuis `../resumeur/exemples`,
pilotage depuis l'interface.

| # | Scénario | Résultat |
|---|---|---|
| 1 | Premier agent local | OK — Glob puis Read automatiques visibles au fil de l'eau, ≈ 1 à 2 min par étape ; premier tour de 9 min 17 s sans erreur de délai. |
| 2 | Permission | OK — carte avec chemin et contenu ; refus → l'agent retente ; « Toujours autoriser » → l'écriture suivante passe sans demande. |
| 3 | Hors du dossier | OK — `C:\Windows\win.ini` refusé automatiquement, sans demande. |
| 4 | Conversation et fin | OK — réponse en cours de conversation puis « Terminer » : statut « terminé », durée figée. |
| 5 | File d'attente | OK — second agent « en file d'attente (rang 1) », démarre seul quand le premier s'arrête. |
| 6 | Arrêt et rechargement | OK — page rechargée en cours de tour : conversation complète ; arrêt confirmé : « arrêté ». |
| 7 | Redémarrage | OK — serveur tué pendant un tour : agent « interrompu », autres intacts, onglet reconnecté seul ; suppression depuis la vue. |
| 8 | Ollama injoignable | OK — seconde instance pointée vers un port sans Ollama : « erreur » avec « Ollama injoignable à … » immédiatement. |
| 9 | Claude | Partiel — sans clé, modèles Claude indisponibles avec la raison. **Avec une clé : à faire par l'utilisateur.** |
| 10 | Limite d'étapes | OK — limite 3 : tour arrêté après exactement 3 étapes, « limite atteinte », attente d'une réponse. |
| 11 | Mesures | OK — écart enregistrement → réception navigateur de 5 à 12 ms (< 1 s) ; tour de 9 min 17 s complet. |
| 12 | Accès local | Couvert par le test `acces-local.test.ts` (adresse réseau du poste refusée) ; pas d'essai depuis un autre appareil. |

Observation : Qwen écrit parfois les chemins sous la forme `/C:/…` ; l'outil `Read` les rejette
(« File does not exist ») et la politique les résout dans le dossier de travail, donc sans risque.
