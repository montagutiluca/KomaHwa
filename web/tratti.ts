// Tracciati a 24 pixel, disegnati per KomaHwa.
export const TRATTI = {
  grafico: '<path d="M5 20v-9M12 20V4M19 20v-6"/>', libro: '<path d="M12 7v13M4 5h4a4 4 0 0 1 4 3 4 4 0 0 1 4-3h4v13h-5a3 3 0 0 0-3 2 3 3 0 0 0-3-2H4z"/>', campana: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0"/>',
  scarica: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', ruota: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  cerca: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', piu: '<path d="M12 5v14M5 12h14"/>', luna: '<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>', sole: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19"/>',
  lista: '<path d="M4 6h16M4 12h16M4 18h16"/>', griglia: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  leggi: '<path d="M7 4.5v15l12-7.5z"/>', esterno: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>', spunta: '<path d="m5 12.5 5 5L19 7"/>', chiudi: '<path d="M6 6l12 12M18 6 6 18"/>', stella: '<path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17.1l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z"/>',
  indietro: '<path d="M15 5l-7 7 7 7"/>', avanti: '<path d="m9 5 7 7-7 7"/>', forbici: '<circle cx="6" cy="7" r="2.5"/><circle cx="6" cy="17" r="2.5"/><path d="M20 5 8.2 15.6M8.2 8.4 20 19"/>', intero: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', scorri: '<path d="M12 4v15M7 14l5 5 5-5"/>', pausa: '<path d="M8 5v14M16 5v14"/>',
  meno: '<path d="M5 12h14"/>', presa: '<path d="M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01" stroke-width="3"/>',
  anelli: '<path d="M10 13.5a4 4 0 0 0 5.8.2l3-3a4 4 0 0 0-5.7-5.7l-1.3 1.3M14 10.5a4 4 0 0 0-5.8-.2l-3 3a4 4 0 0 0 5.7 5.7l1.3-1.3"/>', ordina: '<path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3"/>',
  esporta: '<path d="M12 15V4M7 9l5-5 5 5M5 14v6h14v-6"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8M10.5 7.8v5.4M7.8 10.5h5.4"/>',
  comprimi: '<path d="M4 9h5V4M9 9 3.5 3.5M20 9h-5V4M15 9l5.5-5.5M4 15h5v5M9 15l-5.5 5.5M20 15h-5v5M15 15l5.5 5.5"/>',
  puntina: '<path d="M8.5 4h7M9.5 4v6L7 13.5h10L14.5 10V4M12 13.5V20"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
  scarta: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>', cestino: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', attenzione: '<path d="M12 4 2.5 20h19zM12 10v4M12 17v.2"/>', riprova: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>', cartella: '<path d="M3 6h6l2 2h10v11H3z"/>', su: '<path d="m6 14 6-6 6 6"/>', giu: '<path d="m6 10 6 6 6-6"/>', occhio: '<path d="M3 3l18 18M10 6.2A9 9 0 0 1 22 12a14 14 0 0 1-2.5 3.2M6.5 7.6A14 14 0 0 0 2 12s3.5 6 10 6a9 9 0 0 0 4-.9"/>',
} as const
