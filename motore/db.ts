import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Ogni voce porta il database alla versione successiva: si aggiunge in fondo, non si modifica.
const MIGRAZIONI = [`
CREATE TABLE serie (
  id INTEGER PRIMARY KEY, titolo TEXT NOT NULL, titoliAlt TEXT NOT NULL DEFAULT '[]', copertina TEXT, cartella TEXT UNIQUE,
  stato TEXT NOT NULL DEFAULT 'lettura' CHECK (stato IN ('lettura','daLeggere','pausa','completata','abbandonata')),
  voto INTEGER CHECK (voto BETWEEN 1 AND 10), note TEXT, etichette TEXT NOT NULL DEFAULT '[]', lingue TEXT NOT NULL DEFAULT '["en"]', fonte TEXT,
  scarica TEXT NOT NULL DEFAULT 'nuovi' CHECK (scarica IN ('tutto','nuovi','avvisa')), aggiuntaIl INTEGER
);
CREATE TABLE collegamento (
  id INTEGER PRIMARY KEY, serie INTEGER NOT NULL REFERENCES serie ON DELETE CASCADE, sito TEXT NOT NULL, ref TEXT NOT NULL,
  indirizzo TEXT, gruppo TEXT, ordine INTEGER NOT NULL DEFAULT 0, aggiornatoIl INTEGER, UNIQUE (sito, ref)
);
CREATE INDEX collegamento_serie ON collegamento (serie, ordine);
CREATE TABLE capitolo (
  id INTEGER PRIMARY KEY, serie INTEGER NOT NULL REFERENCES serie ON DELETE CASCADE, numero TEXT NOT NULL, ordine REAL NOT NULL,
  titolo TEXT, uscitoIl INTEGER, lettoIl INTEGER, UNIQUE (serie, numero)
);
CREATE INDEX capitolo_ordine ON capitolo (serie, ordine);
CREATE TABLE copia (
  id INTEGER PRIMARY KEY, capitolo INTEGER NOT NULL REFERENCES capitolo ON DELETE CASCADE, sito TEXT NOT NULL, gruppo TEXT NOT NULL DEFAULT '',
  lingua TEXT NOT NULL DEFAULT 'en' CHECK (lingua IN ('it','en')), accesso TEXT NOT NULL DEFAULT 'libero' CHECK (accesso IN ('libero','pagamento','registrazione')), ref TEXT, indirizzo TEXT,
  stato TEXT NOT NULL DEFAULT 'disponibile' CHECK (stato IN ('disponibile','in coda','in corso','archiviata','errore','da salvare a mano')),
  cartella TEXT, UNIQUE (capitolo, sito, gruppo, lingua)
);
CREATE INDEX copia_stato ON copia (stato);
CREATE TABLE pagina (
  id INTEGER PRIMARY KEY, copia INTEGER NOT NULL REFERENCES copia ON DELETE CASCADE, ordine INTEGER NOT NULL, file TEXT NOT NULL,
  larghezza INTEGER NOT NULL, altezza INTEGER NOT NULL, impronta TEXT NOT NULL, byte INTEGER NOT NULL DEFAULT 0, UNIQUE (copia, ordine)
);
CREATE INDEX pagina_impronta ON pagina (impronta);
CREATE TABLE taglio (id INTEGER PRIMARY KEY, pagina INTEGER NOT NULL REFERENCES pagina ON DELETE CASCADE, da INTEGER NOT NULL, a INTEGER NOT NULL, CHECK (da >= 0 AND a > da));
CREATE INDEX taglio_pagina ON taglio (pagina);
CREATE TABLE immagine_nascosta (serie INTEGER NOT NULL REFERENCES serie ON DELETE CASCADE, impronta TEXT NOT NULL, PRIMARY KEY (serie, impronta)) WITHOUT ROWID;
CREATE TABLE posizione (capitolo INTEGER PRIMARY KEY REFERENCES capitolo ON DELETE CASCADE, copia INTEGER NOT NULL REFERENCES copia ON DELETE CASCADE, pagina INTEGER NOT NULL, frazione REAL NOT NULL CHECK (frazione BETWEEN 0 AND 1), quando INTEGER NOT NULL);
CREATE TABLE coda (copia INTEGER PRIMARY KEY REFERENCES copia ON DELETE CASCADE, tentativi INTEGER NOT NULL DEFAULT 0, errore TEXT, prossimo INTEGER NOT NULL DEFAULT 0, aggiuntaIl INTEGER NOT NULL);
CREATE TABLE qualita (
  serie INTEGER NOT NULL REFERENCES serie ON DELETE CASCADE, sito TEXT NOT NULL, lingua TEXT NOT NULL, capitolo TEXT NOT NULL,
  punteggio INTEGER NOT NULL, incompleta INTEGER NOT NULL DEFAULT 0, misure TEXT NOT NULL, il INTEGER NOT NULL, PRIMARY KEY (serie, sito, lingua)
) WITHOUT ROWID;
CREATE TABLE impostazione (chiave TEXT PRIMARY KEY, valore TEXT NOT NULL) WITHOUT ROWID;
`,
// 2: quando il controllo ha trovato il capitolo, per la pagina Novità
'ALTER TABLE capitolo ADD COLUMN trovatoIl INTEGER; CREATE INDEX capitolo_trovato ON capitolo (trovatoIl) WHERE trovatoIl IS NOT NULL',
// 3: una sola voce per sito in ogni serie. Due edizioni hanno numeri diversi e si sovrascrivevano i capitoli.
`DELETE FROM collegamento WHERE EXISTS (SELECT 1 FROM collegamento p WHERE p.serie = collegamento.serie AND p.sito = collegamento.sito AND (p.ordine, p.id) < (collegamento.ordine, collegamento.id));
CREATE UNIQUE INDEX collegamento_sito ON collegamento (serie, sito)`,
// 4: come scegliere la sorgente quando `fonte` è vuota. Le serie già in libreria restano sulla qualità.
"ALTER TABLE serie ADD COLUMN automatica TEXT NOT NULL DEFAULT 'comoda' CHECK (automatica IN ('comoda','qualita')); UPDATE serie SET automatica = 'qualita'",
// 5: avanzamento importato. I capitoli fino a quel numero, trovati anche molto dopo, nascono già letti.
'ALTER TABLE serie ADD COLUMN lettoFino REAL; ALTER TABLE serie ADD COLUMN lettoFinoIl INTEGER',
// 6: capitoli scartati, per esempio gli avvisi del gruppo: non si scaricano e non contano da nessuna parte
'ALTER TABLE capitolo ADD COLUMN scartatoIl INTEGER',
// 7: come ogni sito chiama la serie e cosa ne dice (JSON di InfoSerie)
'ALTER TABLE collegamento ADD COLUMN titolo TEXT; ALTER TABLE collegamento ADD COLUMN info TEXT; ALTER TABLE collegamento ADD COLUMN infoIl INTEGER',
// 8: la copertina secondo ogni sito, per poterla scegliere
'ALTER TABLE collegamento ADD COLUMN copertina TEXT',
// 9: il capitolo ha perso delle parti per sempre, con il ritaglio o l'eliminazione di una pagina
'ALTER TABLE copia ADD COLUMN ritagliata INTEGER NOT NULL DEFAULT 0',
// 10: tutti i nomi che dà quel sito (JSON), per toglierli insieme alla sorgente
'ALTER TABLE collegamento ADD COLUMN nomi TEXT',
// 11: le serie fissate in cima. Il pin si toglie da solo quando non resta nulla da leggere (come lo conta la libreria) o se la serie si mette da parte.
`ALTER TABLE serie ADD COLUMN fissataIl INTEGER;
CREATE TRIGGER pin_stato AFTER UPDATE OF stato ON serie WHEN NEW.fissataIl IS NOT NULL AND NEW.stato NOT IN ('lettura', 'daLeggere') BEGIN UPDATE serie SET fissataIl = NULL WHERE id = NEW.id; END;
CREATE TRIGGER pin_letta AFTER UPDATE OF lettoIl, scartatoIl ON capitolo WHEN EXISTS (SELECT 1 FROM serie WHERE id = NEW.serie AND fissataIl IS NOT NULL) BEGIN
  UPDATE serie SET fissataIl = NULL WHERE id = NEW.serie AND NOT EXISTS (SELECT 1 FROM capitolo c JOIN copia k ON k.capitolo = c.id WHERE c.serie = NEW.serie AND c.scartatoIl IS NULL AND instr(serie.lingue, k.lingua)
    AND c.ordine > coalesce((SELECT max(ordine) FROM capitolo WHERE serie = NEW.serie AND lettoIl IS NOT NULL AND scartatoIl IS NULL), -1)); END`,
// 12: compressione. `resa`: quanto rendeva la pagina scaricata, in byte di JPEG, così il voto della sorgente non cambia. `lasciata`: ricomprimerla non conviene.
`ALTER TABLE pagina ADD COLUMN resa INTEGER; ALTER TABLE pagina ADD COLUMN lasciata INTEGER NOT NULL DEFAULT 0;
CREATE TABLE comprimi (copia INTEGER PRIMARY KEY REFERENCES copia ON DELETE CASCADE, auto INTEGER NOT NULL, originali TEXT NOT NULL CHECK (originali IN ('cestino','elimina')), aggiuntaIl INTEGER NOT NULL)`,
// 13: le copie di un capitolo in un certo stato. Senza, SQLite partiva dallo stato e scorreva quasi tutta la libreria per ogni capitolo.
'CREATE INDEX copia_capitolo ON copia (capitolo, stato)',
]

/** La struttura che questo programma conosce. */
export const VERSIONE = MIGRAZIONI.length

export function apriDb(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file, { timeout: 5000 })
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL')
    const v = Number(db.prepare('PRAGMA user_version').get()?.user_version)
    if (v > MIGRAZIONI.length) throw new Error('Questo database è di una versione più recente di KomaHwa')
    for (let i = v; i < MIGRAZIONI.length; i++) transazione(db, () => db.exec(`${MIGRAZIONI[i]}; PRAGMA user_version = ${i + 1}`))
    return db
  } catch (e) { db.close(); throw e }
}

export function transazione<T>(db: DatabaseSync, f: () => T): T {
  if (db.isTransaction) return f()
  db.exec('BEGIN IMMEDIATE')
  try { const r = f(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}
