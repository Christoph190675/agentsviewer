// Traduction des messages du Claude Agent SDK en événements normalisés (research R2, R8).
// Testée à partir de messages enregistrés (tests/fixtures/sdk), sans processus ni modèle.

import type { EvenementMoteur } from './moteur-agent.js';

/** Sous-ensemble des messages SDK utilisés ici (le reste est ignoré). */
type MessageSdk = { type: string; subtype?: string; [cle: string]: unknown };

interface BlocContenu {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}

function texteResultat(contenu: unknown): string {
  if (typeof contenu === 'string') return contenu;
  if (Array.isArray(contenu)) {
    return contenu
      .map((b: BlocContenu) => (b.type === 'text' ? (b.text ?? '') : `[${b.type}]`))
      .join('\n');
  }
  return contenu === undefined || contenu === null ? '' : JSON.stringify(contenu);
}

export class TraducteurSdk {
  private readonly etapesVues = new Set<string>();
  /** Positionné quand le pilote interrompt le tour (limite d'étapes) : le résultat suivant clôt le tour. */
  interruptionDemandee = false;

  constructor(private readonly avecCout: boolean) {}

  traduire(message: MessageSdk): EvenementMoteur[] {
    switch (message.type) {
      case 'assistant':
        return this.assistant(message);
      case 'user':
        return this.utilisateur(message);
      case 'result':
        return this.resultat(message);
      default:
        return [];
    }
  }

  private assistant(message: MessageSdk): EvenementMoteur[] {
    const corps = message.message as { id?: string; content?: BlocContenu[] } | undefined;
    const evenements: EvenementMoteur[] = [];
    // Un même message du modèle peut arriver en plusieurs morceaux (un par bloc) : une étape par id.
    const id = corps?.id ?? String(message.uuid ?? '');
    if (!this.etapesVues.has(id)) {
      this.etapesVues.add(id);
      evenements.push({ type: 'etape' });
    }
    if (typeof message.error === 'string' && message.error !== '') {
      const texte = (corps?.content ?? []).map((b) => b.text ?? '').join(' ').trim();
      evenements.push({ type: 'erreur', message: texte || `Erreur du modèle : ${message.error}` });
      return evenements;
    }
    for (const bloc of corps?.content ?? []) {
      if (bloc.type === 'text' && bloc.text && bloc.text.trim() !== '') {
        evenements.push({ type: 'message_agent', texte: bloc.text.trim() });
      } else if (bloc.type === 'tool_use') {
        evenements.push({
          type: 'appel_outil',
          toolUseId: String(bloc.id),
          outil: String(bloc.name),
          parametres: (bloc.input ?? {}) as Record<string, unknown>,
        });
      }
    }
    return evenements;
  }

  private utilisateur(message: MessageSdk): EvenementMoteur[] {
    const corps = message.message as { content?: unknown } | undefined;
    if (!Array.isArray(corps?.content)) return [];
    return (corps.content as BlocContenu[])
      .filter((b) => b.type === 'tool_result')
      .map((b) => ({
        type: 'resultat_outil' as const,
        toolUseId: String(b.tool_use_id),
        texte: texteResultat(b.content),
        estErreur: b.is_error === true,
      }));
  }

  private resultat(message: MessageSdk): EvenementMoteur[] {
    const cout = this.avecCout && typeof message.total_cost_usd === 'number' ? message.total_cost_usd : null;
    if (message.subtype === 'success' || this.interruptionDemandee) {
      this.interruptionDemandee = false;
      return [{ type: 'fin_tour', coutSessionUsd: cout }];
    }
    const erreurs = Array.isArray(message.errors) ? (message.errors as unknown[]).map(String) : [];
    const detail = erreurs.length ? erreurs.join(' ; ') : String(message.subtype);
    return [{ type: 'erreur', message: `L'agent s'est arrêté sur une erreur : ${detail}` }];
  }
}
