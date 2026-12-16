# Feature Specification: Pilotage des agents

**Feature Branch**: `feat/#2`

**Created**: 2026-12-16

**Status**: Validated (2026-12-16) — amended 2026-12-16 after analysis (vocabulaire, FR-002, FR-009, FR-012, FR-019a, US1-AC4, US1-AC6) ; amended 2026-12-16 after code review (cas limite « limite d'étapes », FR-009, FR-022a)

**Input**: User description: "Application web locale qui pilote des agents construits avec le Claude
Agent SDK : un tableau de bord listant les agents lancés avec leur statut (en cours, en attente
d'une réponse ou d'une permission, terminé, erreur), le modèle utilisé et la durée ; une vue chat
par agent montrant messages et appels d'outils en temps réel, avec un champ pour lui répondre ;
lancer un agent à partir d'une définition (prompt système, outils autorisés, dossier de travail,
modèle) et l'arrêter ; valider ou refuser depuis l'interface les demandes de permission d'outils ;
choisir par agent le modèle : Qwen local via Ollama ou Claude via l'API. Les définitions sont
enregistrées et réutilisables, ajustables au lancement ; l'historique des agents est conservé
après un redémarrage du serveur."

## Clarifications

### Session 2026-12-16

- Q: Quand un agent a fini son tour, que devient-il ? → A: Il passe « en attente d'une
  réponse » ; l'utilisateur peut lui répondre (nouveau tour) ou le « Terminer ».
- Q: Peut-on écrire à un agent pendant qu'il travaille ? → A: Non ; l'envoi est bloqué jusqu'à
  la fin du tour. Pour corriger le tir pendant un tour, l'utilisateur arrête l'agent.
- Q: Quelles décisions proposer face à une demande de permission ? → A: « Autoriser » (cette
  fois), « Toujours autoriser cet outil pour cet agent » (sans modifier la définition) et
  « Refuser » avec motif optionnel (US3-AC7, FR-020).
- Q: Un outil automatique vise un fichier hors du dossier de travail : que fait-on ? → A: L'accès
  est refusé automatiquement, sans demande (US3-AC8, FR-019a).
- Q: Faut-il limiter le nombre d'agents locaux qui travaillent en même temps ? → A: Oui, par une
  limite configurable (1 par défaut) ; au-delà, les agents attendent au statut « en file
  d'attente » (US2-AC7, US2-AC8, FR-013, FR-014, FR-033 à FR-035).

### Amendement 2026-12-16 (analyse de cohérence)

- Constat : la spec employait « tour » à la fois pour l'échange message → réponse et pour les
  allers-retours avec le modèle ; la limite « nombre maximal de tours » était donc ambiguë.
- Décision : un **tour** reste l'échange entre un message de l'utilisateur et la fin de la
  réponse de l'agent ; une **étape** est un aller-retour avec le modèle. La limite devient un
  « nombre maximal d'étapes par tour » (vocabulaire, FR-002, FR-012, US1-AC6, US6-AC1, cas
  limite) : elle s'applique à chaque tour séparément, jamais à toute la conversation.
- FR-009 et US1-AC4 alignés : la vue affiche la durée du tour en cours **et** le temps écoulé
  depuis la dernière activité de l'agent.
- FR-019a précisé : liste des outils de fichiers et des champs de chemin examinés.

## User Scenarios & Testing *(mandatory)*

Vocabulaire :

- **Définition d'agent** : modèle de lancement enregistré (nom, prompt système, outils, dossier de
  travail, modèle, nombre maximal d'étapes par tour).
