// Construction de l'application Fastify, testable sans ouvrir de port (app.inject).

import Fastify, { type FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import type { ErreurApi } from '@pilote/shared';
import type { Config } from './config.js';
import { ouvrirBase, type Base } from './stockage/base.js';
import { creerDepots, ErreurNomDejaUtilise, type Depots } from './stockage/depots.js';
import { Diffuseur } from './agents/diffuseur.js';
import { ErreurMetier, ServiceAgents } from './agents/service-agents.js';
import type { MoteurAgent } from './moteur/moteur-agent.js';
import { FournisseurClaude, FournisseurOllama, type FournisseurModeles } from './fournisseurs/fournisseur.js';
import type { Fournisseur } from '@pilote/shared';
import { routesDefinitions } from './routes/definitions.js';
import { routesAgents } from './routes/agents.js';
import { routeWs } from './routes/ws.js';
import { routesModeles } from './routes/modeles.js';

export interface OptionsApp {
  config: Config;
  moteur: MoteurAgent;
  /** Remplace les fournisseurs déduits de la configuration (tests). */
  fournisseurs?: Partial<Record<Fournisseur, FournisseurModeles>>;
  maintenant?: () => Date;
  journal?: boolean;
}

export interface Pilote {
  app: FastifyInstance;
  base: Base;
  depots: Depots;
  diffuseur: Diffuseur;
  service: ServiceAgents;
}

export async function construireApp(options: OptionsApp): Promise<Pilote> {
  const app = Fastify({ logger: options.journal ?? false });
  const base = ouvrirBase(options.config.cheminBase);
  const depots = creerDepots(base);
  const diffuseur = new Diffuseur();
  const fournisseurs = options.fournisseurs ?? {
    ollama: new FournisseurOllama(options.config),
    claude: new FournisseurClaude(options.config),
  };
  const service = new ServiceAgents({
    depots,
    diffuseur,
    moteur: options.moteur,
    fournisseurs,
    maintenant: options.maintenant,
    maxAgentsLocaux: options.config.maxAgentsLocaux,
  });
  // Les agents actifs lors du dernier arrêt ne peuvent pas être repris (FR-030).
  const interrompus = service.interrompreAgentsActifs();
  if (interrompus > 0) app.log.info(`${interrompus} agent(s) actif(s) passé(s) au statut « interrompu ».`);

  app.setErrorHandler((erreur, _req, rep) => {
    let corps: ErreurApi;
    let statut: number;
    if (erreur instanceof ErreurMetier) {
      statut = erreur.statutHttp;
      corps = { code: erreur.code, message: erreur.message, ...(erreur.champs ? { champs: erreur.champs } : {}) };
    } else if (erreur instanceof ErreurNomDejaUtilise) {
      statut = 409;
      corps = { code: 'nom_deja_utilise', message: 'Ce nom est déjà utilisé.', champs: { nom: 'Ce nom est déjà utilisé.' } };
    } else if ((erreur as { validation?: unknown }).validation) {
      statut = 400;
      corps = { code: 'validation', message: `Requête invalide : ${(erreur as Error).message}` };
    } else {
      app.log.error(erreur);
      statut = 500;
      corps = { code: 'interne', message: 'Erreur interne du serveur.' };
    }
    void rep.code(statut).send(corps);
  });

  await app.register(websocket);
  routesDefinitions(app, depots, diffuseur);
  routesAgents(app, service);
  routeWs(app, diffuseur, service);
  routesModeles(app, fournisseurs);
  app.addHook('onClose', async () => base.close());

  return { app, base, depots, diffuseur, service };
}

/** Ouvre le port sur 127.0.0.1 uniquement (FR-032) ; renvoie l'adresse effective. */
export async function ecouter(app: FastifyInstance, config: Pick<Config, 'hote' | 'port'>): Promise<string> {
  return app.listen({ host: config.hote, port: config.port });
}
