// US6 — Gérer les définitions d'agents (T054).

import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Agent, Definition, DefinitionSaisie, DetailAgent, ErreurApi, OutilPropose } from '@pilote/shared';
import { creerBanc, type Banc } from '../support/banc.js';

describe('US6 — Définitions', () => {
  let banc: Banc;
  let saisie: DefinitionSaisie;
  beforeEach(async () => {
    banc = await creerBanc({ maxAgentsLocaux: 5 });
    saisie = {
      nom: 'Résumeur',
      promptSysteme: 'Tu résumes des fichiers.',
      outils: [
        { nom: 'Read', mode: 'automatique' },
        { nom: 'Write', mode: 'validation' },
      ],
      dossierTravail: banc.dossier,
      modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
      maxEtapesParTour: 10,
    };
  });
  afterEach(async () => {
    await banc.fermer();
  });

  const creer = (s: unknown) => banc.app.inject({ method: 'POST', url: '/api/definitions', payload: s as object });
  const modifier = (id: string, s: unknown) =>
    banc.app.inject({ method: 'PUT', url: `/api/definitions/${id}`, payload: s as object });
  const lister = async () => (await banc.app.inject({ method: 'GET', url: '/api/definitions' })).json() as Definition[];
  const lancer = async (definitionId: string, ajustements?: object) =>
    banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId, tache: 't', ...(ajustements ? { ajustements } : {}) } });

  it('US6-AC1 : une définition valide est enregistrée et proposée au lancement', async () => {
    const r = await creer({ ...saisie, nom: '  Résumeur  ' });
    expect(r.statusCode).toBe(201);
    const def = r.json() as Definition;
    expect(def).toMatchObject({ ...saisie, nom: 'Résumeur' });
    expect((await lister()).map((d) => d.id)).toContain(def.id);
    expect((await lancer(def.id)).statusCode).toBe(201);
  });

  it('US6-AC1 : « nombre maximal d’étapes par tour » facultatif', async () => {
    const r = await creer({ ...saisie, maxEtapesParTour: null });
    expect((r.json() as Definition).maxEtapesParTour).toBeNull();
  });

  it('US6-AC2 : nom vide, dossier inexistant et modèle absent → refus avec chaque champ en cause', async () => {
    const r = await creer({ ...saisie, nom: '  ', dossierTravail: join(banc.dossier, 'absent'), modele: undefined });
    expect(r.statusCode).toBe(400);
    const e = r.json() as ErreurApi;
    expect(e.code).toBe('validation');
    expect(Object.keys(e.champs ?? {}).sort()).toEqual(['dossierTravail', 'modele', 'nom']);
    expect(e.champs?.dossierTravail).toContain("n'existe pas");
  });

  it.each([
    ['nom trop long', { nom: 'x'.repeat(81) }, 'nom'],
    ['dossier relatif', { dossierTravail: 'travail' }, 'dossierTravail'],
    ['aucun outil', { outils: [] }, 'outils'],
    ['Bash automatique', { outils: [{ nom: 'Bash', mode: 'automatique' }] }, 'outils'],
    ['outil inconnu', { outils: [{ nom: 'Formatter', mode: 'automatique' }] }, 'outils'],
    ['prompt vide', { promptSysteme: '' }, 'promptSysteme'],
    ['étapes à 0', { maxEtapesParTour: 0 }, 'maxEtapesParTour'],
    ['étapes à 201', { maxEtapesParTour: 201 }, 'maxEtapesParTour'],
  ])('US6-AC2 : %s → refus sur le champ concerné', async (_cas, changement, champ) => {
    const r = await creer({ ...saisie, ...changement });
    expect(r.statusCode).toBe(400);
    expect(Object.keys((r.json() as ErreurApi).champs ?? {})).toEqual([champ]);
  });

  it('US6-AC2 : Bash soumis à validation est accepté ; la liste des outils le signale', async () => {
    expect((await creer({ ...saisie, outils: [{ nom: 'Bash', mode: 'validation' }] })).statusCode).toBe(201);
    const outils = (await banc.app.inject({ method: 'GET', url: '/api/outils' })).json() as OutilPropose[];
    expect(outils.find((o) => o.nom === 'Bash')).toEqual({ nom: 'Bash', automatiquePossible: false });
    expect(outils.find((o) => o.nom === 'Read')).toEqual({ nom: 'Read', automatiquePossible: true });
  });

  it('US6-AC3 : une modification vaut pour les lancements suivants, pas pour les agents déjà lancés', async () => {
    const def = (await creer(saisie)).json() as Definition;
    const avant = (await lancer(def.id)).json() as Agent;
    const r = await modifier(def.id, { ...saisie, promptSysteme: 'Nouveau prompt', maxEtapesParTour: 5 });
    expect(r.statusCode).toBe(200);
    expect((r.json() as Definition).promptSysteme).toBe('Nouveau prompt');
    const apres = (await lancer(def.id)).json() as Agent;
    expect(apres.parametres).toMatchObject({ promptSysteme: 'Nouveau prompt', maxEtapesParTour: 5 });
    const ancien = (await banc.app.inject({ method: 'GET', url: `/api/agents/${avant.id}` })).json() as DetailAgent;
    expect(ancien.agent.parametres).toMatchObject({ promptSysteme: 'Tu résumes des fichiers.', maxEtapesParTour: 10 });
  });

  it('US6-AC3 : une modification invalide est refusée et ne change rien', async () => {
    const def = (await creer(saisie)).json() as Definition;
    expect((await modifier(def.id, { ...saisie, nom: '' })).statusCode).toBe(400);
    expect((await lister())[0]).toMatchObject({ nom: 'Résumeur' });
    expect((await modifier('inconnue', saisie)).statusCode).toBe(404);
  });

  it('US6-AC4 : un ajustement au lancement s’applique à l’agent, pas à la définition', async () => {
    const def = (await creer(saisie)).json() as Definition;
    const r = await lancer(def.id, { modele: { fournisseur: 'ollama', nom: 'qwen3:4b' }, maxEtapesParTour: 3 });
    expect(r.statusCode).toBe(201);
    expect((r.json() as Agent).parametres).toMatchObject({ modele: { nom: 'qwen3:4b' }, maxEtapesParTour: 3, promptSysteme: saisie.promptSysteme });
    expect(banc.moteur.derniere.options.parametres.modele.nom).toBe('qwen3:4b');
    expect((await lister())[0]).toMatchObject({ modele: saisie.modele, maxEtapesParTour: 10 });
  });

  it('US6-AC4 : un ajustement invalide est refusé avec le champ en cause', async () => {
    const def = (await creer(saisie)).json() as Definition;
    const r = await lancer(def.id, { outils: [{ nom: 'Bash', mode: 'automatique' }], maxEtapesParTour: 500 });
    expect(r.statusCode).toBe(400);
    expect(Object.keys((r.json() as ErreurApi).champs ?? {}).sort()).toEqual(['maxEtapesParTour', 'outils']);
    expect(banc.service.lister()).toHaveLength(0);
  });

  it('US6-AC5 : une définition supprimée n’est plus proposée ; ses agents restent consultables', async () => {
    const def = (await creer(saisie)).json() as Definition;
    const agent = (await lancer(def.id)).json() as Agent;
    expect((await banc.app.inject({ method: 'DELETE', url: `/api/definitions/${def.id}` })).statusCode).toBe(204);
    expect(await lister()).toEqual([]);
    expect((await lancer(def.id)).statusCode).toBe(404);
    const d = await banc.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` });
    expect(d.statusCode).toBe(200);
    expect((d.json() as DetailAgent).agent.nomDefinition).toBe('Résumeur');
    expect((await banc.app.inject({ method: 'DELETE', url: `/api/definitions/${def.id}` })).statusCode).toBe(404);
  });

  it('US6-AC6 : deux définitions ne peuvent pas porter le même nom (casse ignorée)', async () => {
    await creer(saisie);
    const r = await creer({ ...saisie, nom: 'RÉSUMEUR' });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ code: 'nom_deja_utilise', champs: { nom: expect.any(String) } });
    const autre = (await creer({ ...saisie, nom: 'Traducteur' })).json() as Definition;
    expect((await modifier(autre.id, { ...saisie, nom: 'résumeur' })).statusCode).toBe(409);
    // Garder son propre nom est permis.
    expect((await modifier(autre.id, { ...saisie, nom: 'Traducteur' })).statusCode).toBe(200);
  });

  it('les modifications de définitions sont diffusées', async () => {
    const recus: string[] = [];
    banc.diffuseur.ajouter({ envoyer: (e) => recus.push(e.type) });
    await creer(saisie);
    expect(recus).toContain('definitions_modifiees');
  });
});
