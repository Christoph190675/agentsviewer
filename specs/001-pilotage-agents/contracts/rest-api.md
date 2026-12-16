# Contrat REST — 001 Pilotage des agents

Base : `http://127.0.0.1:{PILOTE_PORT}/api` (défaut 3000). JSON partout. Types :
`shared/src/api.ts` et [data-model.md](../data-model.md).

## Format d'erreur

```json
{ "code": "validation", "message": "La définition est invalide.", "champs": { "nom": "Ce nom est déjà utilisé." } }
```

| HTTP | `code` | Quand |
|---|---|---|
| 400 | `validation` | corps invalide ; `champs` détaille chaque champ en cause (US6-AC2, US6-AC6) |
| 404 | `introuvable` | définition ou agent inconnu |
| 409 | `transition_invalide` | commande impossible dans le statut courant (ex. message à un agent `en_cours`, US4-AC4 ; arrêt d'un agent terminé, US5-AC3) |
| 409 | `nom_deja_utilise` | nom de définition en double |
| 422 | `fournisseur_indisponible` | lancement sur Claude sans clé, ou Ollama injoignable (US7-AC3, FR-028) |
| 422 | `dossier_introuvable` | dossier de travail absent au lancement (cas limite) |

Aucune réponse ne contient de secret ni de pile d'appels.

## Modèles et outils

| Méthode | Chemin | Réponse |
|---|---|---|
| GET | `/modeles` | `ModeleDisponible[]` — modèles Ollama installés + modèles Claude configurés avec disponibilité (US7-AC1 à AC3) |
| GET | `/outils` | `{ nom, automatiquePossible }[]` — outils proposés dans une définition (`Bash` : `automatiquePossible: false`) |

## Définitions

| Méthode | Chemin | Corps | Réponse |
|---|---|---|---|
| GET | `/definitions` | — | `Definition[]` triées par nom |
| GET | `/definitions/:id` | — | `Definition` |
| POST | `/definitions` | `DefinitionSaisie` | 201 `Definition` |
| PUT | `/definitions/:id` | `DefinitionSaisie` | 200 `Definition` (US6-AC3) |
| DELETE | `/definitions/:id` | — | 204 (US6-AC5) |

`DefinitionSaisie = { nom, promptSysteme, outils: OutilDefinition[], dossierTravail, modele: ChoixModele, maxEtapesParTour: number | null }`.

## Agents

| Méthode | Chemin | Corps | Réponse / effet |
|---|---|---|---|
| GET | `/agents` | — | `AgentResume[]` du plus récent au plus ancien (US2-AC1) |
| GET | `/agents/:id` | — | `{ agent: Agent, elements: ElementConversation[], demandeEnAttente: DemandePermission \| null }` |
| POST | `/agents` | `{ definitionId, tache, ajustements?: Partial<DefinitionSaisie sans nom> }` | 201 `Agent` en `en_cours` ou `en_file` (US1-AC1, US6-AC4, US2-AC7) |
| POST | `/agents/:id/messages` | `{ texte }` | 202 ; seulement en `attente_reponse` (FR-023) |
| POST | `/agents/:id/terminer` | — | 202 ; seulement en `attente_reponse` (US4-AC3) |
| POST | `/agents/:id/arreter` | — | 202 ; depuis tout statut actif (US5-AC1) ; refuse la demande en attente (FR-022) |
| POST | `/agents/:id/permissions/:demandeId` | `{ decision: 'autoriser_une_fois' \| 'autoriser_pour_la_suite' \| 'refuser', motif? }` | 202 ; 200 `{ ignoree: true }` si la demande est déjà décidée (FR-021) |
| DELETE | `/agents/:id` | — | 204 ; seulement en statut définitif (US8-AC3), sinon 409 |

`AgentResume = { id, nomDefinition, debutTache (120 caractères), statut, rangFile, modele: ChoixModele, lanceLe, finiLe, debutTourLe, attendUtilisateur }`.

Les commandes répondent dès qu'elles sont prises en compte (202) ; leurs effets arrivent par le
WebSocket ([evenements-ws.md](evenements-ws.md)). La confirmation (arrêt, suppression) est une
boîte de dialogue côté front, pas un aller-retour serveur.
