// Statuts d'un agent et transitions autorisées (spec FR-013, FR-014 ; data-model « StatutAgent »).

export const STATUTS_AGENT = [
  'en_file',
  'en_cours',
  'attente_permission',
  'attente_reponse',
  'termine',
  'arrete',
  'erreur',
  'interrompu',
] as const;

export type StatutAgent = (typeof STATUTS_AGENT)[number];

export const STATUTS_ACTIFS: readonly StatutAgent[] = [
  'en_file',
  'en_cours',
  'attente_permission',
  'attente_reponse',
];

export const STATUTS_DEFINITIFS: readonly StatutAgent[] = ['termine', 'arrete', 'erreur', 'interrompu'];

/** Statuts où l'agent attend une action de l'utilisateur (US2-AC3). */
export const STATUTS_ATTENTE_UTILISATEUR: readonly StatutAgent[] = ['attente_permission', 'attente_reponse'];

export const LIBELLES_STATUT: Record<StatutAgent, string> = {
  en_file: "en file d'attente",
  en_cours: 'en cours',
  attente_permission: "en attente d'une permission",
  attente_reponse: "en attente d'une réponse",
  termine: 'terminé',
  arrete: 'arrêté',
  erreur: 'erreur',
  interrompu: 'interrompu',
};

const DEFINITIFS_DEPUIS_ACTIF: StatutAgent[] = ['arrete', 'erreur', 'interrompu'];

/** Table des transitions autorisées. Un statut définitif n'a aucune sortie. */
export const TRANSITIONS: Record<StatutAgent, readonly StatutAgent[]> = {
  en_file: ['en_cours', ...DEFINITIFS_DEPUIS_ACTIF],
  en_cours: ['attente_permission', 'attente_reponse', ...DEFINITIFS_DEPUIS_ACTIF],
  attente_permission: ['en_cours', ...DEFINITIFS_DEPUIS_ACTIF],
  attente_reponse: ['en_cours', 'en_file', 'termine', ...DEFINITIFS_DEPUIS_ACTIF],
  termine: [],
  arrete: [],
  erreur: [],
  interrompu: [],
};

export function estActif(statut: StatutAgent): boolean {
  return STATUTS_ACTIFS.includes(statut);
}

export function estDefinitif(statut: StatutAgent): boolean {
  return STATUTS_DEFINITIFS.includes(statut);
}

export function attendUtilisateur(statut: StatutAgent): boolean {
  return STATUTS_ATTENTE_UTILISATEUR.includes(statut);
}

export function transitionAutorisee(de: StatutAgent, vers: StatutAgent): boolean {
  return TRANSITIONS[de].includes(vers);
}
