-- Schéma initial (data-model.md). Les colonnes JSON sont stockées en texte.

CREATE TABLE definitions (
  id TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  nom_cle TEXT NOT NULL UNIQUE,          -- nom en minuscules : unicité sans tenir compte de la casse
  prompt_systeme TEXT NOT NULL,
  outils TEXT NOT NULL,                  -- OutilDefinition[]
  dossier_travail TEXT NOT NULL,
  modele TEXT NOT NULL,                  -- ChoixModele
  max_etapes_par_tour INTEGER,
  cree_le TEXT NOT NULL,
  modifie_le TEXT NOT NULL
);

CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  definition_id TEXT,                    -- référence indicative, sans clé étrangère
  nom_definition TEXT NOT NULL,
  parametres TEXT NOT NULL,              -- ParametresLancement figés
  tache TEXT NOT NULL,
  statut TEXT NOT NULL,
  outils_autorises_pour_la_suite TEXT NOT NULL DEFAULT '[]',
  lance_le TEXT NOT NULL,
  fini_le TEXT,
  debut_tour_le TEXT,
  derniere_activite_le TEXT,
  nb_tours INTEGER NOT NULL DEFAULT 0,
  nb_etapes INTEGER NOT NULL DEFAULT 0,
  cout_usd REAL,
  message_erreur TEXT
);

CREATE INDEX agents_lance_le ON agents (lance_le DESC);

CREATE TABLE elements (
  agent_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  horodatage TEXT NOT NULL,
  type TEXT NOT NULL,
  contenu TEXT NOT NULL,
  PRIMARY KEY (agent_id, seq)
);

CREATE TABLE demandes (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  tool_use_id TEXT NOT NULL,
  outil TEXT NOT NULL,
  parametres TEXT NOT NULL,
  etat TEXT NOT NULL,
  motif TEXT,
  creee_le TEXT NOT NULL,
  decidee_le TEXT
);

CREATE INDEX demandes_agent ON demandes (agent_id);
