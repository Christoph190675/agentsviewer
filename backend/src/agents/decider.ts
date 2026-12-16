// Politique d'outils : une seule fonction pure (research R3, FR-019, FR-019a, FR-019b).
// Règles, dans l'ordre :
//   1. outil absent de la définition → refuser ;
//   2. outil de fichiers visant un chemin hors du dossier de travail → refuser ;
//   3. outil automatique (sauf Bash) ou autorisé pour la suite → autoriser ;
//   4. sinon → demander à l'utilisateur.

import { realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { OUTILS_JAMAIS_AUTOMATIQUES, type OutilDefinition } from '@pilote/shared';

export interface Politique {
  outils: OutilDefinition[];
  dossierTravail: string;
  outilsAutorisesPourLaSuite: readonly string[];
}

export interface AppelADecider {
  outil: string;
  parametres: Record<string, unknown>;
}

export type Decision =
  | { type: 'autoriser' }
  | { type: 'demander' }
  | { type: 'refuser'; raison: 'outil_non_disponible' }
  | { type: 'refuser'; raison: 'hors_dossier'; chemin: string };

/** Outils de fichiers et champs de chemin examinés (FR-019a). */
const CHAMPS_CHEMIN: Record<string, readonly string[]> = {
  Read: ['file_path'],
  Write: ['file_path'],
  Edit: ['file_path'],
  MultiEdit: ['file_path'],
  NotebookEdit: ['notebook_path'],
  Glob: ['path', 'pattern'],
  Grep: ['path', 'glob'],
};

/** Partie fixe d'un motif (avant le premier caractère joker). */
function partieFixe(motif: string): string {
  const i = motif.search(/[*?[{]/);
  const fixe = i === -1 ? motif : motif.slice(0, i);
  // Ne garder que des segments complets : « src/fo* » → « src/ ».
  return i === -1 ? fixe : fixe.slice(0, Math.max(fixe.lastIndexOf('/'), fixe.lastIndexOf('\\')) + 1);
}

/** Chemin réel : realpath du plus long ancêtre existant, puis le reste tel quel (couvre .. et les liens). */
export function cheminReel(chemin: string): string {
  let courant = chemin;
  const reste: string[] = [];
  for (;;) {
    try {
      const reel = realpathSync.native(courant);
      return reste.length ? resolve(reel, ...reste.reverse()) : reel;
    } catch {
      const parent = dirname(courant);
      if (parent === courant) return chemin;
      reste.push(courant.slice(parent.length).replace(/^[\\/]+/, ''));
      courant = parent;
    }
  }
}

function estDans(dossier: string, chemin: string): boolean {
  const rel = relative(dossier, chemin);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel) && !rel.startsWith(sep));
}

/** Renvoie le premier chemin visé hors du dossier de travail, ou null. */
export function cheminHorsDossier(appel: AppelADecider, dossierTravail: string): string | null {
  const champs = CHAMPS_CHEMIN[appel.outil];
  if (!champs) return null;
  const racine = cheminReel(resolve(dossierTravail));
  for (const champ of champs) {
    const valeur = appel.parametres[champ];
    if (typeof valeur !== 'string' || valeur.trim() === '') continue;
    const brut = champ === 'pattern' || champ === 'glob' ? partieFixe(valeur) : valeur;
    if (brut === '') continue;
    const cible = cheminReel(resolve(racine, brut));
    if (!estDans(racine, cible)) return valeur;
  }
  return null;
}

export function decider(appel: AppelADecider, politique: Politique): Decision {
  const outil = politique.outils.find((o) => o.nom === appel.outil);
  if (!outil) return { type: 'refuser', raison: 'outil_non_disponible' };

  const hors = cheminHorsDossier(appel, politique.dossierTravail);
  if (hors !== null) return { type: 'refuser', raison: 'hors_dossier', chemin: hors };

  const automatique = outil.mode === 'automatique' && !OUTILS_JAMAIS_AUTOMATIQUES.includes(outil.nom);
  if (automatique || politique.outilsAutorisesPourLaSuite.includes(outil.nom)) return { type: 'autoriser' };

  return { type: 'demander' };
}

export function messageRefus(d: Extract<Decision, { type: 'refuser' }>): string {
  return d.raison === 'outil_non_disponible'
    ? "Cet outil n'est pas disponible pour cet agent."
    : `Accès refusé : ${d.chemin} est hors du dossier de travail de l'agent.`;
}
