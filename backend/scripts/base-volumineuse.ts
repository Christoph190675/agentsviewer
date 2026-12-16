// Crée une base de démonstration avec un agent de 5 000 éléments (tâche T072) — à lancer à la main.
//   npx tsx scripts/base-volumineuse.ts <chemin-de-la-base> [nombre-d-elements]
// Puis : PILOTE_BASE=<chemin> npm run dev, et ouvrir la vue de l'agent « Volumineux ».

import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import type { Agent, ContenuElement } from '@pilote/shared';
import { ouvrirBase } from '../src/stockage/base.js';
import { creerDepots } from '../src/stockage/depots.js';

const chemin = process.argv[2];
const total = Number(process.argv[3] ?? 5000);
if (!chemin) throw new Error('Chemin de la base attendu.');

const depots = creerDepots(ouvrirBase(chemin));
const debut = Date.parse('2026-12-16T08:00:00.000Z');
const agent: Agent = {
  id: randomUUID(),
  definitionId: null,
  nomDefinition: 'Volumineux',
  parametres: {
    promptSysteme: 'Agent de démonstration.',
    outils: [{ nom: 'Read', mode: 'automatique' }],
    dossierTravail: tmpdir(),
    modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
    maxEtapesParTour: 20,
  },
  tache: `Conversation de ${total} éléments pour mesurer la fluidité de la vue.`,
  statut: 'termine',
  rangFile: null,
  outilsAutorisesPourLaSuite: [],
  lanceLe: new Date(debut).toISOString(),
  finiLe: new Date(debut + total * 1000).toISOString(),
  debutTourLe: null,
  derniereActiviteLe: new Date(debut + total * 1000).toISOString(),
  nbTours: Math.ceil(total / 50),
  nbEtapes: total / 2,
  coutUsd: null,
  messageErreur: null,
};
depots.agents.enregistrer(agent);

const longResultat = (n: number) => Array.from({ length: n }, (_, i) => `ligne ${i + 1} : ${'x'.repeat(60)}`).join('\n');
for (let i = 0; i < total; i++) {
  let contenu: ContenuElement;
  if (i === 0) contenu = { type: 'message_utilisateur', texte: agent.tache };
  else if (i % 50 === 49) contenu = { type: 'fin_tour', nbEtapes: 20, dureeMs: 95_000, limiteAtteinte: false };
  else if (i % 50 === 0) contenu = { type: 'message_utilisateur', texte: `Consigne n° ${i / 50}` };
  else if (i % 4 === 1) contenu = { type: 'appel_outil', toolUseId: `u${i}`, outil: 'Read', parametres: { file_path: `fichier-${i}.txt` } };
  else if (i % 4 === 2)
    contenu = {
      type: 'resultat_outil',
      toolUseId: `u${i - 1}`,
      texte: longResultat(i % 200 === 2 ? 3000 : 8),
      estErreur: false,
      tronque: false,
    };
  else contenu = { type: 'message_agent', texte: `Message ${i} de l'agent : ${'bla '.repeat(30)}` };
  depots.elements.ajouter(agent.id, contenu, new Date(debut + i * 1000).toISOString());
}
console.log(`Agent ${agent.id} créé avec ${total} éléments dans ${chemin}.`);
