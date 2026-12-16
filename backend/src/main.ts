// Démarrage du serveur : écoute sur 127.0.0.1 uniquement (FR-032).

import { construireApp, ecouter } from './app.js';
import { lireConfig } from './config.js';
import { MoteurSdk } from './moteur/moteur-sdk.js';

const config = lireConfig();
const { app } = await construireApp({ config, moteur: new MoteurSdk(), journal: true });

try {
  await ecouter(app, config);
} catch (e) {
  app.log.error(e);
  process.exit(1);
}
