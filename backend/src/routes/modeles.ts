// Modèles proposés au choix (US7) : modèles installés dans Ollama et modèles Claude configurés.

import type { FastifyInstance } from 'fastify';
import type { Fournisseur, ModeleDisponible } from '@pilote/shared';
import type { FournisseurModeles } from '../fournisseurs/fournisseur.js';

export function routesModeles(
  app: FastifyInstance,
  fournisseurs: Partial<Record<Fournisseur, FournisseurModeles>>,
): void {
  app.get('/api/modeles', async (): Promise<ModeleDisponible[]> => {
    const listes = await Promise.all(Object.values(fournisseurs).map((f) => f.listerModeles()));
    return listes.flat();
  });
}
