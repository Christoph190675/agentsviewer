// Routes des définitions d'agents et des outils proposés (contracts/rest-api.md, US6).

import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  OUTILS_JAMAIS_AUTOMATIQUES,
  OUTILS_PROPOSES,
  type Definition,
  type DefinitionSaisie,
  type OutilPropose,
} from '@pilote/shared';
import type { Depots } from '../stockage/depots.js';
import type { Diffuseur } from '../agents/diffuseur.js';
import { ErreurMetier } from '../agents/service-agents.js';
import { validerDefinition } from '../definitions/validation.js';

const MESSAGE_NOM_UTILISE = 'Ce nom est déjà utilisé par une autre définition.';

/** Vérifie la saisie et renvoie la version normalisée, ou lève une erreur détaillée par champ. */
function verifier(depots: Depots, saisie: DefinitionSaisie, saufId?: string): DefinitionSaisie {
  const champs = validerDefinition(saisie);
  if (Object.keys(champs).length > 0) {
    throw new ErreurMetier('validation', 'La définition est invalide.', 400, champs as Record<string, string>);
  }
  if (depots.definitions.nomUtilise(saisie.nom, saufId)) {
    throw new ErreurMetier('nom_deja_utilise', MESSAGE_NOM_UTILISE, 409, { nom: MESSAGE_NOM_UTILISE });
  }
  return {
    nom: saisie.nom.trim(),
    promptSysteme: saisie.promptSysteme,
    outils: saisie.outils.map((o) => ({ nom: o.nom, mode: o.mode })),
    dossierTravail: saisie.dossierTravail.trim(),
    modele: { fournisseur: saisie.modele.fournisseur, nom: saisie.modele.nom.trim() },
    maxEtapesParTour: saisie.maxEtapesParTour ?? null,
  };
}

export function routesDefinitions(app: FastifyInstance, depots: Depots, diffuseur: Diffuseur): void {
  const trouver = (id: string): Definition => {
    const d = depots.definitions.trouver(id);
    if (!d) throw new ErreurMetier('introuvable', 'Définition introuvable.', 404);
    return d;
  };

  app.get('/api/outils', async (): Promise<OutilPropose[]> =>
    OUTILS_PROPOSES.map((nom) => ({ nom, automatiquePossible: !OUTILS_JAMAIS_AUTOMATIQUES.includes(nom) })),
  );

  app.get('/api/definitions', async () => depots.definitions.lister());

  app.get<{ Params: { id: string } }>('/api/definitions/:id', async (req) => trouver(req.params.id));

  app.post<{ Body: DefinitionSaisie }>('/api/definitions', { schema: { body: { type: 'object' } } }, async (req, rep) => {
    const s = verifier(depots, req.body);
    const maintenant = new Date().toISOString();
    const definition: Definition = { id: randomUUID(), ...s, creeLe: maintenant, modifieLe: maintenant };
    depots.definitions.enregistrer(definition);
    diffuseur.diffuser({ type: 'definitions_modifiees' });
    return rep.code(201).send(definition);
  });

  // Les agents déjà lancés gardent leurs paramètres figés (US6-AC3, FR-006).
  app.put<{ Params: { id: string }; Body: DefinitionSaisie }>(
    '/api/definitions/:id',
    { schema: { body: { type: 'object' } } },
    async (req) => {
      const avant = trouver(req.params.id);
      const s = verifier(depots, req.body, avant.id);
      const definition: Definition = { ...avant, ...s, modifieLe: new Date().toISOString() };
      depots.definitions.enregistrer(definition);
      diffuseur.diffuser({ type: 'definitions_modifiees' });
      return definition;
    },
  );

  // Les agents lancés avec elle restent consultables (US6-AC5).
  app.delete<{ Params: { id: string } }>('/api/definitions/:id', async (req, rep) => {
    trouver(req.params.id);
    depots.definitions.supprimer(req.params.id);
    diffuseur.diffuser({ type: 'definitions_modifiees' });
    return rep.code(204).send();
  });
}
