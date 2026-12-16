// Routes des agents (contracts/rest-api.md). Lancement, lectures, décisions de permission.

import type { FastifyInstance } from 'fastify';
import type { DecisionSaisie, LancementAgent } from '@pilote/shared';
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

const schemaDecision = {
  type: 'object',
  required: ['decision'],
  properties: {
    decision: { enum: ['autoriser_une_fois', 'autoriser_pour_la_suite', 'refuser'] },
    motif: { type: 'string', maxLength: 2000 },
  },
} as const;

export function routesAgents(app: FastifyInstance, service: ServiceAgents): void {
  app.get('/api/agents', async () => service.lister());

  app.get<{ Params: { id: string } }>('/api/agents/:id', async (req) => service.detail(req.params.id));

  app.post<{ Body: LancementAgent }>('/api/agents', { schema: { body: schemaLancement } }, async (req, rep) => {
    return rep.code(201).send(service.lancer(req.body));
  });

  app.post<{ Params: { id: string }; Body: { texte: string } }>(
    '/api/agents/:id/messages',
    { schema: { body: { type: 'object', required: ['texte'], properties: { texte: { type: 'string' } } } } },
    async (req, rep) => {
      service.envoyerMessage(req.params.id, req.body.texte);
      return rep.code(202).send();
    },
  );

  app.post<{ Params: { id: string } }>('/api/agents/:id/terminer', async (req, rep) => {
    service.terminer(req.params.id);
    return rep.code(202).send();
  });

  app.post<{ Params: { id: string } }>('/api/agents/:id/arreter', async (req, rep) => {
    service.arreter(req.params.id);
    return rep.code(202).send();
  });

  app.delete<{ Params: { id: string } }>('/api/agents/:id', async (req, rep) => {
    service.supprimer(req.params.id);
    return rep.code(204).send();
  });

  // Décision sur une demande de permission (US3) ; 200 { ignoree: true } si déjà décidée (FR-021).
  app.post<{ Params: { id: string; demandeId: string }; Body: DecisionSaisie }>(
    '/api/agents/:id/permissions/:demandeId',
    { schema: { body: schemaDecision } },
    async (req, rep) => {
      const r = service.deciderPermission(req.params.id, req.params.demandeId, req.body.decision, req.body.motif);
      return r.ignoree ? rep.code(200).send({ ignoree: true }) : rep.code(202).send();
    },
  );
}
