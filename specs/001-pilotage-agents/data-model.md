# Data Model — 001 Pilotage des agents

Types partagés : `shared/src/modeles.ts` et `shared/src/statuts.ts`. Stockage : SQLite
(`backend/src/stockage/schema/001-initial.sql`). Identifiants : UUID v4 (`crypto.randomUUID()`).
Dates : ISO 8601 UTC en texte.

## Definition (table `definitions`)

| Champ | Type | Règles |
|---|---|---|
| `id` | uuid | clé |
| `nom` | texte | obligatoire, 1 à 80 caractères après `trim`, **unique** sans tenir compte de la casse (US6-AC6) |
| `promptSysteme` | texte | obligatoire, non vide |
| `outils` | `OutilDefinition[]` (JSON) | au moins un ; noms uniques ; pris dans la liste des outils intégrés proposés |
| `dossierTravail` | texte | chemin absolu d'un dossier **existant** au moment de l'enregistrement (US6-AC2) |
| `modele` | `ChoixModele` (JSON) | obligatoire |
| `maxEtapesParTour` | entier \| null | 1 à 200 ; `null` → 20 au lancement ; s'applique à chaque tour séparément |
| `creeLe`, `modifieLe` | date | |

`OutilDefinition = { nom: string; mode: 'automatique' | 'validation' }`. `Bash` n'accepte que
`'validation'` (FR-019b). Outils proposés en 001 : `Read`, `Write`, `Edit`, `Glob`, `Grep`,
`Bash`, `WebFetch`, `WebSearch`, `TodoWrite`.

`ChoixModele = { fournisseur: 'ollama' | 'claude'; nom: string }`.

Suppression : physique (US6-AC5) ; les agents gardent leur copie (`nomDefinition`,
`parametres`) et `definitionId` devient une référence pendante tolérée (pas de clé étrangère).

## Agent (table `agents`)

| Champ | Type | Règles |
|---|---|---|
| `id` | uuid | clé |
| `definitionId` | uuid \| null | définition d'origine, à titre indicatif |
| `nomDefinition` | texte | copie du nom au lancement (US2-AC1) |
| `parametres` | `ParametresLancement` (JSON) | copie **figée** des valeurs effectives : prompt système, outils, dossier, modèle, maxEtapesParTour (FR-006) |
| `tache` | texte | premier message, non vide |
| `statut` | `StatutAgent` | voir transitions |
| `rangFile` | entier \| null | rang dans la file si `en_file` (non persisté : recalculé) |
| `outilsAutorisesPourLaSuite` | texte[] (JSON) | ajoutés par « Toujours autoriser » (US3-AC7) |
| `lanceLe` | date | début de la durée |
| `finiLe` | date \| null | posée à l'entrée dans un statut définitif (durée figée, FR-017) |
| `nbTours` | entier | nombre de tours terminés (conversation) |
| `nbEtapes` | entier | cumul des étapes de tous les tours |
| `debutTourLe` | date \| null | début du tour en cours (durée du tour, FR-009) |
| `derniereActiviteLe` | date \| null | horodatage du dernier élément (FR-009, US1-AC4) |
| `coutUsd` | réel \| null | cumul pour Claude, `null` pour Ollama |
| `messageErreur` | texte \| null | lisible, sans secret (FR-018) |

Durée affichée = `(finiLe ?? maintenant) − lanceLe`, calculée par le front à partir des dates.

### StatutAgent et transitions (FR-013, FR-014)

```text
en_file ───────────────► en_cours ◄──────────────┐
   ▲  (place libérée)      │  │  ▲               │ décision
   │                       │  │  └─ attente_permission
   │ message (limite       │  └────────► attente_reponse ──► termine   (Terminer)
   │  atteinte)            │  fin de tour      │
   └───────────────────────┼───────────────────┘ message (place libre → en_cours)
                           │
 tout statut actif ──► arrete (Arrêter) | erreur (échec) | interrompu (redémarrage serveur)
```

- Statuts **actifs** : `en_file`, `en_cours`, `attente_permission`, `attente_reponse`.
- Statuts **définitifs** : `termine`, `arrete`, `erreur`, `interrompu` (aucune sortie).
- « Attend une action de l'utilisateur » (US2-AC3) : `attente_permission`, `attente_reponse`.
- Toute autre transition est rejetée par le service (erreur `409 transition_invalide`).
- Libellés français (« en file d'attente », « en cours »…) dans `shared/src/statuts.ts`.

## ElementConversation (table `elements`)

| Champ | Type | Règles |
|---|---|---|
| `agentId` | uuid | |
| `seq` | entier | 1, 2, 3… par agent, sans trou ; clé `(agentId, seq)` ; sert à l'ordre et à la resynchronisation (R5) |
| `horodatage` | date | |
| `type` | voir ci-dessous | |
| `contenu` | JSON | selon le type |

| `type` | `contenu` |
|---|---|
| `message_utilisateur` | `{ texte }` (la tâche est le premier) |
| `message_agent` | `{ texte }` |
| `appel_outil` | `{ toolUseId, outil, parametres }` |
| `resultat_outil` | `{ toolUseId, texte, estErreur, tronque }` — texte stocké au plus 200 000 caractères |
| `demande_permission` | `{ demandeId, toolUseId, outil, parametres }` |
| `decision_permission` | `{ demandeId, decision: 'autorisee_une_fois' \| 'autorisee_pour_la_suite' \| 'refusee', motif?, origine: 'utilisateur' \| 'arret' \| 'interruption' }` |
| `refus_automatique` | `{ toolUseId, outil, raison: 'outil_non_disponible' \| 'hors_dossier', chemin? }` (US3-AC4, US3-AC8) |
| `fin_tour` | `{ nbEtapes, dureeMs, coutUsd?, limiteAtteinte }` — valeurs **du tour** (US1-AC6, FR-012) |
| `erreur` | `{ message }` |
| `arret` | `{ outilEnCours?: string }` (cas « outil partiellement exécuté ») |

Insérés au fil de l'eau (FR-029). Supprimés avec leur agent (US8-AC3).

## DemandePermission (table `demandes`)

| Champ | Type | Règles |
|---|---|---|
| `id` | uuid | |
| `agentId` | uuid | au plus **une** demande `en_attente` par agent à la fois |
| `toolUseId`, `outil`, `parametres` | | copie de l'appel |
| `etat` | `en_attente` \| `autorisee_une_fois` \| `autorisee_pour_la_suite` \| `refusee` | une seule décision (FR-021) : passage depuis `en_attente` uniquement, sinon la décision est ignorée |
| `motif` | texte \| null | refus seulement |
| `creeeLe`, `decideeLe` | date | |

## ModeleDisponible (calculé, non persisté)

`{ fournisseur: 'ollama' | 'claude'; nom: string; disponible: boolean; raison?: string }` —
`raison` ∈ « Ollama injoignable à … », « clé d'API Anthropic absente ».

## Ordonnanceur (mémoire)

`{ max: number; occupants: Set<agentId>; file: agentId[] }` — seuls les agents `ollama` sont
concernés. Prise d'une place au début d'un tour, libération à `fin_tour`, `arrete`, `erreur`
(FR-035). Au redémarrage, la file est vide (les agents en file deviennent `interrompu`).