- **Agent** : une exécution lancée à partir d'une définition, avec sa conversation et son statut.
- **Tour** : le travail de l'agent entre un message de l'utilisateur et la fin de sa réponse
  (il peut comporter plusieurs étapes et plusieurs appels d'outils).
- **Étape** : un aller-retour avec le modèle à l'intérieur d'un tour (une réponse du modèle,
  éventuellement suivie des appels d'outils qu'elle demande).
- **Outil automatique** : outil que l'agent peut utiliser sans confirmation.
  **Outil soumis à validation** : outil disponible pour l'agent, mais dont chaque utilisation
  doit être validée par l'utilisateur.

### User Story 1 - Lancer un agent et suivre son travail en temps réel (Priority: P1)

En tant qu'utilisateur, je choisis une définition d'agent, je saisis la tâche à accomplir et je
lance l'agent ; je vois ensuite, au fil de l'eau, ses messages, les outils qu'il appelle et leurs
résultats.

**Why this priority**: c'est la raison d'être de l'application ; sans ce parcours, rien d'autre
n'a de valeur.

**Independent Test**: avec un agent simulé, lancer un agent à partir d'une définition et constater
que chaque message et chaque appel d'outil apparaît dans la vue de l'agent dès qu'il est produit.

**Acceptance Scenarios**:

- **US1-AC1** — **Given** une définition d'agent enregistrée,
  **When** l'utilisateur la choisit, saisit une tâche et lance l'agent,
  **Then** l'agent apparaît avec le statut « en cours » et sa vue s'ouvre en affichant la tâche
  comme premier message.
- **US1-AC2** — **Given** un agent en cours,
  **When** l'agent produit un message texte,
  **Then** le message s'affiche dans la vue de l'agent sans action de l'utilisateur.
- **US1-AC3** — **Given** un agent en cours,
  **When** l'agent appelle un outil,
  **Then** la vue affiche le nom de l'outil et ses paramètres, puis son résultat dès qu'il est
  disponible ; un résultat long est replié et peut être déplié.
- **US1-AC4** — **Given** un agent en cours depuis plusieurs minutes sans nouveau message
  (modèle lent),
  **When** l'utilisateur consulte sa vue,
  **Then** un indicateur montre que l'agent travaille, avec la durée du tour en cours et le
  temps écoulé depuis sa dernière activité, et aucun message d'erreur ni délai d'expiration
  n'interrompt l'agent.
- **US1-AC5** — **Given** un agent en cours,
  **When** l'utilisateur recharge la page ou ferme puis rouvre l'application,
  **Then** l'agent a continué de travailler et sa vue affiche l'intégralité de la conversation,
  y compris ce qui a été produit pendant l'absence de l'interface.
- **US1-AC6** — **Given** un agent qui termine son tour,
  **When** la réponse finale est produite,
  **Then** la vue affiche la fin du tour avec le nombre d'étapes effectuées, la durée du tour
  et, pour un agent sur Claude, le coût du tour.

---

### User Story 2 - Voir tous les agents sur un tableau de bord (Priority: P1)

En tant qu'utilisateur, je vois sur un tableau de bord tous les agents lancés, leur statut, leur
modèle et leur durée, et j'ouvre la vue de l'un d'eux en un clic.

**Why this priority**: avec des agents lents, l'utilisateur fait autre chose pendant qu'ils
travaillent ; il doit voir d'un coup d'œil lesquels attendent quelque chose de lui.

**Independent Test**: avec plusieurs agents simulés dans des statuts différents, vérifier
l'affichage du tableau de bord et ses mises à jour.

**Acceptance Scenarios**:

- **US2-AC1** — **Given** plusieurs agents lancés,
  **When** l'utilisateur ouvre le tableau de bord,
  **Then** chaque agent est listé avec son nom (celui de sa définition), le début de sa tâche,
  son statut, son modèle et sa durée, du plus récent au plus ancien.
- **US2-AC2** — **Given** le tableau de bord ouvert,
  **When** le statut d'un agent change,
  **Then** la ligne de l'agent est mise à jour sans recharger la page.
- **US2-AC3** — **Given** un agent en attente d'une permission ou d'une réponse,
  **When** l'utilisateur regarde le tableau de bord,
  **Then** cet agent est signalé visuellement comme attendant une action de l'utilisateur.
- **US2-AC4** — **Given** un agent en cours,
  **When** le temps passe,
  **Then** sa durée affichée augmente ; une fois l'agent terminé, arrêté ou en erreur, sa durée
  est figée.
- **US2-AC5** — **Given** le tableau de bord,
  **When** l'utilisateur clique sur un agent,
  **Then** la vue de cet agent s'ouvre.
- **US2-AC6** — **Given** aucun agent lancé,
  **When** l'utilisateur ouvre le tableau de bord,
  **Then** un message l'invite à lancer un premier agent.
- **US2-AC7** — **Given** une limite de 1 agent local simultané et un agent local déjà dans un
  tour,
  **When** l'utilisateur lance un second agent local (ou répond à un agent local en attente),
  **Then** cet agent est « en file d'attente » avec son rang, et le tableau de bord l'affiche
  ainsi.
- **US2-AC8** — **Given** un agent « en file d'attente »,
  **When** l'agent local qui occupe la place termine son tour, est arrêté ou passe en erreur,
  **Then** le premier agent de la file passe « en cours » sans action de l'utilisateur, et les
  rangs des suivants sont mis à jour.

---

### User Story 3 - Valider ou refuser les demandes de permission (Priority: P1)

En tant qu'utilisateur, quand un agent veut utiliser un outil soumis à validation, je vois
précisément ce qu'il veut faire et je l'autorise ou le refuse depuis l'interface.

**Why this priority**: c'est la garantie de sécurité de l'application (constitution, principe
III) ; sans elle, seuls des agents aux outils entièrement automatiques seraient utilisables.

**Independent Test**: avec un agent simulé qui demande un outil soumis à validation, autoriser
puis refuser et observer la suite de la conversation.

**Acceptance Scenarios**:

- **US3-AC1** — **Given** un agent qui demande à utiliser un outil soumis à validation,
  **When** la demande est émise,
  **Then** l'agent passe au statut « en attente d'une permission » et sa vue affiche le nom de
  l'outil et ses paramètres complets, avec les actions « Autoriser » et « Refuser ».
- **US3-AC2** — **Given** une demande de permission affichée,
  **When** l'utilisateur l'autorise,
  **Then** l'outil s'exécute, la décision est visible dans la conversation et l'agent repasse
  « en cours ».
- **US3-AC3** — **Given** une demande de permission affichée,
  **When** l'utilisateur la refuse, avec ou sans motif,
  **Then** l'outil ne s'exécute pas, l'agent est informé du refus (et du motif s'il est donné)
  et poursuit son travail.
