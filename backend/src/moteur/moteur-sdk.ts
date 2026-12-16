// Implémentation du port MoteurAgent avec le Claude Agent SDK (research R2).
// Un agent = un seul query() de longue durée, en entrée en flux. Pas de maxTurns : la limite
// d'étapes par tour est appliquée par le service, qui appelle interrompreTour().

import { query, type Query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { MoteurAgent, OptionsDemarrage, SessionMoteur } from './moteur-agent.js';
import { FileMessages } from './file-messages.js';
import { TraducteurSdk } from './traduction-sdk.js';
import { canUseToolPolitique, hooksPolitique } from './hooks.js';
import { messageOllamaInjoignable } from '../fournisseurs/ollama.js';
import { masquerSecrets } from '../fournisseurs/secrets.js';

function messageUtilisateur(texte: string): SDKUserMessage {
  return { type: 'user', message: { role: 'user', content: texte }, parent_tool_use_id: null } as SDKUserMessage;
}

/** Message d'erreur lisible, sans secret (FR-018). */
export function messageErreurLisible(e: unknown, baseUrl: string | undefined): string {
  const texte = e instanceof Error ? e.message : String(e);
  if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|fetch failed/i.test(texte) && baseUrl) {
    return messageOllamaInjoignable(baseUrl);
  }
  return `L'agent s'est arrêté sur une erreur : ${masquerSecrets(texte)}`;
}

export class MoteurSdk implements MoteurAgent {
  demarrer(options: OptionsDemarrage): SessionMoteur {
    const { parametres, tache, env, politique, surEvenement, verifierFournisseur } = options;
    const entree = new FileMessages<SDKUserMessage>();
    const abandon = new AbortController();
    const traducteur = new TraducteurSdk(parametres.modele.fournisseur === 'claude');
    entree.pousser(messageUtilisateur(tache));

    let requete: Query | null = null;
    let arrete = false;
    void (async () => {
      try {
        // Fournisseur indisponible (Ollama arrêté, Claude sans clé) : erreur sans appeler le modèle.
        const indisponible = verifierFournisseur ? await verifierFournisseur() : null;
        if (arrete) return;
        if (indisponible) {
          surEvenement({ type: 'erreur', message: indisponible });
          return;
        }
        requete = query({
          prompt: entree,
          options: {
            model: parametres.modele.nom,
            cwd: parametres.dossierTravail,
            env,
            systemPrompt: parametres.promptSysteme,
            tools: parametres.outils.map((o) => o.nom),
            permissionMode: 'default',
            settingSources: [],
            persistSession: false,
            abortController: abandon,
            hooks: { PreToolUse: hooksPolitique(politique) },
            canUseTool: canUseToolPolitique(politique),
          },
        });
        for await (const message of requete) {
          for (const e of traducteur.traduire(message as never)) surEvenement(e);
        }
      } catch (e) {
        if (arrete) return;
        // Le fournisseur est revérifié : « injoignable » seulement s'il l'est vraiment.
        let message: string;
        if (verifierFournisseur) {
          const indisponible = await verifierFournisseur().catch(() => null);
          message = indisponible ?? messageErreurLisible(e, undefined);
        } else {
          message = messageErreurLisible(e, env.ANTHROPIC_BASE_URL);
        }
        if (!arrete) surEvenement({ type: 'erreur', message });
      } finally {
        surEvenement({ type: 'fin' });
      }
    })();

    return {
      pousserMessage: (texte) => entree.pousser(messageUtilisateur(texte)),
      interrompreTour: async () => {
        traducteur.interruptionDemandee = true;
        await requete?.interrupt();
      },
      terminer: () => entree.fermer(),
      arreter: async () => {
        arrete = true;
        entree.fermer();
        try {
          await requete?.interrupt();
        } catch {
          // Le processus peut déjà être terminé.
        }
        requete?.close();
        abandon.abort();
      },
    };
  }
}
