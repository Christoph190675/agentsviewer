# Contrat WebSocket — 001 Pilotage des agents

URL : `ws://127.0.0.1:{PILOTE_PORT}/ws`. Sens unique serveur → front : le front n'envoie rien
(les commandes passent par REST). Messages JSON, union discriminée par `type`, définie dans
`shared/src/evenements.ts`.

## Événements

| `type` | Contenu | Déclenche |
|---|---|---|
| `instantane` | `{ agents: AgentResume[] }` | envoyé à chaque connexion (et reconnexion) : remplace l'état du tableau de bord (FR-011) |
| `agent_cree` | `{ agent: AgentResume }` | lancement (US1-AC1) |
| `agent_mis_a_jour` | `{ agent: AgentResume }` | tout changement de statut, de rang en file, de `finiLe` (US2-AC2, US2-AC8) |
| `agent_supprime` | `{ agentId }` | suppression (US8-AC3) |
| `element_ajoute` | `{ agentId, element: ElementConversation }` | chaque élément de conversation, dans l'ordre de `seq` (US1-AC2, US1-AC3, US3-AC1…) |
| `definitions_modifiees` | `{}` | création, modification, suppression d'une définition (les écrans rechargent la liste par REST) |

## Règles

- **Ordre** : pour un agent, `element_ajoute` arrive par `seq` croissant. Le front ignore un
  `seq` déjà connu ; s'il détecte un trou (`seq` > dernier + 1), il recharge `GET /agents/:id`.
- **Vue d'un agent** : le front s'abonne au flux global, charge `GET /agents/:id`, puis applique
  les `element_ajoute` dont `seq` dépasse le dernier chargé (US1-AC5).
- **Reconnexion** : en cas de coupure, le front affiche « Connexion au serveur perdue »,
  retente avec un délai croissant plafonné à 5 s, puis se resynchronise par l'`instantane` et
  le rechargement de la vue ouverte (cas limite « serveur arrêté »).
- **Plusieurs onglets** : tous reçoivent les mêmes événements ; une `decision_permission`
  fait disparaître la demande dans chaque onglet (FR-021).
- **Pas de secret** dans aucun événement ; les paramètres d'outils sont transmis tels que
  l'agent les a produits.
- Aucun ping applicatif n'est requis ; le serveur ne coupe jamais une connexion inactive.