- **US3-AC4** — **Given** un agent dont la définition ne rend pas un outil disponible,
  **When** l'agent tente de l'utiliser,
  **Then** l'outil est refusé automatiquement sans rien demander à l'utilisateur.
- **US3-AC5** — **Given** une demande de permission en attente,
  **When** personne n'y répond pendant longtemps,
  **Then** la demande reste en attente sans délai d'expiration, l'agent ne fait rien, et
  l'utilisateur peut toujours répondre ou arrêter l'agent.
- **US3-AC6** — **Given** un agent qui utilise un outil automatique sur un fichier de son
  dossier de travail,
  **When** l'appel a lieu,
  **Then** l'outil s'exécute sans demande de permission.
- **US3-AC7** — **Given** une demande de permission affichée,
  **When** l'utilisateur choisit « Toujours autoriser cet outil pour cet agent »,
  **Then** l'outil s'exécute, et les appels suivants de ce même outil par cet agent
  s'exécutent sans demande ; la définition enregistrée et les autres agents ne sont pas
  affectés.
- **US3-AC8** — **Given** un agent dont un outil de fichiers (automatique ou soumis à
  validation) vise un fichier situé hors de son dossier de travail,
  **When** l'appel a lieu,
  **Then** l'appel est refusé automatiquement sans demande, l'agent en est informé avec la
  raison, et le refus est visible dans la conversation.

---

### User Story 4 - Converser avec un agent (Priority: P2)

En tant qu'utilisateur, quand un agent a terminé son tour, je lui réponds depuis sa vue pour
préciser ma demande ou lui donner une nouvelle consigne, et il reprend avec le contexte de la
conversation.

**Why this priority**: un agent sur un petit modèle local réussit rarement du premier coup ;
pouvoir le corriger évite de tout relancer.

**Independent Test**: avec un agent simulé, terminer un tour, envoyer une réponse et constater
qu'un nouveau tour démarre dans la même conversation.

**Acceptance Scenarios**:

- **US4-AC1** — **Given** un agent qui a terminé son tour,
  **When** l'utilisateur consulte son statut,
  **Then** l'agent est « en attente d'une réponse » et le champ de saisie est disponible.
- **US4-AC2** — **Given** un agent en attente d'une réponse,
  **When** l'utilisateur envoie un message,
  **Then** le message s'ajoute à la conversation, l'agent repasse « en cours » et répond en
  tenant compte de ce qui précède.
- **US4-AC3** — **Given** un agent en attente d'une réponse,
  **When** l'utilisateur choisit « Terminer »,
  **Then** l'agent passe au statut « terminé » et ne peut plus recevoir de message.
