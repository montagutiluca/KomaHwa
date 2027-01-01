<p align="center"><img src="logo/icona.svg" alt="" width="96"></p>
<h1 align="center">KomaHwa</h1>

[Italiano](README.md) · **English**

Follow, read and archive manga and manhwa locally: a library that remembers where you stopped, new chapters checked automatically, a vertical-scroll reader, and chapters kept in a folder that stays yours. It runs as a Windows app, or in a container on a NAS that you open in the browser, phone included.

**[Download KomaHwa for Windows](https://github.com/montagutiluca/KomaHwa/releases/latest)**

> The user interface is in **Italian only**. This page gives the Italian label next to each step. The illustrated [PDF guide](docs/guida.pdf) is in Italian.

![Library with the series being read](docs/screenshots/libreria.webp)

> The series, covers and chapters in these pictures are made up.

## Features

- **Library** with status, rating, notes and tags, unread chapters at a glance, light and dark theme.
- **Import from Kenmei**: from the CSV file it looks for the series on every site, in the background, and asks you to confirm the uncertain ones.
- **Search by alternative names**: finds a series even where it has a different title. You choose the title and the cover.
- **Pinned series** and **actions on several series**: change status and download mode, or download every missing chapter.
- **Several sources for one series**: if a site lacks a chapter, KomaHwa looks for it on the others.
- **Quality comparison** between sites, with a score and with the same scenes side by side.
- **New chapters checked every 3 hours**, with automatic download and a Windows notification. New chapters of the series you are reading come first.
- **Coming up**: the expected days of the next chapters, estimated from the pace of recent releases.
- **Statistics**: chapters read per day and per month, most read series, space per series.
- **Compression**: converts JPEG and PNG pages to AVIF, only when they get lighter.
- **Vertical reader** with auto-scroll, configurable keys and resume from the exact spot.
- **Cropping**: hides ads and notices, once or across the series, without touching the files unless you ask.
- **Duplicates**: if a chapter is saved twice, it offers to keep the better copy.
- **Plain archive**: each chapter is a folder of ordinary images, readable without KomaHwa. The list shows which site a copy came from and whether it was cropped. Chapters can also be exported as **CBZ**.
- **Automatic copies** of the library, one a day, restored from Settings.
- **Sites updated separately**, with a small signed file, without reinstalling the app.

| Dark theme | Phone |
|---|---|
| ![Library with the dark theme](docs/screenshots/libreria-scura.webp) | <img src="docs/screenshots/telefono.webp" alt="Library on a phone" width="240"> |

## How to use it

### 1. Install and first start

You need Windows 10 or 11, 64-bit. Download the installer from the [latest release](https://github.com/montagutiluca/KomaHwa/releases/latest) and open it. It is not signed, so Windows may show "Windows protected your PC": check that the SHA-256 matches the one on the release page, then press **More info** and **Run anyway**.

On first start, choose the folder for your chapters. Pick a disk with plenty of space that is not synced with OneDrive or Dropbox.

### 2. Add a series

Press **Aggiungi manga** (add manga), type the title, preferably in English, or paste the address of the series. If it appears on several sites, tick them all. Then choose the language and what to download: new chapters only (**Scarica solo i nuovi**), everything (**Scarica tutto**), or nothing (**Avvisa soltanto**). A new series is **Da leggere** (to read) and moves to **In lettura** (reading) halfway through the first chapter you read.

![Searching for a series on several sites](docs/screenshots/aggiungi.webp)

Already have a list on Kenmei? Export it as CSV and open it from **Impostazioni > Archivio** (Settings > Archive): status, rating and last chapter read come along.

![Series from a Kenmei file, to be confirmed](docs/screenshots/importa.webp)

### 3. Sites saved by hand

Some sites are saved only by hand, one chapter at a time: open the site from the KomaHwa window, press **Aggiungi alla libreria** (add to library) and, inside a chapter, **Salva capitolo** (save chapter). On StoneScape and Tappytoon the button is **Scorri e salva** (scroll and save). If the site asks for a check, you complete it yourself.

![Window of a site saved by hand](docs/screenshots/sito-a-mano.webp)

### 4. Choose the source

**Migliore quality of life** prefers automatic sites with more chapters, then quality. **Migliore qualità** (best quality) looks at the score only. Or pick a site yourself.

| Source menu | The same scenes compared |
|---|---|
| ![Source menu](docs/screenshots/sorgenti.webp) | ![Image comparison](docs/screenshots/confronto.webp) |

### 5. Manage series and chapters

- In the library, **Seleziona** (select) acts on several series at once and **Seleziona tutte** (select all) picks the ones shown by the filters. **Da scaricare** (to download) shows only series missing at least one chapter. The icons under the title open the series on that site.
- On the series page you find a chapter by number and tick as many as you like: read, unread, **Scarica** (download), **Esporta** (export as CBZ), or **Scarta** (discard) if you do not want them.
- The magnifier on the cover shows the covers of all sites side by side.

| Several series at once | Chapters |
|---|---|
| ![Actions on several series](docs/screenshots/azioni.webp) | ![Chapter list](docs/screenshots/capitoli.webp) |

### 6. Read and crop

Click the page to show or hide the controls. A chapter is marked as read when you reach the end. With **Ritaglia** (crop) you select a strip and hide it (**Nascondi**) or remove it from the file (**Elimina dal file**): the original goes to the Recycle Bin.

| Reader | Cropping |
|---|---|
| ![Reader with auto-scroll](docs/screenshots/lettore.webp) | ![Strip to remove](docs/screenshots/ritaglia.webp) |

| Key | Action | Key | Action |
|---|---|---|---|
| `M` | Show or hide the controls | `C` | Chapters |
| `Space` | Start or stop auto-scroll | `O` | Reader settings |
| `.` `,` | Faster, slower | `F` | Full screen |
| `←` `→` | Previous or next chapter | `+` `−` | Wider or narrower pages |
| `R` | Crop | `Ctrl` `K` | Search the library |

### 7. News and downloads

**Novità** (news) lists new chapters day by day; **In arrivo** (coming up) estimates the next ones. **Download** groups the queue by series, in this order: new chapters, unread, other series, already read.

| News | Downloads |
|---|---|
| ![News page](docs/screenshots/novita.webp) | ![Downloads page](docs/screenshots/download.webp) |

### 8. Space and statistics

In **Impostazioni > Spazio** (Settings > Space) you choose which series to compress. The originals go to the bin (emptied after 30 days on a NAS), or are deleted at once. The work is done by the computer KomaHwa is open on, even when the archive is on a NAS. New and cropped chapters are converted little by little; you can turn this off.

| Space | Statistics |
|---|---|
| ![Space page with two series selected](docs/screenshots/spazio.webp) | ![Statistics page](docs/screenshots/statistiche.webp) |

## Sites

| Mode | Sites |
|---|---|
| Automatic | Flame, MangaDex, Drake, Atsumaru, GD Scans, Tritinia, ManhuaPlus, Death Toll, Weeb Central, Aqua Manga |
| Automatic search and new chapters, saved by hand | Webtoon, Tappytoon (only the first 40 chapters are listed) |
| By hand only | Asura, Hive Toons, KS Scans, StoneScape |

Sites change often: a source may stop working until it is updated.

## Responsible use

- KomaHwa **does not contain or distribute manga** and is not affiliated with the sites listed. Names and trademarks belong to their owners.
- It makes **one request at a time** per site, at least one second apart, longer where a site needs it (Atsumaru). If a site refuses, it stops: it does not work around protections or checks.
- **Paid** chapters are never downloaded.
- Use it for personal copies, within the laws of your country and the rules of each site. When you can, support authors and official releases.

## Requirements to run the code

For the Windows app, the installer is all you need.

- [Node.js](https://nodejs.org) 26 or later (TypeScript runs directly, SQLite is built in).
- Windows 10 or 11, 64-bit, for the app and to build the installer.
- Optional: a NAS with containers (tested on a QNAP, ARM 64-bit).

## Quick start

```powershell
git clone https://github.com/montagutiluca/KomaHwa.git
cd KomaHwa
npm ci
npm run build
npm start
```

Then open http://localhost:4778. The database and chapters go in the `dati` folder; to change it, set `KH_DATI` and `KH_ARCHIVIO` (see `.env.example`):

```powershell
$env:KH_ARCHIVIO = 'D:\Manga\KomaHwa'
```

| Command | What it does |
|---|---|
| `npm run installatore` | builds the Windows installer in `dist` |
| `npm run nas` | copies the program to the NAS and prepares the compose file ([NAS guide](docs/NAS.md) and [access from outside](docs/ACCESSO.md), in Italian) |
| `npm run estensione` | builds the Chrome and Edge extension, which saves the chapter open in the browser to the NAS |

## Your data

- Library, ratings and chapters stay on your PC or your NAS. No account, no statistics.
- By default the program only answers on the computer it runs on. When it is open to the network, it asks for a password.
- Git ignores `dati`, `.env` and the keys.

## Development

`npm test` runs the tests, `npm run check` checks the types. The tests never use the Internet and work on pages with made-up titles and codes. Code and comments are in Italian.

| Folder | Content |
|---|---|
| `motore` | Fastify server, SQLite database, archive, downloads |
| `fonti` | site readers, in a package that can be updated separately |
| `comune` | shared types and functions |
| `web` | React interface |
| `windows` | Electron app and installer |
| `estensione` | browser extension |
| `nas` | container and publishing to the NAS |
| `test` | automated tests |

Source packages (`.khfonti`) are accepted only if signed with this project's key. If you publish your own version, use your own keys.

## Licence

Code under the [MIT licence](LICENSE). The Inter typeface is under the [SIL Open Font License](web/stile/inter-LICENSE.txt). AVIF conversion uses [jSquash](https://github.com/jamsinclair/jSquash), under the [Apache 2.0 licence](web/public/licenze/jsquash-avif.txt).
