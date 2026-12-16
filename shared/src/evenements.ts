// Événements poussés sur le WebSocket /ws (contracts/evenements-ws.md). Sens unique serveur → front.

import type { AgentResume, ElementConversation } from './modeles.js';

export type Evenement =
  | { type: 'instantane'; agents: AgentResume[] }
  | { type: 'agent_cree'; agent: AgentResume }
  | { type: 'agent_mis_a_jour'; agent: AgentResume }
  | { type: 'agent_supprime'; agentId: string }
  | { type: 'element_ajoute'; agentId: string; element: ElementConversation }
  | { type: 'definitions_modifiees' };

export type TypeEvenement = Evenement['type'];
