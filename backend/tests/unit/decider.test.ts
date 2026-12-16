// Politique d'outils (research R3). Les critères US3 seront complétés avec la story 3 ;
// ce fichier couvre déjà la fonction pure et l'adaptateur du hook (correction C1).

import { mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decider, type Politique } from '../../src/agents/decider.js';
import { hooksPolitique, reponseHook } from '../../src/moteur/hooks.js';
import type { PolitiqueOutils } from '../../src/moteur/moteur-agent.js';

const dossier = mkdtempSync(join(tmpdir(), 'pilote-decider-'));
mkdirSync(join(dossier, 'src'));
const politique: Politique = {
  dossierTravail: dossier,
  outils: [
    { nom: 'Read', mode: 'automatique' },
    { nom: 'Glob', mode: 'automatique' },
    { nom: 'Write', mode: 'validation' },
    { nom: 'Bash', mode: 'automatique' },
  ],
  outilsAutorisesPourLaSuite: [],
};

describe('decider', () => {
  it('US3-AC4 : outil absent de la définition → refus sans demande', () => {
    expect(decider({ outil: 'WebFetch', parametres: {} }, politique)).toEqual({
      type: 'refuser',
      raison: 'outil_non_disponible',
    });
  });

  it('US3-AC6 : outil automatique dans le dossier → autorisé', () => {
    expect(decider({ outil: 'Read', parametres: { file_path: join(dossier, 'a.txt') } }, politique).type).toBe(
      'autoriser',
    );
    expect(decider({ outil: 'Read', parametres: { file_path: 'src/b.txt' } }, politique).type).toBe('autoriser');
    expect(decider({ outil: 'Glob', parametres: { pattern: '**/*' } }, politique).type).toBe('autoriser');
  });

  it('US3-AC8 : chemin hors du dossier → refus, même pour un outil autorisé pour la suite', () => {
    const p = { ...politique, outilsAutorisesPourLaSuite: ['Write'] };
    for (const parametres of [
      { file_path: 'C:\\Windows\\win.ini' },
      { file_path: '../dehors.txt' },
      { file_path: join(dossier, 'src', '..', '..', 'x.txt') },
    ]) {
      expect(decider({ outil: 'Write', parametres }, p)).toMatchObject({ type: 'refuser', raison: 'hors_dossier' });
    }
    expect(decider({ outil: 'Glob', parametres: { pattern: '../**/*.ts' } }, politique).type).toBe('refuser');
    expect(decider({ outil: 'Glob', parametres: { path: tmpdir() } }, politique).type).toBe('refuser');
  });

  it('US3-AC8 : un lien symbolique qui sort du dossier est refusé', () => {
    const lien = join(dossier, 'lien');
    try {
      symlinkSync(tmpdir(), lien, 'junction');
    } catch {
      return; // Création de lien impossible sur ce poste : cas non vérifiable ici.
    }
    expect(decider({ outil: 'Read', parametres: { file_path: join(lien, 'x.txt') } }, politique).type).toBe(
      'refuser',
    );
  });

  it('outil soumis à validation → demander ; Bash jamais automatique (FR-019b)', () => {
    expect(decider({ outil: 'Write', parametres: { file_path: 'a.txt' } }, politique).type).toBe('demander');
    expect(decider({ outil: 'Bash', parametres: { command: 'dir' } }, politique).type).toBe('demander');
  });

  it('US3-AC7 : outil autorisé pour la suite → autorisé sans demande', () => {
    const p = { ...politique, outilsAutorisesPourLaSuite: ['Write'] };
    expect(decider({ outil: 'Write', parametres: { file_path: 'a.txt' } }, p).type).toBe('autoriser');
  });
});

describe('Adaptateur du hook PreToolUse (constitution III, correction C1)', () => {
  const appel = { toolUseId: 'u1', outil: 'Write', parametres: {} };
  const avec = (d: ReturnType<PolitiqueOutils['decider']> | Error): PolitiqueOutils => ({
    decider: () => {
      if (d instanceof Error) throw d;
      return d;
    },
    demander: async () => ({ autorise: true }),
  });
  const decision = (p: PolitiqueOutils) =>
    (reponseHook(p, appel) as { hookSpecificOutput: { permissionDecision: string } }).hookSpecificOutput
      .permissionDecision;

  it('traduit autoriser / refuser / demander en allow / deny / ask, sans attendre', () => {
    expect(decision(avec({ type: 'autoriser' }))).toBe('allow');
    expect(decision(avec({ type: 'refuser', message: 'non' }))).toBe('deny');
    expect(decision(avec({ type: 'demander' }))).toBe('ask');
  });

  it('une exception de la politique devient un refus', () => {
    expect(decision(avec(new Error('panne')))).toBe('deny');
  });

  it("le hook est déclaré avec onFailure: 'block' (une panne du hook bloque l'outil)", () => {
    const [matcher] = hooksPolitique(avec({ type: 'autoriser' }));
    expect(matcher?.onFailure).toBe('block');
    expect(matcher?.timeout).toBeUndefined();
  });
});
