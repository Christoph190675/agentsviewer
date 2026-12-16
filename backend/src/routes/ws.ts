// WebSocket /ws : sens unique serveur → front (contracts/evenements-ws.md).
// À chaque connexion, le client reçoit un instantané, puis tous les événements.

import type { FastifyInstance } from 'fastify';
import type { Evenement } from '@pilote/shared';
import type { Diffuseur } from '../agents/diffuseur.js';
import type { ServiceAgents } from '../agents/service-agents.js';

export function routeWs(app: FastifyInstance, diffuseur: Diffuseur, service: ServiceAgents): void {
  app.get('/ws', { websocket: true }, (socket) => {
    const envoyer = (e: Evenement) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(e));
    };
    const retirer = diffuseur.ajouter({ envoyer });
    socket.on('close', retirer);
    socket.on('error', retirer);
    envoyer({ type: 'instantane', agents: service.lister() });
  });
}
