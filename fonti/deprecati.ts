/**
 * Siti tolti da KomaHwa. Non si riaggiungono e non se ne controlla più l'accesso: gli id non si riusano.
 * - tapas: il sito chiude (dicembre 2026).
 * - thunder (en-thunderscans.com) e violet (violetmanga.com): dal 31 dicembre 2026 non accettano i programmi.
 * - genz (genztoons.net): dal 1 gennaio 2027 non accetta i programmi. Le sue serie si trovano anche sulle altre fonti: non serve neppure il salvataggio a mano.
 */
export const DEPRECATI = ['tapas', 'thunder', 'violet', 'genz']

/**
 * Siti candidati che non accettano i programmi: verificati il 31 dicembre 2026 e mai aggiunti, quindi senza id.
 * - condizioni: le condizioni d'uso vietano o limitano i programmi.
 * - robots: il robots.txt vieta le pagine che servono, oppure esclude gli agenti di Anthropic, con cui le fonti si scrivono e si provano.
 * - verifica: il sito risponde ai programmi con una verifica o chiede un codice che dà solo alle sue pagine.
 */
export const RIFIUTATI: { nome: string; dominio: string; tipo: 'condizioni' | 'robots' | 'verifica'; motivo: string }[] = [
  { nome: 'Valir Scans', dominio: 'valirscans.org', tipo: 'condizioni', motivo: 'Vietato usare strumenti automatici per scaricare o raccogliere i contenuti' },
  { nome: 'Rokari', dominio: 'rokaricomics.com', tipo: 'condizioni', motivo: 'Vietato l’accesso automatico senza permesso scritto' },
  { nome: 'Kunmanga', dominio: 'kunmanga.co.uk', tipo: 'condizioni', motivo: 'Vietati i programmi che visitano o raccolgono le pagine' },
  { nome: 'King of Shojo', dominio: 'kingofshojo.com', tipo: 'condizioni', motivo: 'Vietati i programmi che visitano o raccolgono le pagine' },
  { nome: 'Manhwabuddy', dominio: 'manhwabuddy.com', tipo: 'condizioni', motivo: 'Vietati i sistemi automatici che fanno più richieste di una persona' },
  { nome: 'Temple Scans', dominio: 'templecomic.com', tipo: 'robots', motivo: 'Esclude ClaudeBot, anthropic-ai, Claude-Web e Claude-User' },
  { nome: 'Manga Demon', dominio: 'demonicscans.org', tipo: 'robots', motivo: 'Esclude ClaudeBot, anthropic-ai e Claude-Web' },
  { nome: 'QiScans', dominio: 'qimanga.com', tipo: 'robots', motivo: 'Esclude anthropic-ai' },
  { nome: 'MagusManga', dominio: 'magustoon.org', tipo: 'robots', motivo: 'Esclude anthropic-ai' },
  { nome: 'MangaFire', dominio: 'mangafire.to', tipo: 'robots', motivo: 'La pagina è vuota senza i file di s.mfcdn.nl, che esclude ClaudeBot' },
  { nome: 'Vortex Scans', dominio: 'vortexscans.org', tipo: 'robots', motivo: 'Vieta /api/, da cui arrivano i dati' },
  { nome: 'Luna Toons', dominio: 'lunatoons.net', tipo: 'verifica', motivo: 'Risponde con una verifica del browser (403)' },
  { nome: 'Comix', dominio: 'comix.li', tipo: 'verifica', motivo: 'L’elenco dei capitoli chiede un codice che il sito dà solo alle sue pagine (403, missing_token)' },
]
