# Pilote Constitution

Application web locale pour lancer, suivre et piloter des agents construits avec le
Claude Agent SDK, sur un modèle local (Ollama) ou sur Claude via l'API.

## Core Principles

### I. Spec d'abord (NON-NÉGOCIABLE)

- Toute feature MUST commencer par une spécification (`spec.md`) validée avant toute ligne de code.
- Un changement de comportement non couvert par la spec MUST d'abord amender la spec.
- Le plan (`plan.md`) et les tâches (`tasks.md`) dérivent de la spec et MUST rester cohérents
  avec elle.

**Rationale** : la spec est la source de vérité ; chaque décision reste traçable.

### II. Critères d'acceptation testés (NON-NÉGOCIABLE)

- Chaque critère d'acceptation (`USx-ACy`) MUST être couvert par au moins un test automatisé
  nommé d'après lui.
- Les tests automatisés MUST NOT dépendre d'un modèle réel (ni Ollama, ni l'API Anthropic) :
  ils utilisent un agent simulé au comportement déterministe (messages, appels d'outils,
  demandes de permission, erreurs). Les vérifications avec un vrai modèle sont manuelles et
  décrites dans le `quickstart.md` de la feature.
- Une feature n'est pas terminée tant que ses tests ne passent pas.

**Rationale** : un critère non testé n'est pas garanti ; un test qui attend un modèle sur CPU
pendant plusieurs minutes, ou qui coûte de l'argent, ne sera pas lancé.

### III. Local et sûr par défaut

- Le serveur MUST n'écouter que sur l'interface locale (`localhost`) ; l'application n'est pas
  exposée sur le réseau et n'a donc pas d'authentification.
- Un agent MUST NOT exécuter un outil qui n'est ni autorisé par sa définition ni validé
  explicitement par l'utilisateur depuis l'interface ; à défaut de réponse, l'outil est refusé.
- Un agent travaille dans le dossier de travail de sa définition et MUST NOT hériter des
  réglages, mémoires ou `CLAUDE.md` de l'utilisateur.

**Rationale** : un agent peut lire, écrire et exécuter sur le poste ; c'est l'utilisateur qui
décide de ce qu'il a le droit de faire.

### IV. Indépendance vis-à-vis du modèle, agents lents assumés

- Chaque agent choisit son modèle : local via Ollama (par défaut) ou Claude via l'API.
  Ajouter ou changer de fournisseur MUST rester une affaire de configuration, sans toucher
  aux écrans ni à la logique de pilotage.
- Aucune fonctionnalité ne MUST supposer un modèle rapide : un tour d'agent peut durer
  plusieurs minutes. Tout est asynchrone, l'interface n'est jamais bloquée et affiche ce que
  fait l'agent au fil de l'eau ; aucun délai d'expiration ne coupe un agent qui travaille.

**Rationale** : la machine cible n'a pas de GPU ; Claude reste une option, pas une dépendance.

### V. Le serveur est la source de vérité

- L'état des agents (statut, messages, demandes de permission) vit dans le serveur ; fermer ou
  recharger l'interface MUST NOT arrêter ni perturber un agent.
- Le front MUST NOT contenir de logique de pilotage : il affiche l'état reçu et envoie des
  commandes. Les échanges avec le serveur (requêtes et flux d'événements) MUST être
  centralisés dans des services Angular dédiés.
- Le contrat entre front et serveur (commandes, événements) MUST être typé et défini à un
  seul endroit, partagé par les deux côtés.

**Rationale** : un seul endroit où l'état est juste, et une interface remplaçable.

### VI. Aucun secret versionné

- Une clé d'API ou un token MUST NOT apparaître dans le code, la configuration versionnée ni
  l'historique Git. Les secrets sont fournis par variables d'environnement ou un fichier `.env`
  ignoré par Git ; un `.env.example` sans valeur réelle MAY être versionné.
- Les secrets MUST NOT être affichés dans l'interface ni écrits dans les journaux.

**Rationale** : un secret commité est un secret compromis.

### VII. Simplicité d'abord

- Une abstraction, couche, dépendance ou un service externe MUST NOT être introduit sans
  besoin présent (YAGNI). Toute complexité supplémentaire MUST être justifiée dans le plan
  (section « Complexity Tracking »).

**Rationale** : le code le plus simple est le plus facile à lire, tester et modifier.

## Stack & contraintes techniques

- **Serveur** : Node.js (LTS) et TypeScript `strict`, qui héberge le Claude Agent SDK
  (`@anthropic-ai/claude-agent-sdk`), lance les agents et relaie leurs événements en temps réel.
- **Front** : Angular, TypeScript `strict`, application web pour ordinateur (pas de mobile).
- **Tests** : Vitest côté serveur et côté front.
- **Persistance** : stockage local embarqué (fichier), sans serveur de base de données à
  installer ni à démarrer.
- **Modèles** : Ollama local par défaut (format de l'API Anthropic), Claude via l'API en option.
- **Structure** : `backend/`, `frontend/`, contrat partagé dans un dossier commun.

Tout changement de stack (ajout ou remplacement d'un framework, d'un stockage ou d'un service
externe, par exemple un outil de traces) MUST faire l'objet d'un amendement de cette constitution.

## Workflow de développement

1. `/speckit-specify` → spec, puis `/speckit-clarify` → spec validée par l'utilisateur.
2. `/speckit-plan` → plan conforme à la constitution (Constitution Check passé).
3. `/speckit-tasks` → tâches incluant les tests de chaque critère d'acceptation.
4. `/speckit-implement` → implémentation, tests verts.

Conventions :

- Specs numérotées `specs/NNN-nom-court/` ; critères d'acceptation nommés `USx-ACy`.
- Tests nommés d'après le critère : `it('US2-AC3 : ...')`.
- Messages de commit : `ft(#<n°>) : <résumé>`.

Quality gates avant merge :

- Build serveur et front sans erreur ; tous les tests passent.
- Chaque critère d'acceptation a au moins un test associé.
- Aucun secret ajouté ; le serveur n'écoute que sur `localhost`.

## Governance

- Cette constitution prévaut sur toute autre pratique du projet.
- Tout amendement MUST être documenté dans ce fichier (via `/speckit-constitution`), avec mise à
  jour de la version et de la date de dernier amendement.
- Versioning sémantique : **MAJOR** pour la suppression ou la redéfinition incompatible d'un
  principe, **MINOR** pour l'ajout d'un principe ou d'une section, **PATCH** pour une
  clarification sans impact sémantique.
- Chaque plan et chaque revue de code MUST vérifier la conformité à cette constitution ; tout
  écart MUST être justifié explicitement ou corrigé.

**Version**: 1.0.0 | **Ratified**: 2026-12-16 | **Last Amended**: 2026-12-16
