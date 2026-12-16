// US3 — Valider ou refuser les demandes de permission (T040).

import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Agent, DemandePermission, DetailAgent, Definition } from '@pilote/shared';
import { creerBanc, type Banc } from '../support/banc.js';

describe('US3 — Permissions', () => {
  let banc: Banc;
  beforeEach(async () => {
    banc = await creerBanc({ maxAgentsLocaux: 2 });
  });
  afterEach(async () => {
    await banc.fermer();
  });

  const lancer = async (def?: Definition) => {
    const d = def ?? (await banc.creerDefinition());
    const r = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: d.id, tache: 't' } });
    return r.json() as Agent;
  };
  const detail = async (id: string) =>
    (await banc.app.inject({ method: 'GET', url: `/api/agents/${id}` })).json() as DetailAgent;
  const decider = (agentId: string, demandeId: string, decision: string, motif?: string) =>
    banc.app.inject({
      method: 'POST',
      url: `/api/agents/${agentId}/permissions/${demandeId}`,
      payload: { decision, ...(motif !== undefined ? { motif } : {}) },
    });
  /** L'agent simulé appelle Write ; renvoie la promesse de l'appel et la demande créée. */
  const demanderWrite = async (agentId: string, session = banc.moteur.derniere) => {
    const parametres = { file_path: join(banc.dossier, 'sortie.md'), content: 'Résumé\nsur deux lignes' };
    const appel = session.appelerOutil('Write', parametres, 'écrit');
    const demande = (await detail(agentId)).demandeEnAttente as DemandePermission;
    return { appel, demande, parametres };
  };

  it('US3-AC1 : l’agent passe « en attente d’une permission » avec l’outil et ses paramètres complets', async () => {
    const agent = await lancer();
    const { demande, parametres } = await demanderWrite(agent.id);
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('attente_permission');
    expect(demande).toMatchObject({ outil: 'Write', parametres, etat: 'en_attente' });
    expect(d.elements.at(-1)).toMatchObject({ type: 'demande_permission', demandeId: demande.id, outil: 'Write', parametres });
  });

  it('US3-AC2 : autoriser exécute l’outil, la décision est visible et l’agent repasse « en cours »', async () => {
    const agent = await lancer();
    const { appel, demande } = await demanderWrite(agent.id);
    expect((await decider(agent.id, demande.id, 'autoriser_une_fois')).statusCode).toBe(202);
    expect(await appel).toEqual({ execute: true });
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('en_cours');
    expect(d.demandeEnAttente).toBeNull();
    expect(d.elements.slice(-2)).toMatchObject([
      { type: 'decision_permission', demandeId: demande.id, decision: 'autorisee_une_fois', origine: 'utilisateur' },
      { type: 'resultat_outil', texte: 'écrit', estErreur: false },
    ]);
  });

  it('US3-AC3 : refuser avec motif — l’outil ne s’exécute pas et l’agent reçoit le motif, puis continue', async () => {
    const agent = await lancer();
    const { appel, demande } = await demanderWrite(agent.id);
    await decider(agent.id, demande.id, 'refuser', 'Écris plutôt dans notes.md');
    const issue = await appel;
    expect(issue.execute).toBe(false);
    expect(issue.message).toContain('refusé');
    expect(issue.message).toContain('Écris plutôt dans notes.md');
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('en_cours');
    expect(d.elements.at(-2)).toMatchObject({ type: 'decision_permission', decision: 'refusee', motif: 'Écris plutôt dans notes.md' });
    banc.moteur.derniere.message('Je vais écrire ailleurs.');
    expect((await detail(agent.id)).elements.at(-1)).toMatchObject({ type: 'message_agent' });
  });

  it('US3-AC3 : refuser sans motif', async () => {
    const agent = await lancer();
    const { appel, demande } = await demanderWrite(agent.id);
    await decider(agent.id, demande.id, 'refuser');
    expect((await appel).message).toBe("L'utilisateur a refusé l'utilisation de l'outil Write.");
  });

  it('US3-AC4 : un outil absent de la définition est refusé sans demande', async () => {
    const agent = await lancer();
    const issue = await banc.moteur.derniere.appelerOutil('Bash', { command: 'dir' });
    expect(issue.execute).toBe(false);
    const d = await detail(agent.id);
    expect(d.demandeEnAttente).toBeNull();
    expect(d.agent.statut).toBe('en_cours');
    expect(d.elements.find((e) => e.type === 'refus_automatique')).toMatchObject({ outil: 'Bash', raison: 'outil_non_disponible' });
  });

  it('US3-AC5 : sans réponse pendant longtemps, la demande reste en attente sans expiration', async () => {
    const agent = await lancer();
    const { appel, demande } = await demanderWrite(agent.id);
    let regle = false;
    void appel.then(() => (regle = true));
    banc.horloge.avancer(6 * 3600_000);
    await new Promise((r) => setTimeout(r, 50));
    expect(regle).toBe(false);
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('attente_permission');
    expect(d.demandeEnAttente?.id).toBe(demande.id);
    expect((await decider(agent.id, demande.id, 'autoriser_une_fois')).statusCode).toBe(202);
    expect(await appel).toEqual({ execute: true });
  });

  it('US3-AC6 : un outil automatique dans le dossier s’exécute sans demande', async () => {
    const agent = await lancer();
    const issue = await banc.moteur.derniere.appelerOutil('Read', { file_path: join(banc.dossier, 'a.txt') });
    expect(issue).toEqual({ execute: true });
    expect((await detail(agent.id)).elements.some((e) => e.type === 'demande_permission')).toBe(false);
  });

  it('US3-AC7 : « toujours autoriser » vaut pour la suite de cet agent seulement', async () => {
    const def = await banc.creerDefinition();
    const agent = await lancer(def);
    const sessionAgent = banc.moteur.derniere;
    const autre = await lancer(def);
    const sessionAutre = banc.moteur.derniere;
    const { appel, demande } = await demanderWrite(agent.id, sessionAgent);
    await decider(agent.id, demande.id, 'autoriser_pour_la_suite');
    expect(await appel).toEqual({ execute: true });
    // Appel suivant du même outil : sans demande.
    expect(await sessionAgent.appelerOutil('Write', { file_path: join(banc.dossier, 'b.md'), content: 'x' })).toEqual({
      execute: true,
    });
    expect((await detail(agent.id)).elements.filter((e) => e.type === 'demande_permission')).toHaveLength(1);
    expect((await detail(agent.id)).agent.outilsAutorisesPourLaSuite).toEqual(['Write']);
    // Hors du dossier, la règle FR-019a reste appliquée.
    expect((await sessionAgent.appelerOutil('Write', { file_path: 'C:\\Windows\\x.ini', content: 'x' })).execute).toBe(false);
    // La définition et l'autre agent ne sont pas affectés.
    const defApres = (await banc.app.inject({ method: 'GET', url: `/api/definitions/${def.id}` })).json() as Definition;
    expect(defApres.outils).toEqual(def.outils);
    const { demande: demandeAutre } = await demanderWrite(autre.id, sessionAutre);
    expect(demandeAutre).toMatchObject({ outil: 'Write', etat: 'en_attente' });
  });

  it('US3-AC8 : un outil de fichiers hors du dossier est refusé automatiquement, avec la raison', async () => {
    const agent = await lancer();
    const issue = await banc.moteur.derniere.appelerOutil('Read', { file_path: 'C:\\Windows\\win.ini' });
    expect(issue.execute).toBe(false);
    expect(issue.message).toContain('hors du dossier de travail');
    const d = await detail(agent.id);
    expect(d.demandeEnAttente).toBeNull();
    expect(d.elements.find((e) => e.type === 'refus_automatique')).toMatchObject({ outil: 'Read', raison: 'hors_dossier' });
  });

  it('FR-021 : une seconde décision sur la même demande est ignorée', async () => {
    const agent = await lancer();
    const { appel, demande } = await demanderWrite(agent.id);
    expect((await decider(agent.id, demande.id, 'refuser')).statusCode).toBe(202);
    const seconde = await decider(agent.id, demande.id, 'autoriser_une_fois');
    expect(seconde.statusCode).toBe(200);
    expect(seconde.json()).toEqual({ ignoree: true });
    expect((await appel).execute).toBe(false);
    expect((await detail(agent.id)).elements.filter((e) => e.type === 'decision_permission')).toHaveLength(1);
  });

  it('demande inconnue → 404 ; décision invalide → 400', async () => {
    const agent = await lancer();
    expect((await decider(agent.id, 'inconnue', 'refuser')).statusCode).toBe(404);
    const { demande } = await demanderWrite(agent.id);
    expect((await decider(agent.id, demande.id, 'peut-etre')).statusCode).toBe(400);
  });

  it('FR-022a : une demande annulée par l’interruption du tour est refusée avec l’origine « interruption »', async () => {
    const agent = await lancer();
    const abandon = new AbortController();
    const appel = banc.moteur.derniere.appelerOutil('Write', { file_path: join(banc.dossier, 'x.md'), content: 'x' }, 'écrit', abandon.signal);
    const { demandeEnAttente } = await detail(agent.id);
    abandon.abort();
    expect(await appel).toEqual({ execute: false, message: 'La demande a été annulée : le tour a été interrompu.' });
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('en_cours');
    expect(d.elements.find((e) => e.type === 'decision_permission')).toMatchObject({
      demandeId: demandeEnAttente!.id,
      decision: 'refusee',
      origine: 'interruption',
    });
  });

  it('FR-022a : un appel déjà annulé est refusé sans demande ni attente', async () => {
    const agent = await lancer();
    const abandon = new AbortController();
    abandon.abort();
    const issue = await banc.moteur.derniere.appelerOutil('Write', { file_path: join(banc.dossier, 'x.md'), content: 'x' }, 'écrit', abandon.signal);
    expect(issue.execute).toBe(false);
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('en_cours');
    expect(d.demandeEnAttente).toBeNull();
    expect(d.elements.some((e) => e.type === 'demande_permission')).toBe(false);
  });
});
