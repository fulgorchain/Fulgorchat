// 50 temi per FulgorChat. Un tema = un set di valori per le variabili
// --color-* definite in src/styles.css (stessi nomi usati dalle utility
// Tailwind bg-bg, bg-surface, text-fg, text-accent, ...). I nomi restano in
// italiano in tutte le lingue, come i nomi dei colori e degli sfondi.
// Il tema di default è "fulgor-oro": i valori del tema attuale, invariati,
// così chi non tocca nulla non vede nessun cambiamento.
// Ogni tema ha anche uno sfondo (background: /themes/theme-<id>.jpg): immagini
// tenui e uniformi, coerenti con la palette, così che scritte e bolle restino
// leggibili. Lo sfondo del tema è il default delle chat; lo sfondo per-chat
// (walls[chatId]) vince su di esso, poi viene lo sfondo globale.
// Contrasto: in ogni tema il testo (fg su bg, ink su accent) resta leggibile
// (WCAG AA, verificato da whatsapp-v-test.mjs per tutti e 50 i temi).

export type ThemeColors = {
  bg: string;
  surface: string;
  raised: string;
  line: string;
  fg: string;
  muted: string;
  faint: string;
  accent: string;
  ink: string;
  online: string;
  danger: string;
};

export type AppTheme = {
  id: string;
  name: string;
  fulgor: boolean;
  background: string;
  colors: ThemeColors;
};

export const DEFAULT_THEME_ID = "fulgor-oro";