- **US4-AC4** — **Given** un agent « en cours », « en file d'attente » ou « en attente d'une
  permission »,
  **When** l'utilisateur consulte le champ de saisie,
  **Then** l'envoi d'un message n'est pas possible tant que le tour n'est pas fini.

---

### User Story 5 - Arrêter un agent (Priority: P2)

En tant qu'utilisateur, j'arrête un agent qui part dans une mauvaise direction ou qui prend trop
de temps.

**Why this priority**: indispensable pour reprendre la main, notamment quand un tour dure
plusieurs minutes ; dépend de la story 1.

**Independent Test**: arrêter un agent simulé en cours, puis un agent en attente d'une
permission, et vérifier son statut.

**Acceptance Scenarios**:

- **US5-AC1** — **Given** un agent en cours, en file d'attente, en attente d'une permission
  ou en attente d'une réponse,
  **When** l'utilisateur l'arrête et confirme,
  **Then** l'agent cesse tout travail, passe au statut « arrêté » et sa conversation reste
  consultable.
- **US5-AC2** — **Given** un agent en attente d'une permission,
  **When** l'utilisateur l'arrête,
  **Then** la demande en attente est refusée et l'outil ne s'exécute pas.
- **US5-AC3** — **Given** un agent terminé, arrêté ou en erreur,
  **When** l'utilisateur consulte sa vue,
  **Then** les actions « Arrêter » et l'envoi de message ne sont pas proposés.

---

### User Story 6 - Gérer les définitions d'agents (Priority: P2)

En tant qu'utilisateur, je crée, modifie et supprime des définitions d'agents réutilisables, et
j'ajuste au besoin une définition au moment du lancement sans la modifier.

**Why this priority**: évite de ressaisir prompt, outils et dossier à chaque lancement ;
la story 1 peut être testée avec une définition créée directement.

**Independent Test**: créer une définition, la modifier, lancer un agent avec un ajustement
ponctuel, vérifier que la définition enregistrée est inchangée, puis la supprimer.

**Acceptance Scenarios**:

- **US6-AC1** — **Given** l'écran des définitions,
  **When** l'utilisateur crée une définition avec un nom, un prompt système, des outils
  (chacun automatique ou soumis à validation), un dossier de travail, un modèle et
  éventuellement un nombre maximal d'étapes par tour,
  **Then** la définition est enregistrée et proposée au lancement.
- **US6-AC2** — **Given** une définition dont le nom est vide, le dossier de travail inexistant
  ou le modèle absent,
  **When** l'utilisateur l'enregistre,
  **Then** l'enregistrement est refusé avec un message indiquant chaque champ en cause.
- **US6-AC3** — **Given** une définition enregistrée,
  **When** l'utilisateur la modifie,
  **Then** les lancements suivants utilisent la nouvelle version, et les agents déjà lancés
  ne sont pas affectés.
- **US6-AC4** — **Given** le formulaire de lancement pré-rempli à partir d'une définition,
  **When** l'utilisateur modifie un champ (par exemple le modèle) puis lance l'agent,
  **Then** l'agent utilise la valeur modifiée et la définition enregistrée reste inchangée.
- **US6-AC5** — **Given** une définition enregistrée,
  **When** l'utilisateur la supprime et confirme,
  **Then** elle n'est plus proposée au lancement, et les agents déjà lancés avec elle restent
  consultables.
- **US6-AC6** — **Given** deux définitions,
  **When** l'utilisateur donne à l'une le nom de l'autre,
  **Then** l'enregistrement est refusé : le nom d'une définition est unique.

---

### User Story 7 - Choisir le modèle de chaque agent (Priority: P2)

En tant qu'utilisateur, je choisis pour chaque définition ou chaque lancement le modèle de
l'agent : un modèle local servi par Ollama, ou Claude via l'API.

**Why this priority**: le modèle local est gratuit mais lent et limité ; Claude doit rester une
option dès qu'une clé d'API est disponible.

**Independent Test**: avec un fournisseur local simulé et un fournisseur Claude simulé, lancer
un agent sur chacun et vérifier le modèle affiché ; retirer la clé et vérifier que Claude est
indisponible.

**Acceptance Scenarios**:

- **US7-AC1** — **Given** Ollama démarré avec des modèles installés,
  **When** l'utilisateur choisit le modèle d'une définition ou d'un lancement,
  **Then** la liste propose les modèles installés dans Ollama.
