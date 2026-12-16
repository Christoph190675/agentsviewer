import { beforeEach, describe, expect, it } from 'vitest';
import type { Agent, Definition } from '@pilote/shared';
import { ouvrirBase } from '../../src/stockage/base.js';
import { creerDepots, ErreurNomDejaUtilise, type Depots } from '../../src/stockage/depots.js';

const definition = (id: string, nom: string): Definition => ({
  id,
  nom,
  promptSysteme: 'p',
  outils: [{ nom: 'Read', mode: 'automatique' }],
  dossierTravail: 'C:\\tmp',
  modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
  maxEtapesParTour: null,
  creeLe: '2026-12-16T10:00:00.000Z',
  modifieLe: '2026-12-16T10:00:00.000Z',
});

const agent = (id: string, lanceLe: string): Agent => ({
  id,
  definitionId: 'd1',
  nomDefinition: 'Résumeur',
  parametres: {
    promptSysteme: 'p',
    outils: [],
    dossierTravail: 'C:\\tmp',
    modele: { fournisseur: 'ollama', nom: 'q' },
    maxEtapesParTour: 20,
  },
  tache: 't',
  statut: 'en_cours',
  rangFile: null,
  outilsAutorisesPourLaSuite: [],
  lanceLe,
  finiLe: null,
  debutTourLe: lanceLe,
  derniereActiviteLe: lanceLe,
  nbTours: 0,
  nbEtapes: 0,
  coutUsd: null,
  messageErreur: null,
});

describe('Dépôts SQLite', () => {
  let depots: Depots;
  beforeEach(() => {
    depots = creerDepots(ouvrirBase(':memory:'));
  });

  it('définitions : nom unique sans tenir compte de la casse', () => {
    depots.definitions.enregistrer(definition('d1', 'Résumeur'));
    expect(() => depots.definitions.enregistrer(definition('d2', 'résumeur'))).toThrow(ErreurNomDejaUtilise);
    depots.definitions.enregistrer({ ...definition('d1', 'RÉSUMEUR'), promptSysteme: 'modifié' });
    expect(depots.definitions.trouver('d1')?.promptSysteme).toBe('modifié');
  });

  it('agents listés du plus récent au plus ancien', () => {
    depots.agents.enregistrer(agent('a1', '2026-12-16T10:00:00.000Z'));
    depots.agents.enregistrer(agent('a2', '2026-12-16T11:00:00.000Z'));
    expect(depots.agents.lister().map((a) => a.id)).toEqual(['a2', 'a1']);
  });

  it('éléments numérotés sans trou, par agent', () => {
    const e1 = depots.elements.ajouter('a1', { type: 'message_utilisateur', texte: 'x' }, 't');
    const e2 = depots.elements.ajouter('a1', { type: 'message_agent', texte: 'y' }, 't');
    const autre = depots.elements.ajouter('a2', { type: 'message_agent', texte: 'z' }, 't');
    expect([e1.seq, e2.seq, autre.seq]).toEqual([1, 2, 1]);
    expect(depots.elements.lister('a1').map((e) => e.type)).toEqual(['message_utilisateur', 'message_agent']);
  });

  it('une demande ne reçoit qu’une décision (FR-021)', () => {
    depots.demandes.creer({
      id: 'p1',
      agentId: 'a1',
      toolUseId: 'u1',
      outil: 'Write',
      parametres: {},
      etat: 'en_attente',
      motif: null,
      creeeLe: 't',
      decideeLe: null,
    });
    expect(depots.demandes.decider('p1', 'refusee', 'non', 't')).toBe(true);
    expect(depots.demandes.decider('p1', 'autorisee_une_fois', null, 't')).toBe(false);
    expect(depots.demandes.trouver('p1')?.etat).toBe('refusee');
  });

  it('supprimer un agent supprime ses éléments', () => {
    depots.agents.enregistrer(agent('a1', 't'));
    depots.elements.ajouter('a1', { type: 'message_agent', texte: 'y' }, 't');
    expect(depots.agents.supprimer('a1')).toBe(true);
    expect(depots.elements.lister('a1')).toEqual([]);
  });
});