export const THEME_LIST: AppTheme[] = [
  // --- 10 temi Fulgor: variazioni sul dark + oro esistente ---
  {
    id: "fulgor-oro",
    name: "Fulgor Oro",
    background: "/themes/theme-fulgor-oro.jpg",
    fulgor: true,
    colors: { bg: "#0c1118", surface: "#151c27", raised: "#1c2533", line: "#2a3444", fg: "#f6f3ec", muted: "#8e97a6", faint: "#667084", accent: "#e2b657", ink: "#1a1408", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "fulmine",
    name: "Fulmine",
    background: "/themes/theme-fulmine.jpg",
    fulgor: true,
    colors: { bg: "#080b12", surface: "#10151f", raised: "#17202e", line: "#263449", fg: "#f8f5ee", muted: "#93a0b5", faint: "#6b788f", accent: "#ffd24d", ink: "#1a1408", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "fluxus",
    name: "Fluxus",
    background: "/themes/theme-fluxus.jpg",
    fulgor: true,
    colors: { bg: "#0a1214", surface: "#122024", raised: "#182c31", line: "#26444c", fg: "#f2f7f5", muted: "#8ba6a8", faint: "#647f82", accent: "#e2b657", ink: "#1a1408", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "notte-dorata",
    name: "Notte Dorata",
    background: "/themes/theme-notte-dorata.jpg",
    fulgor: true,
    colors: { bg: "#120e08", surface: "#1c160c", raised: "#261e10", line: "#3a2f1c", fg: "#f7f1e3", muted: "#a89a7c", faint: "#7d7260", accent: "#f0c35c", ink: "#1a1408", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "bronzo",
    name: "Bronzo",
    background: "/themes/theme-bronzo.jpg",
    fulgor: true,
    colors: { bg: "#100d0a", surface: "#1a1410", raised: "#241c14", line: "#38291c", fg: "#f6f0e6", muted: "#a3967f", faint: "#766a56", accent: "#c98a4b", ink: "#1a1208", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "ambra",
    name: "Ambra",
    background: "/themes/theme-ambra.jpg",
    fulgor: true,
    colors: { bg: "#0f0c08", surface: "#1a150d", raised: "#241d11", line: "#3a2f1a", fg: "#f8f3e8", muted: "#ab9c76", faint: "#7e7358", accent: "#f5a623", ink: "#1a1208", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "oro-chiaro",
    name: "Oro Chiaro",
    background: "/themes/theme-oro-chiaro.jpg",
    fulgor: true,
    colors: { bg: "#f7f1e3", surface: "#fffaf0", raised: "#efe4c8", line: "#d9c89e", fg: "#241c0c", muted: "#6d5f43", faint: "#97896c", accent: "#c9962e", ink: "#1a1408", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "elettrico",
    name: "Elettrico",
    background: "/themes/theme-elettrico.jpg",
    fulgor: true,
    colors: { bg: "#07080c", surface: "#0e1016", raised: "#151824", line: "#232a3d", fg: "#f5f7ff", muted: "#8f99b3", faint: "#666f88", accent: "#ffe14d", ink: "#141005", online: "#3dce86", danger: "#ff6b6b" },
  },
  {
    id: "alba-fulgor",
    name: "Alba Fulgor",
    background: "/themes/theme-alba-fulgor.jpg",
    fulgor: true,
    colors: { bg: "#140d0d", surface: "#201414", raised: "#2c1b1b", line: "#402828", fg: "#faf0ea", muted: "#b39a90", faint: "#857064", accent: "#eab676", ink: "#1a1208", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "leggendario",
    name: "Leggendario",
    background: "/themes/theme-leggendario.jpg",
    fulgor: true,
    colors: { bg: "#0d0a14", surface: "#161022", raised: "#1e1730", line: "#2e2547", fg: "#f5f0fa", muted: "#a79ec0", faint: "#7c7396", accent: "#f2c14e", ink: "#1a1408", online: "#3dce86", danger: "#e26d6d" },
  },
  // --- 40 altri temi ---
  {
    id: "foresta",
    name: "Foresta",
    background: "/themes/theme-foresta.jpg",
    fulgor: false,
    colors: { bg: "#0a120c", surface: "#122015", raised: "#182b1d", line: "#26402e", fg: "#f0f7ef", muted: "#93ad97", faint: "#6a8570", accent: "#7cc46a", ink: "#0d1a0c", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "mare-profondo",
    name: "Mare Profondo",
    background: "/themes/theme-mare-profondo.jpg",
    fulgor: false,
    colors: { bg: "#08111a", surface: "#0f1e2c", raised: "#142a3d", line: "#1f3f57", fg: "#eef6fb", muted: "#8fa9bd", faint: "#677f92", accent: "#4db8e8", ink: "#06121c", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "montagna",
    name: "Montagna",
    background: "/themes/theme-montagna.jpg",
    fulgor: false,
    colors: { bg: "#0e1116", surface: "#171c24", raised: "#202833", line: "#2f3a48", fg: "#f2f4f7", muted: "#98a2b0", faint: "#6e7887", accent: "#8aa8d8", ink: "#0e1420", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "deserto",
    name: "Deserto",
    background: "/themes/theme-deserto.jpg",
    fulgor: false,
    colors: { bg: "#141009", surface: "#201a0f", raised: "#2b2414", line: "#403522", fg: "#faf3e3", muted: "#b3a37e", faint: "#857a5e", accent: "#d9a05b", ink: "#1a1208", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "bosco-autunnale",
    name: "Bosco Autunnale",
    background: "/themes/theme-bosco-autunnale.jpg",
    fulgor: false,
    colors: { bg: "#130e08", surface: "#1f170c", raised: "#2c2110", line: "#41301a", fg: "#faf2e2", muted: "#b39d72", faint: "#877a5c", accent: "#d97b3f", ink: "#1a0f06", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "giardino",
    name: "Giardino",
    background: "/themes/theme-giardino.jpg",
    fulgor: false,
    colors: { bg: "#f2f7ef", surface: "#ffffff", raised: "#e4efe0", line: "#c4d8bd", fg: "#1c2b1a", muted: "#5c6e59", faint: "#85937f", accent: "#3d7f43", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "lavanda-notte",
    name: "Lavanda Notte",
    background: "/themes/theme-lavanda-notte.jpg",
    fulgor: false,
    colors: { bg: "#100d18", surface: "#1a1426", raised: "#241b34", line: "#352a4a", fg: "#f4f0fa", muted: "#a89ec2", faint: "#7e749a", accent: "#b39df0", ink: "#17102a", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "rosa-alba",
    name: "Rosa Alba",
    background: "/themes/theme-rosa-alba.jpg",
    fulgor: false,
    colors: { bg: "#fdf2f4", surface: "#ffffff", raised: "#f9e2e7", line: "#eec3cd", fg: "#2e1a20", muted: "#7a5a64", faint: "#9c7f88", accent: "#c24468", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "cielo",
    name: "Cielo",
    background: "/themes/theme-cielo.jpg",
    fulgor: false,
    colors: { bg: "#eef5fb", surface: "#ffffff", raised: "#dcebf7", line: "#b7d3e8", fg: "#14242f", muted: "#546e80", faint: "#7c96a8", accent: "#2b77ac", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "tramonto",
    name: "Tramonto",
    background: "/themes/theme-tramonto.jpg",
    fulgor: false,
    colors: { bg: "#150c08", surface: "#221410", raised: "#2f1c14", line: "#472a1e", fg: "#fbf0e6", muted: "#b99a82", faint: "#8a6f5c", accent: "#ff8a4d", ink: "#1c0e05", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "oceano",
    name: "Oceano",
    background: "/themes/theme-oceano.jpg",
    fulgor: false,
    colors: { bg: "#071418", surface: "#0d2228", raised: "#122f37", line: "#1e4550", fg: "#eefafc", muted: "#8fb6bf", faint: "#688a94", accent: "#2ec4d4", ink: "#062025", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "menta",
    name: "Menta",
    background: "/themes/theme-menta.jpg",
    fulgor: false,
    colors: { bg: "#eef8f3", surface: "#ffffff", raised: "#dcf0e6", line: "#b5dcc9", fg: "#12261e", muted: "#527064", faint: "#7a978a", accent: "#17755c", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "notte-stellata",
    name: "Notte Stellata",
    background: "/themes/theme-notte-stellata.jpg",
    fulgor: false,
    colors: { bg: "#070a16", surface: "#0d1224", raised: "#131a33", line: "#1f2a4a", fg: "#eef1fb", muted: "#93a0c4", faint: "#6b779e", accent: "#7aa2ff", ink: "#0a1226", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "grafite",
    name: "Grafite",
    background: "/themes/theme-grafite.jpg",
    fulgor: false,
    colors: { bg: "#0e0e10", surface: "#17171a", raised: "#1f1f23", line: "#2e2e34", fg: "#f4f4f5", muted: "#9a9aa2", faint: "#71717a", accent: "#c9c9d1", ink: "#101012", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "carta",
    name: "Carta",
    background: "/themes/theme-carta.jpg",
    fulgor: false,
    colors: { bg: "#f5f4f0", surface: "#ffffff", raised: "#e9e7e1", line: "#d3d0c7", fg: "#1c1a17", muted: "#6b675f", faint: "#938d82", accent: "#4a4640", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "neon-notte",
    name: "Neon Notte",
    background: "/themes/theme-neon-notte.jpg",
    fulgor: false,
    colors: { bg: "#050508", surface: "#0d0d14", raised: "#14141f", line: "#22222f", fg: "#f2f2ff", muted: "#9a9ab5", faint: "#6e6e88", accent: "#00e5ff", ink: "#04141a", online: "#3dce86", danger: "#ff5c7a" },
  },
  {
    id: "neon-rosa",
    name: "Neon Rosa",
    background: "/themes/theme-neon-rosa.jpg",
    fulgor: false,
    colors: { bg: "#0c0508", surface: "#160a10", raised: "#1f0e17", line: "#2f1626", fg: "#fdf0f5", muted: "#b08a9c", faint: "#856474", accent: "#ff4da6", ink: "#1c0410", online: "#3dce86", danger: "#ff6b6b" },
  },
  {
    id: "velluto",
    name: "Velluto",
    background: "/themes/theme-velluto.jpg",
    fulgor: false,
    colors: { bg: "#120809", surface: "#1e0f11", raised: "#2a1518", line: "#3e2024", fg: "#faf0f0", muted: "#b39090", faint: "#876868", accent: "#e87a8c", ink: "#20090d", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "giada",
    name: "Giada",
    background: "/themes/theme-giada.jpg",
    fulgor: false,
    colors: { bg: "#08120f", surface: "#0f201a", raised: "#152c24", line: "#214035", fg: "#eef8f3", muted: "#8fb3a4", faint: "#68887b", accent: "#4ec9a2", ink: "#06231a", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "zafferano",
    name: "Zafferano",
    background: "/themes/theme-zafferano.jpg",
    fulgor: false,
    colors: { bg: "#fdf6e3", surface: "#fffdf4", raised: "#f7ecd0", line: "#e8d5a4", fg: "#2a2110", muted: "#6f6242", faint: "#97855f", accent: "#c78d12", ink: "#1a1408", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "indaco",
    name: "Indaco",
    background: "/themes/theme-indaco.jpg",
    fulgor: false,
    colors: { bg: "#0a0c1c", surface: "#12142a", raised: "#191c3a", line: "#272c52", fg: "#eef0ff", muted: "#9aa0cc", faint: "#71769e", accent: "#8a94ff", ink: "#0d0f26", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "corallo",
    name: "Corallo",
    background: "/themes/theme-corallo.jpg",
    fulgor: false,
    colors: { bg: "#fff1ec", surface: "#fffaf7", raised: "#fbe0d6", line: "#f2bda9", fg: "#2c1a14", muted: "#7c5a4d", faint: "#a07e70", accent: "#c94a2e", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "oliva",
    name: "Oliva",
    background: "/themes/theme-oliva.jpg",
    fulgor: false,
    colors: { bg: "#0f110a", surface: "#1a1d12", raised: "#242818", line: "#363d24", fg: "#f4f6e8", muted: "#a3ab85", faint: "#7b8262", accent: "#b5c25a", ink: "#141a06", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "cipria",
    name: "Cipria",
    background: "/themes/theme-cipria.jpg",
    fulgor: false,
    colors: { bg: "#f9f2f6", surface: "#fffbfc", raised: "#f3e3ea", line: "#e3c6d3", fg: "#2b1c24", muted: "#7d5f6d", faint: "#a18392", accent: "#a04a76", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "antracite",
    name: "Antracite",
    background: "/themes/theme-antracite.jpg",
    fulgor: false,
    colors: { bg: "#0b0d10", surface: "#14171b", raised: "#1c2026", line: "#2b313a", fg: "#eef1f4", muted: "#939da8", faint: "#6c7680", accent: "#6fc3ff", ink: "#08131d", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "pesca",
    name: "Pesca",
    background: "/themes/theme-pesca.jpg",
    fulgor: false,
    colors: { bg: "#fff4ea", surface: "#fffaf5", raised: "#fde8d8", line: "#f3cbae", fg: "#2d1d12", muted: "#7f6550", faint: "#a3856e", accent: "#e07f3e", ink: "#1c1206", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "turchese",
    name: "Turchese",
    background: "/themes/theme-turchese.jpg",
    fulgor: false,
    colors: { bg: "#071312", surface: "#0d2120", raised: "#122e2c", line: "#1e4542", fg: "#edfaf7", muted: "#8db8b2", faint: "#668a85", accent: "#2ec8b8", ink: "#05211e", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "bordeaux",
    name: "Bordeaux",
    background: "/themes/theme-bordeaux.jpg",
    fulgor: false,
    colors: { bg: "#120709", surface: "#1e0c0f", raised: "#2a1115", line: "#3d1a20", fg: "#fbeff1", muted: "#b28e94", faint: "#86666c", accent: "#e06a7e", ink: "#1d0509", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "lilla",
    name: "Lilla",
    background: "/themes/theme-lilla.jpg",
    fulgor: false,
    colors: { bg: "#f5f0fb", surface: "#fdfaff", raised: "#eadff6", line: "#d3bde8", fg: "#231a30", muted: "#6d5f80", faint: "#9487a8", accent: "#7a4fc0", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "carbone-arancio",
    name: "Carbone e Arancio",
    background: "/themes/theme-carbone-arancio.jpg",
    fulgor: false,
    colors: { bg: "#0c0c0e", surface: "#151517", raised: "#1e1e21", line: "#2d2d31", fg: "#f5f3f0", muted: "#9c9890", faint: "#73706a", accent: "#ff7a1a", ink: "#1c0e02", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "smeraldo",
    name: "Smeraldo",
    background: "/themes/theme-smeraldo.jpg",
    fulgor: false,
    colors: { bg: "#07110c", surface: "#0d1f15", raised: "#122b1d", line: "#1e402c", fg: "#eefaf2", muted: "#8cb39c", faint: "#688a76", accent: "#2ecc71", ink: "#04170c", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "caffe",
    name: "Caffè",
    background: "/themes/theme-caffe.jpg",
    fulgor: false,
    colors: { bg: "#f3ede4", surface: "#fffaf2", raised: "#e9ddcb", line: "#d6c2a4", fg: "#241a10", muted: "#6e5f4b", faint: "#97836a", accent: "#8a5a2e", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "aurora",
    name: "Aurora",
    background: "/themes/theme-aurora.jpg",
    fulgor: false,
    colors: { bg: "#0a0f14", surface: "#101c22", raised: "#162832", line: "#243c48", fg: "#eef7f8", muted: "#8fa9b3", faint: "#677f89", accent: "#5fd3c0", ink: "#06201c", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "panna",
    name: "Panna",
    background: "/themes/theme-panna.jpg",
    fulgor: false,
    colors: { bg: "#faf6ec", surface: "#fffdf6", raised: "#f1e9d4", line: "#ddd0b2", fg: "#26200f", muted: "#6f6350", faint: "#9a8c6e", accent: "#a8842c", ink: "#1a1408", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "blu-notte",
    name: "Blu Notte",
    background: "/themes/theme-blu-notte.jpg",
    fulgor: false,
    colors: { bg: "#060a14", surface: "#0b1224", raised: "#101a33", line: "#1b2a4a", fg: "#edf1fa", muted: "#8d9cc0", faint: "#67738f", accent: "#5b8def", ink: "#081226", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "rosa-notte",
    name: "Rosa Notte",
    background: "/themes/theme-rosa-notte.jpg",
    fulgor: false,
    colors: { bg: "#120a0e", surface: "#1d1016", raised: "#291620", line: "#3a2130", fg: "#fbeef3", muted: "#b28ea0", faint: "#866676", accent: "#ef7fb0", ink: "#1d0812", online: "#3dce86", danger: "#e26d6d" },
  },
  {
    id: "ghiaccio",
    name: "Ghiaccio",
    background: "/themes/theme-ghiaccio.jpg",
    fulgor: false,
    colors: { bg: "#f0f6fa", surface: "#ffffff", raised: "#ddebf3", line: "#bcd6e5", fg: "#16222c", muted: "#56707f", faint: "#7f98a6", accent: "#2b7ea8", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "vino",
    name: "Vino",
    background: "/themes/theme-vino.jpg",
    fulgor: false,
    colors: { bg: "#f8f0f1", surface: "#fffafa", raised: "#f0dde0", line: "#dfb7bd", fg: "#28161a", muted: "#75565c", faint: "#9c7c82", accent: "#8e2f42", ink: "#ffffff", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "sabbia",
    name: "Sabbia",
    background: "/themes/theme-sabbia.jpg",
    fulgor: false,
    colors: { bg: "#f6f1e7", surface: "#fffdf7", raised: "#ece2cc", line: "#d8c9a8", fg: "#241d11", muted: "#6e6250", faint: "#97876a", accent: "#a67c2e", ink: "#1a1408", online: "#1e9e5a", danger: "#c04545" },
  },
  {
    id: "galassia",
    name: "Galassia",
    background: "/themes/theme-galassia.jpg",
    fulgor: false,
    colors: { bg: "#08060f", surface: "#100c1e", raised: "#171229", line: "#251c40", fg: "#f1edfb", muted: "#9d92c2", faint: "#746a94", accent: "#c084fc", ink: "#120a24", online: "#3dce86", danger: "#e26d6d" },
  },
];

export function themeById(id: string): AppTheme {
  return THEME_LIST.find((item) => item.id === id) ?? THEME_LIST[0];
}