- **US7-AC2** — **Given** une clé d'API Anthropic configurée sur le serveur,
  **When** l'utilisateur choisit le modèle,
  **Then** la liste propose aussi les modèles Claude configurés, et un agent lancé sur l'un
  d'eux utilise Claude.
- **US7-AC3** — **Given** aucune clé d'API Anthropic configurée,
  **When** l'utilisateur choisit le modèle,
  **Then** les modèles Claude sont indiqués comme indisponibles avec la raison, et un lancement
  sur Claude est refusé avec un message explicite.
- **US7-AC4** — **Given** Ollama arrêté ou injoignable,
  **When** l'utilisateur lance un agent sur un modèle local, ou qu'Ollama tombe pendant le
  travail d'un agent,
  **Then** l'agent passe au statut « erreur » avec un message lisible indiquant qu'Ollama est
  injoignable.
- **US7-AC5** — **Given** un agent lancé,
  **When** l'utilisateur consulte le tableau de bord ou la vue de l'agent,
  **Then** le modèle affiché indique le fournisseur (local ou Claude) et le nom du modèle.

---

### User Story 8 - Retrouver l'historique après un redémarrage (Priority: P3)

En tant qu'utilisateur, après un redémarrage du serveur, je retrouve sur le tableau de bord les
agents lancés auparavant et je peux relire leur conversation.

**Why this priority**: permet de relire ce qu'un agent a fait après coup ; la reprise d'un agent
interrompu n'est pas couverte par cette feature.

**Independent Test**: lancer des agents simulés jusqu'à différents statuts, redémarrer le
serveur, puis vérifier le tableau de bord et les conversations.

**Acceptance Scenarios**:

- **US8-AC1** — **Given** des agents terminés, arrêtés ou en erreur,
  **When** le serveur redémarre,
  **Then** ils figurent sur le tableau de bord avec leur statut, leur modèle, leur durée et leur
  conversation complète, en lecture seule.
- **US8-AC2** — **Given** des agents en cours, en file d'attente, en attente d'une permission
  ou en attente d'une réponse au moment de l'arrêt du serveur,
  **When** le serveur redémarre,
  **Then** ils sont affichés au statut « interrompu », avec leur conversation jusqu'au dernier
  élément enregistré, et ne peuvent pas être repris.
- **US8-AC3** — **Given** un agent qui n'est ni en cours ni en attente,
  **When** l'utilisateur le supprime et confirme,
  **Then** il disparaît du tableau de bord et de l'historique, y compris après redémarrage.

---

### Edge Cases

- Le dossier de travail d'une définition a été supprimé entre l'enregistrement et le
  lancement : le lancement est refusé avec un message explicite, aucun agent n'est créé.
- L'agent atteint, au cours d'un tour, le nombre maximal d'étapes de sa définition : le tour
  s'arrête **après** la N-ième étape complète (les appels d'outils de cette étape s'exécutent,
  sous la politique d'outils habituelle) et avant le début de l'étape suivante ; la vue
  l'indique clairement, et l'agent passe « en attente d'une réponse »
  (l'utilisateur peut le relancer d'un message, qui ouvre un nouveau tour avec un compteur
  remis à zéro, ou le terminer).
- Le modèle choisi n'existe plus dans Ollama (supprimé depuis l'enregistrement de la
  définition) : l'agent passe en « erreur » avec un message qui nomme le modèle manquant.
- Claude renvoie une erreur (clé invalide, quota, indisponibilité) : l'agent passe en
  « erreur » avec un message lisible ; la clé n'est jamais affichée.
- Le serveur est arrêté alors que l'interface est ouverte : l'interface indique la perte de
  connexion, tente de se reconnecter, et se resynchronise sans rechargement manuel quand le
  serveur revient.
- Plusieurs onglets de l'interface sont ouverts : chacun reflète le même état ; une permission
  traitée dans un onglet disparaît des autres ; une seconde réponse à la même demande est
  ignorée.
- Plusieurs agents locaux lancés au-delà de la limite : ils sont tous acceptés et attendent
  « en file d'attente » dans l'ordre de leur demande ; les agents sur Claude ne sont pas
  concernés par la limite.
- Un agent local en attente d'une permission garde sa place jusqu'à la fin de son tour : avec
  la limite par défaut, la file avance seulement quand l'utilisateur a répondu.
