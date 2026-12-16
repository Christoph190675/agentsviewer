// Ouverture de la base SQLite (module intégré node:sqlite) et application des scripts de schéma.

import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const DOSSIER_SCHEMA = join(dirname(fileURLToPath(import.meta.url)), 'schema');

export type Base = DatabaseSync;

export function ouvrirBase(chemin: string): Base {
  if (chemin !== ':memory:') mkdirSync(dirname(chemin), { recursive: true });
  const base = new DatabaseSync(chemin);
  if (chemin !== ':memory:') base.exec('PRAGMA journal_mode = WAL');
  appliquerSchema(base);
  return base;
}

function appliquerSchema(base: Base): void {
  base.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applique_le TEXT NOT NULL)');
  const ligne = base.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number | null };
  const actuelle = ligne.v ?? 0;
  const scripts = readdirSync(DOSSIER_SCHEMA)
    .filter((f) => /^\d{3}-.*\.sql$/.test(f))
    .sort();
  for (const script of scripts) {
    const version = Number(script.slice(0, 3));
    if (version <= actuelle) continue;
    base.exec('BEGIN');
    try {
      base.exec(readFileSync(join(DOSSIER_SCHEMA, script), 'utf8'));
      base
        .prepare('INSERT INTO schema_version (version, applique_le) VALUES (?, ?)')
        .run(version, new Date().toISOString());
      base.exec('COMMIT');
    } catch (e) {
      base.exec('ROLLBACK');
      throw e;
    }
  }
}
