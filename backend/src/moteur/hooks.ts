// Branchement de la politique d'outils dans le SDK (research R3, correction C1 de l'analyse).
// - Le hook PreToolUse tranche immédiatement (allow / deny / ask) et n'attend JAMAIS l'utilisateur.
//   Il est déclaré avec onFailure: 'block' : s'il échoue, l'outil est bloqué au lieu de s'exécuter.
// - canUseTool (appelé après un « ask ») est le seul endroit qui attend la décision, sans délai.

import type { CanUseTool, HookCallbackMatcher, HookJSONOutput } from '@anthropic-ai/claude-agent-sdk';
import type { AppelOutil, PolitiqueOutils } from './moteur-agent.js';

function versAppel(outil: string, entree: unknown, toolUseId: string): AppelOutil {
  return {
    toolUseId,
    outil,
    parametres: entree && typeof entree === 'object' ? (entree as Record<string, unknown>) : {},
  };
}

/** Réponse du hook à partir de la politique. Toute exception devient un refus. */
export function reponseHook(politique: PolitiqueOutils, appel: AppelOutil): HookJSONOutput {
  let decision;
  try {
    decision = politique.decider(appel);
  } catch {
    decision = { type: 'refuser' as const, message: "Décision impossible sur cet appel d'outil : il est refusé." };
  }
  const sortie = (permissionDecision: 'allow' | 'deny' | 'ask', raison?: string): HookJSONOutput => ({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision,
      ...(raison ? { permissionDecisionReason: raison } : {}),
    },
  });
  switch (decision.type) {
    case 'autoriser':
      return sortie('allow');
    case 'refuser':
      return sortie('deny', decision.message);
    case 'demander':
      return sortie('ask');
  }
}

export function hooksPolitique(politique: PolitiqueOutils): HookCallbackMatcher[] {
  return [
    {
      onFailure: 'block',
      hooks: [
        async (entree, toolUseId) => {
          if (entree.hook_event_name !== 'PreToolUse') return {};
          return reponseHook(politique, versAppel(entree.tool_name, entree.tool_input, entree.tool_use_id ?? toolUseId ?? ''));
        },
      ],
    },
  ];
}

export function canUseToolPolitique(politique: PolitiqueOutils): CanUseTool {
  return async (outil, entree, { signal, toolUseID }) => {
    const appel = versAppel(outil, entree, toolUseID);
    // Défense en profondeur : la même règle s'applique avant toute attente.
    let decision;
    try {
      decision = politique.decider(appel);
    } catch {
      return { behavior: 'deny', message: "Décision impossible sur cet appel d'outil : il est refusé." };
    }
    if (decision.type === 'autoriser') return { behavior: 'allow' };
    if (decision.type === 'refuser') return { behavior: 'deny', message: decision.message };
    const reponse = await politique.demander(appel, signal);
    return reponse.autorise ? { behavior: 'allow' } : { behavior: 'deny', message: reponse.message };
  };
}
