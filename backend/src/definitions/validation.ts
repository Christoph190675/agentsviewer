// Validation des définitions et des ajustements de lancement (FR-002, FR-003, FR-019b, US6-AC2).
// Renvoie un message par champ en cause ; un objet vide signifie « valide ».

import { existsSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import {
  OUTILS_JAMAIS_AUTOMATIQUES,
  OUTILS_PROPOSES,
  type DefinitionSaisie,
  type OutilDefinition,
} from '@pilote/shared';

export type ChampsEnErreur = Partial<Record<keyof DefinitionSaisie, string>>;

export const NOM_LONGUEUR_MAX = 80;
export const MAX_ETAPES_BORNES = { min: 1, max: 200 } as const;

const estTexte = (v: unknown): v is string => typeof v === 'string';

function validerOutils(v: unknown): string | null {
  if (!Array.isArray(v) || v.length === 0) return 'Choisissez au moins un outil.';
  const vus = new Set<string>();
  for (const o of v as Partial<OutilDefinition>[]) {
    if (!o || !estTexte(o.nom) || !(OUTILS_PROPOSES as readonly string[]).includes(o.nom)) {
      return `Outil inconnu : « ${String(o?.nom)} ».`;
    }
    if (o.mode !== 'automatique' && o.mode !== 'validation') {
      return `Le mode de l'outil ${o.nom} doit être « automatique » ou « validation ».`;
    }
    if (o.mode === 'automatique' && OUTILS_JAMAIS_AUTOMATIQUES.includes(o.nom)) {
      return `L'outil ${o.nom} exécute des commandes : il est toujours soumis à validation.`;
    }
    if (vus.has(o.nom)) return `L'outil ${o.nom} est présent deux fois.`;
    vus.add(o.nom);
  }
  return null;
}

function validerDossier(v: unknown): string | null {
  if (!estTexte(v) || v.trim() === '') return 'Le dossier de travail est obligatoire.';
  if (!isAbsolute(v)) return 'Le dossier de travail doit être un chemin absolu.';
  if (!existsSync(v) || !statSync(v).isDirectory()) return `Le dossier « ${v} » n'existe pas.`;
  return null;
}

function validerModele(v: unknown): string | null {
  const m = v as { fournisseur?: unknown; nom?: unknown } | null | undefined;
  if (!m || typeof m !== 'object') return 'Le modèle est obligatoire.';
  if (m.fournisseur !== 'ollama' && m.fournisseur !== 'claude') return 'Choisissez un modèle local ou Claude.';
  if (!estTexte(m.nom) || m.nom.trim() === '') return 'Le modèle est obligatoire.';
  return null;
}

function validerMaxEtapes(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (!Number.isInteger(v) || (v as number) < MAX_ETAPES_BORNES.min || (v as number) > MAX_ETAPES_BORNES.max) {
    return `Le nombre maximal d'étapes par tour doit être un entier de ${MAX_ETAPES_BORNES.min} à ${MAX_ETAPES_BORNES.max}.`;
  }
  return null;
}

const VALIDATEURS: { [K in keyof DefinitionSaisie]: (v: unknown) => string | null } = {
  nom: (v) => {
    if (!estTexte(v) || v.trim() === '') return 'Le nom est obligatoire.';
    if (v.trim().length > NOM_LONGUEUR_MAX) return `Le nom ne doit pas dépasser ${NOM_LONGUEUR_MAX} caractères.`;
    return null;
  },
  promptSysteme: (v) => (!estTexte(v) || v.trim() === '' ? 'Le prompt système est obligatoire.' : null),
  outils: validerOutils,
  dossierTravail: validerDossier,
  modele: validerModele,
  maxEtapesParTour: validerMaxEtapes,
};

/** Valide une définition complète. */
export function validerDefinition(saisie: Partial<DefinitionSaisie>): ChampsEnErreur {
  const champs: ChampsEnErreur = {};
  for (const cle of Object.keys(VALIDATEURS) as (keyof DefinitionSaisie)[]) {
    const message = VALIDATEURS[cle](saisie?.[cle]);
    if (message) champs[cle] = message;
  }
  return champs;
}

/** Valide seulement les champs ajustés au lancement (FR-004). Le dossier est vérifié plus tard (422). */
export function validerAjustements(ajustements: Partial<DefinitionSaisie>): ChampsEnErreur {
  const champs: ChampsEnErreur = {};
  for (const cle of Object.keys(ajustements) as (keyof DefinitionSaisie)[]) {
    if (cle === 'nom' || !(cle in VALIDATEURS)) continue;
    const valeur = ajustements[cle];
    const message =
      cle === 'dossierTravail'
        ? estTexte(valeur) && isAbsolute(valeur)
          ? null
          : 'Le dossier de travail doit être un chemin absolu.'
        : VALIDATEURS[cle](valeur);
    if (message) champs[cle] = message;
  }
  return champs;
}
