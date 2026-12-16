// FR-032 — Le serveur n'est accessible que depuis le poste qui l'exécute (T070).

import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { construireApp, ecouter, type Pilote } from '../../src/app.js';
import { lireConfig } from '../../src/config.js';
import { MoteurSimule } from '../support/moteur-simule.js';

/** Tente une connexion TCP ; renvoie true si elle aboutit. */
const joignable = (hote: string, port: number) =>
  new Promise<boolean>((ok) => {
    const s = connect({ host: hote, port, timeout: 1000 });
    s.once('connect', () => {
      s.destroy();
      ok(true);
    });
    s.once('error', () => ok(false));
    s.once('timeout', () => {
      s.destroy();
      ok(false);
    });
  });

/** Une adresse IPv4 de la machine qui n'est pas la boucle locale (carte réseau), s'il y en a une. */
const adresseReseau = (): string | undefined =>
  Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

describe('FR-032 — Accès local uniquement', () => {
  let pilote: Pilote | undefined;
  afterEach(async () => {
    await pilote?.app.close();
  });

  it('l’hôte d’écoute est toujours 127.0.0.1, quelle que soit la configuration', () => {
    expect(lireConfig({ HOST: '0.0.0.0', PILOTE_HOTE: '0.0.0.0' } as NodeJS.ProcessEnv).hote).toBe('127.0.0.1');
  });

  it('le serveur écoute sur 127.0.0.1 et n’est pas joignable par une autre adresse de la machine', async () => {
    pilote = await construireApp({ config: { ...lireConfig({}), cheminBase: ':memory:' }, moteur: new MoteurSimule() });
    await ecouter(pilote.app, { hote: '127.0.0.1', port: 0 });
    const { address, port } = pilote.app.server.address() as AddressInfo;
    expect(address).toBe('127.0.0.1');
    expect(await joignable('127.0.0.1', port)).toBe(true);
    const ip = adresseReseau();
    if (ip) expect(await joignable(ip, port)).toBe(false);
  });
});
