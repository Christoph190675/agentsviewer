// Fabriques de données de test partagées par les specs.
import type { Agent, AgentResume, ElementConversation } from '@pilote/shared';

export const resume = (id: string, statut: AgentResume['statut'] = 'en_cours'): AgentResume => ({
  id,
  nomDefinition: 'Résumeur',
  debutTache: 't',
  statut,
  rangFile: null,
  modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
  lanceLe: '2026-12-16T10:00:00.000Z',
  finiLe: null,
  debutTourLe: null,
  attendUtilisateur: false,
});

export const agentComplet = (id: string): Agent => ({
  id,
  definitionId: 'd1',
  nomDefinition: 'Résumeur',
  parametres: {
    promptSysteme: 'p',
    outils: [],
    dossierTravail: 'C:\\x',
    modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
    maxEtapesParTour: 20,
  },
  tache: 't',
  statut: 'en_cours',
  rangFile: null,
  outilsAutorisesPourLaSuite: [],
  lanceLe: '2026-12-16T10:00:00.000Z',
  finiLe: null,
  debutTourLe: '2026-12-16T10:00:00.000Z',
  derniereActiviteLe: '2026-12-16T10:00:00.000Z',
  nbTours: 0,
  nbEtapes: 0,
  coutUsd: null,
  messageErreur: null,
});

export const element = (agentId: string, seq: number, texte = `m${seq}`): ElementConversation => ({
  agentId,
  seq,
  horodatage: '2026-12-16T10:00:00.000Z',
  type: 'message_agent',
  texte,
});
