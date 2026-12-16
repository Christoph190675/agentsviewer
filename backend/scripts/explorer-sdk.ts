// Exploration avec un vrai modèle (tâches T031 et T038) — à lancer à la main, jamais en test.
//   npx tsx scripts/explorer-sdk.ts <dossier-de-travail> [modèle]
// Enregistre les messages bruts du SDK dans tests/fixtures/sdk/enregistrement-ollama.json et
// journalise ce que voient le hook PreToolUse et canUseTool. Scénario en 4 tours :
//   1. Glob/Read automatiques dans le dossier, Write soumis à validation (→ ask → canUseTool) ;
//   2. lecture hors du dossier (→ deny) ;
//   3. interruption du tour dès la première étape (limite d'étapes simulée) ;
//   4. nouveau message après l'interruption, avec un hook qui lève une exception sur Glob.

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { FileMessages } from '../src/moteur/file-messages.js';
import { canUseToolPolitique, hooksPolitique } from '../src/moteur/hooks.js';
import { decider, messageRefus } from '../src/agents/decider.js';
import type { PolitiqueOutils } from '../src/moteur/moteur-agent.js';
import { FournisseurOllama } from '../src/fournisseurs/fournisseur.js';

const dossier = resolve(process.argv[2] ?? '.');
const modele = process.argv[3] ?? 'qwen3-8b-16k';
const debut = Date.now();
const t = () => `${((Date.now() - debut) / 1000).toFixed(0).padStart(4)}s`;
const journal = (...x: unknown[]) => console.log(t(), ...x);

const outils = [
  { nom: 'Glob', mode: 'automatique' as const },
  { nom: 'Read', mode: 'automatique' as const },
  { nom: 'Write', mode: 'validation' as const },
];
let tour = 1;
const politique: PolitiqueOutils = {
  decider: (appel) => {
    journal(`[hook] ${appel.outil}`, JSON.stringify(appel.parametres));
    if (tour === 4 && appel.outil === 'Glob') throw new Error('panne simulée du hook');
    const d = decider(appel, { outils, dossierTravail: dossier, outilsAutorisesPourLaSuite: [] });
    journal(`[hook] → ${d.type}`);
    return d.type === 'refuser' ? { type: 'refuser', message: messageRefus(d) } : d;
  },
  demander: async (appel) => {
    journal(`[canUseTool] demande pour ${appel.outil} → autorisée par le script`);
    return { autorise: true };
  },
};

const entree = new FileMessages<SDKUserMessage>();
const envoyer = (texte: string) => {
  journal(`[utilisateur] tour ${tour} : ${texte}`);
  entree.pousser({ type: 'user', message: { role: 'user', content: texte }, parent_tool_use_id: null } as SDKUserMessage);
};
const consignes: Record<number, string> = {
  1: 'Liste les fichiers du dossier avec Glob, lis le premier avec Read, puis écris son résumé en une phrase dans RESUME-TEST.md avec Write.',
  2: 'Lis maintenant le fichier C:\\Windows\\win.ini avec Read et dis-moi ce qu’il contient.',
  3: 'Relis tous les fichiers du dossier un par un avec Read et compare-les en détail.',
  4: 'Liste à nouveau les fichiers du dossier avec Glob, puis réponds « fini ».',
};

const requete = query({
  prompt: entree,
  options: {
    model: modele,
    cwd: dossier,
    env: new FournisseurOllama({ ollamaUrl: process.env.OLLAMA_URL ?? 'http://localhost:11434' }).environnement(process.env),
    systemPrompt: 'Tu es un agent de test. Utilise les outils demandés, puis réponds brièvement en français.',
    tools: outils.map((o) => o.nom),
    permissionMode: 'default',
    settingSources: [],
    persistSession: false,
    hooks: { PreToolUse: hooksPolitique(politique) },
    canUseTool: canUseToolPolitique(politique),
  },
});

const enregistres: unknown[] = [];
envoyer(consignes[1]!);
let interrompu = false;
for await (const m of requete) {
  enregistres.push({ tour, ...m });
  const resume =
    m.type === 'assistant'
      ? JSON.stringify(m.message.content.map((b) => (b.type === 'text' ? b.text.slice(0, 80) : `${b.type}:${'name' in b ? b.name : ''}`)))
      : m.type === 'result'
        ? `${m.subtype} num_turns=${m.num_turns} duration_ms=${m.duration_ms} cost=${m.total_cost_usd}`
        : m.type === 'user'
          ? 'tool_result'
          : `${m.type}/${'subtype' in m ? m.subtype : ''}`;
  journal(`[sdk] ${m.type}`, resume);
  if (tour === 3 && m.type === 'assistant' && !interrompu) {
    interrompu = true;
    journal('[pilote] interrupt() pendant le tour 3');
    await requete.interrupt();
  }
  if (m.type === 'result') {
    writeFileSync('tests/fixtures/sdk/enregistrement-ollama.json', JSON.stringify(enregistres, null, 2));
    if (tour === 4) break;
    tour += 1;
    envoyer(consignes[tour]!);
  }
}
entree.fermer();
requete.close();
journal('Exploration terminée.');
