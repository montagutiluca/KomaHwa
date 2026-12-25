# KomaHwa su un NAS

KomaHwa gira in un contenitore e si apre nel browser, dal PC e dal telefono. La guida segue Container Station di un QNAP; con un altro NAS cambiano solo i nomi dei menu. Gli indirizzi qui sotto sono esempi: usa i tuoi.

Il programma si copia dal PC, quindi serve una volta sola quello che c'è in [Requisiti per usare il codice](../README.md#requisiti-per-usare-il-codice).

## Prima installazione

1. **Sul NAS** installa Container Station e controlla che la cartella condivisa `Container` si apra dal PC.
2. **Sul PC**, nella cartella di KomaHwa, copia `.env.example` in `.env` e togli il cancelletto a queste righe:

   ```ini
   KH_CONDIVISA=\\192.168.1.10\Container
   KH_NAS=192.168.1.10
   ```

   `KH_NAS` è l'indirizzo con cui aprirai KomaHwa. Conviene che il router lo assegni sempre uguale. Per tenere i capitoli in un'altra cartella del NAS aggiungi `KH_ARCHIVIO_NAS`, per esempio `/share/Documenti/KomaHwa`: la cartella deve esistere già.
3. Copia il programma:

   ```powershell
   npm ci
   npm run nas
   ```

   Il comando scrive anche `nas/compose.mio.yml`, già con il tuo indirizzo.
4. **In Container Station** scegli Applicazioni > Crea, incolla tutto il contenuto di `nas/compose.mio.yml` e conferma.
5. Apri il registro del contenitore `komahwa`: c'è scritto un codice. Vai su `http://192.168.1.10:4778`, inserisci il codice e crea la password.

Sul telefono apri lo stesso indirizzo e, dal menu del browser, aggiungilo alla schermata Home.

## Dove stanno i dati

| Cartella sul NAS | Contenuto |
|---|---|
| `Container/komahwa/app` | il programma, sostituito a ogni aggiornamento |
| `Container/komahwa/dati` | libreria, password, copertine e, in `copie`, le copie della libreria; `importazione.json` è la lista di Kenmei ancora da confermare |
| `Container/komahwa/archivio`, o quella di `KH_ARCHIVIO_NAS` | i capitoli, una cartella ciascuno; quello che elimini resta 30 giorni in `.cestino` |

## Aggiornare

1. Sul PC scarica la nuova versione (`git pull`), poi `npm ci` e `npm run nas`. Dati e archivio non si toccano.
2. In Container Station riavvia **solo** il contenitore `komahwa`.
3. Ricarica la pagina con Ctrl+F5.

Il primo avvio dopo un aggiornamento può durare qualche minuto in più, se la libreria va adattata: aspetta prima di riavviare di nuovo.

Il compose va incollato di nuovo solo se hai cambiato `.env` o se lo dicono le note della versione.

## Copie della libreria

KomaHwa copia da solo la libreria una volta al giorno e tiene le ultime 14 copie. Dentro ci sono serie, capitoli letti, voti e note, **non le immagini**.

- **Tornare indietro:** Impostazioni > Archivio > Copie della libreria > **Ripristina**. Prima viene salvata la libreria di adesso, poi KomaHwa riparte da solo. I file dei capitoli non cambiano: quelli scaricati dopo la copia si ritrovano, se la serie c'era già.
- **Se si rompe il disco** si perdono anche le copie, perché stanno sullo stesso NAS. Aggiungi le cartelle `dati` e dei capitoli al backup che usi già per il NAS.
- **Se KomaHwa non parte più:** ferma il contenitore, metti da parte `komahwa.db` e gli eventuali `komahwa.db-wal` e `komahwa.db-shm` della cartella `dati`, copia lì il file scelto da `copie`, chiamalo `komahwa.db` e riavvia.

## Password e chiavi

- **Password dimenticata:** nel compose togli il cancelletto a `KH_AZZERA_PASSWORD`, aggiorna l'applicazione e usa il nuovo codice che trovi nel registro. Poi rimetti il cancelletto e aggiorna ancora, altrimenti la password si azzera a ogni riavvio.
- **Estensione per Chrome ed Edge:** salva sul NAS il capitolo aperto nel browser. Preparala con `npm run estensione`, poi crea la sua chiave in Impostazioni > Accesso. Una chiave persa si revoca da lì.

## Aprirlo da fuori casa

Mai aprire sul router la porta 4778 verso il NAS senza https. Vedi [Accesso da fuori casa](ACCESSO.md).

## Quando qualcosa non va

| Problema | Cosa fare |
|---|---|
| "Indirizzo non ammesso" | Lo stai aprendo con un indirizzo diverso da `KH_NOMI` nel compose. Correggilo lì; più indirizzi si separano con una virgola. |
| "Cartella dell'archivio non raggiungibile" | La cartella dei capitoli è stata spostata o svuotata. Rimettila dov'era e riavvia: KomaHwa non ne crea una nuova al suo posto. |
| Dopo un aggiornamento la pagina è quella di prima | Riavvia il contenitore e ricarica con Ctrl+F5. |
| Un sito non funziona più | Se è in pausa, Impostazioni > Fonti > **Riprova ora**. Se il sito è cambiato serve un file `.khfonti` nuovo, da installare nella stessa pagina. |
| Altro | Il registro del contenitore `komahwa` contiene i dettagli dell'errore. |
