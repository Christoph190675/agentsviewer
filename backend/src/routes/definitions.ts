// Routes des définitions d'agents. Version minimale (T017) : création et lecture.
// La validation complète, la modification et la suppression viennent avec US6.

import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Definition, DefinitionSaisie } from '@pilote/shared';
import type { Depots } from '../stockage/depots.js';
import type { Diffuseur } from '../agents/diffuseur.js';
import { ErreurMetier } from '../agents/service-agents.js';

const schemaSaisie = {
  type: 'object',
  required: ['nom', 'promptSysteme', 'outils', 'dossierTravail', 'modele'],
  properties: {
    nom: { type: 'string', minLength: 1, maxLength: 80 },
    promptSysteme: { type: 'string', minLength: 1 },
    outils: {
      type: 'array',
      items: {
        type: 'object',
        required: ['nom', 'mode'],
        properties: { nom: { type: 'string' }, mode: { enum: ['automatique', 'validation'] } },
      },
    },
    dossierTravail: { type: 'string', minLength: 1 },
    modele: {
      type: 'object',
      required: ['fournisseur', 'nom'],
      properties: { fournisseur: { enum: ['ollama', 'claude'] }, nom: { type: 'string', minLength: 1 } },
    },
    maxEtapesParTour: { type: ['integer', 'null'], minimum: 1, maximum: 200 },
  },
} as const;

export function routesDefinitions(app: FastifyInstance, depots: Depots, diffuseur: Diffuseur): void {
  app.get('/api/definitions', async () => depots.definitions.lister());

  app.get<{ Params: { id: string } }>('/api/definitions/:id', async (req) => {
    const d = depots.definitions.trouver(req.params.id);
    if (!d) throw new ErreurMetier('introuvable', 'Définition introuvable.', 404);
    return d;
  });

  app.post<{ Body: DefinitionSaisie }>('/api/definitions', { schema: { body: schemaSaisie } }, async (req, rep) => {
    const s = req.body;
    if (depots.definitions.nomUtilise(s.nom)) {
      throw new ErreurMetier('nom_deja_utilise', 'Ce nom est déjà utilisé.', 409, {
        nom: 'Ce nom est déjà utilisé.',
      });
    }
    const maintenant = new Date().toISOString();
    const definition: Definition = {
      id: randomUUID(),
      nom: s.nom.trim(),
      promptSysteme: s.promptSysteme,
      outils: s.outils,
      dossierTravail: s.dossierTravail,
      modele: s.modele,
      maxEtapesParTour: s.maxEtapesParTour ?? null,
      creeLe: maintenant,
      modifieLe: maintenant,
    };
    depots.definitions.enregistrer(definition);
    diffuseur.diffuser({ type: 'definitions_modifiees' });
    return rep.code(201).send(definition);
  });
}