- Un chemin relatif ou détourné (`..`, lien symbolique) qui sort du dossier de travail est
  traité comme un accès hors du dossier et refusé.
- Arrêt d'un agent pendant l'exécution d'un outil : l'agent cesse au plus tôt ; la vue
  indique que l'outil a pu être partiellement exécuté.
- Message ou résultat d'outil très long (plusieurs milliers de lignes) : la vue reste fluide,
  le contenu est replié au-delà d'une taille raisonnable.

## Requirements *(mandatory)*

### Functional Requirements

**Définitions d'agents**

- **FR-001**: L'utilisateur MUST pouvoir créer, consulter, modifier et supprimer des définitions
  d'agents enregistrées de façon durable.
- **FR-002**: Une définition MUST comporter : un nom unique, un prompt système, une liste
  d'outils disponibles (chacun marqué automatique ou soumis à validation), un dossier de
  travail existant, un modèle et, optionnellement, un nombre maximal d'étapes par tour (une
  valeur par défaut s'applique sinon). La limite s'applique à chaque tour séparément.
- **FR-003**: Le système MUST refuser l'enregistrement d'une définition invalide en indiquant
  chaque champ en cause.
- **FR-004**: Au lancement, l'utilisateur MUST pouvoir ajuster chaque champ d'une définition pour
  ce seul lancement, sans modifier la définition enregistrée.

**Lancement et suivi**

- **FR-005**: L'utilisateur MUST pouvoir lancer un agent en choisissant une définition et en
  saisissant la tâche (premier message).
- **FR-006**: Un agent MUST travailler avec les valeurs effectives de son lancement (définition
  éventuellement ajustée), figées au lancement : modifier ou supprimer la définition ensuite
  n'affecte pas l'agent.
- **FR-007**: Un agent MUST NOT hériter des réglages, mémoires ou instructions personnelles de
  l'utilisateur présents sur le poste ; seuls comptent son prompt système et sa tâche.
- **FR-008**: La vue d'un agent MUST afficher, au fur et à mesure de leur production, les
  messages de l'utilisateur, les messages de l'agent, les appels d'outils (nom et paramètres),
  leurs résultats, les demandes de permission et les décisions prises.
- **FR-009**: Pendant qu'un agent travaille, sa vue MUST indiquer qu'il est actif, la durée du
  tour en cours (comptée à partir du démarrage effectif du tour, sans le temps passé en file
  d'attente) et le temps écoulé depuis sa dernière activité (dernier élément de
  conversation), sans jamais conclure à une erreur du seul fait de la durée.
- **FR-010**: Le système MUST NOT interrompre un agent, ni une demande de permission, sur un délai
  d'expiration.
- **FR-011**: L'état des agents MUST être indépendant de l'interface : fermer, recharger ou ouvrir
  plusieurs fois l'interface n'affecte pas les agents, et toute interface qui se connecte reçoit
  l'état complet puis les mises à jour.
- **FR-012**: À la fin de chaque tour, la vue MUST afficher le nombre d'étapes du tour, sa durée
  et, pour Claude, son coût ; elle indique aussi si le tour s'est arrêté sur la limite d'étapes.

**Statuts et tableau de bord**

- **FR-013**: Un agent MUST avoir exactement un statut parmi : « en file d'attente »,
  « en cours », « en attente d'une permission », « en attente d'une réponse », « terminé », « arrêté », « erreur »,
  « interrompu ».
