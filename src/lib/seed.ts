// Frase di recupero del portafoglio demo (12 parole, lista italiana di 256 parole).
// La frase è generata alla prima apertura del backup e salvata in localStorage
// cifrata con la chiave del dispositivo (AES-GCM, le stesse funzioni sealText/
// openText usate per i messaggi privati): il ripristino verifica le 12 parole
// contro quella salvata. È il backup del portafoglio demo di questo dispositivo,
// non una frase che ricrea la chiave da sola.

export const SEED_WORDS: string[] = [
  "sole", "luna", "mare", "monte", "fiume", "lago", "bosco", "prato", "fiore", "albero", "foglia", "radice", "pietra", "sabbia", "vento", "pioggia",
  "pane", "latte", "miele", "sale", "zucchero", "olio", "vino", "acqua", "frutta", "mela", "pera", "uva", "limone", "arancia", "banana", "ciliegia",
  "casa", "porta", "finestra", "tavolo", "sedia", "letto", "lampada", "specchio", "chiave", "libro", "penna", "foglio", "scuola", "ponte", "strada", "piazza",
  "cane", "gatto", "lupo", "volpe", "orso", "leone", "tigre", "cavallo", "mucca", "pecora", "capra", "maiale", "gallo", "aquila", "falco", "colomba",
  "rosso", "blu", "verde", "giallo", "bianco", "nero", "rosa", "viola", "arancio", "marrone", "grigio", "argento", "oro", "rame", "bronzo", "perla",
  "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove", "dieci", "venti", "trenta", "cento", "mille", "primo", "ultimo",
  "mattina", "sera", "notte", "alba", "tramonto", "giorno", "settimana", "mese", "anno", "inverno", "estate", "autunno", "primavera", "ora", "minuto", "secondo",
  "amico", "amore", "pace", "gioia", "riso", "sogno", "cuore", "anima", "mente", "forza", "coraggio", "fede", "speranza", "luce", "stella", "cielo",
  "fuoco", "fiamma", "cenere", "fumo", "terra", "argilla", "metallo", "ferro", "acciaio", "vetro", "legno", "carta", "stoffa", "seta", "lana", "cotone",
  "treno", "nave", "aereo", "barca", "auto", "moto", "bici", "ruota", "motore", "vela", "ancora", "porto", "stazione", "aeroporto", "viaggio", "meta",
  "musica", "canto", "ballo", "teatro", "cinema", "foto", "quadro", "statua", "poesia", "storia", "romanzo", "lettera", "giornale", "radio", "telefono", "computer",
  "medico", "maestro", "cuoco", "fornaio", "fabbro", "sarto", "pittore", "poeta", "re", "regina", "principe", "soldato", "marinaio", "pilota", "guida", "artista",
  "giardino", "parco", "campo", "vigna", "orto", "fattoria", "mulino", "forno", "torre", "castello", "chiesa", "museo", "mercato", "banca", "hotel", "faro",
  "pesce", "squalo", "balena", "delfino", "tartaruga", "serpente", "rana", "farfalla", "ape", "formica", "ragno", "topo", "coniglio", "cervo", "cinghiale", "scoiattolo",
  "occhio", "naso", "bocca", "orecchio", "mano", "piede", "dito", "braccio", "gamba", "testa", "capelli", "dente", "lingua", "spalla", "ginocchio", "petto",
  "freddo", "caldo", "dolce", "amaro", "acido", "salato", "forte", "debole", "alto", "basso", "grande", "piccolo", "lungo", "corto", "largo", "stretto",
];

export const SEED_KEY = "fc-seed";

/** 12 parole distinte a caso dalla lista. */
export function generateSeedPhrase(): string[] {
  const picked = new Set<number>();
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let i = 0;
  while (picked.size < 12) {
    picked.add(bytes[i % bytes.length]! % SEED_WORDS.length);
    i++;
    if (i > 200) {
      // Fallback quasi impossibile: Math.random.
      while (picked.size < 12) picked.add(Math.floor(Math.random() * SEED_WORDS.length));
      break;
    }
  }
  return [...picked].map((idx) => SEED_WORDS[idx]!);
}

/** Normalizza l'input dell'utente in 12 parole minuscole. */
export function normalizeSeedPhrase(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[,\n;]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

export function seedPhraseToString(words: string[]): string {
  return words.join(" ");
}

/** Vero se sono 12 parole tutte presenti nella lista. */
export function isValidSeedPhrase(input: string): boolean {
  const words = normalizeSeedPhrase(input);
  return words.length === 12 && words.every((w) => SEED_WORDS.includes(w));
}

/** Vero se l'input corrisponde esattamente alla frase salvata. */
export function seedPhraseMatches(input: string, phrase: string[]): boolean {
  const words = normalizeSeedPhrase(input);
  return words.length === 12 && words.every((w, i) => w === phrase[i]);
}

/** 3 posizioni distinte (0-11) da chiedere nella verifica. */
export function pickVerifyPositions(): number[] {
  const picked = new Set<number>();
  while (picked.size < 3) picked.add(Math.floor(Math.random() * 12));
  return [...picked].sort((a, b) => a - b);
}
