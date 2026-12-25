# Accesso da fuori casa

Indirizzo: `https://<dominio>:4778`. Il dominio vero sta solo in `.env` e in `nas/compose.mio.yml`, esclusi da git.

## Come passa la connessione

Router, porta esterna 4778 → NAS, porta 8444 → contenitore Caddy di Anime List Manager (https, certificato rinnovato da solo) → `komahwa:4778` nella rete `anime-list-manager_rete`.

- **Mai 4778 verso 4778 sul router:** quella porta non è cifrata. KomaHwa rifiuta comunque il dominio se non arriva in https dal proxy.
- La porta 80 (esterna 80 → 8081) serve al certificato ed è già aperta per Anime List Manager.

## Attivarlo

1. In `.env` di KomaHwa: `KH_HOST_HTTPS=<dominio>`, poi `npm run nas`: scrive `nas/compose.mio.yml` con dominio, proxy e rete.
2. In Anime List Manager: `.env` con `ALM_CADDY_ALTRO=<percorso di nas/Caddyfile.komahwa>`, così `npm run nas` accoda il blocco; nel suo `compose.mio.yml` la porta `8444:8444` del servizio `https`.
3. In Container Station si aggiorna prima `anime-list-manager`, poi `komahwa`.

## Tornare indietro

1. Router: togliere la porta 4778.
2. KomaHwa: togliere `KH_HOST_HTTPS` da `.env`, `npm run nas`, incollare il nuovo `compose.mio.yml`.
3. Anime List Manager: togliere `ALM_CADDY_ALTRO` da `.env` e la porta 8444 dal compose, `npm run nas`, aggiornare l'applicazione.

Prima di eliminare l'applicazione `anime-list-manager` va scollegato KomaHwa (punto 2): ne usa la rete.