- **FR-014**: Les transitions MUST être : lancement → en cours, ou en file d'attente si la
  limite d'agents locaux est atteinte ; en file d'attente → en cours (place libérée) ; en cours → en attente d'une
  permission (demande d'outil soumis à validation) → en cours (décision) ; en cours → en attente
  d'une réponse (fin de tour) → en cours ou en file d'attente (message de l'utilisateur) ; en attente d'une réponse →
  terminé (action « Terminer ») ; en cours / en attente → arrêté (action « Arrêter ») ;
  tout statut actif → erreur (échec du modèle ou de l'exécution) ; tout statut actif →
  interrompu (redémarrage du serveur). « terminé », « arrêté », « erreur » et « interrompu »
  sont définitifs.
- **FR-015**: Le tableau de bord MUST lister tous les agents, du plus récent au plus ancien, avec
  nom, début de la tâche, statut, fournisseur et nom du modèle, et durée, et se mettre à jour en
  temps réel.
- **FR-016**: Le tableau de bord MUST distinguer visuellement les agents qui attendent une action
  de l'utilisateur (permission ou réponse).
- **FR-017**: La durée d'un agent MUST être le temps écoulé depuis son lancement ; elle est figée
  quand l'agent atteint un statut définitif.
- **FR-018**: Un agent en erreur MUST afficher un message lisible expliquant la cause, sans
  exposer de secret.

**Permissions**

- **FR-019**: Un outil automatique MUST s'exécuter sans demande ; un outil non disponible dans la
  définition MUST être refusé automatiquement ; un outil soumis à validation MUST déclencher une
  demande de permission présentée à l'utilisateur avec le nom de l'outil et ses paramètres
  complets.
- **FR-019a**: Un appel d'outil de fichiers visant un chemin situé hors du dossier de travail de
  l'agent (après résolution des chemins relatifs et des liens) MUST être refusé automatiquement,
  sans demande, que l'outil soit automatique ou soumis à validation ; le refus et sa raison sont
  transmis à l'agent et affichés dans la conversation. Outils de fichiers : lecture, écriture,
  modification, recherche de fichiers par motif, recherche dans le contenu, édition de
  carnets ; chemins examinés : le fichier visé, le dossier de recherche et la partie fixe du
  motif de recherche. Un outil sans chemin explicite travaille dans le dossier de travail.
- **FR-019b**: L'outil d'exécution de commandes MUST NOT pouvoir être marqué automatique dans une
  définition : il est toujours soumis à validation, car le système ne peut pas garantir qu'une
  commande reste dans le dossier de travail.
- **FR-020**: L'utilisateur MUST pouvoir, pour chaque demande : l'autoriser pour cette fois ;
  autoriser cet outil pour toute la suite de cet agent (sans modifier la définition ni les autres
  agents) ; ou la refuser, avec un motif optionnel transmis à l'agent. L'autorisation durable
  ne lève pas la règle FR-019a.
- **FR-021**: Une demande de permission MUST recevoir au plus une décision ; une décision envoyée
  après coup (autre onglet, demande déjà traitée, agent arrêté) MUST être ignorée sans erreur.
- **FR-022**: Arrêter un agent en attente d'une permission MUST refuser la demande en attente.

**Conversation et arrêt**

- **FR-022a**: Une demande de permission annulée sans décision de l'utilisateur est refusée et
  la conversation en indique la cause : arrêt de l'agent (« arret ») ou fin du tour sur la
  limite d'étapes (« interruption ») ; dans ce second cas l'agent n'est pas présenté comme
  arrêté. Une demande annulée avant même d'être affichée est refusée immédiatement.
- **FR-023**: L'utilisateur MUST pouvoir envoyer un message à un agent « en attente d'une
  réponse », ce qui démarre un nouveau tour dans la même conversation ; l'envoi MUST être
  impossible dans les autres statuts.
- **FR-024**: L'utilisateur MUST pouvoir terminer un agent « en attente d'une réponse ».
- **FR-025**: L'utilisateur MUST pouvoir arrêter, après confirmation, un agent « en file
  d'attente », « en cours »,
  « en attente d'une permission » ou « en attente d'une réponse » ; l'agent cesse tout travail
  au plus tôt.

**Modèles**

- **FR-026**: Le système MUST proposer comme modèles locaux les modèles installés dans Ollama au
  moment du choix.
- **FR-027**: Le système MUST proposer les modèles Claude configurés lorsqu'une clé d'API
  Anthropic est configurée sur le serveur, et les signaler indisponibles sinon ; la clé MUST NOT
  être saisie, stockée ni affichée par l'interface.
- **FR-028**: Un lancement sur un fournisseur indisponible (Ollama injoignable, Claude sans clé)
  MUST être refusé ou conduire au statut « erreur » avec un message qui nomme le fournisseur en
  cause.

**File d'attente des agents locaux**

- **FR-033**: Le nombre maximal d'agents sur un modèle local pouvant être simultanément dans un
  tour (« en cours » ou « en attente d'une permission ») MUST être configurable sur le serveur,
  avec 1 pour valeur par défaut. Les agents sur Claude ne sont pas limités.
- **FR-034**: Un agent local qui doit démarrer un tour alors que la limite est atteinte MUST passer
  « en file d'attente » ; la file est servie dans l'ordre d'arrivée, et le rang de chaque agent
  est affiché.
- **FR-035**: Une place MUST être libérée quand l'agent qui l'occupe finit son tour, est arrêté,
  passe en erreur ; le premier agent de la file démarre alors automatiquement.

**Historique**

- **FR-029**: Le système MUST conserver de façon durable chaque agent (valeurs effectives de
  lancement, statut, horodatages, conversation complète) au fur et à mesure de son travail.
- **FR-030**: Au démarrage du serveur, les agents qui étaient actifs MUST passer au statut
  « interrompu » ; aucun agent n'est repris automatiquement.
- **FR-031**: L'utilisateur MUST pouvoir supprimer, après confirmation, un agent dont le statut
  est définitif ; il disparaît définitivement de l'historique.

**Accès**

- **FR-032**: L'application MUST n'être accessible que depuis le poste qui l'exécute.

### Key Entities

- **Définition d'agent** : nom (unique), prompt système, outils disponibles avec leur mode
  (automatique / soumis à validation), dossier de travail, modèle (fournisseur + nom), nombre
  maximal d'étapes par tour. Persistée.
- **Agent** : exécution issue d'une définition ; nom de la définition d'origine, valeurs
  effectives de lancement (copie figée), tâche initiale, statut, horodatages (lancement, fin),
  nombre de tours, cumul des étapes et, pour Claude, du coût. Persisté.
- **Élément de conversation** : entrée ordonnée de la conversation d'un agent : message de
  l'utilisateur, message de l'agent, appel d'outil, résultat d'outil, demande de permission,
  décision de permission, fin de tour, erreur. Horodaté. Persisté.
- **Demande de permission** : outil, paramètres, état (en attente / autorisée une fois /
  autorisée pour la suite / refusée), motif éventuel de refus, horodatages. Appartient à un agent.
- **Autorisation durable** : outil autorisé pour toute la suite d'un agent ; appartient à
  l'agent, jamais à la définition.
- **Modèle disponible** : fournisseur (local / Claude), nom, disponibilité et raison
  d'indisponibilité. Non persisté (calculé à la demande).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Lancer un agent à partir d'une définition existante demande au plus 3 actions
  (choisir la définition, saisir la tâche, lancer).
- **SC-002**: Un message, un appel d'outil ou une demande de permission produit par un agent
  apparaît dans l'interface en moins d'une seconde.
- **SC-003**: Depuis le tableau de bord, l'utilisateur identifie en moins de 5 secondes les
  agents qui attendent une action de sa part.
- **SC-004**: 100 % des utilisations d'outils soumis à validation sont précédées d'une
  autorisation explicite de l'utilisateur ; 100 % des outils non disponibles sont refusés.
- **SC-005**: Un agent dont un tour dure 10 minutes va à son terme sans erreur liée à la durée.
- **SC-006**: Après un redémarrage du serveur, 100 % des agents et de leurs conversations
  enregistrées sont consultables.
- **SC-007**: Passer un agent du modèle local à Claude ne demande que de changer le modèle choisi
  (une fois une clé configurée), sans autre manipulation.
- **SC-008**: Chacun des critères d'acceptation ci-dessus est couvert par au moins un test
  automatisé n'utilisant aucun modèle réel.

## Assumptions

- Un seul utilisateur, sur le poste qui exécute l'application ; pas d'authentification
  (constitution, principe III).
- Libellés de l'interface en français ; application web pour écran d'ordinateur.
- Les outils proposés dans une définition sont les outils intégrés du Claude Agent SDK (lecture,
  écriture, recherche de fichiers, exécution de commandes, etc.) ; les outils personnalisés et les
  serveurs MCP sont hors périmètre.
- Le nombre maximal d'étapes par tour est de 20 par défaut, comme le `maxTurns` de l'agent de
  référence `resumeur`.
- La clé d'API Anthropic et l'adresse d'Ollama sont fournies par la configuration du serveur
  (variables d'environnement) ; la liste des modèles Claude proposés est configurable.
- La limite d'agents locaux simultanés se règle dans la configuration du serveur, pas depuis
  l'interface.
- La reprise d'un agent interrompu, la recherche dans l'historique, les traces (par exemple
  Langfuse) et la modification d'une conversation sont hors périmètre.
- L'historique est conservé sans limite de durée jusqu'à suppression par l'utilisateur.
