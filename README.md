<p align="center"><img src="logo/icona.svg" alt="" width="96"></p>
<h1 align="center">KomaHwa</h1>

**Italiano** · [English](README.en.md)

Segue, legge e archivia manga e manhwa in locale: una libreria con il punto a cui sei arrivato, le uscite controllate da sole, un lettore a scorrimento verticale e i capitoli in una cartella che resta tua. Funziona come app per Windows oppure in un contenitore su un NAS, da aprire nel browser anche dal telefono.

**[Scarica KomaHwa per Windows](https://github.com/montagutiluca/KomaHwa/releases/latest)** · **[Guida all'uso in PDF](docs/guida.pdf)**, con tutte le schermate.

![Libreria con le serie in lettura](docs/screenshots/libreria.webp)

> Le serie, le copertine e i capitoli di queste immagini sono inventati.

## Cosa fa

- **Libreria** con stato, voto, note ed etichette, capitoli da leggere in evidenza, tema chiaro e scuro.
- **Importazione da Kenmei**: dal file CSV cerca le serie su tutti i siti, in sottofondo, e ti fa confermare quelle dubbie.
- **Ricerca con gli altri nomi**: trova una serie anche dove ha un titolo diverso. Titolo e copertina li scegli tu.
- **Serie fissate in cima** e **azioni su più serie**: cambia stato e modalità di download o scarica tutti i capitoli mancanti.
- **Più sorgenti per la stessa serie**: se a un sito manca un capitolo, lo cerca negli altri.
- **Confronto della qualità** fra i siti, con un punteggio e con le stesse scene affiancate.
- **Uscite controllate ogni 3 ore**, con download automatico e una notifica di Windows. Si scaricano prima i capitoli nuovi delle serie che leggi.
- **In arrivo**: i giorni previsti dei prossimi capitoli, stimati dal ritmo delle ultime uscite.
- **Statistiche**: capitoli letti al giorno e al mese, serie più lette, spazio per serie.
- **Compressione**: converte le pagine JPEG e PNG in AVIF, solo se diventano più leggere.
- **Lettore verticale** con scorrimento automatico, tasti configurabili e ripresa dal punto esatto.
- **Ritaglio**: nasconde annunci e avvisi, in un punto o in tutta la serie, senza toccare i file se non lo chiedi.
- **Doppioni**: se un capitolo è salvato due volte, propone di tenere la copia migliore.
- **Archivio semplice**: ogni capitolo è una cartella di normali immagini, leggibile anche senza KomaHwa. L'elenco mostra da quale sito arriva la copia e se è stata ritagliata. I capitoli si esportano anche in **CBZ**.
- **Copie automatiche** della libreria, una al giorno, con ripristino dalle Impostazioni.
- **Siti aggiornabili a parte**, con un piccolo file firmato, senza reinstallare l'app.

| Tema scuro | Telefono |
|---|---|
| ![Libreria con il tema scuro](docs/screenshots/libreria-scura.webp) | <img src="docs/screenshots/telefono.webp" alt="Libreria sul telefono" width="240"> |

## Come si usa

### 1. Installazione e primo avvio

Serve Windows 10 o 11 a 64 bit. Scarica l'installatore dall'[ultima versione](https://github.com/montagutiluca/KomaHwa/releases/latest) e aprilo. Non è firmato, quindi Windows può mostrare "PC protetto da Windows": controlla che lo SHA-256 sia quello scritto nella pagina della versione, poi premi **Ulteriori informazioni** ed **Esegui comunque**.

Al primo avvio scegli la cartella dove tenere i capitoli. Meglio un disco con molto spazio e non sincronizzato con OneDrive o Dropbox.

### 2. Aggiungere una serie

Premi **Aggiungi manga**, scrivi il titolo (meglio in inglese) o incolla l'indirizzo della serie. Se compare su più siti, spuntali tutti. Poi scegli la lingua e cosa scaricare: solo i capitoli nuovi, tutti, oppure niente. Una serie nuova è "Da leggere" e passa a "In lettura" da metà del primo capitolo che leggi.

![Ricerca di una serie su più siti](docs/screenshots/aggiungi.webp)

Hai già una lista su Kenmei? Esportala in CSV e aprila da **Impostazioni > Archivio**: arrivano stato, voto e capitolo letto.

![Serie di un file Kenmei da confermare](docs/screenshots/importa.webp)

### 3. Siti da salvare a mano

Alcuni siti si salvano solo a mano, un capitolo alla volta: apri il sito dalla finestra di KomaHwa, premi **Aggiungi alla libreria** e, dentro un capitolo, **Salva capitolo**. Su StoneScape e Tappytoon il pulsante è **Scorri e salva**. Se il sito chiede una verifica, la superi tu.

![Finestra di un sito da salvare a mano](docs/screenshots/sito-a-mano.webp)

### 4. Scegliere la sorgente

**Migliore quality of life** preferisce i siti automatici con più capitoli, poi la qualità. **Migliore qualità** guarda solo il punteggio. Oppure scegli tu un sito.

| Menu delle sorgenti | Stesse scene a confronto |
|---|---|
| ![Menu delle sorgenti](docs/screenshots/sorgenti.webp) | ![Confronto delle immagini](docs/screenshots/confronto.webp) |

### 5. Gestire serie e capitoli

- Nella libreria **Seleziona** agisce su più serie insieme e **Seleziona tutte** sceglie quelle mostrate dai filtri. **Da scaricare** mostra solo le serie a cui manca almeno un capitolo. Le icone sotto il titolo aprono la serie sul sito.
- Nella pagina della serie cerchi un capitolo per numero e ne spunti quanti vuoi: letti, da leggere, **Scarica**, **Esporta** in CBZ, oppure **Scarta** se non ti interessano.
- La lente sulla copertina affianca quelle dei vari siti.

| Più serie insieme | Capitoli |
|---|---|
| ![Azioni su più serie](docs/screenshots/azioni.webp) | ![Elenco dei capitoli](docs/screenshots/capitoli.webp) |

### 6. Leggere e ritagliare

Un clic sulla pagina mostra o nasconde i comandi. Il capitolo diventa letto quando arrivi in fondo. Con **Ritaglia** scegli una fascia e la nascondi, oppure la elimini dal file: l'originale va nel Cestino.

| Lettore | Ritaglio |
|---|---|
| ![Lettore con scorrimento automatico](docs/screenshots/lettore.webp) | ![Fascia da togliere](docs/screenshots/ritaglia.webp) |

| Tasto | Azione | Tasto | Azione |
|---|---|---|---|
| `M` | Mostra o nascondi i comandi | `C` | Capitoli |
| `Spazio` | Avvia o ferma lo scorrimento | `O` | Impostazioni del lettore |
| `.` `,` | Più veloce, più piano | `F` | Schermo intero |
| `←` `→` | Capitolo precedente o seguente | `+` `−` | Pagine più larghe o più strette |
| `R` | Ritaglia | `Ctrl` `K` | Cerca nella libreria |

### 7. Novità e download

**Novità** elenca i capitoli usciti giorno per giorno; **In arrivo** stima i prossimi. **Download** raggruppa la coda per serie, in ordine: capitoli nuovi, da leggere, altre serie, già letti.

| Novità | Download |
|---|---|
| ![Pagina Novità](docs/screenshots/novita.webp) | ![Pagina Download](docs/screenshots/download.webp) |

### 8. Spazio e statistiche

In **Impostazioni > Spazio** scegli le serie da comprimere. Gli originali vanno nel Cestino (sul NAS si svuota dopo 30 giorni), oppure si eliminano subito. Il lavoro lo fa il computer su cui è aperto KomaHwa, anche quando l'archivio è su un NAS. I capitoli nuovi e quelli ritagliati si convertono un po' alla volta; puoi spegnerlo.

| Spazio | Statistiche |
|---|---|
| ![Pagina Spazio con due serie scelte](docs/screenshots/spazio.webp) | ![Pagina Statistiche](docs/screenshots/statistiche.webp) |

## Siti

| Modo | Siti |
|---|---|
| Automatico | Flame, MangaDex, Drake, Atsumaru, GD Scans, Tritinia, ManhuaPlus, Death Toll, Weeb Central, Aqua Manga |
| Ricerca e nuovi capitoli automatici, salvataggio a mano | Webtoon, Tappytoon (solo i primi 40 capitoli in elenco) |
| Solo a mano | Asura, Hive Toons, KS Scans, StoneScape |

I siti cambiano spesso: una fonte può smettere di funzionare finché non viene aggiornata.

## Uso responsabile

- KomaHwa **non contiene e non distribuisce manga** e non è collegato ai siti elencati. Nomi e marchi sono dei rispettivi proprietari.
- Fa **una richiesta alla volta** per sito, con almeno un secondo di pausa, di più dove il sito lo richiede (Atsumaru). Se un sito rifiuta, si ferma: non aggira protezioni o verifiche.
- I capitoli **a pagamento** non si scaricano mai.
- Usalo per copie personali, nel rispetto delle leggi del tuo Paese e delle regole dei siti. Quando puoi, sostieni autori ed edizioni ufficiali.

## Requisiti per usare il codice

Per l'app di Windows basta l'installatore.

- [Node.js](https://nodejs.org) 26 o successivo (esegue TypeScript direttamente, SQLite è incluso).
- Windows 10 o 11 a 64 bit per l'app e per creare l'installatore.
- Facoltativo: un NAS con i contenitori (provato su un QNAP, ARM a 64 bit).

## Avvio rapido

```powershell
git clone https://github.com/montagutiluca/KomaHwa.git
cd KomaHwa
npm ci
npm run build
npm start
```

Poi apri http://localhost:4778. Database e capitoli finiscono nella cartella `dati`; per cambiarla imposta `KH_DATI` e `KH_ARCHIVIO` (vedi `.env.example`):

```powershell
$env:KH_ARCHIVIO = 'D:\Manga\KomaHwa'
```

| Comando | Cosa fa |
|---|---|
| `npm run installatore` | crea l'installatore per Windows in `dist` |
| `npm run nas` | copia il programma sul NAS e prepara il compose ([guida per il NAS](docs/NAS.md), [accesso da fuori](docs/ACCESSO.md)) |
| `npm run estensione` | prepara l'estensione per Chrome ed Edge, che salva sul NAS il capitolo aperto nel browser |

## I tuoi dati

- Libreria, voti e capitoli stanno solo sul tuo PC o sul tuo NAS. Nessun account e nessuna statistica.
- Senza configurazione il programma risponde solo sul computer in cui gira. Aperto alla rete, chiede una password.
- Git ignora `dati`, `.env` e le chiavi.

## Sviluppo

`npm test` esegue le prove, `npm run check` controlla i tipi. Le prove non usano Internet e lavorano su pagine con titoli e codici inventati. Codice e commenti sono in italiano.

| Cartella | Contenuto |
|---|---|
| `motore` | server Fastify, database SQLite, archivio, download |
| `fonti` | lettura dei siti, in un pacchetto aggiornabile a parte |
| `comune` | tipi e funzioni condivise |
| `web` | interfaccia React |
| `windows` | app Electron e installatore |
| `estensione` | estensione per il browser |
| `nas` | contenitore e pubblicazione sul NAS |
| `test` | prove automatiche |

I pacchetti delle fonti (`.khfonti`) sono accettati solo se firmati con la chiave di questo progetto. Chi ne pubblica una versione propria deve usare le proprie chiavi.

## Licenza

Codice con [licenza MIT](LICENSE). Il carattere Inter ha la [SIL Open Font License](web/stile/inter-LICENSE.txt). La conversione in AVIF usa [jSquash](https://github.com/jamsinclair/jSquash), con [licenza Apache 2.0](web/public/licenze/jsquash-avif.txt).
