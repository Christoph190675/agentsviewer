# Quickstart — 001 Pilotage des agents

Guide de lancement et de vérification de bout en bout. Les tests automatisés couvrent chaque
critère `USx-ACy` avec un agent simulé ; les scénarios « vrai modèle » ci-dessous sont des
vérifications **manuelles** (constitution II).

## Prérequis

- Node.js 24 et npm 11.
- Ollama démarré avec le modèle `qwen3-8b-16k` (créé depuis `../resumeur/Modelfile`) :
  `ollama list` doit l'afficher.
- Optionnel : une clé d'API Anthropic pour les scénarios Claude.

## Installation et configuration

```powershell
npm install
Copy-Item .env.example .env
```

Variables de `.env` (voir `.env.example`) :

| Variable | Défaut | Rôle |
|---|---|---|
| `PILOTE_PORT` | `3000` | port du serveur (toujours sur `127.0.0.1`) |
| `OLLAMA_URL` | `http://localhost:11434` | adresse d'Ollama |
| `ANTHROPIC_API_KEY` | vide | active les modèles Claude |
| `CLAUDE_MODELES` | `claude-sonnet-5-5,claude-opus-5-5,claude-haiku-5-5` | modèles Claude proposés |
| `PILOTE_MAX_AGENTS_LOCAUX` | `1` | agents locaux simultanés |

## Commandes

```powershell
npm test                      # tous les tests (shared, backend, frontend), sans modèle réel
npm run dev                   # serveur (127.0.0.1:3000) + front (http://localhost:4200)
npm run build                 # build serveur et front
```

## Scénarios de vérification manuelle

Dossier de travail conseillé : `../resumeur/exemples` (copie dans un dossier temporaire pour
ne pas modifier `resumeur`).

1. **Premier agent local** (US1, US2, US6, US7) — créer la définition « Résumeur » : prompt
   système de `resumeur`, outils `Glob` et `Read` automatiques, `Write` soumis à validation,
   modèle Ollama `qwen3-8b-16k`. La lancer avec la tâche « Résume les fichiers du dossier ».
   Attendu : statut « en cours », appels Glob/Read visibles au fil de l'eau, indicateur
   d'activité pendant les minutes d'inférence, aucune erreur de délai.
2. **Permission** (US3) — à l'appel `Write`, le tableau de bord signale l'agent ; la vue montre
   le chemin et le contenu. Refuser avec un motif, constater que l'agent poursuit ; au
   tour suivant, choisir « Toujours autoriser » et vérifier que l'écriture suivante passe sans
   demande.
3. **Hors du dossier** (US3-AC8) — demander à l'agent de lire `C:\Windows\win.ini` : refus
   automatique visible, aucune demande.
4. **Conversation et fin** (US4) — après la fin de tour, répondre « ajoute une conclusion »,
   puis « Terminer ».
5. **File d'attente** (US2-AC7/AC8) — lancer deux agents locaux : le second est « en file
   d'attente (rang 1) » puis démarre seul quand le premier finit son tour.
6. **Arrêt et reprise de l'interface** (US5, US1-AC5) — recharger la page pendant un tour : la
   conversation est complète ; arrêter l'agent : statut « arrêté », durée figée.
7. **Redémarrage** (US8) — arrêter le serveur pendant un tour, le relancer : l'agent est
   « interrompu », les agents terminés sont relisibles ; supprimer l'un d'eux.
8. **Ollama arrêté** (US7-AC4) — arrêter Ollama, lancer un agent local : « erreur » avec
   « Ollama injoignable ».
9. **Claude** (US7-AC2/AC3) — sans clé : modèles Claude grisés avec la raison ; avec une clé
   dans `.env` puis redémarrage : lancer la même définition sur `claude-haiku-5-5`, vérifier le
   coût en fin de tour.
10. **Limite d'étapes** (FR-002, cas limite) — définition avec 3 étapes maximum : le tour
    s'arrête avec « limite atteinte », l'agent attend une réponse, un message relance un tour
    complet.
11. **Mesures** (SC-002, SC-005) — chronométrer l'écart entre la ligne du journal serveur d'un
    élément et son affichage (< 1 s) ; laisser un agent local mener un tour d'au moins 10 min et
    vérifier qu'il va au bout sans erreur.
12. **Accès local** (FR-032) — depuis un autre appareil du réseau, `http://<ip-du-pc>:3000`
    doit être injoignable.

## Vérification de la politique d'outils (à faire avant d'implémenter US3)

Tâche d'exploration T038 décrite dans [research.md](research.md) (section R3) : confirmer avec
Ollama que le hook `PreToolUse` reçoit chaque appel (Read dans le dossier, Write, Bash), que son
refus est respecté, que sa réponse `ask` déclenche `canUseTool`, et qu'un hook en échec bloque
l'outil (`onFailure: 'block'`). Consigner le résultat dans `research.md`.
