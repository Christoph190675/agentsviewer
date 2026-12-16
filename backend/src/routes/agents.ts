// Routes des agents (contracts/rest-api.md). Version US1 : lancement et lectures.

import type { FastifyInstance } from 'fastify';
import type { LancementAgent } from '@pilote/shared';
import type { ServiceAgents } from '../agents/service-agents.js';

const schemaLancement = {
  type: 'object',
  required: ['definitionId', 'tache'],
  properties: {
    definitionId: { type: 'string', minLength: 1 },
    tache: { type: 'string' },
    ajustements: { type: 'object' },
  },
} as const;

export function routesAgents(app: FastifyInstance, service: ServiceAgents): void {
  app.get('/api/agents', async () => service.lister());

  app.get<{ Params: { id: string } }>('/api/agents/:id', async (req) => service.detail(req.params.id));

  app.post<{ Body: LancementAgent }>('/api/agents', { schema: { body: schemaLancement } }, async (req, rep) => {
    return rep.code(201).send(service.lancer(req.body));
  });
}
