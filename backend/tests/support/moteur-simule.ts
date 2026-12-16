// Agent simulé (research R8) : remplace le Claude Agent SDK dans les tests.
// Le test pilote chaque session pas à pas : messages, appels d'outils (qui passent par la
// politique, comme avec le vrai hook + canUseTool), fins de tour, erreurs.

import type {
  AppelOutil,
  EvenementMoteur,
  MoteurAgent,
  OptionsDemarrage,
  SessionMoteur,
} from '../../src/moteur/moteur-agent.js';

export class SessionSimulee implements SessionMoteur {
  readonly messagesPousses: string[] = [];
  interruptions = 0;
  terminee = false;
  arretee = false;
  private compteurOutils = 0;

  constructor(readonly options: OptionsDemarrage) {}

  // --- côté pilote (appelé par le service)
  pousserMessage(texte: string): void {
    this.messagesPousses.push(texte);
  }
  async interrompreTour(): Promise<void> {
    this.interruptions += 1;
  }
  terminer(): void {
    this.terminee = true;
    this.emettre({ type: 'fin' });
  }
  async arreter(): Promise<void> {
    this.arretee = true;
  }

  // --- côté scénario (appelé par le test)
  emettre(e: EvenementMoteur): void {
    this.options.surEvenement(e);
  }

  /** Une étape du modèle qui écrit un texte. */
  message(texte: string): void {
    this.emettre({ type: 'etape' });
    this.emettre({ type: 'message_agent', texte });
  }

  /**
   * Une étape du modèle qui appelle un outil. L'appel passe par la politique ; s'il est autorisé,
   * le résultat fourni est émis, sinon un résultat d'erreur avec le motif du refus.
   */
  async appelerOutil(
    outil: string,
    parametres: Record<string, unknown>,
    resultat = 'ok',
    signal: AbortSignal = new AbortController().signal,
  ): Promise<{ execute: boolean; message?: string }> {
    const appel: AppelOutil = { toolUseId: `outil-${++this.compteurOutils}`, outil, parametres };
    this.emettre({ type: 'etape' });
    this.emettre({ type: 'appel_outil', ...appel });
    const decision = this.options.politique.decider(appel);
    let issue: { execute: boolean; message?: string };
    if (decision.type === 'autoriser') issue = { execute: true };
    else if (decision.type === 'refuser') issue = { execute: false, message: decision.message };
    else {
      const r = await this.options.politique.demander(appel, signal);
      issue = r.autorise ? { execute: true } : { execute: false, message: r.message };
    }
    this.emettre({
      type: 'resultat_outil',
      toolUseId: appel.toolUseId,
      texte: issue.execute ? resultat : (issue.message ?? 'refusé'),
      estErreur: !issue.execute,
    });
    return issue;
  }

  finTour(coutSessionUsd: number | null = null): void {
    this.emettre({ type: 'fin_tour', coutSessionUsd });
  }

  erreur(message: string): void {
    this.emettre({ type: 'erreur', message });
    this.emettre({ type: 'fin' });
  }
}

export class MoteurSimule implements MoteurAgent {
  readonly sessions: SessionSimulee[] = [];

  demarrer(options: OptionsDemarrage): SessionMoteur {
    const s = new SessionSimulee(options);
    this.sessions.push(s);
    return s;
  }

  get derniere(): SessionSimulee {
    const s = this.sessions.at(-1);
    if (!s) throw new Error('Aucune session simulée démarrée.');
    return s;
  }
}
