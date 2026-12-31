import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  BarChart2,
  BellOff,
  Bookmark,
  Cake,
  Camera,
  Check,
  Copy,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Crop,
  Delete,
  Download,
  EyeOff,
  Film,
  FileText,
  Folder,
  FlipHorizontal2,
  Gift,
  HandCoins,
  HandHeart,
  Heart,
  Image as ImageIcon,
  Info,
  KeyRound,
  Languages,
  Lock,
  MapPin,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Phone,
  PhoneOff,
  PiggyBank,
  Pin,
  Play,
  Plus,
  QrCode,
  Reply,
  RotateCw,
  ScanLine,
  ScreenShare,
  Search,
  Send,
  Settings,
  Share2,
  Sprout,
  Star,
  Shield,
  Smile,
  Split,
  Sticker,
  Store,
  SwitchCamera,
  Timer,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  User,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import {
  LANGUAGES,
  THEMES,
  isLang,
  translate,
  type CopyKey,
  type LangId,
} from "@/lib/i18n";
import { DEFAULT_THEME_ID, THEME_LIST, themeById } from "@/lib/themes";
import { askFulgor, speakFulgor, talkFulgor } from "@/lib/fulgor-agent";
import { speakLocal } from "@/lib/device-speech";
import { allowAlerts, prepareAlerts, setHomeBadge, showAlert } from "@/lib/alerts";
import { generateSeedPhrase, isValidSeedPhrase, normalizeSeedPhrase, pickVerifyPositions, seedPhraseMatches, seedPhraseToString } from "@/lib/seed";
import { authEnabled, signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  createGroup as createServerGroup,
  getMe as getMeFn,
  getMessages as getServerMessages,
  listConversations as listServerConversations,
  markRead as markServerRead,
  searchUsers as searchServerUsers,
  sendMessage as sendServerMessage,
  setProfile as setServerProfile,
  setTyping as setServerTyping,
} from "@/lib/chat/server";
import {
  compressImage,
  encryptMediaForUpload,
  ensureE2eeIdentity,
  isNoPeerKeyError,
  sealOutgoing,
  toChat,
  toMsg,
  uploadChatImage,
  useRealtimeSync,
  type E2eePeerCtx,
  type RealProfile,
  type SyncBatch,
} from "@/lib/chat/client";

export const Route = createFileRoute("/")({ component: Home });

type MediaKind = "photo" | "video" | "mini" | "videomsg" | "voice" | "sticker" | "gif" | "doc" | "location" | "livelocation" | "contact" | "poll" | "request" | "split" | "pot";
type PollData = {
  question: string;
  options: { text: string; votes: number }[];
  voted?: number;
};
type RequestStatus = "pending" | "paid" | "declined";
type RequestData = {
  coin: CoinId;
  amountUnits: number;
  note?: string;
  status: RequestStatus;
};
type SplitShare = { memberId: string; units: number; paid: boolean };
type SplitData = {
  coin: CoinId;
  totalUnits: number;
  description: string;
  shares: SplitShare[];
};
type PotContribution = { memberId: string; units: number; at: number };
type PotData = {
  coin: CoinId;
  name: string;
  goalUnits?: number;
  contributions: PotContribution[];
  closed: boolean;
};
// Regalo con biglietto: il pagamento è un pagamento normale (addebitato
// all'invio); la carta è solo presentazione. `opened` resta falso finché il
// destinatario non tocca la carta chiusa.
type GiftDesign = "birthday" | "thanks" | "love";
type GiftData = {
  coin: CoinId;
  amountUnits: number;
  design: GiftDesign;
  message: string;
  opened?: boolean;
};

type CallLog = {
  id: string;
  chatId: string;
  video: boolean;
  at: number;
  seconds: number;
  missed: boolean;
  incoming: boolean;
};
// Link demo per le chiamate: solo localStorage, apre la chiamata simulata in app.
// URL pubblico dell'app: i link di invito ai gruppi e di chiamata puntano
// qui (con ?join= / ?call=), così chi li apre arriva nell'app vera.
const APP_URL = "https://fulgorchat.vercel.app";

type CallLink = {
  id: string;
  code: string;
  url: string;
  at: number;
};
type Receipt = "sent" | "delivered" | "read";
// Citazione di risposta stile WhatsApp: riferimento strutturato al messaggio
// originale (id per saltarci, mittente, anteprima, tipo). La vecchia `quote`
// (solo testo) resta per i messaggi salvati prima di questa modifica.
type ReplyRef = {
  id: string;
  sender: string;
  snippet: string;
  kind: string;
};

type Msg = {
  id: string;
  key?: CopyKey;
  text?: string;
  mine: boolean;
  pay?: string;
  note?: string;
  kind?: MediaKind;
  mediaUrl?: string;
  duration?: number;
  receipt?: Receipt;
  fresh?: boolean;
  removed?: boolean;
  secret?: string;
  quote?: string;
  replyTo?: ReplyRef;
  mentions?: string[];
  forwarded?: boolean;
  // Id del messaggio originale da cui questa copia è stata inoltrata,
  // salvata o diffusa (broadcast): serve a eliminare la copia quando
  // l'originale viene eliminato per tutti. È l'id radice: inoltrando una
  // copia si eredita il suo sourceId, non l'id della copia.
  sourceId?: string;
  reaction?: string;
  starred?: boolean;
  silent?: boolean;
  edited?: boolean;
  sentAt?: number;
  deletedForMe?: boolean;
  expiresAt?: number;
  fileName?: string;
  fileSize?: number;
  lat?: number;
  lng?: number;
  viewOnce?: boolean;
  viewedOnce?: boolean;
  spoiler?: boolean;
  liveUntil?: number;
  liveEnded?: boolean;
  contactId?: string;
  poll?: PollData;
  request?: RequestData;
  split?: SplitData;
  pot?: PotData;
  gift?: GiftData;
  reactionCounts?: Record<string, number>;
};

// Messaggio programmato (long-press su Invia): resta in coda in
// localStorage finché l'intervallo di purge non lo consegna.
type ScheduledMsg = {
  id: string;
  chatId: string;
  text: string;
  at: number;
  silent?: boolean;
};
type Presence = "online" | "away" | "busy" | "invisible";
type PrivacyLevel = "all" | "contacts" | "nobody";
const PRIVACY_LEVELS: PrivacyLevel[] = ["all", "contacts", "nobody"];

function privacyLabel(level: PrivacyLevel, t: (k: CopyKey) => string): string {
  if (level === "contacts") return t("privacyContacts");
  if (level === "nobody") return t("privacyNobody");
  return t("groupSendAll");
}
const PRESENCES: Presence[] = ["online", "away", "busy", "invisible"];
type Chat = {
  id: string;
  name?: string;
  nameKey?: CopyKey;
  initials: string;
  av: string;
  handle?: string;
  // Chat reale 1:1: chiave pubblica E2EE del peer e suo user id (servono a
  // cifrare gli invii; null se il peer non ha ancora pubblicato la chiave).
  peerPublicKey?: string | null;
  peerUserId?: string;
  previewKey?: CopyKey;
  previewRaw?: string;
  timeKey?: CopyKey;
  timeRaw?: string;
  unread: number;
  online?: boolean;
  presence?: Presence;
  group?: boolean;
  channel?: boolean;
  isBroadcast?: boolean;
  communityId?: string;
  private?: boolean;
  agent?: boolean;
  // Chat speciale "Messaggi salvati" (chat con se stessi, id "saved").
  saved?: boolean;
  members?: number;
  disappearing?: number;
  description?: string;
  admins?: string[];
  photo?: string;
  memberIds?: string[];
  sendMode?: "all" | "admins";
  messages: Msg[];
  // Messaggi fissati in chat (id, in ordine di fissaggio, max 3) — diverso
  // dalle chat fissate (flag `pin` in ChatFlag).
  pinned?: string[];
};

/** Contesto E2EE di una chat reale: DM → chiave del peer, gruppo → chiaro. */
function peerCtxOf(c: Chat): E2eePeerCtx | null {
  if (c.group) return { kind: "group" };
  return {
    kind: "dm",
    peerUserId: c.peerUserId,
    peerPublicKeyJwk: c.peerPublicKey ?? null,
  };
}

type ChatFlag = { pin?: boolean; mute?: boolean; archive?: boolean; pinAt?: number; mutedUntil?: number | null };

// Silenzio con durata: `mutedUntil` è la scadenza in ms; null = per sempre.
// Il vecchio booleano `mute` senza `mutedUntil` vale come "per sempre" (migrazione).
type MuteDuration = "8h" | "week" | "forever";

function isMutedFlag(flag: ChatFlag | undefined, now = Date.now()): boolean {
  if (!flag) return false;
  if (flag.mutedUntil !== undefined) return flag.mutedUntil === null || flag.mutedUntil > now;
  return Boolean(flag.mute);
}

// Rimuove i silenzi scaduti; restituisce lo stesso oggetto se nulla cambia.
function sweepMutedFlags(prev: Record<string, ChatFlag>, now = Date.now()): Record<string, ChatFlag> {
  let changed = false;
  const next: Record<string, ChatFlag> = {};
  for (const [id, f] of Object.entries(prev)) {
    if (f.mutedUntil !== undefined && f.mutedUntil !== null && f.mutedUntil <= now) {
      changed = true;
      next[id] = { ...f, mute: false, mutedUntil: undefined };
    } else {
      next[id] = f;
    }
  }
  return changed ? next : prev;
}

// Community: riunisce gruppi esistenti + un gruppo annunci in sola lettura.
// Persiste in fc-communities; i gruppi membri portano communityId su Chat.
type Community = {
  id: string;
  name: string;
  description?: string;
  photo?: string;
  groupIds: string[];
  announcementId?: string;
};

function chatPresence(chat: Chat): Presence | "offline" {
  if (chat.group) return "offline";
  if (chat.presence) return chat.presence;
  return chat.online ? "online" : "offline";
}

function visiblePresence(chat: Chat): Presence | "offline" {
  const presence = chatPresence(chat);
  return presence === "invisible" ? "offline" : presence;
}

function presenceText(presence: Presence | "offline", t: (k: CopyKey) => string) {
  if (presence === "online") return t("onlineNow");
  if (presence === "away") return t("presenceAway");
  if (presence === "busy") return t("presenceBusy");
  if (presence === "invisible") return t("presenceInvisible");
  return "";
}

function presenceKey(presence: Presence): CopyKey {
  if (presence === "away") return "presenceAway";
  if (presence === "busy") return "presenceBusy";
  if (presence === "invisible") return "presenceInvisible";
  return "presenceOnline";
}

// Trasparenza fumetti (0.2–1, default 1 = opachi): si applica solo allo
// sfondo delle bolle, mai al testo.
function clampBubbleOpacity(v: number) {
  if (!Number.isFinite(v)) return 1;
  return Math.min(1, Math.max(0.2, v));
}

// Scadenza di un nuovo messaggio in una chat con messaggi effimeri attivi.
function expiryFor(chat: Chat): number | undefined {
  if (!chat.disappearing) return undefined;
  return Date.now() + chat.disappearing * 1000;
}

const DISAPPEAR_OPTIONS = [0, 24 * 3600, 7 * 24 * 3600, 90 * 24 * 3600];

// Id dell'utente corrente nei ruoli di gruppo ("me" = io).
const ME_ID = "me";

// True se l'utente è amministratore del gruppo (i gruppi senza lista admin sono gestiti dall'utente).
function isGroupAdmin(chat: Chat): boolean {
  if (!chat.group) return true;
  return chat.admins ? chat.admins.includes(ME_ID) : true;
}

function disappearLabel(seconds: number, t: (key: CopyKey, vars?: Record<string, string | number>) => string): string {
  if (seconds >= 90 * 24 * 3600) return t("disappearing90d");
  if (seconds >= 7 * 24 * 3600) return t("disappearing7d");
  return t("disappearing24h");
}

type StatusItem = {
  id: string;
  chatId: string;
  key?: CopyKey;
  text?: string;
  image?: string;
  video?: string;
  color: string;
  at: number;
  seen: boolean;
};

const SEED_STATUS: StatusItem[] = [
  { id: "st-sofia", chatId: "sofia", key: "statusSofia", color: "#143028", at: Date.now() - 50 * 60 * 1000, seen: false },
  { id: "st-liam", chatId: "liam", key: "statusLiam", color: "#1a2744", at: Date.now() - 2 * 60 * 60 * 1000, seen: false },
  { id: "st-emma", chatId: "emma", key: "statusEmma", color: "#3a2614", at: Date.now() - 25 * 60 * 1000, seen: false },
];

const EMOJIS = ["😀", "😂", "😍", "👍", "🔥", "❤️", "✨", "🙏", "⚡", "👋"];
const REACTIONS = ["❤️", "😂", "👍", "🔥", "😮", "😢"];
type StickerPack = { id: string; label: CopyKey; items: { id: string; src: string }[] };
// Pacchetti sticker Fulgo: un nuovo pacchetto = una voce in più qui = una
// slide in più nella scheda sticker.
const STICKER_PACKS: StickerPack[] = [
  {
    id: "expressions",
    label: "stickerExpressions",
    items: ["fulgo-felice", "fulgo-amore", "fulgo-risata", "fulgo-occhiolino", "fulgo-ok", "fulgo-festa", "fulgo-cool", "fulgo-triste", "fulgo-arrabbiato", "fulgo-wow", "fulgo-nanna", "fulgo-ciao"].map((id) => ({ id, src: `/stickers/${id}.png` })),
  },
  {
    id: "scenes",
    label: "stickerScenes",
    items: ["fulgo-caffe", "fulgo-musica", "fulgo-regalo", "fulgo-re", "fulgo-soldi", "fulgo-razzo", "fulgo-pizza", "fulgo-selfie", "fulgo-rosa", "fulgo-super", "fulgo-libro", "fulgo-pioggia"].map((id) => ({ id, src: `/stickers/${id}.png` })),
  },
  {
    id: "emotions",
    label: "stickerEmotions",
    items: ["fulgo-bacio", "fulgo-pensa", "fulgo-imbarazzo", "fulgo-sbadiglio", "fulgo-gioia", "fulgo-abbraccio", "fulgo-brindisi", "fulgo-malato", "fulgo-zen", "fulgo-campione", "fulgo-boh", "fulgo-linguaccia"].map((id) => ({ id, src: `/stickers/${id}.png` })),
  },
  {
    id: "daily",
    label: "stickerDaily",
    items: ["fulgo-buongiorno", "fulgo-telefono", "fulgo-cuffie", "fulgo-chef", "fulgo-foto", "fulgo-palestra", "fulgo-ballo", "fulgo-laurea", "fulgo-guida", "fulgo-laptop", "fulgo-orsetto", "fulgo-calcio"].map((id) => ({ id, src: `/stickers/${id}.png` })),
  },
];
const GIFS = [
  { id: "felice", src: "/gifs/fulgo-felice.gif", tags: "felice happy gioia joy allegro contento" },
  { id: "risata", src: "/gifs/fulgo-risata.gif", tags: "risata ridere laugh laughing divertente ahah" },
  { id: "amore", src: "/gifs/fulgo-amore.gif", tags: "amore love innamorato cuore heart" },
  { id: "bacio", src: "/gifs/fulgo-bacio.gif", tags: "bacio kiss baciare" },
  { id: "abbraccio", src: "/gifs/fulgo-abbraccio.gif", tags: "abbraccio hug abbracciare" },
  { id: "wow", src: "/gifs/fulgo-wow.gif", tags: "wow sorpresa surprised stupito incredibile" },
  { id: "triste", src: "/gifs/fulgo-triste.gif", tags: "triste sad piangere cry pianto" },
  { id: "arrabbiato", src: "/gifs/fulgo-arrabbiato.gif", tags: "arrabbiato angry rabbia furioso" },
  { id: "paura", src: "/gifs/fulgo-paura.gif", tags: "paura scared spaventato fear" },
  { id: "pensa", src: "/gifs/fulgo-pensa.gif", tags: "pensa pensare think pensiero" },
  { id: "occhiolino", src: "/gifs/fulgo-occhiolino.gif", tags: "occhiolino wink strizzatina" },
  { id: "fiero", src: "/gifs/fulgo-fiero.gif", tags: "fiero proud orgoglioso" },
  { id: "festa", src: "/gifs/fulgo-festa.gif", tags: "festa party festeggiare celebrate coriandoli" },
  { id: "applausi", src: "/gifs/fulgo-applausi.gif", tags: "applausi clap bravo applause" },
  { id: "brindisi", src: "/gifs/fulgo-brindisi.gif", tags: "brindisi brindare cheers toast cin cin" },
  { id: "regalo", src: "/gifs/fulgo-regalo.gif", tags: "regalo gift dono presente" },
  { id: "cuore", src: "/gifs/fulgo-cuore.gif", tags: "cuore heart amore love" },
  { id: "ok", src: "/gifs/fulgo-ok.gif", tags: "ok va bene thumbs up pollice bene" },
  { id: "vittoria", src: "/gifs/fulgo-vittoria.gif", tags: "vittoria victory vincere trofeo win" },
  { id: "ballo", src: "/gifs/fulgo-ballo.gif", tags: "ballo ballare dance dancing" },
  { id: "rock", src: "/gifs/fulgo-rock.gif", tags: "rock corna musica music" },
  { id: "nanna", src: "/gifs/fulgo-nanna.gif", tags: "nanna dormire sleep dorme notte buonanotte" },
  { id: "sbadiglio", src: "/gifs/fulgo-sbadiglio.gif", tags: "sbadiglio yawn sonno stanco" },
  { id: "imbarazzo", src: "/gifs/fulgo-imbarazzo.gif", tags: "imbarazzo embarrassed vergogna" },
  { id: "caffe", src: "/gifs/fulgo-caffe.gif", tags: "caffe coffee colazione breakfast" },
  { id: "telefono", src: "/gifs/fulgo-telefono.gif", tags: "telefono phone chiamata call" },
  { id: "musica", src: "/gifs/fulgo-musica.gif", tags: "musica music cuffie headphones canzone" },
  { id: "libro", src: "/gifs/fulgo-libro.gif", tags: "libro book leggere read" },
  { id: "palestra", src: "/gifs/fulgo-palestra.gif", tags: "palestra gym sport allenamento" },
  { id: "guida", src: "/gifs/fulgo-guida.gif", tags: "guida guidare drive auto car macchina" },
  { id: "laptop", src: "/gifs/fulgo-laptop.gif", tags: "laptop computer lavoro work pc" },
  { id: "selfie", src: "/gifs/fulgo-selfie.gif", tags: "selfie foto photo" },
  { id: "chef", src: "/gifs/fulgo-chef.gif", tags: "chef cucina cucinare cooking cuoco" },
  { id: "shopping", src: "/gifs/fulgo-shopping.gif", tags: "shopping acquisti spese buste" },
  { id: "viaggio", src: "/gifs/fulgo-viaggio.gif", tags: "viaggio travel valigia vacanza" },
  { id: "pizza", src: "/gifs/fulgo-pizza.gif", tags: "pizza cibo food mangiare" },
  { id: "buongiorno", src: "/gifs/fulgo-buongiorno.gif", tags: "buongiorno good morning sole sun" },
  { id: "buonanotte", src: "/gifs/fulgo-buonanotte.gif", tags: "buonanotte good night luna moon" },
  { id: "ciao", src: "/gifs/fulgo-ciao.gif", tags: "ciao hello saluto wave" },
  { id: "grazie", src: "/gifs/fulgo-grazie.gif", tags: "grazie thank you thanks" },
  { id: "scusa", src: "/gifs/fulgo-scusa.gif", tags: "scusa sorry scusami perdono" },
  { id: "auguri", src: "/gifs/fulgo-auguri.gif", tags: "auguri birthday compleanno torta" },
  { id: "forza", src: "/gifs/fulgo-forza.gif", tags: "forza dai coraggio cheer" },
  { id: "zen", src: "/gifs/fulgo-zen.gif", tags: "zen calma meditare calm relax" },
  { id: "idea", src: "/gifs/fulgo-idea.gif", tags: "idea lampadina light bulb" },
  { id: "amicizia", src: "/gifs/fulgo-amicizia.gif", tags: "amicizia friendship amici friends" },
  { id: "razzo", src: "/gifs/fulgo-razzo.gif", tags: "razzo rocket spazio space" },
  { id: "pioggia", src: "/gifs/fulgo-pioggia.gif", tags: "pioggia rain ombrello umbrella" },
  { id: "soldi", src: "/gifs/fulgo-soldi.gif", tags: "soldi money ricco cash monete" },
  { id: "super", src: "/gifs/fulgo-super.gif", tags: "super supereroe superhero mantello" },
];
const WALL_COLORS = ["", "#101820", "#1a1408", "#12161c", "#182016", "#1c1218", "#0e1a22", "#24180e"];

// Sfondi immagine per le chat (public/wallpapers/): scuri con accenti oro, tema Fulgor.
const WALLPAPERS = [
  { src: "/wallpapers/wall-01.jpg", name: "Onde d'oro" },
  { src: "/wallpapers/wall-02.jpg", name: "Bokeh dorato" },
  { src: "/wallpapers/wall-03.jpg", name: "Città di notte" },
  { src: "/wallpapers/wall-04.jpg", name: "Fulmine" },
  { src: "/wallpapers/wall-05.jpg", name: "Montagne dorate" },
  { src: "/wallpapers/wall-06.jpg", name: "Lucciole" },
  { src: "/wallpapers/wall-07.jpg", name: "Art déco" },
  { src: "/wallpapers/wall-08.jpg", name: "Mare profondo" },
  { src: "/wallpapers/wall-09.jpg", name: "Marmo nero" },
  { src: "/wallpapers/wall-10.jpg", name: "Rami di fulmine" },
  { src: "/wallpapers/wall-11.jpg", name: "Minimal" },
  { src: "/wallpapers/wall-12.jpg", name: "Nebulosa" },
  { src: "/wallpapers/wall-13.jpg", name: "Aurora" },
  { src: "/wallpapers/wall-14.jpg", name: "Onde dorate" },
  { src: "/wallpapers/wall-15.jpg", name: "Dune" },
  { src: "/wallpapers/wall-16.jpg", name: "Circuito" },
  { src: "/wallpapers/wall-17.jpg", name: "Fumo dorato" },
  { src: "/wallpapers/wall-18.jpg", name: "Foglie dorate" },
  { src: "/wallpapers/wall-19.jpg", name: "Tempesta" },
  { src: "/wallpapers/wall-20.jpg", name: "Costellazione" },
];

// Chat speciale "Messaggi salvati" (chat con se stessi, come Telegram/Signal):
// sta sempre in cima alla lista. Se l'utente la archivia o la elimina viene
// ricreata al prossimo avvio (ensureSavedChat, nel caricamento da fc-chats).
const SAVED_CHAT_ID = "saved";

function makeSavedChat(): Chat {
  return {
    id: SAVED_CHAT_ID,
    nameKey: "savedMessages",
    initials: "MS",
    av: "av-agent",
    previewKey: "savedMessagesHint",
    timeRaw: "",
    unread: 0,
    saved: true,
    messages: [],
  };
}

// Garantisce che la chat "Messaggi salvati" esista e stia per prima; se manca
// la crea vuota, se è finita in fondo la riporta in cima.
function ensureSavedChat(list: Chat[]): Chat[] {
  const rest = list.filter((c) => c.id !== SAVED_CHAT_ID);
  const found = list.find((c) => c.id === SAVED_CHAT_ID);
  return [found ?? makeSavedChat(), ...rest];
}

const SEED: Chat[] = [
  makeSavedChat(),
  {
    id: "fulgor",
    nameKey: "agentName",
    initials: "AI",
    av: "av-agent",
    handle: "@fulgor",
    previewKey: "agentPreview",
    timeRaw: "",
    unread: 0,
    online: true,
    presence: "online",
    agent: true,
    messages: [{ id: "ai0", key: "agentHello", mine: false }],
  },
  {
    id: "fulgor-channel",
    nameKey: "channelName",
    initials: "FG",
    av: "av-agent",
    handle: "@fulgor",
    previewKey: "channelPost4",
    timeRaw: "",
    unread: 1,
    channel: true,
    messages: [
      { id: "ch1", key: "channelPost1", mine: false, sentAt: Date.now() - 4 * 24 * 60 * 60 * 1000, reactionCounts: { "👍": 24, "🔥": 11 } },
      { id: "ch2", key: "channelPost2", mine: false, sentAt: Date.now() - 3 * 24 * 60 * 60 * 1000, reactionCounts: { "❤️": 9, "👍": 17 } },
      { id: "ch3", key: "channelPost3", mine: false, sentAt: Date.now() - 2 * 24 * 60 * 60 * 1000, reactionCounts: { "🔥": 21, "👍": 13 } },
      { id: "ch4", key: "channelPost4", mine: false, sentAt: Date.now() - 1 * 24 * 60 * 60 * 1000, reactionCounts: { "👍": 31, "❤️": 14, "🔥": 6 } },
    ],
  },
  {
    id: "sofia",
    name: "Sofia M.",
    initials: "SM",
    av: "av-0",
    handle: "@sofia.m",
    previewKey: "previewSofia",
    timeRaw: "9:41",
    unread: 2,
    online: true,
    presence: "online",
    messages: [
      { id: "s1", key: "heyOnline", mine: false },
      { id: "s2", key: "sentContracts", mine: false },
      { id: "s3", key: "yesHere", mine: true, receipt: "sent" },
      { id: "s4", key: "reviewing", mine: true, receipt: "delivered" },
      { id: "s5", key: "letMeKnow", mine: false },
      { id: "s6", key: "fulgorSent", mine: true, pay: "250 FULGOR · $12.50", receipt: "read" },
      { id: "s7", key: "thankYou", mine: false },
    ],
  },
  {
    id: "liam",
    name: "Liam Carter",
    initials: "LC",
    av: "av-2",
    handle: "@liam",
    previewKey: "previewLiam",
    timeRaw: "9:12",
    unread: 1,
    online: true,
    presence: "away",
    messages: [{ id: "l1", key: "previewLiam", mine: false }],
  },
  {
    id: "design",
    nameKey: "designTeam",
    initials: "DT",
    av: "av-4",
    previewKey: "previewDesign",
    timeKey: "timeYday",
    unread: 5,
    group: true,
    members: 6,
    memberIds: ["sofia", "liam", "emma", "noah", "ava"],
    admins: ["me"],
    sendMode: "all",
    messages: [
      { id: "d1", key: "previewDesign", mine: false },
      { id: "d2", key: "reviewing", mine: true, receipt: "delivered" },
    ],
  },
  {
    id: "emma",
    name: "Emma Wilson",
    initials: "EW",
    av: "av-5",
    handle: "@emma",
    previewKey: "previewEmma",
    timeKey: "timeYday",
    unread: 0,
    online: true,
    presence: "busy",
    messages: [{ id: "e1", key: "previewEmma", mine: false }],
  },
  {
    id: "noah",
    name: "Noah Kim",
    initials: "NK",
    av: "av-7",
    handle: "@noah",
    previewKey: "previewNoah",
    timeKey: "timeMon",
    unread: 0,
    presence: "invisible",
    messages: [{ id: "n1", key: "previewNoah", mine: false }],
  },
  {
    id: "ava",
    name: "Ava Chen",
    initials: "AC",
    av: "av-6",
    handle: "@ava",
    previewKey: "previewAva",
    timeKey: "timeMon",
    unread: 0,
    online: true,
    presence: "online",
    messages: [{ id: "a1", key: "previewAva", mine: true, receipt: "read" }],
  },
  {
    id: "family",
    nameKey: "familyGroup",
    initials: "FG",
    av: "av-1",
    previewKey: "previewFamily",
    timeKey: "timeSun",
    unread: 0,
    group: true,
    members: 6,
    memberIds: ["sofia", "liam", "emma", "noah", "ava"],
    admins: ["me"],
    sendMode: "all",
    messages: [{ id: "f1", key: "previewFamily", mine: false }],
  },
  {
    id: "secret",
    nameKey: "privateName",
    initials: "🔒",
    av: "av-3",
    previewKey: "previewPrivate",
    timeKey: "timeYday",
    unread: 0,
    private: true,
    messages: [{ id: "p1", key: "previewPrivate", mine: false }],
  },
];

const SKINS = [
  { id: "owl", name: "skinOwl" as const, price: 0, src: "/skins/owl.jpg", clip: "/skins/owl.mp4" },
  { id: "lynx", name: "skinLynx" as const, price: 0, src: "/skins/lynx.jpg", clip: "/skins/lynx.mp4" },
  { id: "glow", name: "skinGlow" as const, price: 0, src: "/skins/glow.jpg", clip: "/skins/glow.mp4" },
  { id: "draco", name: "skinDraco" as const, price: 0, src: "/skins/draco.jpg", clip: "/skins/draco.mp4" },
  { id: "hare", name: "skinHare" as const, price: 0, src: "/skins/hare.jpg", clip: "/skins/hare.mp4" },
  { id: "cat", name: "skinCat" as const, price: 0, src: "/skins/cat.jpg", clip: "/skins/cat.mp4" },
  { id: "panda", name: "skinPanda" as const, price: 0, src: "/skins/panda.jpg", clip: "/skins/panda.mp4" },
  { id: "sloth", name: "skinSloth" as const, price: 0, src: "/skins/sloth.jpg", clip: "/skins/sloth.mp4" },
  { id: "bear", name: "skinBear" as const, price: 0, src: "/skins/bear.jpg", clip: "/skins/bear.mp4" },
  { id: "fox", name: "skinFox" as const, price: 0, src: "/skins/fox.jpg", clip: "/skins/fox.mp4" },
  { id: "wolf", name: "skinWolf" as const, price: 0, src: "/skins/wolf.jpg", clip: "/skins/wolf.mp4" },
  { id: "tiger", name: "skinTiger" as const, price: 0, src: "/skins/tiger.jpg", clip: "/skins/tiger.mp4" },
];
const SKIN_IDS = SKINS.map((item) => item.id);

type BackupKind = "full" | "chats";
type BackupFile = {
  v: 1;
  app: "fulgorchat";
  kind: BackupKind;
  at: number;
  chats: Chat[];
  settings?: {
    lang?: string;
    accent?: string;
    soundIn?: boolean;
    soundOut?: boolean;
    vibrateOn?: boolean;
    enterSends?: boolean;
    textScale?: "s" | "m" | "l";
    bubbleOpacity?: number;
    themeId?: string;
    wall?: string;
    walls?: Record<string, string>;
    voiceId?: string;
    skinId?: string;
    owned?: string[];
    statuses?: StatusItem[];
  };
};

async function fileToData(url: string) {
  if (url.startsWith("data:")) return url.length < 900_000 ? url : undefined;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    if (blob.size > 700_000) return undefined;
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? "") || undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

async function packChats(source: Chat[], withFiles: boolean) {
  const packed: Chat[] = [];
  for (const chat of source) {
    const messages: Msg[] = [];
    for (const message of chat.messages) {
      // Visualizza una volta: il media non entra mai in backup/export.
      const mediaUrl = message.viewOnce ? undefined : message.mediaUrl && withFiles ? await fileToData(message.mediaUrl) : undefined;
      messages.push({ ...message, mediaUrl, fresh: false });
    }
    packed.push({ ...chat, messages });
  }
  return packed;
}

function encodeBackup(data: BackupFile) {
  const light: BackupFile = {
    ...data,
    chats: data.chats.map((chat) => ({
      ...chat,
      messages: chat.messages.slice(-24).map((message) => ({ ...message, mediaUrl: undefined })),
    })),
    settings: data.settings
      ? { ...data.settings, statuses: data.settings.statuses?.map((item) => ({ ...item, image: undefined, video: undefined })) }
      : undefined,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(light));
  let bin = "";
  bytes.forEach((byte) => {
    bin += String.fromCharCode(byte);
  });
  return `FC1:${btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
}

function decodeBackup(text: string): BackupFile | null {
  const raw = text.trim();
  let json = raw;
  if (raw.startsWith("FC1:")) {
    try {
      const b64 = raw.slice(4).replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
      json = new TextDecoder().decode(Uint8Array.from(bin, (char) => char.charCodeAt(0)));
    } catch {
      return null;
    }
  }
  try {
    const data = JSON.parse(json) as BackupFile;
    if (data?.app !== "fulgorchat" || data.v !== 1 || !Array.isArray(data.chats)) return null;
    return data;
  } catch {
    return null;
  }
}

type Screen = "chats" | "calls" | "thread" | "contacts" | "wallet" | "send" | "settings" | "language" | "theme" | "themes" | "agent" | "store" | "group" | "backup" | "prefs" | "info" | "starred" | "broadcast" | "community";
type PrefsPage = "profile" | "phone" | "privacy" | "security" | "private" | "blocked" | "limits" | "storage" | "help" | "terms" | "logout" | "receive" | "tones" | "wallpaper";

type ToneId = "default" | "chime" | "ping" | "soft";
const TONES: { id: ToneId; key: CopyKey; seq: number[] }[] = [
  { id: "default", key: "toneDefault", seq: [880] },
  { id: "chime", key: "toneChime", seq: [660, 880, 1320] },
  { id: "ping", key: "tonePing", seq: [1200, 1200] },
  { id: "soft", key: "toneSoft", seq: [440] },
];

type MediaQuality = "auto" | "high" | "saver";
const MEDIA_QUALITIES: MediaQuality[] = ["auto", "high", "saver"];

function mediaQualityLabel(q: MediaQuality, t: (k: CopyKey) => string): string {
  if (q === "high") return t("mediaQualityHigh");
  if (q === "saver") return t("mediaQualitySaver");
  return t("mediaQualityAuto");
}

// Ridimensiona un'immagine a maxDim px (lato lungo) e restituisce un data URL JPEG.
async function downscaleImage(file: File, maxDim: number): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1) return undefined;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return undefined;
  }
}
type TabId = "chats" | "calls" | "contacts" | "wallet" | "group" | "broadcast";

function playWithPulse(bytes: Uint8Array, onLevel: (level: number) => void) {
  let ctx: AudioContext | null = null;
  let source: AudioBufferSourceNode | null = null;
  let raf = 0;
  let stopped = false;
  const done = (async () => {
    ctx = new AudioContext();
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    const buffer = await ctx.decodeAudioData(copy);
    if (stopped) return "stopped" as const;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.35;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const data = new Uint8Array(analyser.fftSize);
    let smooth = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = (data[i]! - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      const target = Math.max(0, Math.min(1, (rms - 0.015) * 6));
      smooth = smooth * 0.45 + target * 0.55;
      onLevel(smooth);
      raf = requestAnimationFrame(tick);
    };
    await ctx.resume();
    if (stopped) return "stopped" as const;
    if (ctx.state !== "running") return "blocked" as const;
    source.start();
    tick();
    await new Promise<void>((resolve) => {
      source!.onended = () => resolve();
    });
    return "ok" as const;
  })().finally(() => {
    cancelAnimationFrame(raf);
    onLevel(0);
    void ctx?.close();
  });
  return {
    done,
    stop: () => {
      stopped = true;
      try {
        source?.stop();
      } catch {
        /* already ended */
      }
    },
  };
}

let deviceKey: CryptoKey | null = null;

function bytesToB64(bytes: Uint8Array) {
  let bin = "";
  bytes.forEach((byte) => {
    bin += String.fromCharCode(byte);
  });
  return btoa(bin);
}

function b64ToBytes(value: string) {
  const bin = atob(value);
  return Uint8Array.from(bin, (char) => char.charCodeAt(0));
}

async function ensureDeviceKey() {
  if (deviceKey) return deviceKey;
  const saved = localStorage.getItem("fc-secret");
  const raw = saved ? b64ToBytes(saved) : crypto.getRandomValues(new Uint8Array(32));
  if (!saved) localStorage.setItem("fc-secret", bytesToB64(raw));
  deviceKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return deviceKey;
}

async function sealText(text: string) {
  const key = await ensureDeviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return bytesToB64(packed);
}

async function openText(packed: string) {
  const key = await ensureDeviceKey();
  const raw = b64ToBytes(packed);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, key, raw.slice(12));
  return new TextDecoder().decode(plain);
}

// Unità minime: 1 Fulgor = 100.000.000 unità, come il wallet v3.2 (to_units/ful).
// I saldi sono interi in unità minime: niente arrotondamenti in virgola mobile.
const COIN = 100_000_000;
const COIN_PRICES = { fulgor: 0.05, fluxus: 0.02, usdt: 1, usdc: 1, usds: 1, usde: 1, dai: 1, rlusd: 1, pyusd: 1 } as const;
const TICKERS: Record<CoinId, string> = { fulgor: "FULGOR", fluxus: "FLX", usdt: "USDT", usdc: "USDC", usds: "USDS", usde: "USDe", dai: "DAI", rlusd: "RLUSD", pyusd: "PYUSD" };
type CoinId = "fulgor" | "fluxus" | "usdt" | "usdc" | "usds" | "usde" | "dai" | "rlusd" | "pyusd";
type StableId = "usdt" | "usdc" | "usds" | "usde" | "dai" | "rlusd" | "pyusd";
// Stablecoin a $1: nomi visualizzati non tradotti (marchi).
const STABLE_META: { id: StableId; ticker: string; full: string }[] = [
  { id: "usdt", ticker: "USDT", full: "Tether" },
  { id: "usdc", ticker: "USDC", full: "USD Coin" },
  { id: "usds", ticker: "USDS", full: "Sky Dollar" },
  { id: "usde", ticker: "USDe", full: "Ethena USDe" },
  { id: "dai", ticker: "DAI", full: "Dai" },
  { id: "rlusd", ticker: "RLUSD", full: "Ripple USD" },
  { id: "pyusd", ticker: "PYUSD", full: "PayPal USD" },
];

// Normalizza un importo digitato (max 8 decimali, come la divisibilità di Fulgor).
function sanitizeAmount(v: string): string {
  const clean = v.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const firstDot = clean.indexOf(".");
  const head = firstDot < 0 ? clean : clean.slice(0, firstDot + 1) + clean.slice(firstDot + 1).replace(/\./g, "");
  const dot = head.indexOf(".");
  if (dot >= 0) return head.slice(0, dot + 9);
  return head.slice(0, 10);
}

function toUnits(amount: string): number {
  const v = Number(amount);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.round(v * COIN);
}
function fromUnits(units: number): number {
  return units / COIN;
}
function fmtUnits(units: number): string {
  return fromUnits(units).toLocaleString(undefined, { maximumFractionDigits: 8 });
}
function fmtUsd(units: number, price: number): string {
  return (fromUnits(units) * price).toFixed(2);
}

// Tasso demo della regola del progetto (20% dei 5 Fluxus per blocco ai detentori
// di Fulgor): 0,5 FLX all'ora ogni 100 FULGOR detenuti. Con 1250 FULGOR sono
// ~6,25 FLX all'ora. Restituisce unità minime al secondo; con 0 FULGOR è 0.
function fluxAccrualRatePerSecond(balanceUnits: number): number {
  if (balanceUnits <= 0) return 0;
  return (balanceUnits / (100 * COIN)) * 0.5 * COIN / 3600;
}

// Carta Fulgor (demo): monete fiat in centesimi interi, cambio fisso demo.
type MoneyId = CoinId | "eur" | "usd";
const EUR_USD = 1.08; // tasso demo fisso: 1 EUR = 1,08 USD
type CardHistoryEntry = {
  id: string;
  kind: "convert" | "spend";
  fromId: MoneyId;
  fromAmount: number; // unità minime per le crypto, centesimi per EUR/USD
  toId?: MoneyId;
  toAmount?: number;
  at: number;
};

// Carta collegata (demo, modello Satispay/PayPal): la carta della banca
// dell'utente, collegata all'app. Solo carta di test, mai numeri reali.
type LinkedCard = { last4: string; holder: string; bank: string; balanceCents: number };
type LinkedHistoryEntry = { id: string; kind: "pay" | "topup"; amountCents: number; label?: string; at: number };

/** Valore in USD di un importo (unità minime per le crypto, centesimi per EUR/USD). */
function moneyUsdValue(id: MoneyId, amountMinor: number): number {
  if (id === "eur") return (amountMinor / 100) * EUR_USD;
  if (id === "usd") return amountMinor / 100;
  return fromUnits(amountMinor) * COIN_PRICES[id];
}

/** Converte un importo da una moneta all'altra passando per USD (unità minime/centesimi interi). */
function convertAmount(from: MoneyId, to: MoneyId, amountMinor: number): number {
  const usd = moneyUsdValue(from, amountMinor);
  if (to === "eur") return Math.round((usd / EUR_USD) * 100);
  if (to === "usd") return Math.round(usd * 100);
  return Math.round((usd / COIN_PRICES[to]) * COIN);
}

function fmtFiat(cents: number, cur: "eur" | "usd"): string {
  const v = (cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return cur === "eur" ? `€${v}` : `$${v}`;
}

/** Etichetta di un importo (unità minime per le crypto, centesimi per EUR/USD). */
function moneyLabel(id: MoneyId, amountMinor: number): string {
  if (id === "eur") return fmtFiat(amountMinor, "eur");
  if (id === "usd") return fmtFiat(amountMinor, "usd");
  return `${fmtUnits(amountMinor)} ${TICKERS[id]}`;
}

const MONEY_OPTIONS: { id: MoneyId; label: string }[] = [
  { id: "fulgor", label: "FULGOR" },
  { id: "fluxus", label: "FLX" },
  ...STABLE_META.map((s) => ({ id: s.id as MoneyId, label: s.ticker })),
  { id: "eur", label: "EUR" },
  { id: "usd", label: "USD" },
];
function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}
async function sha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Indirizzo testnet, stesso schema del wallet v3.2: "tful1" + sha256(chiave pubblica)[:38] + checksum.
async function addressFromPubKey(pubRaw: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await sha256Hex(pubRaw);
  const check = (await sha256Hex(new TextEncoder().encode(digest))).slice(0, 6);
  return `tful1${digest.slice(0, 38)}${check}`;
}
async function ensureKeyAddress(): Promise<string | null> {
  try {
    const saved = localStorage.getItem("fc-key");
    if (saved) {
      const parsed = JSON.parse(saved) as { pubHex?: string };
      if (parsed.pubHex) return await addressFromPubKey(hexToBytes(parsed.pubHex));
    }
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const privJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const pubHex = [...pubRaw].map((b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("fc-key", JSON.stringify({ pubHex, priv: privJwk }));
    return await addressFromPubKey(pubRaw);
  } catch {
    return null;
  }
}
function bufToB64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  bytes.forEach((b) => {
    s += String.fromCharCode(b);
  });
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function b64urlToBuf(s: string): Uint8Array<ArrayBuffer> {
  const norm = s.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(norm + "=".repeat((4 - (norm.length % 4)) % 4));
  const bytes: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
// Conferma biometrica reale: la prima volta registra una credenziale sull'autenticatore
// del dispositivo (Face ID / impronta sul telefono, chiave di sicurezza su desktop),
// poi ogni invio richiede un'asserzione con verifica dell'utente. La cerimonia stessa
// è la verifica: se non c'è nessun autenticatore, l'invio resta bloccato.
async function bioVerify(): Promise<{ ok: boolean; reason?: "unavailable" | "cancelled" | "failed" }> {
  try {
    if (!window.PublicKeyCredential || !navigator.credentials) return { ok: false, reason: "unavailable" };
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const stored = localStorage.getItem("fc-bio");
    if (!stored) {
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "FulgorChat" },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "fulgor", displayName: "Fulgor" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          authenticatorSelection: { userVerification: "required" },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;
      if (!cred) return { ok: false, reason: "cancelled" };
      localStorage.setItem("fc-bio", JSON.stringify({ id: bufToB64url(cred.rawId) }));
      return { ok: true };
    }
    const { id } = JSON.parse(stored) as { id: string };
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: "public-key", id: b64urlToBuf(id) }],
        userVerification: "required",
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    return assertion ? { ok: true } : { ok: false, reason: "cancelled" };
  } catch (e) {
    if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "AbortError")) return { ok: false, reason: "cancelled" };
    if (e instanceof DOMException && e.name === "NotSupportedError") return { ok: false, reason: "unavailable" };
    return { ok: false, reason: "failed" };
  }
}

function Home() {
  const [lang, setLang] = useState<LangId>("it");
  const [accent, setAccent] = useState("#e2b657");
  const [themeId, setThemeId] = useState(DEFAULT_THEME_ID);
  const [screen, setScreen] = useState<Screen>("chats");
  const [tab, setTab] = useState<TabId>("chats");
  const [chats, setChats] = useState<Chat[]>(SEED);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [spoilerOn, setSpoilerOn] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [coin, setCoin] = useState<CoinId>("fulgor");
  const [note, setNote] = useState("");
  // Saldi demo: il valore iniziale è quello salvato in fc-balances (se c'è),
  // così il primo render — e il primo tick dell'accrual Fluxus — usano già
  // il saldo reale invece del seed.
  function savedBalance(key: string, fallback: number): number {
    try {
      const raw = localStorage.getItem("fc-balances");
      if (raw) {
        const saved = JSON.parse(raw) as Record<string, unknown>;
        if (typeof saved[key] === "number") return saved[key];
      }
    } catch {
      /* ignore */
    }
    return fallback;
  }
  const [balance, setBalance] = useState(() => savedBalance("balance", 1250 * COIN));
  const [flux, setFlux] = useState(() => savedBalance("flux", 840 * COIN));
  const [usdt, setUsdt] = useState(() => savedBalance("usdt", 320 * COIN));
  const [usdc, setUsdc] = useState(() => savedBalance("usdc", 180 * COIN));
  const [usds, setUsds] = useState(() => savedBalance("usds", 250 * COIN));
  const [usde, setUsde] = useState(() => savedBalance("usde", 150 * COIN));
  const [dai, setDai] = useState(() => savedBalance("dai", 200 * COIN));
  const [rlusd, setRlusd] = useState(() => savedBalance("rlusd", 100 * COIN));
  const [pyusd, setPyusd] = useState(() => savedBalance("pyusd", 120 * COIN));
  const stableBalances = useMemo(
    () => ({ usdt, usdc, usds, usde, dai, rlusd, pyusd }),
    [usdt, usdc, usds, usde, dai, rlusd, pyusd],
  );
  const books = useMemo(() => ({ fulgor: balance, fluxus: flux, ...stableBalances }), [balance, flux, stableBalances]);
  function setStableBalance(id: StableId, value: number) {
    if (id === "usdt") setUsdt(value);
    else if (id === "usdc") setUsdc(value);
    else if (id === "usds") setUsds(value);
    else if (id === "usde") setUsde(value);
    else if (id === "dai") setDai(value);
    else if (id === "rlusd") setRlusd(value);
    else setPyusd(value);
  }
  function deductCoin(id: CoinId, units: number) {
    if (id === "fulgor") setBalance((b) => b - units);
    else if (id === "fluxus") setFlux((f) => f - units);
    else setStableBalance(id, books[id] - units);
  }
  // Fluxus maturati per chi detiene Fulgor (regola del progetto, simulazione:
  // 0,5 FLX all'ora ogni 100 FULGOR detenuti). Persiste in fc-fluxus-accrual.
  const [accrual, setAccrual] = useState<{ lastAt: number; pendingUnits: number }>(() => {
    try {
      const raw = localStorage.getItem("fc-fluxus-accrual");
      if (raw) {
        const data = JSON.parse(raw) as { lastAt: number; pendingUnits: number };
        if (typeof data.lastAt === "number" && typeof data.pendingUnits === "number") return data;
      }
    } catch {
      /* ignore */
    }
    return { lastAt: Date.now(), pendingUnits: 0 };
  });
  const [backupOpen, setBackupOpen] = useState(false);
  const [channelFollow, setChannelFollow] = useState(() => {
    try {
      return localStorage.getItem("fc-channel-follow") !== "0";
    } catch {
      return true;
    }
  });
  // Community: record in fc-communities (gruppi membri via Chat.communityId).
  const [communities, setCommunities] = useState<Community[]>(() => {
    try {
      const raw = localStorage.getItem("fc-communities");
      if (raw) {
        const saved = JSON.parse(raw) as Community[];
        if (Array.isArray(saved)) return saved.filter((c) => c && typeof c.id === "string" && typeof c.name === "string" && Array.isArray(c.groupIds));
      }
    } catch {
      /* ignore */
    }
    return [];
  });
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null);
  // Carta Fulgor (demo): saldi fiat in centesimi, storico, stato Google Wallet simulato.
  const [fiat, setFiat] = useState<{ eur: number; usd: number }>(() => {
    try {
      const raw = localStorage.getItem("fc-fiat");
      if (raw) {
        const data = JSON.parse(raw) as { eur: number; usd: number };
        if (typeof data.eur === "number" && typeof data.usd === "number") return data;
      }
    } catch {
      /* ignore */
    }
    return { eur: 5000, usd: 5000 };
  });
  const [cardHistory, setCardHistory] = useState<CardHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem("fc-card-history");
      if (raw) {
        const data = JSON.parse(raw) as CardHistoryEntry[];
        if (Array.isArray(data)) return data;
      }
    } catch {
      /* ignore */
    }
    return [];
  });
  const [cardAdded, setCardAdded] = useState(() => {
    try {
      return localStorage.getItem("fc-card-added") === "1";
    } catch {
      return false;
    }
  });
  const [pendingConvert, setPendingConvert] = useState<{ from: MoneyId; to: MoneyId; amountMinor: number } | null>(null);
  // Carta collegata (demo): carta di test della banca, con saldo conto e storico.
  const [linkedCard, setLinkedCard] = useState<LinkedCard | null>(() => {
    try {
      const raw = localStorage.getItem("fc-linked-card");
      if (raw) {
        const data = JSON.parse(raw) as LinkedCard;
        if (data && typeof data.balanceCents === "number") return data;
      }
    } catch {
      /* ignore */
    }
    return null;
  });
  const [linkedHistory, setLinkedHistory] = useState<LinkedHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem("fc-linked-history");
      if (raw) {
        const data = JSON.parse(raw) as LinkedHistoryEntry[];
        if (Array.isArray(data)) return data;
      }
    } catch {
      /* ignore */
    }
    return [];
  });
  // Messaggi programmati (long-press su Invia): coda in localStorage.
  const [scheduled, setScheduled] = useState<ScheduledMsg[]>(() => {
    try {
      const raw = localStorage.getItem("fc-scheduled");
      if (raw) {
        const data = JSON.parse(raw) as unknown;
        if (Array.isArray(data))
          return data.filter(
            (s): s is ScheduledMsg =>
              !!s && typeof s === "object" && typeof (s as ScheduledMsg).id === "string" && typeof (s as ScheduledMsg).chatId === "string" && typeof (s as ScheduledMsg).text === "string" && typeof (s as ScheduledMsg).at === "number",
          );
      }
    } catch {
      /* ignore */
    }
    return [];
  });
  // Ref sincrono per l'intervallo di purge (chiusura con deps []).
  const scheduledRef = useRef(scheduled);
  scheduledRef.current = scheduled;
  const [paySource, setPaySource] = useState<"wallet" | "card">("wallet");
  const [meName, setMeName] = useState("Guido");
  const [meAbout, setMeAbout] = useState("");
  const [mePhone, setMePhone] = useState("+39 333 000 0000");
  const [mePhoto, setMePhoto] = useState("");
  const [lastSeen, setLastSeen] = useState<PrivacyLevel>("all");
  const [myPresence, setMyPresence] = useState<Presence>("online");
  const [receipts, setReceipts] = useState(true);
  const [photoPrivacy, setPhotoPrivacy] = useState<PrivacyLevel>("all");
  const [aboutPrivacy, setAboutPrivacy] = useState<PrivacyLevel>("all");
  const [statusPrivacy, setStatusPrivacy] = useState<PrivacyLevel>("all");
  const [twoStepPin, setTwoStepPin] = useState<string | null>(null);
  const [appLock, setAppLock] = useState<"off" | "pin" | "bio">("off");
  const [locked, setLocked] = useState(false);
  const [tone, setTone] = useState<ToneId>("default");
  const [mediaQuality, setMediaQuality] = useState<MediaQuality>("auto");
  const [dataStats, setDataStats] = useState({ sent: 0, received: 0, mediaBytes: 0 });
  const [autoBackup, setAutoBackup] = useState(false);
  const [autoBackupAt, setAutoBackupAt] = useState<number | null>(null);
  // Icona Mercato crypto in lista chat (default ON; si nasconde dalle Impostazioni).
  const [showMarket, setShowMarket] = useState(true);
  const [marketOpen, setMarketOpen] = useState(false);
  // Trasparenza fumetti (0.2–1, default 1 = opachi).
  const [bubbleOpacity, setBubbleOpacity] = useState(1);
  const [notifMsg, setNotifMsg] = useState(true);
  const [notifGroup, setNotifGroup] = useState(true);
  const [notifCall, setNotifCall] = useState(true);
  const [notifIn, setNotifIn] = useState(true);
  const [spendMax, setSpendMax] = useState(500);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [address, setAddress] = useState("");
  const [prefsPage, setPrefsPage] = useState<PrefsPage>("profile");
  const receiptsRef = useRef(true);
  receiptsRef.current = receipts;
  const balanceRef = useRef(balance);
  balanceRef.current = balance;
  const [bioOpen, setBioOpen] = useState(false);
  // Pagamento in attesa di conferma biometrica: richiesta di pagamento, quota di una spesa divisa o versamento in una cassa comune.
  const [pendingPay, setPendingPay] = useState<{ kind: "request" | "split" | "pot"; messageId: string; coin: CoinId; units: number; memberId?: string } | null>(null);
  // Regalo con biglietto in attesa di conferma biometrica: addebitato all'invio come un pagamento normale.
  const [pendingGift, setPendingGift] = useState<{ coin: CoinId; units: number; design: GiftDesign; message: string } | null>(null);
  // Paga di persona con QR: fogli/schermate QR e pagamento via QR in attesa di conferma biometrica.
  const [qrShowOpen, setQrShowOpen] = useState(false);
  const [qrScanOpen, setQrScanOpen] = useState(false);
  const [qrConfirm, setQrConfirm] = useState<{ addr: string; coin: CoinId; units: number | null } | null>(null);
  const [pendingQrPay, setPendingQrPay] = useState<{ addr: string; coin: CoinId; units: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sendBack, setSendBack] = useState<Screen>("wallet");
  const [storeBack, setStoreBack] = useState<Screen>("settings");
  const [autoDownload, setAutoDownload] = useState(true);
  // Init lazy da localStorage: con il doppio mount degli effetti in dev (StrictMode)
  // l'effect di caricamento arriverebbe dopo la prima scrittura di persistenza e le flag
  // salvate verrebbero azzerate al reload. L'init lazy rende il primo render già corretto.
  const [flags, setFlags] = useState<Record<string, ChatFlag>>(() => {
    try {
      const raw = localStorage.getItem("fc-flags");
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object") return sweepMutedFlags(parsed as Record<string, ChatFlag>);
      }
    } catch {
      /* keep empty */
    }
    return {};
  });
  // Chat bloccate con il lucchetto app (id chat) — da non confondere con i contatti bloccati (`blocked`).
  const [lockedChatIds, setLockedChatIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("fc-locked-chats");
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) return parsed.filter((id) => typeof id === "string");
      }
    } catch {
      /* keep empty */
    }
    return [];
  });
  // La cartella delle chat bloccate è stata sbloccata in questa sessione (auth PIN/biometria già fatta).
  const [lockedUnlocked, setLockedUnlocked] = useState(false);
  // Schermata di autenticazione (PIN/biometria) per aprire la cartella delle chat bloccate.
  const [lockedAuthOpen, setLockedAuthOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [forwardText, setForwardText] = useState<string | null>(null);
  const [forwardSourceId, setForwardSourceId] = useState<string | null>(null);
  // Deep link aperto all'avvio (?join=<id gruppo> o ?call=<codice>):
  // risolto nell'effect di caricamento, mostrato come foglio.
  type DeepLink = { kind: "join"; id: string; found: boolean } | { kind: "call"; code: string; foundAt?: number };
  const [deepLink, setDeepLink] = useState<DeepLink | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [soundIn, setSoundIn] = useState(true);
  const [soundOut, setSoundOut] = useState(true);
  const [vibrateOn, setVibrateOn] = useState(true);
  const [enterSends, setEnterSends] = useState(true);
  const [textScale, setTextScale] = useState<"s" | "m" | "l">("m");
  const [wall, setWall] = useState(() => {
    try {
      return localStorage.getItem("fc-wall") ?? "";
    } catch {
      return "";
    }
  });
  const [walls, setWalls] = useState<Record<string, string>>({});
  const [voiceId, setVoiceId] = useState("eve");
  const [skinId, setSkinId] = useState(() => {
    try {
      const s = localStorage.getItem("fc-skin");
      return s && SKIN_IDS.includes(s) ? s : "owl";
    } catch {
      return "owl";
    }
  });
  const [statuses, setStatuses] = useState<StatusItem[]>(SEED_STATUS);
  const [statusView, setStatusView] = useState<string | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [statusColor, setStatusColor] = useState("#143028");
  const [statusImage, setStatusImage] = useState("");
  const [statusVideo, setStatusVideo] = useState("");
  const [showLongPressHint, setShowLongPressHint] = useState(() => {
    try {
      return localStorage.getItem("fc-hint-longpress") !== "1";
    } catch {
      return true;
    }
  });

  function dismissLongPressHint() {
    setShowLongPressHint(false);
    try {
      localStorage.setItem("fc-hint-longpress", "1");
    } catch {
      /* ignore */
    }
  }
  const [owned, setOwned] = useState<string[]>(["owl"]);
  const [pendingSkin, setPendingSkin] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [call, setCall] = useState<{ video: boolean; primaryId: string; participantIds: string[]; incoming?: boolean } | null>(null);
  const [callLog, setCallLog] = useState<CallLog[]>([]);
  const [callLinks, setCallLinks] = useState<CallLink[]>([]);
  const [incoming, setIncoming] = useState<{ chatId: string; video: boolean } | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const speechStop = useRef<(() => void) | null>(null);
  const [pulse, setPulse] = useState(0);
  const speakGen = useRef(0);

  const t = (key: CopyKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const meta = LANGUAGES.find((l) => l.id === lang)!;
  const theme = themeById(themeId);

  // ── Chat vera (lotto 2) ──────────────────────────────────────────────
  // Con auth OFF `useCurrentUserState()` restituisce l'utente dev di
  // fallback: NON è un utente vero, quindi la modalità reale resta spenta
  // e l'app si comporta esattamente come oggi (demo locale).
  const { user: authUser, isPending: authPending } = useCurrentUserState();
  const signedIn = authEnabled && !authPending && !!authUser && !authUser.isDevFallback;
  // Scelta esplicita dell'utente in Impostazioni (fc-prefs): null = mai
  // scelta → reale quando si è dentro, demo quando si è fuori.
  const [demoPref, setDemoPref] = useState<boolean | null>(null);
  const [realChats, setRealChats] = useState<Chat[]>([]);
  const [realProfile, setRealProfile] = useState<RealProfile | null>(null);
  const [realProfileState, setRealProfileState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  // E2EE: identità del dispositivo pronta (chiave generata + pubblicata).
  // Il badge E2EE in testata si mostra solo quando è vera.
  const [e2eeReady, setE2eeReady] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [typingByConv, setTypingByConv] = useState<Record<string, string>>({});
  const myUserIdRef = useRef("");
  const realChatsRef = useRef<Chat[]>([]);
  const peerIdByConvRef = useRef<Record<string, string>>({});
  const lastMarkedRef = useRef<Record<string, string>>({});
  useEffect(() => {
    realChatsRef.current = realChats;
  }, [realChats]);
  const realMode = signedIn && realProfileState === "ready" && realProfile?.onboarded === true && demoPref !== true;
  const viewChats = realMode ? realChats : chats;

  // Profilo reale: caricato una volta dopo l'accesso.
  useEffect(() => {
    if (!signedIn) {
      myUserIdRef.current = "";
      setRealProfile(null);
      setRealProfileState("idle");
      setRealChats([]);
      return;
    }
    let cancelled = false;
    setRealProfileState("loading");
    getMeFn()
      .then((me) => {
        if (cancelled) return;
        myUserIdRef.current = me.userId;
        setRealProfile(
          me.profile
            ? { ...me.profile, onboarded: me.onboarded }
            : { handle: "", displayName: "", avatar: null, onboarded: false },
        );
        setRealProfileState("ready");
      })
      .catch(() => {
        if (!cancelled) setRealProfileState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  // Ricarica la lista conversazioni reali (preserva i messaggi già aperti).
  async function refreshRealConversations() {
    const me = myUserIdRef.current;
    if (!me) return;
    try {
      const convs = await listServerConversations();
      const peerIds: Record<string, string> = {};
      for (const cv of convs) if (cv.peer) peerIds[cv.id] = cv.peer.userId;
      peerIdByConvRef.current = peerIds;
      const mapped = await Promise.all(
        convs.map((cv) => toChat(cv, me, t("sentPhoto"), t("e2eeUnreadable"))),
      );
      setRealChats((prev) => {
        const prevById = new Map(prev.map((c) => [c.id, c]));
        return mapped.map((m) => {
          const old = prevById.get(m.id);
          return old ? { ...m, messages: old.messages } : m;
        });
      });
    } catch {
      /* resta la lista precedente */
    }
  }

  // E2EE: all'ingresso in modalità reale genera l'identità del dispositivo
  // (se manca) e pubblica la chiave pubblica sul server.
  useEffect(() => {
    if (!realMode) return;
    let cancelled = false;
    ensureE2eeIdentity()
      .then(() => {
        if (!cancelled) setE2eeReady(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [realMode]);

  useEffect(() => {
    if (realMode) void refreshRealConversations();
  }, [realMode]);

  async function markRealRead(conversationId: string, upToMessageId: string) {
    if (lastMarkedRef.current[conversationId] === upToMessageId) return;
    lastMarkedRef.current[conversationId] = upToMessageId;
    try {
      await markServerRead({ data: { conversationId, upToMessageId } });
    } catch {
      /* riprova al prossimo giro */
    }
    setRealChats((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread: 0 } : c)));
  }

  // Fusione di un batch di sync nello stato locale (solo lettura di ref:
  // niente side-effect dentro gli updater, sicuri anche con StrictMode).
  // Fusione di un batch di sync nello stato locale. La decifratura E2EE è
  // asincrona: prima si decifrano tutti i messaggi nuovi (senza toccare lo
  // stato), poi la fusione usa updater funzionali sullo stato più fresco —
  // così due batch che si sovrappongono non perdono messaggi e i duplicati
  // (stesso id server) vengono scartati dentro l'updater.
  async function applySyncBatch(batch: SyncBatch) {
    const me = myUserIdRef.current;
    if (!me) return;
    if (batch.presence.length > 0) {
      setRealChats((prev) =>
        prev.map((c) => {
          const pid = peerIdByConvRef.current[c.id];
          const p = pid ? batch.presence.find((x) => x.userId === pid) : undefined;
          return p ? { ...c, online: p.online } : c;
        }),
      );
    }
    const typing: Record<string, string> = {};
    for (const tp of batch.typing) typing[tp.conversationId] = tp.displayName ?? tp.handle ?? "";
    setTypingByConv(typing);
    if (batch.messages.length === 0 && batch.receipts.length === 0) return;
    if (batch.receipts.length > 0) {
      setRealChats((prev) =>
        prev.map((c) => {
          if (!batch.receipts.some((r) => r.conversationId === c.id)) return c;
          return {
            ...c,
            messages: c.messages.map((m) => {
              const r = batch.receipts.find((x) => x.messageId === m.id);
              return r && m.mine ? { ...m, receipt: r.status } : m;
            }),
          };
        }),
      );
    }
    if (batch.messages.length === 0) return;
    // 1) Decifratura (async, niente stato): anteprime incluse — `toMsg`
    // decifra già testo e citazione, quindi l'anteprima riusa `mapped.text`.
    const byId = new Map(realChatsRef.current.map((c) => [c.id, c]));
    const decrypted: {
      sm: SyncBatch["messages"][number];
      mapped: Msg;
      preview: string;
    }[] = [];
    let unknown = false;
    for (const sm of batch.messages) {
      const conv = byId.get(sm.conversationId);
      if (!conv) {
        unknown = true;
        continue;
      }
      if (conv.messages.some((m) => m.id === sm.id)) continue;
      const peerCtx = peerCtxOf(conv);
      const mapped = await toMsg(sm, me, peerCtx, { unreadable: t("e2eeUnreadable") });
      const preview =
        sm.kind === "image"
          ? t("sentPhoto")
          : sm.senderId === me
            ? (mapped.text ?? "")
            : `${sm.senderName ?? sm.senderHandle ?? ""}: ${mapped.text ?? ""}`.trim();
      decrypted.push({ sm, mapped, preview });
    }
    if (decrypted.length === 0) {
      if (unknown) void refreshRealConversations();
      return;
    }
    // 2) Fusione sincrona sullo stato fresco (updater puro: niente
    // side-effect dentro, sicuro anche con StrictMode).
    const toMark: { conversationId: string; messageId: string }[] = [];
    for (const { sm } of decrypted) {
      if (activeIdRef.current === sm.conversationId && sm.senderId !== me) {
        toMark.push({ conversationId: sm.conversationId, messageId: sm.id });
      }
    }
    setRealChats((prev) => {
      const prevById = new Map(prev.map((c) => [c.id, c]));
      const touched = new Set<string>();
      for (const { sm } of decrypted) {
        const conv = prevById.get(sm.conversationId);
        if (!conv || conv.messages.some((m) => m.id === sm.id)) continue;
        touched.add(sm.conversationId);
      }
      if (touched.size === 0) return prev;
      return prev.map((c) => {
        if (!touched.has(c.id)) return c;
        const incoming = decrypted.filter((d) => d.sm.conversationId === c.id);
        const fresh = incoming.filter((d) => !c.messages.some((m) => m.id === d.sm.id));
        if (fresh.length === 0) return c;
        const open = activeIdRef.current === c.id;
        const last = fresh[fresh.length - 1];
        const addedUnread = fresh.filter(
          (d) => d.sm.senderId !== me && !open,
        ).length;
        return {
          ...c,
          messages: [...c.messages, ...fresh.map((d) => d.mapped)],
          previewRaw: last.preview,
          timeRaw: new Date(last.sm.createdAtMs).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          unread: c.unread + addedUnread,
        };
      });
    });
    for (const m of toMark) void markRealRead(m.conversationId, m.messageId);
    if (unknown) void refreshRealConversations();
  }

  useRealtimeSync({ enabled: realMode, onBatch: applySyncBatch });

  // "Sta scrivendo" lato nostro: invia lo stato mentre si digita in una
  // chat reale, lo toglie dopo 3 s di inattività o all'invio.
  const typingTimerRef = useRef<number | null>(null);
  const typingSentRef = useRef(false);
  useEffect(() => {
    if (!realMode || !activeId || activeId.startsWith("pending:")) return;
    const conversationId = activeId;
    if (!draft.trim()) {
      if (typingSentRef.current) {
        typingSentRef.current = false;
        void setServerTyping({ data: { conversationId, typing: false } }).catch(() => undefined);
      }
      return;
    }
    if (!typingSentRef.current) {
      typingSentRef.current = true;
      void setServerTyping({ data: { conversationId, typing: true } }).catch(() => undefined);
    }
    if (typingTimerRef.current !== null) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      typingSentRef.current = false;
      void setServerTyping({ data: { conversationId, typing: false } }).catch(() => undefined);
    }, 3000);
    return () => {
      if (typingTimerRef.current !== null) window.clearTimeout(typingTimerRef.current);
    };
  }, [draft, activeId, realMode]);

  const active = viewChats.find((c) => c.id === activeId) ?? null;
  activeIdRef.current = activeId;

  useEffect(() => {
    const saved = localStorage.getItem("fc-lang");
    const savedAccent = localStorage.getItem("fc-accent");
    if (saved && isLang(saved)) setLang(saved);
    if (savedAccent) setAccent(savedAccent);
    const flag = (key: string, fallback: boolean) => localStorage.getItem(key) !== (fallback ? "0" : "1");
    setSoundIn(flag("fc-sound-in", true));
    setSoundOut(flag("fc-sound-out", true));
    setVibrateOn(flag("fc-vibrate", true));
    setEnterSends(localStorage.getItem("fc-enter") !== "0");
    setAutoDownload(localStorage.getItem("fc-auto") !== "0");
    const size = localStorage.getItem("fc-size");
    if (size === "s" || size === "m" || size === "l") setTextScale(size);
    const rawWalls = localStorage.getItem("fc-walls");
    if (rawWalls) {
      try {
        const parsed = JSON.parse(rawWalls) as unknown;
        if (parsed && typeof parsed === "object") {
          const next: Record<string, string> = {};
          for (const [key, value] of Object.entries(parsed)) {
            if (typeof value === "string" && value.length < 500_000) next[key] = value;
          }
          setWalls(next);
        }
      } catch {
        /* keep empty */
      }
    }
    const savedVoice = localStorage.getItem("fc-voice");
    if (savedVoice && /^[a-z0-9]{2,32}$/.test(savedVoice)) setVoiceId(savedVoice);
    const savedOwned = localStorage.getItem("fc-owned");
    if (savedOwned) {
      const ids = savedOwned.split(",").filter((id) => SKIN_IDS.includes(id));
      setOwned(Array.from(new Set(["owl", ...ids])));
    }
    void ensureKeyAddress().then((addr) => {
      if (addr) {
        localStorage.setItem("fc-addr", addr);
        setAddress(addr);
        return;
      }
      const old = localStorage.getItem("fc-addr");
      if (old) {
        setAddress(old);
        return;
      }
      const made = `fg1q${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      localStorage.setItem("fc-addr", made);
      setAddress(made);
    });
    try {
      const rawBalances = localStorage.getItem("fc-balances");
      if (rawBalances) {
        const saved = JSON.parse(rawBalances) as Record<string, unknown>;
        if (typeof saved.balance === "number") setBalance(saved.balance);
        if (typeof saved.flux === "number") setFlux(saved.flux);
        if (typeof saved.usdt === "number") setUsdt(saved.usdt);
        if (typeof saved.usdc === "number") setUsdc(saved.usdc);
        if (typeof saved.usds === "number") setUsds(saved.usds);
        if (typeof saved.usde === "number") setUsde(saved.usde);
        if (typeof saved.dai === "number") setDai(saved.dai);
        if (typeof saved.rlusd === "number") setRlusd(saved.rlusd);
        if (typeof saved.pyusd === "number") setPyusd(saved.pyusd);
      }
      const rawChats = localStorage.getItem("fc-chats");
      if (rawChats) {
        const savedChats = JSON.parse(rawChats) as Chat[];
        if (Array.isArray(savedChats) && savedChats.length > 0 && savedChats.every((c) => c && typeof c.id === "string" && Array.isArray(c.messages))) {
          // "Messaggi salvati" sempre presente in cima; se era stata archiviata
          // viene riportata nella lista principale.
          setChats(ensureSavedChat(savedChats));
          setFlags((prev) =>
            prev[SAVED_CHAT_ID]?.archive ? { ...prev, [SAVED_CHAT_ID]: { ...prev[SAVED_CHAT_ID], archive: false } } : prev,
          );
        }
      }
      const rawCalls = localStorage.getItem("fc-calls");
      if (rawCalls) {
        try {
          const savedCalls = JSON.parse(rawCalls) as CallLog[];
          if (Array.isArray(savedCalls)) setCallLog(savedCalls.filter((c) => c && typeof c.chatId === "string"));
        } catch {
          /* keep empty */
        }
      }
      const rawCallLinks = localStorage.getItem("fc-call-links");
      if (rawCallLinks) {
        try {
          const savedLinks = JSON.parse(rawCallLinks) as CallLink[];
          if (Array.isArray(savedLinks))
            setCallLinks(savedLinks.filter((l) => l && typeof l.url === "string" && typeof l.code === "string" && typeof l.at === "number").slice(0, 20));
        } catch {
          /* keep empty */
        }
      }
    } catch {
      /* keep defaults */
    }
    const rawPrefs = localStorage.getItem("fc-prefs");
    if (rawPrefs) {
      try {
        const savedPrefs = JSON.parse(rawPrefs) as Record<string, unknown>;
        if (typeof savedPrefs.name === "string") setMeName(savedPrefs.name);
        if (typeof savedPrefs.about === "string") setMeAbout(savedPrefs.about);
        if (typeof savedPrefs.phone === "string") setMePhone(savedPrefs.phone);
        const savedPhoto = localStorage.getItem("fc-photo");
        if (savedPhoto) setMePhoto(savedPhoto);
        if (typeof savedPrefs.lastSeen === "boolean") setLastSeen(savedPrefs.lastSeen ? "all" : "nobody");
        if (savedPrefs.lastSeen === "all" || savedPrefs.lastSeen === "contacts" || savedPrefs.lastSeen === "nobody") {
          setLastSeen(savedPrefs.lastSeen);
        }
        if (savedPrefs.presence === "online" || savedPrefs.presence === "away" || savedPrefs.presence === "busy" || savedPrefs.presence === "invisible") {
          setMyPresence(savedPrefs.presence);
        }
        if (typeof savedPrefs.receipts === "boolean") setReceipts(savedPrefs.receipts);
        if (typeof savedPrefs.photo === "boolean") setPhotoPrivacy(savedPrefs.photo ? "all" : "nobody");
        if (savedPrefs.photo === "all" || savedPrefs.photo === "contacts" || savedPrefs.photo === "nobody") {
          setPhotoPrivacy(savedPrefs.photo);
        }
        if (savedPrefs.aboutPrivacy === "all" || savedPrefs.aboutPrivacy === "contacts" || savedPrefs.aboutPrivacy === "nobody") {
          setAboutPrivacy(savedPrefs.aboutPrivacy);
        }
        if (savedPrefs.statusPrivacy === "all" || savedPrefs.statusPrivacy === "contacts" || savedPrefs.statusPrivacy === "nobody") {
          setStatusPrivacy(savedPrefs.statusPrivacy);
        }
        if (typeof savedPrefs.twoStepPin === "string" && /^\d{6}$/.test(savedPrefs.twoStepPin)) setTwoStepPin(savedPrefs.twoStepPin);
        if (savedPrefs.appLock === "pin" || savedPrefs.appLock === "bio") {
          setAppLock(savedPrefs.appLock);
          setLocked(true);
        }
        if (savedPrefs.tone === "default" || savedPrefs.tone === "chime" || savedPrefs.tone === "ping" || savedPrefs.tone === "soft") {
          setTone(savedPrefs.tone);
        }
        if (savedPrefs.mediaQuality === "auto" || savedPrefs.mediaQuality === "high" || savedPrefs.mediaQuality === "saver") {
          setMediaQuality(savedPrefs.mediaQuality);
        }
        if (typeof savedPrefs.autoBackup === "boolean") setAutoBackup(savedPrefs.autoBackup);
        if (typeof savedPrefs.autoBackupAt === "number") setAutoBackupAt(savedPrefs.autoBackupAt);
        if (typeof savedPrefs.showMarket === "boolean") setShowMarket(savedPrefs.showMarket);
        if (typeof savedPrefs.demoMode === "boolean") setDemoPref(savedPrefs.demoMode);
        if (typeof savedPrefs.bubbleOpacity === "number") setBubbleOpacity(clampBubbleOpacity(savedPrefs.bubbleOpacity));
        if (typeof savedPrefs.themeId === "string" && THEME_LIST.some((item) => item.id === savedPrefs.themeId)) setThemeId(savedPrefs.themeId);
        const rawStats = localStorage.getItem("fc-stats");
        if (rawStats) {
          try {
            const saved = JSON.parse(rawStats) as { sent?: unknown; received?: unknown; mediaBytes?: unknown };
            setDataStats({
              sent: typeof saved.sent === "number" ? saved.sent : 0,
              received: typeof saved.received === "number" ? saved.received : 0,
              mediaBytes: typeof saved.mediaBytes === "number" ? saved.mediaBytes : 0,
            });
          } catch {
            /* keep zeros */
          }
        }
        if (typeof savedPrefs.notifMsg === "boolean") setNotifMsg(savedPrefs.notifMsg);
        if (typeof savedPrefs.notifGroup === "boolean") setNotifGroup(savedPrefs.notifGroup);
        if (typeof savedPrefs.notifCall === "boolean") setNotifCall(savedPrefs.notifCall);
        if (typeof savedPrefs.notifIn === "boolean") setNotifIn(savedPrefs.notifIn);
        if (typeof savedPrefs.spendMax === "number") setSpendMax(savedPrefs.spendMax);
        if (Array.isArray(savedPrefs.blocked)) setBlocked(savedPrefs.blocked.filter((id) => typeof id === "string"));
      } catch {
        /* keep defaults */
      }
    }
    void ensureDeviceKey();
    void prepareAlerts();
    // Deep link (?join=<id gruppo> o ?call=<codice>): risolto subito con i
    // dati appena caricati, così il foglio sa già se il gruppo / il codice
    // esiste su questo dispositivo. La query viene poi tolta dall'URL.
    try {
      const params = new URLSearchParams(window.location.search);
      const joinId = params.get("join");
      const callCode = params.get("call");
      if (joinId || callCode) {
        let effChats: Chat[] = SEED;
        try {
          const raw = localStorage.getItem("fc-chats");
          if (raw) {
            const saved = JSON.parse(raw) as Chat[];
            if (Array.isArray(saved) && saved.length > 0 && saved.every((c) => c && typeof c.id === "string" && Array.isArray(c.messages))) {
              effChats = ensureSavedChat(saved);
            }
          }
        } catch {
          /* keep SEED */
        }
        if (joinId) {
          const target = effChats.find((c) => c.id === joinId);
          if (target && !target.group) {
            // Invito a una chat 1:1: aprila direttamente.
            openChat(joinId);
          } else {
            setDeepLink({ kind: "join", id: joinId, found: !!target });
          }
        } else if (callCode) {
          let foundAt: number | undefined;
          try {
            const rawLinks = localStorage.getItem("fc-call-links");
            if (rawLinks) {
              const links = JSON.parse(rawLinks) as CallLink[];
              if (Array.isArray(links)) foundAt = links.find((l) => l && l.code === callCode)?.at;
            }
          } catch {
            /* ignore */
          }
          setDeepLink({ kind: "call", code: callCode, foundAt });
        }
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Messaggi effimeri: ogni 30 secondi elimina i messaggi scaduti.
  // Stati: stessa cadenza, elimina gli stati più vecchi di 24 ore.
  // Posizione in tempo reale: stessa cadenza, chiude le condivisioni scadute
  // (il messaggio resta nello storico come "terminata").
  // Silenzi con durata: stessa cadenza, riattiva l'audio delle chat scadute.
  // Messaggi programmati: stessa cadenza, consegna quelli scaduti con il
  // normale appendMine (testo + flag silent se era silenzioso).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setFlags((prev) => sweepMutedFlags(prev, now));
      const due = scheduledRef.current.filter((s) => s.at <= now);
      if (due.length) {
        const dueIds = new Set(due.map((s) => s.id));
        setChats((prev) =>
          prev.map((c) => {
            const mine = due.filter((s) => s.chatId === c.id);
            if (!mine.length) return c;
            const msgs: Msg[] = mine.map((s) => ({
              id: `sch-${s.id}`,
              mine: true,
              text: s.text,
              silent: s.silent || undefined,
              receipt: "sent",
              fresh: true,
              sentAt: now,
              expiresAt: expiryFor(c),
            }));
            const last = msgs[msgs.length - 1];
            return {
              ...c,
              messages: [...c.messages, ...msgs],
              previewKey: undefined,
              previewRaw: last.text,
              timeRaw: t("today"),
              timeKey: undefined,
            };
          }),
        );
        setScheduled((prev) => prev.filter((s) => !dueIds.has(s.id)));
        if (due.some((s) => !s.silent)) feedback("out");
      }
      setChats((prev) => {
        let changed = false;
        const next = prev.map((c) => {
          const messages = c.messages.filter((m) => !m.expiresAt || m.expiresAt > now);
          const marked = messages.map((m) =>
            m.kind === "livelocation" && !m.liveEnded && m.liveUntil && m.liveUntil <= now ? { ...m, liveEnded: true } : m,
          );
          if (messages.length !== c.messages.length || marked.some((m, i) => m !== messages[i])) {
            changed = true;
            return { ...c, messages: marked };
          }
          return c;
        });
        return changed ? next : prev;
      });
      setStatuses((prev) => {
        const next = prev.filter((item) => now - item.at < 24 * 3600 * 1000);
        return next.length === prev.length ? prev : next;
      });
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const skipPrefs = useRef(true);
  useEffect(() => {
    if (skipPrefs.current) {
      skipPrefs.current = false;
      return;
    }
    localStorage.setItem(
      "fc-prefs",
      JSON.stringify({
        name: meName,
        about: meAbout,
        phone: mePhone,
        lastSeen,
        presence: myPresence,
        receipts,
        photo: photoPrivacy,
        aboutPrivacy,
        statusPrivacy,
        twoStepPin,
        appLock,
        tone,
        mediaQuality,
        autoBackup,
        autoBackupAt,
        showMarket,
        demoMode: demoPref,
        bubbleOpacity,
        themeId,
        notifMsg,
        notifGroup,
        notifCall,
        notifIn,
        spendMax,
        blocked,
      }),
    );
  }, [meName, meAbout, mePhone, lastSeen, myPresence, receipts, photoPrivacy, aboutPrivacy, statusPrivacy, twoStepPin, appLock, tone, mediaQuality, autoBackup, autoBackupAt, showMarket, demoPref, bubbleOpacity, themeId, notifMsg, notifGroup, notifCall, notifIn, spendMax, blocked]);

  const skipBalances = useRef(true);
  useEffect(() => {
    if (skipBalances.current) {
      skipBalances.current = false;
      return;
    }
    try {
      localStorage.setItem("fc-balances", JSON.stringify({ balance, flux, usdt, usdc, usds, usde, dai, rlusd, pyusd }));
    } catch {
      /* quota piena: i saldi restano in memoria per la sessione */
    }
  }, [balance, flux, usdt, usdc, usds, usde, dai, rlusd, pyusd]);

  // Maturazione Fluxus: il primo tick è immediato (così un reload dopo ore
  // accredita subito il maturato) e poi ogni 5 secondi il contatore è live.
  useEffect(() => {
    const accrue = () => {
      setAccrual((prev) => {
        const now = Date.now();
        const elapsedSec = Math.max(0, (now - prev.lastAt) / 1000);
        if (elapsedSec <= 0) return prev;
        const gained = fluxAccrualRatePerSecond(balanceRef.current) * elapsedSec;
        return { lastAt: now, pendingUnits: prev.pendingUnits + gained };
      });
    };
    accrue();
    const id = window.setInterval(accrue, 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("fc-fluxus-accrual", JSON.stringify(accrual));
    } catch {
      /* ignore */
    }
  }, [accrual]);

  useEffect(() => {
    try {
      localStorage.setItem("fc-channel-follow", channelFollow ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [channelFollow]);

  const skipCommunities = useRef(true);
  useEffect(() => {
    if (skipCommunities.current) {
      skipCommunities.current = false;
      return;
    }
    try {
      localStorage.setItem("fc-communities", JSON.stringify(communities));
    } catch {
      /* ignore */
    }
  }, [communities]);

  useEffect(() => {
    try {
      localStorage.setItem("fc-fiat", JSON.stringify(fiat));
    } catch {
      /* ignore */
    }
  }, [fiat]);

  useEffect(() => {
    try {
      localStorage.setItem("fc-card-history", JSON.stringify(cardHistory));
    } catch {
      /* ignore */
    }
  }, [cardHistory]);

  useEffect(() => {
    try {
      localStorage.setItem("fc-card-added", cardAdded ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [cardAdded]);

  useEffect(() => {
    try {
      if (linkedCard) localStorage.setItem("fc-linked-card", JSON.stringify(linkedCard));
      else localStorage.removeItem("fc-linked-card");
    } catch {
      /* ignore */
    }
  }, [linkedCard]);

  useEffect(() => {
    try {
      localStorage.setItem("fc-linked-history", JSON.stringify(linkedHistory));
    } catch {
      /* ignore */
    }
  }, [linkedHistory]);

  const skipChats = useRef(true);
  useEffect(() => {
    if (skipChats.current) {
      skipChats.current = false;
      return;
    }
    try {
      const light = chats.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.mediaUrl && (m.mediaUrl.startsWith("blob:") || m.mediaUrl.startsWith("data:")) ? { ...m, mediaUrl: undefined } : m,
        ),
      }));
      localStorage.setItem("fc-chats", JSON.stringify(light));
    } catch {
      /* quota piena: la cronologia resta in memoria per la sessione */
    }
  }, [chats]);

  const skipScheduled = useRef(true);
  useEffect(() => {
    if (skipScheduled.current) {
      skipScheduled.current = false;
      return;
    }
    try {
      localStorage.setItem("fc-scheduled", JSON.stringify(scheduled));
    } catch {
      /* ignore */
    }
  }, [scheduled]);

  const skipCalls = useRef(true);
  useEffect(() => {
    if (skipCalls.current) {
      skipCalls.current = false;
      return;
    }
    try {
      localStorage.setItem("fc-calls", JSON.stringify(callLog));
    } catch {
      /* ignore */
    }
  }, [callLog]);

  const skipCallLinks = useRef(true);
  useEffect(() => {
    if (skipCallLinks.current) {
      skipCallLinks.current = false;
      return;
    }
    try {
      localStorage.setItem("fc-call-links", JSON.stringify(callLinks));
    } catch {
      /* ignore */
    }
  }, [callLinks]);

  const skipStats = useRef(true);
  useEffect(() => {
    if (skipStats.current) {
      skipStats.current = false;
      return;
    }
    try {
      localStorage.setItem("fc-stats", JSON.stringify(dataStats));
    } catch {
      /* ignore */
    }
  }, [dataStats]);

  // Backup automatico: a ogni cambiamento delle chat, aggiorna la copia in fc-backup-auto.
  const skipAutoBackup = useRef(true);
  useEffect(() => {
    if (skipAutoBackup.current) {
      skipAutoBackup.current = false;
      return;
    }
    if (!autoBackup) return;
    try {
      const light = chats.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.mediaUrl && (m.mediaUrl.startsWith("blob:") || m.mediaUrl.startsWith("data:")) ? { ...m, mediaUrl: undefined } : m,
        ),
      }));
      localStorage.setItem("fc-backup-auto", JSON.stringify({ v: 1, app: "fulgorchat", kind: "full", at: Date.now(), chats: light }));
      setAutoBackupAt(Date.now());
    } catch {
      /* quota piena */
    }
  }, [chats, autoBackup]);

  const skipWalls = useRef(true);
  useEffect(() => {
    if (skipWalls.current) {
      skipWalls.current = false;
      return;
    }
    localStorage.setItem("fc-walls", JSON.stringify(walls));
  }, [walls]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = meta.dir;
    localStorage.setItem("fc-lang", lang);
  }, [lang, meta.dir]);

  useEffect(() => {
    localStorage.setItem("fc-accent", accent);
  }, [accent]);

  useEffect(() => {
    localStorage.setItem("fc-sound-in", soundIn ? "1" : "0");
    localStorage.setItem("fc-sound-out", soundOut ? "1" : "0");
    localStorage.setItem("fc-vibrate", vibrateOn ? "1" : "0");
    localStorage.setItem("fc-enter", enterSends ? "1" : "0");
    localStorage.setItem("fc-size", textScale);
    localStorage.setItem("fc-wall", wall);
    localStorage.setItem("fc-voice", voiceId);
    localStorage.setItem("fc-skin", skinId);
    localStorage.setItem("fc-owned", owned.join(","));
    localStorage.setItem("fc-auto", autoDownload ? "1" : "0");
    localStorage.setItem("fc-flags", JSON.stringify(flags));
    localStorage.setItem("fc-locked-chats", JSON.stringify(lockedChatIds));
  }, [soundIn, soundOut, vibrateOn, enterSends, textScale, wall, voiceId, skinId, owned, autoDownload, flags, lockedChatIds]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const due = chats.some((c) => c.messages.some((m) => m.mine && m.fresh && m.receipt !== "read"));
    if (!due) return;
    const id = window.setTimeout(() => {
      setChats((prev) => {
        let changed = false;
        const next = prev.map((c) => {
          if (!c.messages.some((m) => m.mine && m.fresh && m.receipt !== "read")) return c;
          changed = true;
          return {
            ...c,
            messages: c.messages.map((m) => {
              if (!m.mine || !m.fresh) return m;
              if (m.receipt === "sent") return { ...m, receipt: "delivered" as const };
              if (m.receipt === "delivered") {
                if (!receiptsRef.current) return { ...m, fresh: false };
                return { ...m, receipt: "read" as const, fresh: false };
              }
              return m;
            }),
          };
        });
        return changed ? next : prev;
      });
    }, 900);
    return () => window.clearTimeout(id);
  }, [chats]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return viewChats.filter((c) => {
      if (blocked.includes(c.id)) return false;
      const name = (c.nameKey ? t(c.nameKey) : c.name ?? "").toLowerCase();
      // L'anteprima di una chat bloccata non deve trapelare nemmeno nella ricerca.
      const preview = lockedChatIds.includes(c.id) ? "" : (c.previewRaw ?? (c.previewKey ? t(c.previewKey) : "")).toLowerCase();
      return !q || name.includes(q) || preview.includes(q);
    });
  }, [viewChats, query, lang, blocked, lockedChatIds]);

  function patchMessage(messageId: string, update: (message: Msg) => Msg) {
    if (!active) return;
    const chatId = active.id;
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? update(m) : m)) } : c)),
    );
  }

  // Messaggi fissati in chat: max 3 per chat, in ordine di fissaggio.
  function togglePinMessage(messageId: string) {
    if (!active) return;
    const chatId = active.id;
    const current = active.pinned ?? [];
    if (current.includes(messageId)) {
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, pinned: (c.pinned ?? []).filter((id) => id !== messageId) } : c)),
      );
      return;
    }
    if (current.length >= 3) {
      setToast(t("pinMsgLimit"));
      return;
    }
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, pinned: [...(c.pinned ?? []), messageId] } : c)));
  }

  function markUnread(id: string) {
    setChats((prev) => prev.map((c) => (c.id === id ? { ...c, unread: Math.max(1, c.unread) } : c)));
  }

  function removeChat(id: string) {
    setChats((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
      setScreen("chats");
    }
    setToast(t("deleteChat"));
  }

  function toggleFlag(id: string, key: keyof ChatFlag) {
    if (key === "pin" && !flags[id]?.pin) {
      // Massimo 3 chat fissate, come WhatsApp: la 4ª viene rifiutata con un toast.
      const pinnedCount = Object.values(flags).filter((f) => f.pin).length;
      if (pinnedCount >= 3) {
        setToast(t("pinLimit"));
        return;
      }
      setFlags((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), pin: true, pinAt: Date.now() } }));
      return;
    }
    if (key === "pin") {
      setFlags((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), pin: false, pinAt: undefined } }));
      return;
    }
    if (key === "mute") {
      // Menu contestuale della lista chat: interruttore rapido (per sempre / riattiva).
      // La scelta con durata vive nel foglio della schermata Info (setMute).
      setFlags((prev) => {
        const current = prev[id] ?? {};
        if (isMutedFlag(current)) {
          const next = { ...current, mute: false };
          delete next.mutedUntil;
          return { ...prev, [id]: next };
        }
        return { ...prev, [id]: { ...current, mute: true, mutedUntil: null } };
      });
      return;
    }
    setFlags((prev) => {
      const current = prev[id] ?? {};
      return { ...prev, [id]: { ...current, [key]: !current[key] } };
    });
  }

  // Silenzia una chat con durata (null = riattiva l'audio). Usato dal foglio Info.
  function setMute(id: string, duration: MuteDuration | null) {
    setFlags((prev) => {
      const current = prev[id] ?? {};
      if (duration === null) {
        const next = { ...current, mute: false };
        delete next.mutedUntil;
        return { ...prev, [id]: next };
      }
      const until =
        duration === "forever" ? null : Date.now() + (duration === "8h" ? 8 * 3600 * 1000 : 7 * 24 * 3600 * 1000);
      return { ...prev, [id]: { ...current, mute: true, mutedUntil: until } };
    });
  }

  // Blocca/sblocca una singola chat (cartella con lucchetto): diversa dal blocco contatti (`blocked`).
  function toggleLockedChat(id: string) {
    if (lockedChatIds.includes(id)) {
      setLockedChatIds((prev) => prev.filter((item) => item !== id));
      return;
    }
    if (appLock === "off") {
      setToast(t("setLockToLockChats"));
      setPrefsPage("security");
      setScreen("prefs");
      return;
    }
    setLockedChatIds((prev) => [...prev, id]);
    if (activeId === id) {
      setActiveId(null);
      setScreen("chats");
    }
    setToast(t("lockedChatPreview"));
  }

  // Apertura della cartella delle chat bloccate: richiede l'autenticazione del lucchetto app.
  function requestLockedFolder() {
    if (lockedUnlocked) return;
    if (appLock === "off") {
      setToast(t("setLockToLockChats"));
      setPrefsPage("security");
      setScreen("prefs");
      return;
    }
    setLockedAuthOpen(true);
  }

  function forwardTo(chatId: string) {
    const text = forwardText?.trim();
    if (!text) return;
    const target = chats.find((c) => c.id === chatId);
    const msg: Msg = { id: `fw-${Date.now()}`, mine: true, text, forwarded: true, sourceId: forwardSourceId ?? undefined, receipt: "sent", fresh: true, sentAt: Date.now(), expiresAt: target ? expiryFor(target) : undefined };
    bumpStats(true);
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: [...c.messages, msg], previewRaw: text, previewKey: undefined, timeRaw: t("today"), timeKey: undefined }
          : c,
      ),
    );
    setForwardText(null);
    setForwardSourceId(null);
    setToast(t("forwarded"));
    feedback("out");
  }

  // Messaggio programmato: va in coda, non viene inviato subito; il
  // composer si svuota e la consegna avviene nell'intervallo di purge.
  function scheduleMessage(text: string, at: number, silent: boolean) {
    const clean = text.trim();
    if (!clean || !active) return;
    const item: ScheduledMsg = { id: `sch-${Date.now()}`, chatId: active.id, text: clean, at, silent: silent || undefined };
    setScheduled((prev) => [...prev, item]);
    setDraft("");
    setReplyTo(null);
    setEmojiOpen(false);
    setAttachOpen(false);
    setToast(t("scheduledSaved"));
  }

  function cancelScheduled(id: string) {
    setScheduled((prev) => prev.filter((s) => s.id !== id));
  }

  // "Salva nei messaggi salvati": stessa logica di forwardTo, ma con
  // destinazione fissa la chat con se stessi; l'originale resta dove è.
  // Se la chat fosse stata eliminata in questa sessione, viene ricreata.
  // La copia porta il sourceId dell'originale: se l'originale viene
  // eliminato per tutti, la copia viene eliminata con lui.
  function saveToSaved(rawText: string, sourceId?: string) {
    const text = rawText.trim();
    if (!text) return;
    const msg: Msg = { id: `sv-${Date.now()}`, mine: true, text, forwarded: true, sourceId, receipt: "sent", fresh: true, sentAt: Date.now() };
    bumpStats(true);
    setChats((prev) => {
      const next = prev.some((c) => c.id === SAVED_CHAT_ID) ? prev : [...prev, makeSavedChat()];
      return next.map((c) =>
        c.id === SAVED_CHAT_ID
          ? { ...c, messages: [...c.messages, msg], previewRaw: text, previewKey: undefined, timeRaw: t("today"), timeKey: undefined }
          : c,
      );
    });
    setToast(t("savedMsgToast"));
    feedback("out");
  }

  async function loadRealThread(conversationId: string) {
    const me = myUserIdRef.current;
    if (!me) return;
    try {
      const res = await getServerMessages({ data: { conversationId } });
      const conv = realChatsRef.current.find((c) => c.id === conversationId);
      const peerCtx = conv ? peerCtxOf(conv) : null;
      const msgs = await Promise.all(
        res.messages.map((m) => toMsg(m, me, peerCtx, { unreadable: t("e2eeUnreadable") })),
      );
      setRealChats((prev) => prev.map((c) => (c.id === conversationId ? { ...c, messages: msgs } : c)));
      const lastOther = [...msgs].reverse().find((m) => !m.mine);
      if (lastOther) await markRealRead(conversationId, lastOther.id);
    } catch {
      setToast(t("realLoadError"));
    }
  }

  function openChat(id: string) {
    if (blocked.includes(id)) {
      setToast(t("prefBlocked"));
      return;
    }
    if (lockedChatIds.includes(id) && !lockedUnlocked) {
      setToast(t("lockedChatPreview"));
      return;
    }
    setActiveId(id);
    setScreen("thread");
    setDraft("");
    setEmojiOpen(false);
    setAttachOpen(false);
    if (realMode) {
      // Chat in sospeso (DM non ancora creato sul server): niente da caricare.
      if (id.startsWith("pending:")) return;
      setRealChats((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
      void loadRealThread(id);
      return;
    }
    setChats((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  }

  function beep(freq: number) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
    osc.onended = () => void ctx.close();
  }

  useEffect(() => {
    const count = chats.reduce((sum, chat) => sum + (chat.unread || 0), 0);
    void setHomeBadge(notifMsg ? count : 0);
  }, [chats, notifMsg]);

  function ping(title: string, body: string, tag: string, kind: "msg" | "group" | "call") {
    if (kind === "msg" && !notifMsg) return;
    if (kind === "group" && !notifGroup) return;
    if (kind === "call" && !notifCall) return;
    void showAlert(title, body, tag);
  }

  function feedback(kind: "in" | "out") {
    if (kind === "in" && !notifMsg) return;
    if (kind === "out" && soundOut) playTone(tone);
    if (kind === "in" && soundIn) playTone(tone);
    if (vibrateOn) navigator.vibrate?.(kind === "out" ? 16 : 28);
  }

  function playTone(id: ToneId) {
    const found = TONES.find((item) => item.id === id) ?? TONES[0];
    found.seq.forEach((freq, i) => {
      window.setTimeout(() => beep(freq), i * 140);
    });
  }

  function bumpStats(sent: boolean, bytes?: number) {
    setDataStats((prev) => ({
      sent: prev.sent + (sent ? 1 : 0),
      received: prev.received + (sent ? 0 : 1),
      mediaBytes: prev.mediaBytes + (bytes ?? 0),
    }));
  }

  function clearChatMessages(chatId: string) {
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: [], unread: 0, previewKey: undefined, previewRaw: "", timeKey: undefined, timeRaw: "" }
          : c,
      ),
    );
    setToast(t("storageClearChat"));
  }

  function stopSpeak() {
    speakGen.current += 1;
    speechStop.current?.();
    speechStop.current = null;
    voiceRef.current?.pause();
    voiceRef.current = null;
    setSpeaking(false);
    setPulse(0);
  }

  function lineOf(m: Msg) {
    if (m.spoiler) return t("spoilerLabel");
    if (m.pay) return m.note ? `${t("fulgorSent")}. ${m.pay} — ${m.note}` : `${t("fulgorSent")}. ${m.pay}`;
    if (m.request) return `${t("requestTitle")}: ${fmtUnits(m.request.amountUnits)} ${TICKERS[m.request.coin]}`;
    if (m.split) return `${t("splitExpense")}: ${m.split.description} · ${fmtUnits(m.split.totalUnits)} ${TICKERS[m.split.coin]}`;
    if (m.pot)
      return `${t("potTitle")}: ${m.pot.name} · ${fmtUnits(m.pot.contributions.reduce((sum, c) => sum + c.units, 0))} ${TICKERS[m.pot.coin]}`;
    if (m.gift) return `${t("giftTitle")}: ${fmtUnits(m.gift.amountUnits)} ${TICKERS[m.gift.coin]}`;
    if (m.kind === "photo") return t("sentPhoto");
    if (m.kind === "sticker") return t("sentSticker");
    if (m.kind === "gif") return t("sentGif");
    if (m.kind === "video") return t("sentVideo");
    if (m.kind === "mini") return t("sentMini");
    if (m.kind === "videomsg") return t("sentVideomsg");
    if (m.kind === "voice") return t("sentVoice");
    if (m.secret) return t("privateOn");
    return m.text ?? (m.key ? t(m.key) : "");
  }

  async function speakText(text: string) {
    const script = text.replace(/\s+/g, " ").trim().slice(0, 900);
    if (!script) return;
    const gen = speakGen.current + 1;
    speakGen.current = gen;
    voiceRef.current?.pause();
    voiceRef.current = null;
    setSpeaking(true);
    // Prima la voce Gemini (Sulafat, lato server). Se non è disponibile —
    // chiave assente, quota gratuita finita, errore — parla la voce del
    // telefono, così il bot parla comunque.
    let heard = false;
    try {
      const res = await speakFulgor({ data: { text: script, lang, voice: voiceId } });
      if (gen !== speakGen.current) return;
      if (res.ok && res.audio) {
        const bin = atob(res.audio);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        const player = playWithPulse(bytes, (level) => {
          if (gen === speakGen.current) setPulse(level);
        });
        speechStop.current = player.stop;
        const played = await player.done;
        speechStop.current = null;
        if (gen !== speakGen.current) return;
        setPulse(0);
        setSpeaking(false);
        if (played === "stopped") return;
        heard = played === "ok";
      }
    } catch {
      /* cade nel fallback qui sotto */
    }
    if (heard || gen !== speakGen.current) return;
    const local = speakLocal(script, lang, (level) => {
      if (gen === speakGen.current) setPulse(level);
    });
    speechStop.current = () => local.stop();
    const done = await local.done;
    speechStop.current = null;
    if (gen !== speakGen.current) return;
    setPulse(0);
    setSpeaking(false);
    if (done === "error") setToast(t("voiceDown"));
  }

  function readThread() {
    if (!active) return;
    if (speaking) {
      stopSpeak();
      return;
    }
    const script = active.messages
      .map(lineOf)
      .map((line) => line.trim())
      .filter(Boolean)
      .join(". ")
      .slice(-900);
    void speakText(script);
  }

  async function appendMine(partial: Omit<Msg, "id" | "mine">, previewKey?: CopyKey, previewRaw?: string) {
    if (!active) return;
    let next = partial;
    let preview = previewRaw;
    if (active.private) {
      const plain = partial.text ?? (partial.key ? t(partial.key) : "");
      if (plain) {
        const secret = await sealText(plain);
        next = { ...partial, text: undefined, key: undefined, secret };
        preview = "••••";
      }
    }
    const msg: Msg = { id: String(Date.now()), mine: true, receipt: "sent", fresh: true, ...next, sentAt: Date.now(), expiresAt: expiryFor(active) };
    bumpStats(true, next.fileSize);
    // Lista broadcast: il messaggio va anche come messaggio individuale
    // (stesso testo, non inoltrato) nella chat 1:1 di ogni destinatario.
    const broadcastTo = active.isBroadcast ? new Set(active.memberIds ?? []) : null;
    setChats((prev) =>
      prev.map((c) => {
        if (c.id === active.id) {
          return {
            ...c,
            messages: [...c.messages, msg],
            previewKey: preview ? undefined : previewKey,
            previewRaw: preview ?? previewRaw,
            timeRaw: t("today"),
            timeKey: undefined,
          };
        }
        if (broadcastTo?.has(c.id) && !c.group && !c.agent) {
          return {
            ...c,
            // Copia broadcast: porta il sourceId dell'originale, così viene
            // eliminata con lui se l'originale viene eliminato per tutti.
            messages: [...c.messages, { ...msg, id: `${msg.id}-${c.id}`, sourceId: msg.id }],
            previewKey: preview ? undefined : previewKey,
            previewRaw: preview ?? previewRaw,
            timeRaw: t("today"),
            timeKey: undefined,
          };
        }
        return c;
      }),
    );
    // I messaggi silenziosi arrivano senza notifica né suono.
    if (!next.silent) feedback("out");
  }

  function deleteMessage(messageId: string) {
    if (!active) return;
    const chatId = active.id;
    const note = active.group ? t("deletedForAll") : t("deletedFor", { name: nameOf(active, t) });
    // La bozza di risposta all'originale non deve più mostrarne il testo.
    if (replyTo?.id === messageId) setReplyTo(null);
    setChats((prev) =>
      prev.map((c) => {
        // Chat dell'originale: sostituisci il messaggio con il segnaposto.
        if (c.id === chatId) {
          const messages = c.messages.map((m) =>
            m.id === messageId ? { id: m.id, mine: true, text: note, removed: true } : m,
          );
          return { ...c, messages, previewKey: undefined, previewRaw: note, timeKey: undefined, timeRaw: t("today") };
        }
        // Copie dell'originale (inoltrate, salvate, diffuse via broadcast):
        // portano sourceId e vanno eliminate con lui, altrimenti il testo
        // resterebbe leggibile in un'altra chat.
        if (!c.messages.some((m) => m.sourceId === messageId)) return c;
        const messages = c.messages.map((m) =>
          m.sourceId === messageId ? { id: m.id, mine: m.mine, text: note, removed: true } : m,
        );
        // Se la copia eliminata era l'ultimo messaggio della chat, anche
        // l'anteprima in lista diventa il segnaposto.
        const wasLast = c.messages[c.messages.length - 1]?.sourceId === messageId;
        return {
          ...c,
          messages,
          previewKey: wasLast ? undefined : c.previewKey,
          previewRaw: wasLast ? note : c.previewRaw,
          timeKey: wasLast ? undefined : c.timeKey,
          timeRaw: wasLast ? t("today") : c.timeRaw,
        };
      }),
    );
    setToast(note);
  }

  function editMessage(messageId: string, text: string) {
    const clean = text.trim();
    if (!clean) return;
    patchMessage(messageId, (m) => ({ ...m, text: clean, edited: true }));
    setToast(t("editedLabel"));
  }

  function deleteMessageForMe(messageId: string) {
    if (!active) return;
    const chatId = active.id;
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== chatId) return c;
        const messages = c.messages.map((m) => (m.id === messageId ? { ...m, deletedForMe: true } : m));
        const last = [...messages].reverse().find((m) => !m.deletedForMe && !m.removed);
        const wasLast = c.messages[c.messages.length - 1]?.id === messageId;
        return {
          ...c,
          messages,
          previewRaw: wasLast ? (last?.text ?? last?.pay ?? (last?.key ? t(last.key) : "")) : c.previewRaw,
          previewKey: wasLast ? undefined : c.previewKey,
        };
      }),
    );
    setToast(t("deleteMsg"));
  }

  function setDisappearing(seconds: number) {
    if (!active) return;
    const chatId = active.id;
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, disappearing: seconds || undefined } : c)));
  }

  function patchChat(chatId: string, update: (chat: Chat) => Chat) {
    setChats((prev) => prev.map((c) => (c.id === chatId ? update(c) : c)));
  }

  function setGroupDescription(text: string) {
    if (!active?.group || !isGroupAdmin(active)) return;
    patchChat(active.id, (c) => ({ ...c, description: text.trim() || undefined }));
    setToast(t("groupDescSaved"));
  }

  function setGroupPhoto(dataUrl: string) {
    if (!active?.group || !isGroupAdmin(active)) return;
    patchChat(active.id, (c) => ({ ...c, photo: dataUrl }));
    setToast(t("groupPhotoChanged"));
  }

  function setGroupSendMode(mode: "all" | "admins") {
    if (!active?.group || !isGroupAdmin(active)) return;
    patchChat(active.id, (c) => ({ ...c, sendMode: mode }));
  }

  function addGroupMembers(ids: string[]) {
    if (!active?.group || !isGroupAdmin(active)) return;
    const fresh = ids.filter((id) => !(active.memberIds ?? []).includes(id));
    if (fresh.length === 0) return;
    patchChat(active.id, (c) => {
      const memberIds = [...(c.memberIds ?? []), ...fresh];
      return { ...c, memberIds, members: Math.max(c.members ?? 0, memberIds.length + 1) };
    });
    setToast(t("groupMemberAdded"));
  }

  function removeGroupMember(id: string) {
    if (!active?.group || !isGroupAdmin(active)) return;
    patchChat(active.id, (c) => {
      const memberIds = (c.memberIds ?? []).filter((x) => x !== id);
      const admins = (c.admins ?? []).filter((x) => x !== id);
      return { ...c, memberIds, admins, members: Math.max(1, memberIds.length + 1) };
    });
    setToast(t("groupMemberRemoved"));
  }

  function setGroupAdmin(id: string, makeAdmin: boolean) {
    if (!active?.group || !isGroupAdmin(active)) return;
    patchChat(active.id, (c) => {
      const base = c.admins ?? [ME_ID];
      const admins = makeAdmin ? Array.from(new Set([...base, id])) : base.filter((x) => x !== id);
      return { ...c, admins };
    });
  }

  async function sendMessage(silent = false) {
    const text = draft.trim();
    if (!text || !active || thinking) return;
    if (active.group && active.sendMode === "admins" && !isGroupAdmin(active)) return;
    const chatId = active.id;
    const isAgent = Boolean(active.agent);
    const history = isAgent
      ? [
          ...active.messages
            .filter((m) => !m.kind && !m.pay)
            .slice(-7)
            .map((m) => ({
              role: m.mine ? ("user" as const) : ("assistant" as const),
              content: m.text ?? (m.key ? t(m.key) : ""),
            }))
            .filter((m) => m.content),
          { role: "user" as const, content: text },
        ]
      : [];
    // Menzioni @ nei gruppi: salvo gli id dei membri citati nel testo.
    const mentionIds = active.group
      ? mentionIdsInText(text, groupMembers(active, chats.filter((c) => !c.group && !c.agent), meName, t))
      : [];
    appendMine(
      { text, silent: silent || undefined, replyTo: replyTo ?? undefined, mentions: mentionIds.length ? mentionIds : undefined, spoiler: spoilerOn || undefined },
      undefined,
      spoilerOn ? t("spoilerLabel") : text,
    );
    setDraft("");
    setSpoilerOn(false);
    setReplyTo(null);
    setEmojiOpen(false);
    setAttachOpen(false);
    if (!isAgent) return;
    setThinking(true);
    let reply = t("agentDown");
    try {
      const res = await askFulgor({ data: { lang, messages: history } });
      if (res.ok && res.text.trim()) reply = res.text.trim();
      else if (res.reason === "quota") reply = t("agentQuota");
    } catch {
      reply = t("agentDown");
    }
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              messages: [...c.messages, { id: `ai-${Date.now()}`, mine: false, text: reply }],
              previewRaw: reply,
              previewKey: undefined,
              timeRaw: t("today"),
              timeKey: undefined,
              unread: activeIdRef.current === chatId ? 0 : c.unread + 1,
            }
          : c,
      ),
    );
    bumpStats(false);
    feedback("in");
    if ((activeIdRef.current !== chatId || document.hidden) && !isMutedFlag(flags[chatId])) ping("Fulgor", lockedChatIds.includes(chatId) ? t("lockedChatPreview") : reply, "fulgor", "msg");
    setThinking(false);
  }

  // ── Invio reale (lotto 2) ─────────────────────────────────────────────
  // Invio ottimistico + conferma server; la citazione usa l'id server del
  // messaggio originale (ReplyRef.id). Per un DM in sospeso (id
  // "pending:<handle>") il primo invio crea la conversazione via peerHandle.
  async function realSend() {
    const text = draft.trim();
    if (!text || !active) return;
    const chatId = active.id;
    const peerCtx = peerCtxOf(active);
    // Unico punto di passaggio per i testi in uscita (lotto 2b: E2EE): nei
    // DM `sealed` è la busta cifrata, nei gruppi il testo in chiaro. Se il
    // peer non ha ancora una chiave pubblica non si invia nulla.
    let sealed: string;
    try {
      sealed = await sealOutgoing(text, peerCtx);
    } catch (err) {
      setToast(isNoPeerKeyError(err) ? t("e2eePeerNoKey") : t("realSendError"));
      return;
    }
    const isPendingDm = chatId.startsWith("pending:");
    const peerHandle = isPendingDm ? chatId.slice("pending:".length) : undefined;
    const replyToId = replyTo?.id && !replyTo.id.startsWith("tmp-") ? replyTo.id : undefined;
    // L'ottimistico mostra il testo in chiaro (è il mio messaggio, lo conosco):
    // solo il body che va al server è cifrato.
    const optimistic: Msg = {
      id: `tmp-${Date.now()}`,
      mine: true,
      text,
      receipt: "sent",
      fresh: true,
      sentAt: Date.now(),
      replyTo: replyTo ?? undefined,
    };
    setRealChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: [...c.messages, optimistic], previewRaw: text, timeRaw: t("today") }
          : c,
      ),
    );
    setDraft("");
    setSpoilerOn(false);
    setReplyTo(null);
    setEmojiOpen(false);
    setAttachOpen(false);
    typingSentRef.current = false;
    if (!isPendingDm) {
      void setServerTyping({ data: { conversationId: chatId, typing: false } }).catch(() => undefined);
    }
    try {
      const res = await sendServerMessage({
        data: isPendingDm
          ? { peerHandle, body: sealed, replyTo: replyToId }
          : { conversationId: chatId, body: sealed, replyTo: replyToId },
      });
      const mine = await toMsg(res.message, myUserIdRef.current, peerCtx, {
        unreadable: t("e2eeUnreadable"),
      });
      setRealChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          // Il poll di sync può aver già consegnato questo messaggio con
          // l'id server mentre l'ottimistico era ancora in lista: si
          // elimina la copia arrivata via sync e si conferma l'ottimistico.
          return {
            ...c,
            id: res.conversationId,
            messages: c.messages
              .filter((m) => m.id !== mine.id)
              .map((m) => (m.id === optimistic.id ? mine : m)),
          };
        }),
      );
      if (isPendingDm) setActiveId(res.conversationId);
    } catch {
      setRealChats((prev) =>
        prev.map((c) =>
          c.id === chatId ? { ...c, messages: c.messages.filter((m) => m.id !== optimistic.id) } : c,
        ),
      );
      setToast(t("realSendError"));
    }
  }

  async function handleSend(silent = false) {
    if (realMode) {
      await realSend();
      return;
    }
    await sendMessage(silent);
  }

  // Immagine reale: la URL locale (data: o blob:) viene compressa e caricata
  // su Vercel Blob, poi inviata come messaggio kind=image. Nei DM i byte
  // sono cifrati con chiave casuale per file: sul Blob finisce il cifrato e
  // chiave+IV viaggiano nella busta cifrata del body; nei gruppi l'immagine
  // resta in chiaro come prima.
  async function handleRealMedia(url: string) {
    if (!active) return;
    const chatId = active.id;
    const peerCtx = peerCtxOf(active);
    const isPendingDm = chatId.startsWith("pending:");
    if (isPendingDm) {
      setToast(t("realSendError"));
      return;
    }
    const optimistic: Msg = {
      id: `tmp-img-${Date.now()}`,
      mine: true,
      kind: "photo",
      mediaUrl: url,
      receipt: "sent",
      fresh: true,
      sentAt: Date.now(),
    };
    setRealChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: [...c.messages, optimistic], previewRaw: t("sentPhoto"), timeRaw: t("today") }
          : c,
      ),
    );
    setAttachOpen(false);
    try {
      const blob = await (await fetch(url)).blob();
      const dataUrl = await compressImage(blob);
      const sealed = await encryptMediaForUpload(dataUrl, peerCtx);
      const mediaUrl = await uploadChatImage(sealed.uploadDataUrl);
      const body =
        peerCtx?.kind === "dm" && sealed.mediaKey && sealed.mediaIv
          ? await sealOutgoing(
              JSON.stringify({ mediaUrl, mediaKey: sealed.mediaKey, mediaIv: sealed.mediaIv }),
              peerCtx,
            )
          : "";
      const res = await sendServerMessage({ data: { conversationId: chatId, body, kind: "image", mediaUrl } });
      const mine = await toMsg(res.message, myUserIdRef.current, peerCtx, {
        unreadable: t("e2eeUnreadable"),
      });
      setRealChats((prev) =>
        prev.map((c) =>
          c.id === chatId ? { ...c, messages: c.messages.map((m) => (m.id === optimistic.id ? mine : m)) } : c,
        ),
      );
    } catch (err) {
      setRealChats((prev) =>
        prev.map((c) =>
          c.id === chatId ? { ...c, messages: c.messages.filter((m) => m.id !== optimistic.id) } : c,
        ),
      );
      setToast(isNoPeerKeyError(err) ? t("e2eePeerNoKey") : t("realSendError"));
    }
  }

  // Apre (o crea in locale) il DM in sospeso verso un handle: la
  // conversazione vera nasce al primo messaggio inviato. La chiave pubblica
  // E2EE del peer (dai risultati di ricerca) viaggia con la chat in sospeso,
  // così il primo messaggio è già cifrato.
  function openPendingDm(user: FoundUser) {
    const id = `pending:${user.handle}`;
    const name = user.displayName ?? user.handle;
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join("");
    setRealChats((prev) =>
      prev.some((c) => c.id === id)
        ? prev
        : [...prev, { id, name, initials: initials || "?", av: "", handle: user.handle, peerPublicKey: user.publicKeyJwk, peerUserId: user.userId, unread: 0, messages: [] }],
    );
    setNewChatOpen(false);
    setActiveId(id);
    setScreen("thread");
    setDraft("");
    setEmojiOpen(false);
    setAttachOpen(false);
  }

  async function createRealGroup(name: string, memberIds: string[]) {
    const handles = memberIds
      .map((id) => realChats.find((c) => c.id === id)?.handle)
      .filter((h): h is string => Boolean(h));
    try {
      const res = await createServerGroup({ data: { name, memberHandles: handles } });
      await refreshRealConversations();
      setTab("chats");
      setScreen("chats");
      openChat(res.conversationId);
    } catch {
      setToast(t("realSendError"));
    }
  }

  async function createRealGroupByHandles(name: string, memberHandles: string[]) {
    try {
      const res = await createServerGroup({ data: { name, memberHandles } });
      await refreshRealConversations();
      setNewChatOpen(false);
      setTab("chats");
      setScreen("chats");
      openChat(res.conversationId);
    } catch {
      setToast(t("realSendError"));
    }
  }

  function pushAgentTurn(chatId: string, user: string, reply: string) {
    const stamp = Date.now();
    bumpStats(true);
    bumpStats(false);
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              messages: [
                ...c.messages,
                { id: `vu-${stamp}`, mine: true, text: user, receipt: "sent", fresh: true },
                { id: `va-${stamp}`, mine: false, text: reply },
              ],
              previewRaw: reply,
              previewKey: undefined,
              timeRaw: t("today"),
              timeKey: undefined,
              unread: 0,
            }
          : c,
      ),
    );
    if (document.hidden) ping("Fulgor", lockedChatIds.includes(chatId) ? t("lockedChatPreview") : reply, "fulgor", "msg");
  }

  function pressKey(key: string) {
    setAmount((prev) => {
      if (key === "⌫") return prev.slice(0, -1);
      if (key === "." && prev.includes(".")) return prev;
      const dot = prev.indexOf(".");
      if (key !== "." && dot >= 0 && prev.length - dot - 1 >= 8) return prev;
      if (dot < 0 && prev.length >= 10) return prev;
      if (prev === "0" && key !== ".") return key;
      return prev + key;
    });
  }

  function confirmSend(method: string) {
    // Pagamento di persona via QR: la conferma biometrica è già avvenuta.
    // Stessi controlli dell'invio normale: saldo disponibile e limite per invio.
    if (pendingQrPay) {
      const pay = pendingQrPay;
      setPendingQrPay(null);
      setBioOpen(false);
      const available = books[pay.coin];
      if (!pay.units || pay.units > available) {
        setToast(t("insufficient"));
        return;
      }
      if (pay.coin === "fulgor" && pay.units > spendMax * COIN) {
        setToast(t("prefLimit", { n: spendMax }));
        return;
      }
      deductCoin(pay.coin, pay.units);
      setToast(`${t("confirmed")} · ${method}`);
      return;
    }
    // Regalo con biglietto: la conferma biometrica è già avvenuta. Il regalo
    // è un pagamento normale: addebito all'invio, il mittente vede la carta già aperta.
    if (pendingGift) {
      const gift = pendingGift;
      setPendingGift(null);
      setBioOpen(false);
      const available = books[gift.coin];
      if (!gift.units || gift.units > available) {
        setToast(t("insufficient"));
        return;
      }
      if (gift.coin === "fulgor" && gift.units > spendMax * COIN) {
        setToast(t("prefLimit", { n: spendMax }));
        return;
      }
      deductCoin(gift.coin, gift.units);
      if (active) {
        const msg: Msg = {
          id: `gift-${Date.now()}`,
          mine: true,
          gift: { coin: gift.coin, amountUnits: gift.units, design: gift.design, message: gift.message, opened: true },
          receipt: "sent",
          fresh: true,
          sentAt: Date.now(),
        };
        setChats((prev) =>
          prev.map((c) =>
            c.id === active.id
              ? { ...c, messages: [...c.messages, msg], previewKey: undefined, previewRaw: `${t("giftTitle")}: ${fmtUnits(gift.units)} ${TICKERS[gift.coin]}`, timeRaw: t("today") }
              : c,
          ),
        );
      }
      setToast(`${t("confirmed")} · ${method}`);
      return;
    }
    // Conversione con la Carta Fulgor sopra i 100 €: la conferma biometrica è già avvenuta.
    if (pendingConvert) {
      const conv = pendingConvert;
      setPendingConvert(null);
      setBioOpen(false);
      if (executeConvert(conv.from, conv.to, conv.amountMinor)) setToast(`${t("cardConverted")} · ${method}`);
      return;
    }
    // Pagamento di una richiesta o di una quota: la conferma biometrica è già avvenuta.
    if (pendingPay) {
      const pay = pendingPay;
      setPendingPay(null);
      setBioOpen(false);
      const available = books[pay.coin];
      if (!pay.units || pay.units > available) {
        setToast(t("insufficient"));
        return;
      }
      if (pay.coin === "fulgor" && pay.units > spendMax * COIN) {
        setToast(t("prefLimit", { n: spendMax }));
        return;
      }
      deductCoin(pay.coin, pay.units);
      if (active) {
        const payText = `${fmtUnits(pay.units)} ${TICKERS[pay.coin]} · $${fmtUsd(pay.units, COIN_PRICES[pay.coin])}`;
        const msg: Msg = { id: `pay-${Date.now()}`, key: "fulgorSent", mine: true, pay: payText, receipt: "sent", fresh: true, sentAt: Date.now() };
        if (pay.kind === "request") {
          patchMessage(pay.messageId, (m) => (m.request ? { ...m, request: { ...m.request, status: "paid" } } : m));
        } else if (pay.kind === "split") {
          patchMessage(pay.messageId, (m) =>
            m.split ? { ...m, split: { ...m.split, shares: m.split.shares.map((s) => (s.memberId === pay.memberId ? { ...s, paid: true } : s)) } } : m,
          );
        } else {
          patchMessage(pay.messageId, (m) =>
            m.pot ? { ...m, pot: { ...m.pot, contributions: [...m.pot.contributions, { memberId: ME_ID, units: pay.units, at: Date.now() }] } } : m,
          );
        }
        setChats((prev) =>
          prev.map((c) =>
            c.id === active.id
              ? { ...c, messages: [...c.messages, msg], previewKey: "fulgorSent", previewRaw: undefined, timeRaw: t("today") }
              : c,
          ),
        );
      }
      setToast(`${t("confirmed")} · ${method}`);
      return;
    }
    if (pendingSkin) {
      const skin = SKINS.find((item) => item.id === pendingSkin);
      setBioOpen(false);
      setPendingSkin(null);
      if (!skin) return;
      const priceUnits = skin.price * COIN;
      if (priceUnits > balance) {
        setToast(t("insufficient"));
        return;
      }
      if (priceUnits > 0) setBalance((b) => b - priceUnits);
      setOwned((prev) => (prev.includes(skin.id) ? prev : [...prev, skin.id]));
      setSkinId(skin.id);
      setToast(`${t("skinBought", { name: t(skin.name) })} · ${method}`);
      return;
    }
    const valueUnits = toUnits(amount);
    const available = paySource === "card" && linkedCard ? convertAmount("eur", coin, linkedCard.balanceCents) : books[coin];
    if (!valueUnits || valueUnits > available) {
      setToast(t("insufficient"));
      return;
    }
    if (coin === "fulgor" && valueUnits > spendMax * COIN) {
      setToast(t("prefLimit", { n: spendMax }));
      return;
    }
    if (paySource === "card" && linkedCard) {
      // Pagamento con la carta collegata: addebita il controvalore in euro sul
      // conto collegato demo, i saldi crypto restano intatti.
      const eurCents = Math.round((moneyUsdValue(coin, valueUnits) / EUR_USD) * 100);
      if (eurCents > linkedCard.balanceCents) {
        setToast(t("insufficient"));
        return;
      }
      setLinkedCard((c) => (c ? { ...c, balanceCents: c.balanceCents - eurCents } : c));
      setLinkedHistory((prev) =>
        [{ id: `lp-${Date.now()}`, kind: "pay" as const, amountCents: eurCents, label: `${fmtUnits(valueUnits)} ${TICKERS[coin]}`, at: Date.now() }, ...prev].slice(0, 50),
      );
    } else {
      deductCoin(coin, valueUnits);
    }
    if (active) {
      const pay = `${fmtUnits(valueUnits)} ${TICKERS[coin]} · $${fmtUsd(valueUnits, COIN_PRICES[coin])}`;
      const msg: Msg = { id: String(Date.now()), key: "fulgorSent", mine: true, pay, note: note.trim() || undefined, receipt: "sent", fresh: true };
      setChats((prev) =>
        prev.map((c) =>
          c.id === active.id
            ? { ...c, messages: [...c.messages, msg], previewKey: "fulgorSent", previewRaw: undefined, timeRaw: t("today") }
            : c,
        ),
      );
    }
    setBioOpen(false);
    setAmount("");
    setNote("");
    setToast(`${t("confirmed")} · ${method}`);
    setScreen(active ? "thread" : "wallet");
    setTab(active ? "chats" : "wallet");
  }

  async function runBio(method: string) {
    const res = await bioVerify();
    if (res.ok) {
      confirmSend(method);
      return;
    }
    if (res.reason === "unavailable") setToast(t("bioUnavailable"));
    else if (res.reason === "cancelled") setToast(t("bioCancelled"));
    else setToast(t("bioFailed"));
  }

  // Pagamento di persona via QR: dal foglio di conferma, controlla saldo e
  // limite per invio, poi apre la conferma biometrica (come l'invio normale).
  function confirmQrPay(units: number) {
    if (!qrConfirm) return;
    const pay = { addr: qrConfirm.addr, coin: qrConfirm.coin, units };
    if (!units || units > books[pay.coin]) {
      setToast(t("insufficient"));
      return;
    }
    if (pay.coin === "fulgor" && units > spendMax * COIN) {
      setToast(t("prefLimit", { n: spendMax }));
      return;
    }
    setPendingQrPay(pay);
    setQrConfirm(null);
    setBioOpen(true);
  }

  // Richiesta di pagamento in arrivo: controlla saldo e limite, poi apre la conferma biometrica.
  function requestPay(messageId: string) {
    if (!active) return;
    const m = active.messages.find((item) => item.id === messageId);
    if (!m?.request || m.request.status !== "pending") return;
    const available = books[m.request.coin];
    if (!m.request.amountUnits || m.request.amountUnits > available) {
      setToast(t("insufficient"));
      return;
    }
    if (m.request.coin === "fulgor" && m.request.amountUnits > spendMax * COIN) {
      setToast(t("prefLimit", { n: spendMax }));
      return;
    }
    setPendingPay({ kind: "request", messageId, coin: m.request.coin, units: m.request.amountUnits });
    setBioOpen(true);
  }

  function declineRequest(messageId: string) {
    patchMessage(messageId, (m) => (m.request ? { ...m, request: { ...m.request, status: "declined" } } : m));
  }

  // Quota di una spesa divisa: solo la propria riga è pagabile (gli altri membri sono contatti simulati).
  function splitPayShare(messageId: string) {
    if (!active) return;
    const m = active.messages.find((item) => item.id === messageId);
    const share = m?.split?.shares.find((s) => s.memberId === ME_ID);
    if (!m?.split || !share || share.paid) return;
    const available = books[m.split.coin];
    if (!share.units || share.units > available) {
      setToast(t("insufficient"));
      return;
    }
    if (m.split.coin === "fulgor" && share.units > spendMax * COIN) {
      setToast(t("prefLimit", { n: spendMax }));
      return;
    }
    setPendingPay({ kind: "split", messageId, coin: m.split.coin, units: share.units, memberId: ME_ID });
    setBioOpen(true);
  }

  // Riscuote i Fluxus maturati: accredita solo i FLX interi al saldo Fluxus
  // (le unità sono in centesimi di FLX: l'arrotondamento è per moneta intera,
  // la frazione resta nel contatore).
  function claimAccrued() {
    const units = Math.floor(accrual.pendingUnits / COIN) * COIN;
    if (units <= 0) return;
    setFlux((f) => f + units);
    setAccrual({ lastAt: Date.now(), pendingUnits: accrual.pendingUnits - units });
    setToast(t("fluxusClaimed", { amount: fmtUnits(units) }));
  }

  // Carta Fulgor (demo): conversioni crypto/fiat e spese con la carta.
  function moneyBalance(id: MoneyId): number {
    if (id === "fulgor") return balance;
    if (id === "fluxus") return flux;
    if (id === "eur") return fiat.eur;
    if (id === "usd") return fiat.usd;
    return stableBalances[id];
  }

  function deductMoney(id: MoneyId, amountMinor: number) {
    if (id === "fulgor" || id === "fluxus") deductCoin(id, amountMinor);
    else if (id === "eur") setFiat((f) => ({ ...f, eur: f.eur - amountMinor }));
    else if (id === "usd") setFiat((f) => ({ ...f, usd: f.usd - amountMinor }));
    else setStableBalance(id, stableBalances[id] - amountMinor);
  }

  function creditMoney(id: MoneyId, amountMinor: number) {
    if (id === "fulgor") setBalance((b) => b + amountMinor);
    else if (id === "fluxus") setFlux((f) => f + amountMinor);
    else if (id === "eur") setFiat((f) => ({ ...f, eur: f.eur + amountMinor }));
    else if (id === "usd") setFiat((f) => ({ ...f, usd: f.usd + amountMinor }));
    else setStableBalance(id, stableBalances[id] + amountMinor);
  }

  function executeConvert(from: MoneyId, to: MoneyId, amountMinor: number): boolean {
    if (!amountMinor || amountMinor > moneyBalance(from)) {
      setToast(t("insufficient"));
      return false;
    }
    const out = convertAmount(from, to, amountMinor);
    if (out <= 0) {
      setToast(t("insufficient"));
      return false;
    }
    deductMoney(from, amountMinor);
    creditMoney(to, out);
    setCardHistory((prev) =>
      [{ id: `cv-${Date.now()}`, kind: "convert" as const, fromId: from, fromAmount: amountMinor, toId: to, toAmount: out, at: Date.now() }, ...prev].slice(0, 50),
    );
    return true;
  }

  function requestConvert(from: MoneyId, to: MoneyId, amountMinor: number) {
    if (!amountMinor || amountMinor > moneyBalance(from)) {
      setToast(t("insufficient"));
      return;
    }
    // Sopra i 100 € di controvalore serve la conferma biometrica, come per l'invio.
    const eurValue = moneyUsdValue(from, amountMinor) / EUR_USD;
    if (eurValue > 100) {
      setPendingConvert({ from, to, amountMinor });
      setBioOpen(true);
      return;
    }
    if (executeConvert(from, to, amountMinor)) setToast(t("cardConverted"));
  }

  function spendCard(cur: "eur" | "usd", cents: number) {
    if (!cents || cents > fiat[cur]) {
      setToast(t("insufficient"));
      return;
    }
    setFiat((f) => ({ ...f, [cur]: f[cur] - cents }));
    setCardHistory((prev) => [{ id: `sp-${Date.now()}`, kind: "spend" as const, fromId: cur, fromAmount: cents, at: Date.now() }, ...prev].slice(0, 50));
    setToast(t("cardSpent"));
  }

  // Carta collegata (demo): solo la carta di test precompilata, mai numeri reali.
  function linkCard() {
    setLinkedCard({ last4: "4242", holder: "FULGOR DEMO", bank: "Banca Demo", balanceCents: 50000 });
    setToast(t("linkedAdded"));
  }

  function unlinkCard() {
    setLinkedCard(null);
    setPaySource("wallet");
    setToast(t("linkedRemoved"));
  }

  function transferToCard(cur: "eur" | "usd", cents: number) {
    if (!linkedCard) {
      setToast(t("linkedNeedCard"));
      return;
    }
    if (!cents || cents > fiat[cur]) {
      setToast(t("insufficient"));
      return;
    }
    const eurCents = cur === "eur" ? cents : Math.round(cents / EUR_USD);
    setFiat((f) => ({ ...f, [cur]: f[cur] - cents }));
    setLinkedCard((c) => (c ? { ...c, balanceCents: c.balanceCents + eurCents } : c));
    setLinkedHistory((prev) => [{ id: `tp-${Date.now()}`, kind: "topup" as const, amountCents: eurCents, at: Date.now() }, ...prev].slice(0, 50));
    setToast(t("linkedTopupDone"));
  }

  // Versamento in una cassa comune: controlla saldo e limite, poi apre la conferma biometrica.
  function contributeToPot(messageId: string, units: number) {
    if (!active) return;
    const m = active.messages.find((item) => item.id === messageId);
    if (!m?.pot || m.pot.closed) return;
    const available = books[m.pot.coin];
    if (!units || units > available) {
      setToast(t("insufficient"));
      return;
    }
    if (m.pot.coin === "fulgor" && units > spendMax * COIN) {
      setToast(t("prefLimit", { n: spendMax }));
      return;
    }
    setPendingPay({ kind: "pot", messageId, coin: m.pot.coin, units });
    setBioOpen(true);
  }

  function closePot(messageId: string) {
    patchMessage(messageId, (m) => (m.pot ? { ...m, pot: { ...m.pot, closed: true } } : m));
  }

  // Regalo con biglietto: stessi controlli dell'invio normale (saldo e limite
  // per invio), poi apre la conferma biometrica; l'addebito avviene in confirmSend.
  function sendGift(gift: { coin: CoinId; units: number; design: GiftDesign; message: string }) {
    const available = books[gift.coin];
    if (!gift.units || gift.units > available) {
      setToast(t("insufficient"));
      return;
    }
    if (gift.coin === "fulgor" && gift.units > spendMax * COIN) {
      setToast(t("prefLimit", { n: spendMax }));
      return;
    }
    setPendingGift(gift);
    setBioOpen(true);
  }

  // Il destinatario apre la carta chiusa: da quel momento importo e messaggio sono visibili.
  function openGift(messageId: string) {
    patchMessage(messageId, (m) => (m.gift && !m.gift.opened ? { ...m, gift: { ...m.gift, opened: true } } : m));
  }

  // Reazione a un post del canale: conta per emoji, la mia reazione si può togliere o cambiare.
  function toggleChannelReaction(messageId: string, emoji: string) {
    patchMessage(messageId, (m) => {
      const counts = { ...(m.reactionCounts ?? {}) };
      const prev = m.reaction;
      if (prev) counts[prev] = Math.max(0, (counts[prev] ?? 0) - 1);
      if (prev === emoji) return { ...m, reaction: undefined, reactionCounts: counts };
      counts[emoji] = (counts[emoji] ?? 0) + 1;
      return { ...m, reaction: emoji, reactionCounts: counts };
    });
  }

  function createGroup(name: string, memberIds: string[], photo?: string) {
    const title = name.trim();
    if (!title || memberIds.length === 0) {
      setToast(t("groupNeed"));
      return;
    }
    const id = `g-${Date.now()}`;
    const group: Chat = {
      id,
      name: title,
      initials: title.slice(0, 2).toUpperCase(),
      av: "av-4",
      group: true,
      members: memberIds.length + 1,
      memberIds: [...memberIds],
      admins: [ME_ID],
      sendMode: "all",
      photo,
      unread: 0,
      previewRaw: t("groupReady"),
      timeRaw: t("today"),
      messages: [{ id: `${id}-0`, mine: false, text: t("groupReady") }],
    };
    setChats((prev) => [group, ...prev]);
    setActiveId(id);
    setQuery("");
    setScreen("thread");
    setTab("chats");
    setToast(t("groupReady"));
  }

  // Lista broadcast: come WhatsApp, servono almeno 2 destinatari. I messaggi
  // inviati nel thread della lista vengono recapitati da appendMine anche
  // nelle chat 1:1 dei destinatari; il thread resta il registro degli invii.
  function createBroadcast(name: string, memberIds: string[]) {
    const title = name.trim();
    if (!title || memberIds.length < 2) {
      setToast(t("broadcastNeed2"));
      return;
    }
    const id = `bc-${Date.now()}`;
    const list: Chat = {
      id,
      name: title,
      initials: title.slice(0, 2).toUpperCase(),
      av: "av-4",
      isBroadcast: true,
      members: memberIds.length,
      memberIds: [...memberIds],
      unread: 0,
      previewRaw: t("broadcastReady"),
      timeRaw: t("today"),
      messages: [{ id: `${id}-0`, mine: false, text: t("broadcastReady") }],
    };
    setChats((prev) => [list, ...prev]);
    setActiveId(id);
    setQuery("");
    setScreen("thread");
    setTab("chats");
    setToast(t("broadcastReady"));
  }

  // Community: crea il record in fc-communities + il gruppo annunci
  // (sola lettura: sendMode "admins", solo io admin) e apre la sua home.
  function createCommunity(name: string, description: string, photo?: string) {
    const title = name.trim();
    if (!title) return;
    const id = `cm-${Date.now()}`;
    const annId = `${id}-ann`;
    const ann: Chat = {
      id: annId,
      name: `${title} · ${t("announcements")}`,
      initials: title.slice(0, 2).toUpperCase(),
      av: "av-4",
      group: true,
      members: 1,
      memberIds: [],
      admins: [ME_ID],
      sendMode: "admins",
      communityId: id,
      photo,
      unread: 0,
      previewRaw: t("groupOnlyAdminsWrite"),
      timeRaw: t("today"),
      messages: [{ id: `${annId}-0`, mine: false, text: t("groupOnlyAdminsWrite") }],
    };
    const community: Community = {
      id,
      name: title,
      description: description.trim() || undefined,
      photo,
      groupIds: [annId],
      announcementId: annId,
    };
    setChats((prev) => [ann, ...prev]);
    setCommunities((prev) => [community, ...prev]);
    setActiveCommunityId(id);
    setQuery("");
    setScreen("community");
    setTab("chats");
    setToast(t("communityCreated"));
  }

  function addGroupsToCommunity(communityId: string, groupIds: string[]) {
    const fresh = groupIds.filter((gid) => {
      const g = chats.find((c) => c.id === gid);
      return g?.group && !g.communityId;
    });
    if (fresh.length === 0) return;
    setChats((prev) => prev.map((c) => (fresh.includes(c.id) ? { ...c, communityId } : c)));
    setCommunities((prev) => prev.map((cm) => (cm.id === communityId ? { ...cm, groupIds: [...cm.groupIds, ...fresh] } : cm)));
  }

  function removeGroupFromCommunity(communityId: string, groupId: string) {
    setChats((prev) => prev.map((c) => (c.id === groupId ? { ...c, communityId: undefined } : c)));
    setCommunities((prev) => prev.map((cm) => (cm.id === communityId ? { ...cm, groupIds: cm.groupIds.filter((gid) => gid !== groupId) } : cm)));
  }

  function startCall(id: string, video: boolean, incomingCall = false) {
    const chat = chats.find((c) => c.id === id);
    setActiveId(id);
    setCall({
      video,
      primaryId: id,
      participantIds: chat?.group ? [...(chat.memberIds ?? [])] : [id],
      incoming: incomingCall || undefined,
    });
  }

  function logCall(entry: Omit<CallLog, "id" | "at">) {
    setCallLog((prev) => [{ ...entry, id: `call-${Date.now()}`, at: Date.now() }, ...prev].slice(0, 50));
  }

  function simulateIncomingCall() {
    const people = chats.filter((c) => !c.group && !c.agent && !c.private);
    if (people.length === 0) return;
    const person = people[Math.floor(Math.random() * people.length)];
    setIncoming({ chatId: person.id, video: Math.random() > 0.5 });
  }

  // Link demo per le chiamate: codice breve, solo localStorage (max 20),
  // apre la chiamata simulata in app — nessuna chiamata reale fuori dall'app.
  function createCallLink() {
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    let code = "";
    for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
    const link: CallLink = { id: `call-link-${Date.now()}`, code, url: `${APP_URL}/?call=${code}`, at: Date.now() };
    setCallLinks((prev) => [link, ...prev].slice(0, 20));
    setToast(t("callLinkCreated"));
  }

  function copyCallLink(link: CallLink) {
    const write = navigator.clipboard?.writeText(link.url);
    void Promise.resolve(write)
      .catch(() => {
        const area = document.createElement("textarea");
        area.value = link.url;
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      })
      .finally(() => setToast(t("groupLinkCopied")));
  }

  function joinCallLink() {
    // "Aprire" un link demo entra nella chiamata simulata esistente.
    simulateIncomingCall();
  }

  async function buildBackup(kind: BackupKind): Promise<BackupFile> {
    const file: BackupFile = {
      v: 1,
      app: "fulgorchat",
      kind,
      at: Date.now(),
      chats: await packChats(chats, kind === "full"),
    };
    if (kind === "full") {
      file.settings = {
        lang,
        accent,
        soundIn,
        soundOut,
        vibrateOn,
        enterSends,
        textScale,
        bubbleOpacity,
        themeId,
        wall,
        walls,
        voiceId,
        skinId,
        owned,
        statuses: statuses.map((item) => ({
          ...item,
          image: item.image && item.image.length < 180_000 ? item.image : undefined,
        })),
      };
    }
    return file;
  }

  function applyBackup(text: string, mode: BackupKind) {
    const data = decodeBackup(text);
    if (!data) {
      setToast(t("backupBad"));
      return;
    }
    setChats(data.chats);
    const saved = mode === "full" ? data.settings : undefined;
    if (!saved) {
      setToast(mode === "full" ? t("backupOnlyChats") : t("backupOk"));
      setTab("chats");
      setScreen("chats");
      return;
    }
    if (saved.lang && isLang(saved.lang)) setLang(saved.lang);
    if (saved.accent) setAccent(saved.accent);
    if (typeof saved.soundIn === "boolean") setSoundIn(saved.soundIn);
    if (typeof saved.soundOut === "boolean") setSoundOut(saved.soundOut);
    if (typeof saved.vibrateOn === "boolean") setVibrateOn(saved.vibrateOn);
    if (typeof saved.enterSends === "boolean") setEnterSends(saved.enterSends);
    if (saved.textScale === "s" || saved.textScale === "m" || saved.textScale === "l") setTextScale(saved.textScale);
    if (typeof saved.bubbleOpacity === "number") setBubbleOpacity(clampBubbleOpacity(saved.bubbleOpacity));
    if (typeof saved.themeId === "string" && THEME_LIST.some((item) => item.id === saved.themeId)) setThemeId(saved.themeId);
    if (typeof saved.wall === "string") setWall(saved.wall);
    if (saved.walls) {
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(saved.walls)) {
        if (typeof value === "string") next[key] = value;
      }
      setWalls(next);
    }
    if (saved.voiceId) setVoiceId(saved.voiceId);
    if (saved.skinId && SKIN_IDS.includes(saved.skinId)) setSkinId(saved.skinId);
    if (saved.owned) setOwned(saved.owned.filter((id) => SKIN_IDS.includes(id)));
    if (saved.statuses) setStatuses(saved.statuses);
    setToast(t("backupOk"));
    setTab("chats");
    setScreen("chats");
  }

  function publishStatus() {
    const text = statusText.trim();
    if (!text && !statusImage && !statusVideo) {
      setToast(t("statusNeed"));
      return;
    }
    setStatuses((prev) => [
      {
        id: `me-${Date.now()}`,
        chatId: "me",
        text,
        image: statusImage || undefined,
        video: statusVideo || undefined,
        color: statusColor,
        at: Date.now(),
        seen: true,
      },
      ...prev,
    ]);
    setStatusText("");
    setStatusImage("");
    setStatusVideo("");
    setStatusOpen(false);
    setStatusView("me");
  }

  function showTab(next: TabId) {
    setTab(next);
    setQuery("");
    setScreen(next === "group" ? "group" : next);
    setActiveId(null);
  }

  const showTabs = screen === "chats" || screen === "calls" || screen === "contacts" || screen === "wallet" || screen === "settings" || screen === "group" || screen === "broadcast" || screen === "community";

  // Prima esecuzione dopo l'accesso: scelta di handle + nome visualizzato.
  // Finché il profilo non è pronto si resta sulla demo (niente flash).
  if (signedIn && realProfileState === "ready" && realProfile?.onboarded === false) {
    return (
      <OnboardingScreen
        t={t}
        initialName={authUser?.displayName ?? ""}
        onSave={async (handle, displayName) => {
          const saved = await setServerProfile({ data: { handle, displayName } });
          setRealProfile({
            handle: saved.handle,
            displayName: saved.displayName,
            avatar: saved.avatar ?? null,
            onboarded: true,
          });
          setTab("chats");
          setScreen("chats");
        }}
        onSignOut={() => void signOut()}
      />
    );
  }

  // Gruppo del deep link ?join=, risolto con le chat correnti (può essere
  // assente se il gruppo non esiste su questo dispositivo).
  const joinTarget = deepLink?.kind === "join" ? chats.find((c) => c.id === deepLink.id) : undefined;

  return (
    <main
      className="mx-auto flex h-full w-full max-w-[430px] flex-col overflow-hidden bg-bg text-fg"
      style={{
        ["--color-bg" as string]: theme.colors.bg,
        ["--color-surface" as string]: theme.colors.surface,
        ["--color-raised" as string]: theme.colors.raised,
        ["--color-line" as string]: theme.colors.line,
        ["--color-fg" as string]: theme.colors.fg,
        ["--color-muted" as string]: theme.colors.muted,
        ["--color-faint" as string]: theme.colors.faint,
        ["--color-accent" as string]: accent,
        ["--color-ink" as string]: theme.colors.ink,
        ["--color-online" as string]: theme.colors.online,
        ["--color-danger" as string]: theme.colors.danger,
        ["--bubble-alpha" as string]: `${Math.round(bubbleOpacity * 100)}%`,
      }}
      dir={meta.dir}
    >
      {screen === "chats" && (
        <Chats
          t={t}
          query={query}
          setQuery={setQuery}
          chats={
            realMode
              ? filtered.map((c) =>
                  typingByConv[c.id]
                    ? { ...c, previewRaw: `${typingByConv[c.id]} ${t("realTyping")}`, previewKey: undefined }
                    : c,
                )
              : filtered
          }
          onOpen={openChat}
          onNewChat={realMode ? () => setNewChatOpen(true) : undefined}
          onSettings={() => setScreen("settings")}
          onStore={() => {
            setStoreBack("chats");
            setScreen("store");
          }}
          statuses={statuses}
          showMyStatus={statusPrivacy !== "nobody"}
          onAddStatus={() => setStatusOpen(true)}
          onViewStatus={(id) => setStatusView(id)}
          agentSkin={SKINS.find((item) => item.id === skinId)?.src}
          agentClip={SKINS.find((item) => item.id === skinId)?.clip}
          presence={lastSeen !== "nobody"}
          mePhoto={mePhoto}
          meName={meName}
          flags={flags}
          onFlag={toggleFlag}
          onUnread={markUnread}
          onDeleteChat={removeChat}
          channelFollow={channelFollow}
          onToggleChannelFollow={() => setChannelFollow((v) => !v)}
          onOpenCommunity={() => {
            setActiveCommunityId(null);
            setScreen("community");
          }}
          showMarket={showMarket}
          onOpenMarket={() => setMarketOpen(true)}
          lockedChatIds={lockedChatIds}
          lockedUnlocked={lockedUnlocked}
          onRequestLockedFolder={requestLockedFolder}
          onToggleLockedChat={toggleLockedChat}
        />
      )}
      {screen === "calls" && (
        <CallsScreen
          t={t}
          people={chats.filter((c) => !c.group && !c.agent)}
          seePresence={lastSeen !== "nobody"}
          onVoice={(id) => startCall(id, false)}
          onVideo={(id) => startCall(id, true)}
          history={callLog}
          onCallBack={(entry) => startCall(entry.chatId, entry.video)}
          onGroupCall={(ids) => {
            if (ids.length === 0) return;
            setActiveId(ids[0]);
            setCall({ video: false, primaryId: ids[0], participantIds: ids });
          }}
          onSimulate={simulateIncomingCall}
          links={callLinks}
          onCreateLink={createCallLink}
          onCopyLink={copyCallLink}
          onJoinLink={joinCallLink}
        />
      )}
      {screen === "thread" && active && (
        <Thread
          t={t}
          chat={active}
          draft={draft}
          setDraft={setDraft}
          spoilerOn={spoilerOn}
          setSpoilerOn={setSpoilerOn}
          emojiOpen={emojiOpen}
          setEmojiOpen={setEmojiOpen}
          onBack={() => {
            stopSpeak();
            setReplyTo(null);
            setScreen("chats");
          }}
          onSend={() => void handleSend()}
          onSendSilent={() => void handleSend(true)}
          onSchedule={scheduleMessage}
          scheduled={scheduled.filter((s) => s.chatId === active.id)}
          onCancelScheduled={cancelScheduled}
          onPay={() => {
            setSendBack("thread");
            setAttachOpen(false);
            setScreen("send");
          }}
          onCall={() => active && startCall(active.id, false)}
          onVideo={() => active && startCall(active.id, true)}
          attachOpen={attachOpen}
          setAttachOpen={setAttachOpen}
          enterSends={enterSends}
          textScale={textScale}
          wall={walls[active.id] ?? ""}
          fallbackWall={wall}
          themeBackground={theme.background}
          onWall={(value) => {
            setWalls((prev) => {
              const next = { ...prev };
              if (value) next[active.id] = value;
              else delete next[active.id];
              return next;
            });
          }}
          onMedia={(kind, url, duration, extra) => {
            if (realMode && kind === "photo") {
              void handleRealMedia(url);
              return;
            }
            const previewKey =
              extra?.viewOnce && kind === "photo"
                ? "viewOncePhoto"
                : extra?.viewOnce && kind === "video"
                  ? "viewOnceVideo"
                  : kind === "photo"
                    ? "sentPhoto"
                    : kind === "video"
                      ? "sentVideo"
                      : kind === "videomsg"
                        ? "sentVideomsg"
                        : kind === "mini"
                        ? "sentMini"
                        : kind === "sticker"
                          ? "sentSticker"
                          : kind === "gif"
                            ? "sentGif"
                            : kind === "doc"
                              ? "sentDoc"
                              : kind === "location"
                                ? "sentLocation"
                                : kind === "livelocation"
                                  ? "liveLocation"
                                  : kind === "contact"
                                    ? "sentContact"
                                    : kind === "poll"
                                      ? "sentPoll"
                                      : "sentVoice";
            appendMine({ kind, mediaUrl: url, duration, ...extra }, previewKey);
            setAttachOpen(false);
          }}
          onMicFail={() => setToast(t("micDenied"))}
          onStopLive={(messageId) => patchMessage(messageId, (m) => ({ ...m, liveEnded: true }))}
          onViewOnce={(messageId) => patchMessage(messageId, (m) => ({ ...m, viewedOnce: true }))}
          thinking={thinking && active.agent === true}
          e2eeActive={
            realMode &&
            !!active &&
            !active.group &&
            !active.agent &&
            e2eeReady &&
            !!active.peerPublicKey
          }
          typingText={
            realMode && active && typingByConv[active.id]
              ? `${typingByConv[active.id]} ${t("realTyping")}`
              : undefined
          }
          speaking={speaking}
          onReadThread={readThread}
          onReadLine={(text) => void speakText(text)}
          seePresence={lastSeen !== "nobody"}
          lang={lang}
          voiceId={voiceId}
          onAgentTurn={(user, reply) => pushAgentTurn(active.id, user, reply)}
          onDelete={deleteMessage}
          onDeleteForMe={deleteMessageForMe}
          onEdit={editMessage}
          onInfo={() => setScreen("info")}
          onVote={(messageId, optionIdx) =>
            patchMessage(messageId, (m) => {
              if (!m.poll) return m;
              const options = m.poll.options.map((opt, i) => ({
                ...opt,
                votes: Math.max(0, opt.votes + (i === optionIdx ? 1 : 0) - (m.poll!.voted === i ? 1 : 0)),
              }));
              return { ...m, poll: { ...m.poll, options, voted: optionIdx } };
            })
          }
          onPayRequest={requestPay}
          onDeclineRequest={declineRequest}
          onPayShare={splitPayShare}
          onContribute={contributeToPot}
          onPotClose={closePot}
          onSendGift={sendGift}
          onOpenGift={openGift}
          meName={meName}
          allContacts={viewChats.filter((c) => !c.group && !c.agent && !c.saved)}
          replyTo={replyTo}
          onReply={setReplyTo}
          onForward={(text, sourceId) => {
            setForwardText(text);
            setForwardSourceId(sourceId ?? null);
          }}
          onSaveToSaved={saveToSaved}
          onReact={(id, emoji) => patchMessage(id, (m) => ({ ...m, reaction: emoji || undefined }))}
          onChannelReact={toggleChannelReaction}
          channelFollow={channelFollow}
          onToggleChannelFollow={() => setChannelFollow((v) => !v)}
          onStar={(id) => patchMessage(id, (m) => ({ ...m, starred: !m.starred }))}
          onPinMessage={togglePinMessage}
          pulse={pulse}
          skin={active.agent ? SKINS.find((item) => item.id === skinId)?.src : undefined}
          clip={active.agent ? SKINS.find((item) => item.id === skinId)?.clip : undefined}
          mediaQuality={mediaQuality}
          hint={showLongPressHint}
          onDismissHint={dismissLongPressHint}
        />
      )}
      {screen === "info" && active && (
        <InfoScreen
          t={t}
          chat={active}
          onBack={() => setScreen("thread")}
          onCall={() => active && startCall(active.id, false)}
          onVideo={() => active && startCall(active.id, true)}
          onMessage={() => setScreen("thread")}
          onWall={(value) => {
            setWalls((prev) => {
              const next = { ...prev };
              if (value) next[active.id] = value;
              else delete next[active.id];
              return next;
            });
          }}
          wall={walls[active.id] ?? ""}
          disappearing={active.disappearing ?? 0}
          onDisappearing={setDisappearing}
          muted={isMutedFlag(flags[active.id])}
          mutedUntil={flags[active.id]?.mutedUntil}
          onSetMute={(d) => setMute(active.id, d)}
          isBlocked={blocked.includes(active.id)}
          onToggleBlock={() => setBlocked((prev) => (prev.includes(active.id) ? prev.filter((item) => item !== active.id) : [...prev, active.id]))}
          isChatLocked={lockedChatIds.includes(active.id)}
          onToggleChatLock={() => toggleLockedChat(active.id)}
          mediaCount={active.messages.filter((m) => m.kind === "photo" || m.kind === "video" || m.kind === "mini" || m.kind === "videomsg" || m.kind === "gif" || m.kind === "sticker").length}
          starredCount={active.messages.filter((m) => m.starred && !m.removed && !m.deletedForMe).length}
          onStarred={() => setScreen("starred")}
          onExport={() => downloadChatExport(active, t)}
          allContacts={chats.filter((c) => !c.group && !c.agent)}
          isAdmin={isGroupAdmin(active)}
          onDescription={setGroupDescription}
          onPhoto={setGroupPhoto}
          onSendMode={setGroupSendMode}
          onAddMembers={addGroupMembers}
          onRemoveMember={removeGroupMember}
          onToggleAdmin={setGroupAdmin}
        />
      )}
      {screen === "starred" && (
        <StarredScreen
          t={t}
          chats={chats}
          onBack={() => setScreen(active ? "info" : "chats")}
          onOpenChat={(chatId) => openChat(chatId)}
        />
      )}
      {screen === "contacts" && (
        <Contacts
          t={t}
          query={query}
          setQuery={setQuery}
          chats={filtered.filter((c) => !c.group && !c.agent)}
          seePresence={lastSeen !== "nobody"}
          onOpen={openChat}
          onNewChat={realMode ? () => setNewChatOpen(true) : undefined}
        />
      )}
      {screen === "wallet" && (
        <WalletScreen
          t={t}
          balance={balance}
          flux={flux}
          stables={STABLE_META.map((s) => ({ ...s, amount: stableBalances[s.id] }))}
          accruedUnits={accrual.pendingUnits}
          onClaimAccrued={claimAccrued}
          fiat={fiat}
          cardHistory={cardHistory}
          cardAdded={cardAdded}
          onConvert={requestConvert}
          onSpend={spendCard}
          onToggleGoogleWallet={() => setCardAdded((v) => !v)}
          linkedCard={linkedCard}
          linkedHistory={linkedHistory}
          onLinkCard={linkCard}
          onUnlinkCard={unlinkCard}
          onTransferToCard={transferToCard}
          onSend={(pick) => {
            setActiveId("sofia");
            if (pick) setCoin(pick);
            setSendBack("wallet");
            setScreen("send");
          }}
          onReceive={() => {
            setPrefsPage("receive");
            setScreen("prefs");
          }}
          onShowQr={() => setQrShowOpen(true)}
          onScanQr={() => setQrScanOpen(true)}
          onBackup={() => setBackupOpen(true)}
        />
      )}
      {backupOpen && <WalletBackupSheet t={t} address={address} onClose={() => setBackupOpen(false)} />}
      {qrShowOpen && <QrShowSheet t={t} address={address} onClose={() => setQrShowOpen(false)} />}
      {qrScanOpen && (
        <QrScanScreen
          t={t}
          onClose={() => setQrScanOpen(false)}
          onScanned={(parsed) => {
            setQrScanOpen(false);
            setQrConfirm(parsed);
          }}
        />
      )}
      {qrConfirm && (
        <QrConfirmSheet
          t={t}
          pay={qrConfirm}
          available={books[qrConfirm.coin]}
          spendMax={spendMax}
          onClose={() => setQrConfirm(null)}
          onConfirm={confirmQrPay}
        />
      )}
      {screen === "send" && (
        <SendScreen
          t={t}
          coins={[
            { id: "fulgor", name: "Fulgor", ticker: "FULGOR", balance, usd: COIN_PRICES.fulgor },
            { id: "fluxus", name: "Fluxus", ticker: "FLX", balance: flux, usd: COIN_PRICES.fluxus },
            { id: "usdt", name: "USDT", ticker: "USDT", balance: usdt, usd: COIN_PRICES.usdt },
            { id: "usdc", name: "USDC", ticker: "USDC", balance: usdc, usd: COIN_PRICES.usdc },
            { id: "usds", name: "Sky Dollar", ticker: "USDS", balance: usds, usd: COIN_PRICES.usds },
            { id: "usde", name: "Ethena USDe", ticker: "USDe", balance: usde, usd: COIN_PRICES.usde },
            { id: "dai", name: "Dai", ticker: "DAI", balance: dai, usd: COIN_PRICES.dai },
            { id: "rlusd", name: "Ripple USD", ticker: "RLUSD", balance: rlusd, usd: COIN_PRICES.rlusd },
            { id: "pyusd", name: "PayPal USD", ticker: "PYUSD", balance: pyusd, usd: COIN_PRICES.pyusd },
          ]}
          coin={coin}
          onCoin={(id) => {
            setCoin(id);
            setAmount("");
          }}
          amount={amount}
          note={note}
          setNote={setNote}
          recipient={active ? nameOf(active, t) : "Sofia M."}
          canPickRecipient={sendBack === "wallet"}
          onPickRecipient={(id) => setActiveId(id)}
          pickList={chats
            .filter((c) => !c.group)
            .map((c) => ({ id: c.id, name: nameOf(c, t), handle: c.handle ?? "", initials: c.initials, av: c.av }))}
          handle={active?.handle ?? "@sofia.m"}
          initials={active?.initials ?? "SM"}
          av={active?.av ?? "av-0"}
          linkedCard={linkedCard}
          paySource={paySource}
          onPaySource={setPaySource}
          onBack={() => setScreen(sendBack)}
          onKey={pressKey}
          onMax={() => {
            const picked = paySource === "card" && linkedCard ? convertAmount("eur", coin, linkedCard.balanceCents) : books[coin];
            const capped = coin === "fulgor" ? Math.min(picked, spendMax * COIN) : picked;
            setAmount(String(fromUnits(capped)));
          }}
          onSubmit={() => {
            const valueUnits = toUnits(amount);
            const picked = paySource === "card" && linkedCard ? convertAmount("eur", coin, linkedCard.balanceCents) : books[coin];
            if (!valueUnits || valueUnits > picked) {
              setToast(t("insufficient"));
              return;
            }
            if (coin === "fulgor" && valueUnits > spendMax * COIN) {
              setToast(t("prefLimit", { n: spendMax }));
              return;
            }
            setBioOpen(true);
          }}
        />
      )}
      {screen === "prefs" && (
        <PrefsScreen
          t={t}
          page={prefsPage}
          name={meName}
          setName={setMeName}
          about={meAbout}
          setAbout={setMeAbout}
          phone={mePhone}
          setPhone={setMePhone}
          photo={mePhoto}
          setPhoto={(value) => {
            setMePhoto(value);
            if (value) localStorage.setItem("fc-photo", value);
            else localStorage.removeItem("fc-photo");
          }}
          lastSeen={lastSeen}
          setLastSeen={setLastSeen}
          presence={myPresence}
          setPresence={setMyPresence}
          receipts={receipts}
          setReceipts={setReceipts}
          photoPrivacy={photoPrivacy}
          setPhotoPrivacy={setPhotoPrivacy}
          aboutPrivacy={aboutPrivacy}
          setAboutPrivacy={setAboutPrivacy}
          statusPrivacy={statusPrivacy}
          setStatusPrivacy={setStatusPrivacy}
          twoStepPin={twoStepPin}
          setTwoStepPin={(pin) => {
            setTwoStepPin(pin);
            setToast(pin ? t("twoStepSetOk") : t("twoStepOff"));
          }}
          appLock={appLock}
          setAppLock={(mode) => {
            if (mode === "pin" && !twoStepPin) {
              setToast(t("twoStepNeedPin"));
              return;
            }
            setAppLock(mode);
          }}
          spendMax={spendMax}
          setSpendMax={setSpendMax}
          address={address}
          blocked={blocked}
          chats={chats}
          onToggleBlock={(id) => setBlocked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))}
          onTogglePrivate={(id) =>
            setChats((prev) => prev.map((chat) => (chat.id === id ? { ...chat, private: !chat.private } : chat)))
          }
          storageLabel={`${Math.max(1, Math.round(JSON.stringify(chats).length / 1024))} KB`}
          onClearMedia={() => {
            setChats((prev) => prev.map((chat) => ({ ...chat, messages: chat.messages.map((message) => ({ ...message, mediaUrl: undefined })) })));
            setToast(t("prefCleared"));
          }}
          tone={tone}
          setTone={setTone}
          onPlayTone={playTone}
          mediaQuality={mediaQuality}
          setMediaQuality={setMediaQuality}
          dataStats={dataStats}
          onClearChat={clearChatMessages}
          onLogout={() => {
            Object.keys(localStorage)
              .filter((key) => key.startsWith("fc-"))
              .forEach((key) => localStorage.removeItem(key));
            window.location.reload();
          }}
          onCopy={async () => {
            try {
              await navigator.clipboard.writeText(address);
              setToast(t("prefCopied"));
            } catch {
              setToast(address);
            }
          }}
          onBack={() => setScreen("settings")}
          onSaved={() => setToast(t("prefSaved"))}
          wall={wall}
          setWall={setWall}
        />
      )}
      {screen === "settings" && (
        <SettingsScreen
          t={t}
          langLabel={meta.native}
          onLanguage={() => setScreen("language")}
          onTheme={() => setScreen("theme")}
          onThemes={() => setScreen("themes")}
          themeName={theme.name}
          onAgent={() => setScreen("agent")}
          onStore={() => {
            setStoreBack("settings");
            setScreen("store");
          }}
          onBackup={() => setScreen("backup")}
          showMarket={showMarket}
          onToggleMarket={setShowMarket}
          authEnabled={authEnabled}
          signedIn={signedIn}
          accountLabel={realProfile?.handle ? `@${realProfile.handle}` : (authUser?.primaryEmail ?? null)}
          demoMode={demoPref === true}
          onToggleDemoMode={() => setDemoPref((v) => (v === true ? false : true))}
          onSignIn={() => {
            window.location.href = "/login";
          }}
          onSignOut={() => void signOut()}
          bubbleOpacity={bubbleOpacity}
          onBubbleOpacity={(v) => setBubbleOpacity(clampBubbleOpacity(v))}
          name={meName}
          photo={mePhoto}
          onProfile={() => {
            setPrefsPage("profile");
            setScreen("prefs");
          }}
          onBack={() => {
            setTab("chats");
            setScreen("chats");
          }}
          marks={{
            soundMsg: soundIn ? "●" : "○",
            soundSend: soundOut ? "●" : "○",
            vibration: vibrateOn ? "●" : "○",
            enterSends: enterSends ? "●" : "○",
            autodownload: autoDownload ? "●" : "○",
            textSize: textScale === "s" ? "S" : textScale === "l" ? "L" : "M",
            notifMessages: notifMsg ? "●" : "○",
            notifGroups: notifGroup ? "●" : "○",
            notifCalls: notifCall ? "●" : "○",
            notifInapp: notifIn ? "●" : "○",
          }}
          onRow={(key) => {
            if (key === "soundMsg") {
              setSoundIn((v) => !v);
              if (!soundIn) playTone(tone);
              return;
            }
            if (key === "soundSend") {
              setSoundOut((v) => !v);
              if (!soundOut) playTone(tone);
              return;
            }
            if (key === "vibration") {
              setVibrateOn((v) => !v);
              if (!vibrateOn) navigator.vibrate?.(28);
              return;
            }
            if (key === "enterSends") {
              setEnterSends((v) => !v);
              return;
            }
            if (key === "autodownload") {
              setAutoDownload((v) => !v);
              return;
            }
            if (key === "textSize") {
              setTextScale((v) => (v === "s" ? "m" : v === "m" ? "l" : "s"));
              return;
            }
            if (key === "clearHistory") {
              setChats((prev) =>
                prev.map((c) => ({ ...c, messages: [], unread: 0, previewKey: undefined, previewRaw: undefined })),
              );
              setToast(t("confirmed"));
              return;
            }
            if (key === "notifMessages" || key === "notifGroups" || key === "notifCalls") {
              const on = key === "notifMessages" ? notifMsg : key === "notifGroups" ? notifGroup : notifCall;
              const set = key === "notifMessages" ? setNotifMsg : key === "notifGroups" ? setNotifGroup : setNotifCall;
              if (on) {
                set(false);
                return;
              }
              void allowAlerts().then((perm) => {
                if (perm === "granted") {
                  set(true);
                  setToast(t("notifOn"));
                } else {
                  setToast(t("notifDenied"));
                }
              });
              return;
            }
            if (key === "notifInapp") {
              setNotifIn((v) => !v);
              return;
            }
            if (key === "assetFulgor" || key === "assetFluxus" || key === "assetStable") {
              setTab("wallet");
              setScreen("wallet");
              return;
            }
            const page: Partial<Record<CopyKey, PrefsPage>> = {
              profile: "profile",
              phoneNumber: "phone",
              privacy: "privacy",
              security: "security",
              bioRequired: "security",
              tones: "tones",
              privateManage: "private",
              blocked: "blocked",
              spendLimits: "limits",
              storageMgmt: "storage",
              networkUse: "storage",
              mediaQuality: "storage",
              wallpaper: "wallpaper",
              help: "help",
              terms: "terms",
              version: "help",
              logout: "logout",
            };
            const next = page[key];
            if (next) {
              setPrefsPage(next);
              setScreen("prefs");
              return;
            }
            setNotice(t(key));
          }}
        />
      )}
      {screen === "backup" && (
        <BackupScreen
          t={t}
          onBack={() => setScreen("settings")}
          build={buildBackup}
          apply={applyBackup}
          onNote={setToast}
          autoBackup={autoBackup}
          onAutoBackup={setAutoBackup}
          autoBackupAt={autoBackupAt}
        />
      )}
      {screen === "language" && (
        <LanguageScreen
          t={t}
          current={lang}
          onBack={() => setScreen("settings")}
          onPick={(id) => {
            setLang(id);
            setToast(LANGUAGES.find((l) => l.id === id)!.native);
          }}
        />
      )}
      {screen === "theme" && (
        <ThemeScreen
          t={t}
          accent={accent}
          onBack={() => setScreen("settings")}
          onPick={(color, name) => {
            setAccent(color);
            setToast(t("themeApplied", { name }));
          }}
        />
      )}
      {screen === "themes" && (
        <ThemesScreen
          t={t}
          current={themeId}
          onBack={() => setScreen("settings")}
          onPick={(id) => {
            const next = themeById(id);
            setThemeId(next.id);
            setAccent(next.colors.accent);
          }}
        />
      )}
      {screen === "group" && (
        <GroupScreen
          t={t}
          people={(realMode ? realChats : chats).filter((c) => !c.group && !c.agent)}
          onBack={() => {
            setTab("chats");
            setScreen("chats");
          }}
          onCreate={realMode ? createRealGroup : createGroup}
        />
      )}
      {screen === "broadcast" && (
        <BroadcastScreen
          t={t}
          people={chats.filter((c) => !c.group && !c.agent)}
          onBack={() => {
            setTab("chats");
            setScreen("chats");
          }}
          onCreate={createBroadcast}
        />
      )}
      {screen === "community" && (
        <CommunityScreen
          t={t}
          communities={communities}
          activeId={activeCommunityId}
          chats={chats}
          onBack={() => {
            setTab("chats");
            setScreen("chats");
          }}
          onSelect={(id) => setActiveCommunityId(id)}
          onCreate={createCommunity}
          onOpenGroup={(id) => openChat(id)}
          onRemoveGroup={removeGroupFromCommunity}
          onAddGroups={addGroupsToCommunity}
        />
      )}
      {screen === "agent" && (
        <AgentScreen t={t} onBack={() => setScreen("settings")} onPreview={() => void speakText(t("voiceSample"))} />
      )}
      {screen === "store" && (
        <StoreScreen
          t={t}
          skinId={skinId}
          owned={owned}
          balance={balance}
          onBack={() => setScreen(storeBack)}
          onEquip={(id) => {
            setSkinId(id);
            setToast(t("skinBought", { name: t(SKINS.find((item) => item.id === id)?.name ?? "skinOwl") }));
          }}
          onBuy={(id) => {
            const skin = SKINS.find((item) => item.id === id);
            if (!skin) return;
            if (skin.price * COIN > balance) {
              setToast(t("insufficient"));
              return;
            }
            setPendingSkin(id);
            setBioOpen(true);
          }}
        />
      )}

      {statusView && statuses.some((item) => item.chatId === statusView) && (
        <StatusViewer
          t={t}
          items={statuses.filter((item) => item.chatId === statusView)}
          name={statusView === "me" ? t("statusMine") : nameOf(chats.find((c) => c.id === statusView) ?? chats[0]!, t)}
          initials={statusView === "me" ? "TU" : (chats.find((c) => c.id === statusView)?.initials ?? "FC")}
          av={statusView === "me" ? "av-0" : (chats.find((c) => c.id === statusView)?.av ?? "av-0")}
          skin={statusView === "me" ? mePhoto || undefined : undefined}
          onClose={() => setStatusView(null)}
          onSeen={(id) => setStatuses((prev) => prev.map((item) => (item.id === id ? { ...item, seen: true } : item)))}
        />
      )}
      {marketOpen && <MarketSheet t={t} onClose={() => setMarketOpen(false)} />}
      {statusOpen && (
        <StatusComposer
          t={t}
          text={statusText}
          setText={setStatusText}
          color={statusColor}
          setColor={setStatusColor}
          image={statusImage}
          setImage={setStatusImage}
          video={statusVideo}
          setVideo={setStatusVideo}
          onClose={() => setStatusOpen(false)}
          onPublish={publishStatus}
        />
      )}

      {showTabs && <TabBar tab={tab} t={t} onChange={showTab} />}

      {call && active && (
        <CallScreen
          t={t}
          name={nameOf(active, t)}
          initials={active.initials}
          av={active.av}
          photo={active.photo}
          video={call.video}
          participants={call.participantIds
            .map((id) => chats.find((c) => c.id === id))
            .filter((c): c is Chat => Boolean(c))}
          allContacts={chats.filter((c) => !c.group && !c.agent)}
          onAddParticipant={(id) =>
            setCall((prev) => (prev && !prev.participantIds.includes(id) ? { ...prev, participantIds: [...prev.participantIds, id] } : prev))
          }
          onToast={(m) => setToast(m)}
          onEnd={(seconds) => {
            const mins = Math.floor(seconds / 60);
            const stamp = `${mins}:${String(seconds % 60).padStart(2, "0")}`;
            const label = `${t(call.video ? "videoCall" : "voiceCall")} · ${stamp}`;
            appendMine({ text: label }, undefined, label);
            logCall({ chatId: call.primaryId, video: call.video, seconds, missed: false, incoming: call.incoming ?? false });
            setCall(null);
          }}
        />
      )}

      {incoming && (
        <IncomingCall
          t={t}
          chat={chats.find((c) => c.id === incoming.chatId) ?? active}
          video={incoming.video}
          onAccept={() => {
            const id = incoming.chatId;
            const video = incoming.video;
            setIncoming(null);
            startCall(id, video, true);
          }}
          onDecline={() => {
            logCall({ chatId: incoming.chatId, video: incoming.video, seconds: 0, missed: true, incoming: true });
            setIncoming(null);
            setToast(t("callMissed"));
          }}
        />
      )}

      {locked && appLock !== "off" && (
        <AppLockScreen
          t={t}
          mode={appLock}
          hasPin={Boolean(twoStepPin)}
          onUnlockBio={() => void bioVerify().then((res) => {
            if (res.ok) setLocked(false);
            else if (res.reason === "unavailable") setToast(t("bioUnavailable"));
            else if (res.reason === "cancelled") setToast(t("bioCancelled"));
            else setToast(t("bioFailed"));
          })}
          onUnlockPin={(pin) => {
            if (twoStepPin && pin === twoStepPin) {
              setLocked(false);
              return true;
            }
            return false;
          }}
        />
      )}

      {lockedAuthOpen && appLock !== "off" && (
        <AppLockScreen
          t={t}
          mode={appLock}
          hasPin={Boolean(twoStepPin)}
          onUnlockBio={() => void bioVerify().then((res) => {
            if (res.ok) {
              setLockedUnlocked(true);
              setLockedAuthOpen(false);
            } else if (res.reason === "unavailable") setToast(t("bioUnavailable"));
            else if (res.reason === "cancelled") setToast(t("bioCancelled"));
            else setToast(t("bioFailed"));
          })}
          onUnlockPin={(pin) => {
            if (twoStepPin && pin === twoStepPin) {
              setLockedUnlocked(true);
              setLockedAuthOpen(false);
              return true;
            }
            return false;
          }}
          onCancel={() => setLockedAuthOpen(false)}
        />
      )}

      {bioOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60">
          <div className="w-full max-w-[430px] rounded-t-3xl bg-surface p-5 pb-8">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
            <h2 className="text-lg font-semibold">{pendingSkin ? t("skinBuy") : t("bioTitle")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {pendingSkin
                ? t("skinPayBody", {
                    name: t(SKINS.find((item) => item.id === pendingSkin)?.name ?? "skinLynx"),
                    n: SKINS.find((item) => item.id === pendingSkin)?.price ?? 0,
                  })
                : t("bioBody")}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink" onClick={() => void runBio(t("faceId"))}>
                {t("faceId")}
              </button>
              <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-raised font-semibold" onClick={() => void runBio(t("fingerprint"))}>
                {t("fingerprint")}
              </button>
            </div>
            <button className="mt-3 h-11 w-full text-sm text-muted" onClick={() => { setBioOpen(false); setPendingSkin(null); setPendingPay(null); setPendingQrPay(null); setPendingGift(null); }}>
              {t("cancel")}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60" onClick={() => setNotice(null)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-surface p-5 pb-8" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">{notice}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t("comingSoon")}</p>
            <button className="mt-4 h-12 w-full rounded-2xl bg-accent font-semibold text-ink" onClick={() => setNotice(null)}>
              {t("back")}
            </button>
          </div>
        </div>
      )}

      {forwardText && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => { setForwardText(null); setForwardSourceId(null); }}>
          <div className="flex max-h-[70%] w-full max-w-[430px] flex-col rounded-t-3xl bg-bg pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center gap-2 px-2 py-2">
              <button className="grid h-11 w-11 place-items-center" onClick={() => { setForwardText(null); setForwardSourceId(null); }} aria-label={t("voiceClose")}>
                <X />
              </button>
              <h2 className="text-base font-semibold">{t("pickForward")}</h2>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {chats.filter((c) => c.id !== activeId && !flags[c.id]?.archive).map((c) => (
                <button key={c.id} className="flex w-full items-center gap-3 px-4 py-3 text-start" onClick={() => forwardTo(c.id)}>
                  {c.saved ? (
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-ink">
                      <Bookmark size={22} />
                    </span>
                  ) : (
                    <Avatar initials={c.initials} av={c.av} />
                  )}
                  <span className="truncate font-medium">{nameOf(c, t)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {deepLink?.kind === "join" && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setDeepLink(null)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{t("deepJoinTitle")}</h2>
              <button className="grid h-9 w-9 place-items-center text-muted" onClick={() => setDeepLink(null)} aria-label={t("voiceClose")}>
                <X size={18} />
              </button>
            </div>
            {joinTarget?.group ? (
              <>
                <div className="mt-3 flex items-center gap-3">
                  <Avatar initials={joinTarget.initials} av={joinTarget.av} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{nameOf(joinTarget, t)}</span>
                    <span className="block text-sm text-muted">{t("members", { n: joinTarget.members ?? 0 })}</span>
                  </span>
                </div>
                {joinTarget.description ? <p className="mt-2 text-sm text-muted">{joinTarget.description}</p> : null}
                <button
                  type="button"
                  className="mt-4 h-11 w-full rounded-full bg-accent text-sm font-semibold text-ink"
                  onClick={() => {
                    openChat(joinTarget.id);
                    setDeepLink(null);
                  }}
                >
                  {t("deepJoinCta")}
                </button>
              </>
            ) : (
              <>
                <p className="mt-3 text-sm text-muted">{t("deepJoinMissing")}</p>
                <p className="mt-1 text-sm text-muted">{t("deepJoinMissingSub")}</p>
                <button type="button" className="mt-4 h-11 w-full rounded-full bg-raised text-sm font-semibold" onClick={() => setDeepLink(null)}>
                  {t("cancel")}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {deepLink?.kind === "call" && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setDeepLink(null)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{t("callLinkTitle")}</h2>
              <button className="grid h-9 w-9 place-items-center text-muted" onClick={() => setDeepLink(null)} aria-label={t("voiceClose")}>
                <X size={18} />
              </button>
            </div>
            <p className="mt-3 truncate font-mono text-sm text-accent">{`${APP_URL}/?call=${deepLink.code}`}</p>
            <p className="mt-1 text-sm text-muted">
              {deepLink.foundAt
                ? `${t("callLinkCreatedBy")} · ${new Date(deepLink.foundAt).toLocaleDateString([], { day: "2-digit", month: "2-digit" })} ${new Date(deepLink.foundAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                : t("deepCallUnknown")}
            </p>
            <p className="mt-1 text-xs text-muted">{t("callLinkDemo")}</p>
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent text-sm font-semibold text-ink"
              onClick={() => {
                joinCallLink();
                setDeepLink(null);
              }}
            >
              {t("callLinkJoin")}
            </button>
          </div>
        </div>
      )}
      {newChatOpen && (
        <NewChatSheet
          t={t}
          onClose={() => setNewChatOpen(false)}
          onOpenDm={(user) => openPendingDm(user)}
          onCreateGroup={(name, handles) => void createRealGroupByHandles(name, handles)}
        />
      )}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-6">
          <p className="max-w-[390px] rounded-full bg-raised px-4 py-2 text-center text-sm text-fg shadow-lg">{toast}</p>
        </div>
      )}
    </main>
  );
}

// ── Chat vera: onboarding handle + Nuova chat ─────────────────────────────

const HANDLE_RE = /^[a-z0-9_.]{3,20}$/;

function OnboardingScreen({
  t,
  initialName,
  onSave,
  onSignOut,
}: {
  t: (k: CopyKey) => string;
  initialName: string;
  onSave: (handle: string, displayName: string) => Promise<void>;
  onSignOut: () => void;
}) {
  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputCls =
    "h-12 w-full rounded-2xl border border-line bg-raised px-4 text-fg placeholder:text-faint outline-none focus:border-accent";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const h = handle.trim().toLowerCase();
    if (!HANDLE_RE.test(h)) {
      setError(t("realHandleInvalid"));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSave(h, displayName.trim() || h);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(msg.includes("già in uso") ? t("realHandleTaken") : t("realProfileError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex h-full w-full max-w-[430px] flex-col overflow-hidden bg-bg text-fg">
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-5 px-6 py-8">
        <div className="text-center">
          <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-full bg-accent text-3xl font-bold text-ink">F</div>
          <h1 className="text-xl font-bold">{t("realOnboardingTitle")}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t("realOnboardingSub")}</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="mb-1 block text-sm text-muted">{t("realHandleLabel")}</label>
            <input
              className={inputCls}
              value={handle}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""))}
              placeholder={t("realHandlePh")}
              autoComplete="username"
              maxLength={20}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-muted">{t("realNameLabel")}</label>
            <input
              className={inputCls}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t("realNamePh")}
              autoComplete="name"
              maxLength={60}
              required
            />
          </div>
          {error && (
            <p className="rounded-2xl border border-danger/40 bg-danger/10 px-4 py-2 text-sm text-danger">{error}</p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="h-12 w-full cursor-pointer rounded-2xl bg-accent font-semibold text-ink disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? "…" : t("realSaveProfile")}
          </button>
        </form>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full cursor-pointer text-center text-sm text-muted underline-offset-4 hover:underline"
        >
          {t("realSignOut")}
        </button>
      </div>
    </main>
  );
}

type FoundUser = { userId: string; handle: string; displayName: string | null; avatar: string | null; publicKeyJwk: string | null };

function NewChatSheet({
  t,
  onClose,
  onOpenDm,
  onCreateGroup,
}: {
  t: (k: CopyKey) => string;
  onClose: () => void;
  onOpenDm: (user: FoundUser) => void;
  onCreateGroup: (name: string, handles: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<FoundUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"dm" | "group">("dm");
  const [picked, setPicked] = useState<FoundUser[]>([]);
  const [groupName, setGroupName] = useState("");

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setBusy(true);
    const timer = window.setTimeout(() => {
      searchServerUsers({ data: { q: query } })
        .then((rows) => {
          if (!cancelled) setResults(rows);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [q]);

  function togglePick(user: FoundUser) {
    setPicked((prev) =>
      prev.some((p) => p.handle === user.handle)
        ? prev.filter((p) => p.handle !== user.handle)
        : [...prev, user],
    );
  }

  const inputCls =
    "h-12 w-full rounded-2xl border border-line bg-raised px-4 text-fg placeholder:text-faint outline-none focus:border-accent";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-3xl bg-bg text-fg"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-2 px-2 py-2">
          <button className="grid h-11 w-11 place-items-center" onClick={onClose} aria-label={t("back")}>
            <X />
          </button>
          <h2 className="text-base font-semibold">{t("realNewChat")}</h2>
        </header>
        <div className="flex gap-2 px-4 pb-2">
          <button
            className={`flex-1 cursor-pointer rounded-full py-2 text-sm font-semibold ${mode === "dm" ? "bg-accent text-ink" : "bg-surface text-fg"}`}
            onClick={() => setMode("dm")}
          >
            {t("realNewChat")}
          </button>
          <button
            className={`flex-1 cursor-pointer rounded-full py-2 text-sm font-semibold ${mode === "group" ? "bg-accent text-ink" : "bg-surface text-fg"}`}
            onClick={() => setMode("group")}
          >
            {t("realCreateGroup")}
          </button>
        </div>
        {mode === "group" && (
          <div className="px-4 pb-2">
            <input
              className={inputCls}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={t("realGroupName")}
              maxLength={60}
            />
            {picked.length > 0 && (
              <p className="mt-2 text-sm text-muted">{picked.map((p) => `@${p.handle}`).join(", ")}</p>
            )}
          </div>
        )}
        <div className="px-4 pb-2">
          <label className="flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-muted">
            <Search size={16} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("realSearchPh")}
              className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-faint"
            />
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          {busy && <p className="px-4 py-4 text-center text-sm text-muted">…</p>}
          {!busy && q.trim().length >= 2 && results.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted">{t("realNoUsers")}</p>
          )}
          {results.map((user) => {
            const on = picked.some((p) => p.handle === user.handle);
            return (
              <button
                key={user.userId}
                className="flex w-full items-center gap-3 px-4 py-3 text-start"
                onClick={() => (mode === "group" ? togglePick(user) : onOpenDm(user))}
              >
                <Avatar
                  initials={(user.displayName ?? user.handle).slice(0, 2).toUpperCase()}
                  av=""
                  ring={mode === "group" && on}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{user.displayName ?? user.handle}</span>
                  <span className="block truncate text-sm text-muted">@{user.handle}</span>
                </span>
                {mode === "group" && (
                  <span className={`h-5 w-5 rounded-full border ${on ? "border-accent bg-accent" : "border-line"}`} />
                )}
              </button>
            );
          })}
        </div>
        {mode === "group" && (
          <div className="px-4 pb-6">
            <button
              className="h-12 w-full cursor-pointer rounded-2xl bg-accent font-semibold text-ink disabled:opacity-50"
              disabled={!groupName.trim() || picked.length === 0}
              onClick={() => onCreateGroup(groupName.trim(), picked.map((p) => p.handle))}
            >
              {t("realCreateGroup")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function tickLabel(receipt: Receipt | undefined, t: (k: CopyKey) => string) {
  if (receipt === "sent") return t("tickSent");
  if (receipt === "delivered") return t("tickIn");
  return t("tickSeen");
}

function fileStamp() {
  const date = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function fileExt(kind: MediaKind, url: string) {
  if (kind === "photo") return "jpg";
  if (kind === "gif" || url.includes(".gif")) return "gif";
  if (kind === "sticker") return url.includes(".gif") ? "gif" : "png";
  if (kind === "video" || kind === "mini" || kind === "videomsg") return "mp4";
  return "webm";
}

function phoneFile(kind: MediaKind, url: string, index: number) {
  const dir = kind === "photo" ? "FulgorChat Foto" : "FulgorChat Media";
  return { dir, filename: `${dir} ${fileStamp()}-${index + 1}.${fileExt(kind, url)}` };
}

type FsWritable = { write: (data: Blob) => Promise<void>; close: () => Promise<void> };
type FsFile = { createWritable: () => Promise<FsWritable> };
type FsDir = {
  getDirectoryHandle: (name: string, options: { create: boolean }) => Promise<FsDir>;
  getFileHandle: (name: string, options: { create: boolean }) => Promise<FsFile>;
};

async function saveToPhone(files: { url: string; kind: MediaKind }[]) {
  if (files.length === 0) return "empty" as const;
  const named = files.map((file, index) => ({ ...file, ...phoneFile(file.kind, file.url, index) }));
  const picker = (window as unknown as { showDirectoryPicker?: (options: { mode: string; startIn: string }) => Promise<FsDir> }).showDirectoryPicker;
  if (picker) {
    try {
      const root = await picker({ mode: "readwrite", startIn: "downloads" });
      const dirs = new Map<string, FsDir>();
      for (const file of named) {
        let dir = dirs.get(file.dir);
        if (!dir) {
          dir = await root.getDirectoryHandle(file.dir, { create: true });
          dirs.set(file.dir, dir);
        }
        const handle = await dir.getFileHandle(file.filename.slice(file.dir.length + 1), { create: true });
        const writable = await handle.createWritable();
        const blob = await (await fetch(file.url)).blob();
        await writable.write(blob);
        await writable.close();
      }
      return "ok" as const;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancel" as const;
    }
  }
  for (const file of named) {
    const blob = await (await fetch(file.url)).blob();
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(href);
  }
  return "ok" as const;
}

function Ticks({ receipt, onGold, label }: { receipt: Receipt; onGold: boolean; label: string }) {
  const color = receipt === "read" ? "text-[#53bdeb]" : onGold ? "text-ink/45" : "text-muted";
  return (
    <span className={`mt-0.5 flex justify-end ${color}`} aria-label={label}>
      <Check size={15} strokeWidth={2.75} className={receipt === "sent" ? "" : "-me-2.5"} />
      {receipt !== "sent" && <Check size={15} strokeWidth={2.75} />}
    </span>
  );
}

// Ora del messaggio (HH:MM, 24 ore) da m.sentAt; stringa vuota se il messaggio non ne ha una.
function msgTime(m: Msg): string {
  return m.sentAt ? new Date(m.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "";
}

// Riga dei metadati in fondo al fumetto: ora + spunte per i messaggi inviati,
// solo l'ora in piccolo per i messaggi ricevuti (se hanno sentAt).
function MsgMeta({ m, t, onGold }: { m: Msg; t: (k: CopyKey) => string; onGold: boolean }) {
  const time = msgTime(m);
  if (m.mine) {
    return (
      <span className="mt-0.5 flex items-center justify-end gap-1.5">
        {time && <span className="text-[11px] opacity-70">{time}</span>}
        <Ticks receipt={m.receipt ?? "read"} onGold={onGold} label={tickLabel(m.receipt, t)} />
      </span>
    );
  }
  if (!time) return null;
  return <span className="mt-0.5 flex justify-end text-[11px] opacity-60">{time}</span>;
}

function plainOf(m: Msg, t: (k: CopyKey) => string) {
  if (m.removed) return m.text ?? "";
  // Spoiler: mai in chiaro fuori dalla bolla (speciali, salvati, barra dei
  // fissati, ricerca, inoltro/copia, export) — solo il segnaposto.
  if (m.spoiler) return t("spoilerLabel");
  if (m.pay) return m.pay;
  if (m.viewOnce && m.kind === "photo") return t("viewOncePhoto");
  if (m.viewOnce && m.kind === "video") return t("viewOnceVideo");
  if (m.kind === "photo") return t("sentPhoto");
  if (m.kind === "video") return t("sentVideo");
  if (m.kind === "mini") return t("sentMini");
  if (m.kind === "videomsg") return t("sentVideomsg");
  if (m.kind === "voice") return t("sentVoice");
  if (m.kind === "gif") return t("sentGif");
  if (m.kind === "sticker") return t("stickers");
  if (m.kind === "doc") return m.fileName ?? t("sentDoc");
  if (m.kind === "location") return t("sentLocation");
  if (m.kind === "livelocation") return t("liveLocation");
  if (m.kind === "contact") return t("sentContact");
  if (m.kind === "poll") return m.poll?.question ?? t("sentPoll");
  if (m.request) return `${t("requestTitle")}: ${fmtUnits(m.request.amountUnits)} ${TICKERS[m.request.coin]}`;
  if (m.split) return m.split.description;
  if (m.pot) return m.pot.name;
  if (m.gift) return `${t("giftTitle")}: ${fmtUnits(m.gift.amountUnits)} ${TICKERS[m.gift.coin]}`;
  if (m.secret) return "••••";
  return m.text ?? (m.key ? t(m.key) : "");
}

function nameOf(chat: Chat, t: (k: CopyKey) => string) {
  return chat.nameKey ? t(chat.nameKey) : (chat.name ?? "");
}

// Esporta chat: una riga per messaggio — [data ora] Mittente: contenuto.
// Contenuti mai esportati: view-once (mai, nemmeno prima di aprirli), messaggi
// eliminati per tutti ed effimeri scaduti diventano solo la riga
// "Messaggio non disponibile"; i media diventano etichette [Foto]/[Video]/
// [Audio]/[Documento], i pagamenti una riga con l'importo. I messaggi
// eliminati per me non compaiono affatto (come in visibleMessages).
function exportLineOf(m: Msg, t: (k: CopyKey) => string): string {
  if (m.viewOnce || m.removed || (m.expiresAt && m.expiresAt <= Date.now())) return t("replyUnavailable");
  if (m.pay) return `${t("fulgorSent")}: ${m.pay}${m.note ? ` — “${m.note}”` : ""}`;
  if (m.gift) return `${t("giftTitle")}: ${fmtUnits(m.gift.amountUnits)} ${TICKERS[m.gift.coin]}${m.gift.message ? ` — “${m.gift.message}”` : ""}`;
  const caption = m.spoiler ? "" : (m.text ? ` ${m.text}` : "");
  if (m.kind === "photo") return `[${t("sentPhoto")}]${caption}`;
  if (m.kind === "video" || m.kind === "mini") return `[${t("sentVideo")}]${caption}`;
  if (m.kind === "videomsg") return `[${t("sentVideomsg")}]${caption}`;
  if (m.kind === "voice") return `[${t("exportAudio")}]${caption}`;
  if (m.kind === "doc") return `[${t("sentDoc")}]${m.fileName ? ` ${m.fileName}` : ""}${caption}`;
  return plainOf(m, t);
}

function exportStamp(ts: number | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  const date = d.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "numeric" });
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${date} ${time}`;
}

function buildChatExport(chat: Chat, t: (k: CopyKey, vars?: Record<string, string | number>) => string): string {
  const lines = chat.messages
    .filter((m) => !m.deletedForMe)
    .map((m) => `[${exportStamp(m.sentAt)}] ${m.mine ? t("splitYou") : nameOf(chat, t)}: ${exportLineOf(m, t)}`);
  return [`${nameOf(chat, t)}`, t("exportedAt", { date: exportStamp(Date.now()) }), "", ...lines].join("\n");
}

function exportFileName(chat: Chat, t: (k: CopyKey) => string): string {
  const base =
    nameOf(chat, t)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "chat";
  return `fulgorchat-${base}.txt`;
}

function downloadChatExport(chat: Chat, t: (k: CopyKey, vars?: Record<string, string | number>) => string): void {
  const blob = new Blob([buildChatExport(chat, t)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFileName(chat, t);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Menzioni @ nei gruppi: membri menzionabili = io (ME_ID) + memberIds della chat.
// Il nome visualizzato è quello del contatto; per me è meName.
type MemberRef = { id: string; name: string; initials: string; av: string };

function groupMembers(chat: Chat, allContacts: Chat[], meName: string, t: (k: CopyKey) => string): MemberRef[] {
  const list: MemberRef[] = [{ id: ME_ID, name: meName, initials: meName.slice(0, 2).toUpperCase() || "TU", av: "av-0" }];
  for (const id of chat.memberIds ?? []) {
    const c = allContacts.find((x) => x.id === id);
    if (!c) continue;
    list.push({ id, name: nameOf(c, t), initials: c.initials, av: c.av });
  }
  return list;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Id dei membri menzionati nel testo: "@Nome" seguito da fine testo, spazio o
// punteggiatura. Funziona anche sui messaggi salvati prima, che non hanno
// ancora il campo `mentions`.
function mentionIdsInText(text: string, members: MemberRef[]): string[] {
  const ids: string[] = [];
  for (const m of members) {
    if (!m.name) continue;
    if (new RegExp(`@${escapeRegExp(m.name)}(?![\\w])`, "i").test(text)) ids.push(m.id);
  }
  return ids;
}

// Testo con le menzioni @Nome evidenziate (oro e grassetto). Se non ci sono
// membri noti, restituisce il testo così com'è.
function MentionText({ text, members }: { text: string; members: MemberRef[] }) {
  const names = members.map((m) => m.name).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!text || names.length === 0) return <>{text}</>;
  const re = new RegExp(`@(${names.map(escapeRegExp).join("|")})(?![\\w])`, "gi");
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <span key={key++} className="font-bold text-accent">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function makeReplyRef(m: Msg, sender: string, t: (k: CopyKey) => string): ReplyRef {
  return { id: m.id, sender, snippet: m.spoiler ? t("spoilerLabel") : plainOf(m, t), kind: m.pay ? "pay" : (m.kind ?? "text") };
}

// L'originale citato è ancora lì e leggibile? No se eliminato (per tutti o per
// me), se era effimero/view-once e già visto, o se è scaduto.
function replyAvailable(orig: Msg | undefined): boolean {
  if (!orig) return false;
  if (orig.removed || orig.deletedForMe) return false;
  if (orig.viewOnce && orig.viewedOnce) return false;
  if (orig.expiresAt && orig.expiresAt <= Date.now()) return false;
  return true;
}

// Blocco citato sopra il contenuto della bolla: nome mittente + anteprima.
// Toccarlo scorre fino al messaggio originale. Se l'originale non c'è più,
// mostra "Messaggio non disponibile" senza rompersi. Il nome è in oro sulle
// bolle ricevute; sulle proprie (già dorate) è scuro, altrimenti sarebbe
// invisibile.
function ReplyQuoteBlock({
  replyTo,
  messages,
  mine,
  t,
  onJump,
}: {
  replyTo: ReplyRef;
  messages: Msg[];
  mine: boolean;
  t: (k: CopyKey) => string;
  onJump: (id: string) => void;
}) {
  const available = replyAvailable(messages.find((x) => x.id === replyTo.id));
  if (!available) {
    return (
      <span className={`mb-1 block truncate rounded-lg border-s-2 px-2 py-1 text-xs italic opacity-70 ${mine ? "border-black/40 bg-black/10" : "border-accent bg-black/20"}`}>
        {t("replyUnavailable")}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onJump(replyTo.id)}
      className={`mb-1 block w-full truncate rounded-lg border-s-2 px-2 py-1 text-start ${mine ? "border-black/40 bg-black/10" : "border-accent bg-black/20"}`}
    >
      <span className={`block truncate text-xs font-semibold ${mine ? "text-ink" : "text-accent"}`}>{replyTo.sender}</span>
      <span className="block truncate text-xs opacity-70">{replyTo.snippet}</span>
    </button>
  );
}

function previewOf(chat: Chat, t: (k: CopyKey) => string) {
  if (chat.previewRaw) return chat.previewRaw;
  return chat.previewKey ? t(chat.previewKey) : "";
}

function timeOf(chat: Chat, t: (k: CopyKey) => string) {
  if (chat.timeKey) return t(chat.timeKey);
  return chat.timeRaw ?? "";
}

function FulgorPet({
  clip,
  poster,
  pulse = 0,
  line,
  size = 148,
  onTap,
}: {
  clip: string;
  poster?: string;
  pulse?: number;
  line?: string;
  size?: number;
  onTap?: () => void;
}) {
  const level = Math.max(0, Math.min(1, pulse));
  return (
    <button type="button" className="flex flex-col items-center" onClick={onTap}>
      <span className="relative" style={{ width: size, height: size }}>
        <span
          className="absolute inset-0 rounded-full border-4 border-accent"
          style={{ transform: `scale(${1 + level * 0.2})`, opacity: level > 0.04 ? 1 : 0 }}
        />
        <span className="relative block h-full w-full overflow-hidden rounded-full bg-surface">
          <video src={clip} poster={poster} autoPlay muted loop playsInline className="h-full w-full object-cover" />
        </span>
      </span>
      {line && <span className="mt-2 max-w-[220px] rounded-full bg-raised px-3 py-1 text-sm text-fg">{line}</span>}
    </button>
  );
}

function Avatar({ initials, av, ring, skin, clip }: { initials: string; av: string; ring?: boolean; skin?: string; clip?: string }) {
  if (clip || skin) {
    return (
      <span className={`relative grid h-12 w-12 shrink-0 overflow-hidden rounded-full ${ring ? "ring-2 ring-accent" : ""}`}>
        {clip ? (
          <video src={clip} poster={skin} autoPlay muted loop playsInline className="h-full w-full object-cover" />
        ) : (
          <img src={skin} alt="" className="h-full w-full object-cover" />
        )}
      </span>
    );
  }
  return (
    <span className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-semibold ${av === "av-agent" ? "text-ink" : "text-fg"} ${av} ${ring ? "ring-2 ring-accent" : ""}`}>
      {initials}
    </span>
  );
}

function statusBody(item: StatusItem, t: (k: CopyKey, v?: Record<string, string | number>) => string) {
  return item.text || (item.key ? t(item.key) : "");
}

function statusAge(at: number, t: (k: CopyKey, v?: Record<string, string | number>) => string) {
  const mins = Math.max(1, Math.round((Date.now() - at) / 60000));
  if (mins < 60) return t("statusMin", { n: mins });
  return t("statusHour", { n: Math.max(1, Math.round(mins / 60)) });
}

function StatusViewer({
  t,
  items,
  name,
  initials,
  av,
  skin,
  onClose,
  onSeen,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  items: StatusItem[];
  name: string;
  initials: string;
  av: string;
  skin?: string;
  onClose: () => void;
  onSeen: (id: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const item = items[index];
  const onSeenRef = useRef(onSeen);
  const onCloseRef = useRef(onClose);
  onSeenRef.current = onSeen;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (item && !item.seen) onSeenRef.current(item.id);
  }, [item]);

  useEffect(() => {
    if (!items.length) return;
    const id = window.setTimeout(() => {
      setIndex((current) => {
        if (current + 1 >= items.length) {
          onCloseRef.current();
          return current;
        }
        return current + 1;
      });
    }, 5000);
    return () => window.clearTimeout(id);
  }, [index, items.length]);

  if (!item) return null;

  function go(next: number) {
    if (next < 0) return;
    if (next >= items.length) {
      onClose();
      return;
    }
    setIndex(next);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black">
      <div className="relative flex h-full w-full max-w-[430px] flex-col" style={{ background: item.image || item.video ? "#07090d" : item.color }}>
        {item.video && <video src={item.video} className="absolute inset-0 h-full w-full object-cover" autoPlay muted loop playsInline />}
        {item.image && <img src={item.image} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="relative z-10 px-3 pt-3">
          <div className="flex gap-1">
            {items.map((entry, i) => (
              <span key={entry.id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
                <span className={`block h-full bg-white ${i <= index ? "w-full" : "w-0"}`} />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 text-white">
            <Avatar initials={initials} av={av} skin={skin} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{name}</span>
              <span className="text-xs text-white/70">{statusAge(item.at, t)}</span>
            </span>
            <button className="grid h-11 w-11 place-items-center" onClick={onClose} aria-label={t("voiceClose")}>
              <X />
            </button>
          </div>
        </div>
        {!item.image && !item.video && (
          <p className="relative z-10 flex flex-1 items-center justify-center px-8 text-center text-2xl font-semibold text-white">
            {statusBody(item, t)}
          </p>
        )}
        {(item.image || item.video) && item.text && (
          <p className="relative z-10 mx-6 mb-10 rounded-2xl bg-black/45 px-4 py-3 text-center text-lg text-white">{item.text}</p>
        )}
        <button className="absolute inset-y-0 left-0 z-20 w-1/3" onClick={() => go(index - 1)} aria-label={t("back")} />
        <button className="absolute inset-y-0 right-0 z-20 w-1/3" onClick={() => go(index + 1)} aria-label={t("statusAdd")} />
      </div>
    </div>
  );
}

function StatusComposer({
  t,
  text,
  setText,
  color,
  setColor,
  image,
  setImage,
  video,
  setVideo,
  onClose,
  onPublish,
}: {
  t: (k: CopyKey) => string;
  text: string;
  setText: (v: string) => void;
  color: string;
  setColor: (v: string) => void;
  image: string;
  setImage: (v: string) => void;
  video: string;
  setVideo: (v: string) => void;
  onClose: () => void;
  onPublish: () => void;
}) {
  const colors = ["#143028", "#1a2744", "#3a2614", "#3a1830", "#101820"];
  return (
    <div className="fixed inset-0 z-50 flex justify-center" style={{ background: color }}>
      <div className="flex h-full w-full max-w-[430px] flex-col">
        <header className="flex items-center justify-between px-2 py-2 text-white">
          <button className="grid h-11 w-11 place-items-center" onClick={onClose} aria-label={t("voiceClose")}>
            <X />
          </button>
          <button className="h-11 rounded-full bg-white px-4 font-semibold text-ink" onClick={onPublish}>
            {t("statusPublish")}
          </button>
        </header>
        <div className="flex flex-1 items-center justify-center px-6">
          {video ? (
            <video src={video} className="max-h-[60vh] w-full rounded-2xl object-cover" autoPlay muted loop playsInline />
          ) : image ? (
            <img src={image} alt="" className="max-h-[60vh] w-full rounded-2xl object-cover" />
          ) : (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("statusPh")}
              className="w-full resize-none bg-transparent text-center text-2xl font-semibold text-white outline-none placeholder:text-white/50"
              rows={4}
            />
          )}
        </div>
        {(image || video) && (
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("statusPh")}
            className="mx-6 mb-3 rounded-full bg-black/35 px-4 py-3 text-white outline-none placeholder:text-white/60"
          />
        )}
        <div className="flex items-center gap-3 px-4 pb-6">
          {colors.map((swatch) => (
            <button
              key={swatch}
              className={`h-8 w-8 rounded-full ${color === swatch ? "ring-2 ring-white" : ""}`}
              style={{ background: swatch }}
              onClick={() => setColor(swatch)}
              aria-label={swatch}
            />
          ))}
          <label className="ms-auto grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white" aria-label={t("statusVideo")}>
            <Video size={18} />
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setImage("");
                setVideo(URL.createObjectURL(file));
              }}
            />
          </label>
          <label className="grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white">
            <ImageIcon size={18} />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setVideo("");
                const reader = new FileReader();
                reader.onload = () => setImage(String(reader.result ?? ""));
                reader.readAsDataURL(file);
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

// Mercato crypto: listino live (prime 20 per capitalizzazione) dall'API pubblica
// di CoinGecko, senza chiave. CoinMarketCap non si lascia incorporare in un
// iframe (X-Frame-Options: SAMEORIGIN + CSP frame-ancestors 'self'), quindi il
// foglio mostra il listino qui dentro e rimanda al sito con window.open.
type MarketCoin = {
  id: string;
  name: string;
  symbol: string;
  image?: string;
  current_price: number;
  price_change_percentage_24h: number | null;
};
const MARKET_URL =
  "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=20&page=1&sparkline=false&price_change_percentage=24h";

function MarketSheet({ t, onClose }: { t: (k: CopyKey) => string; onClose: () => void }) {
  const [coins, setCoins] = useState<MarketCoin[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(MARKET_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as MarketCoin[];
      setCoins(Array.isArray(data) ? data : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const fmtPrice = (p: number) =>
    p >= 1
      ? p.toLocaleString("en-US", { style: "currency", currency: "USD" })
      : p.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 6 });
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-bg">
      <header className="flex shrink-0 items-center gap-2 px-2 pt-2 pb-2">
        <h1 className="min-w-0 flex-1 truncate px-2 text-xl font-semibold">{t("marketTitle")}</h1>
        <button
          type="button"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-raised text-fg"
          onClick={onClose}
          aria-label={t("voiceClose")}
        >
          <X size={28} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {loading && <p className="py-8 text-center text-sm text-muted">{t("marketLoading")}</p>}
        {!loading && error && (
          <div className="py-8 text-center">
            <p className="text-sm text-muted">{t("marketError")}</p>
            <button type="button" className="mt-4 h-11 rounded-full bg-accent px-5 text-sm font-semibold text-ink" onClick={() => void load()}>
              {t("marketRetry")}
            </button>
          </div>
        )}
        {!loading && !error && coins && (
          <>
            <div className="flex items-center gap-3 border-b border-line py-2 text-xs font-semibold text-muted">
              <span className="w-6 text-center">#</span>
              <span className="flex-1">{t("marketName")}</span>
              <span className="w-24 text-right">{t("marketPrice")}</span>
              <span className="w-16 text-right">{t("market24h")}</span>
            </div>
            {coins.map((c, i) => {
              const change = c.price_change_percentage_24h ?? 0;
              return (
                <div key={c.id} className="flex items-center gap-3 border-b border-line py-2.5">
                  <span className="w-6 text-center text-xs text-muted">{i + 1}</span>
                  {c.image ? <img src={c.image} alt="" className="h-7 w-7 shrink-0 rounded-full" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block text-xs text-muted">{c.symbol.toUpperCase()}</span>
                  </span>
                  <span className="w-24 text-right text-sm font-medium tabular-nums">{fmtPrice(c.current_price)}</span>
                  <span className={`w-16 text-right text-sm font-medium tabular-nums ${change >= 0 ? "text-[#22c55e]" : "text-danger"}`}>
                    {change >= 0 ? "+" : ""}
                    {change.toFixed(2)}%
                  </span>
                </div>
              );
            })}
          </>
        )}
      </div>
      <div className="shrink-0 border-t border-line px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          className="h-12 w-full rounded-full bg-accent text-sm font-semibold text-ink"
          onClick={() => window.open("https://coinmarketcap.com", "_blank", "noopener")}
        >
          {t("marketOpenCmc")}
        </button>
        <p className="mt-2 text-center text-xs leading-relaxed text-muted">{t("marketCmcNote")}</p>
      </div>
    </div>
  );
}

function Chats({
  t,
  query,
  setQuery,
  chats,
  onOpen,
  onSettings,
  onStore,
  statuses,
  showMyStatus = true,
  onAddStatus,
  onViewStatus,
  agentSkin,
  agentClip,
  presence = true,
  mePhoto,
  meName,
  flags,
  onFlag,
  onUnread,
  onDeleteChat,
  channelFollow,
  onToggleChannelFollow,
  onOpenCommunity,
  showMarket,
  onOpenMarket,
  lockedChatIds,
  lockedUnlocked,
  onRequestLockedFolder,
  onToggleLockedChat,
  onNewChat,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  query: string;
  setQuery: (v: string) => void;
  chats: Chat[];
  onOpen: (id: string) => void;
  onSettings: () => void;
  onNewChat?: () => void;
  onStore: () => void;
  statuses: StatusItem[];
  showMyStatus?: boolean;
  onAddStatus: () => void;
  onViewStatus: (chatId: string) => void;
  agentSkin?: string;
  agentClip?: string;
  presence?: boolean;
  mePhoto?: string;
  meName: string;
  flags: Record<string, ChatFlag>;
  onFlag: (id: string, key: keyof ChatFlag) => void;
  onUnread: (id: string) => void;
  onDeleteChat: (id: string) => void;
  channelFollow: boolean;
  onToggleChannelFollow: () => void;
  onOpenCommunity: () => void;
  showMarket: boolean;
  onOpenMarket: () => void;
  lockedChatIds: string[];
  lockedUnlocked: boolean;
  onRequestLockedFolder: () => void;
  onToggleLockedChat: (id: string) => void;
}) {
  const [othersOpen, setOthersOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [dropAsk, setDropAsk] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showLocked, setShowLocked] = useState(false);
  const [channelsOpen, setChannelsOpen] = useState(false);
  // L'utente ha chiesto di aprire la cartella bloccate ma l'autenticazione era ancora in corso.
  const lockedPending = useRef(false);
  useEffect(() => {
    if (lockedUnlocked && lockedPending.current) {
      lockedPending.current = false;
      setShowLocked(true);
      setShowArchive(false);
    }
  }, [lockedUnlocked]);
  const hold = useRef<number | null>(null);
  const held = useRef(false);
  const holdAt = useRef<{ x: number; y: number } | null>(null);
  const menuAt = useRef(0);
  const channel = chats.find((c) => c.channel);
  const listed = useMemo(() => {
    // "Messaggi salvati" sempre in cima; poi il canale, poi le fissate in
    // ordine di fissaggio (pinAt crescente); poi le altre.
    const byPin = (a: Chat, b: Chat) =>
      Number(Boolean(b.saved)) - Number(Boolean(a.saved)) ||
      Number(Boolean(b.channel)) - Number(Boolean(a.channel)) ||
      Number(Boolean(flags[b.id]?.pin)) - Number(Boolean(flags[a.id]?.pin)) ||
      (flags[a.id]?.pinAt ?? Infinity) - (flags[b.id]?.pinAt ?? Infinity);
    if (showLocked) {
      return chats
        .filter((c) => lockedChatIds.includes(c.id))
        .slice()
        .sort(byPin);
    }
    return chats
      .filter((c) => !lockedChatIds.includes(c.id))
      .filter((c) => Boolean(flags[c.id]?.archive) === showArchive)
      .filter((c) => c.channel ? channelFollow : true)
      .slice()
      .sort(byPin);
  }, [chats, flags, showArchive, channelFollow, showLocked, lockedChatIds]);
  const mine = statuses.filter((item) => item.chatId === "me");
  const others = chats.filter((c) => !c.agent && !c.group && statuses.some((item) => item.chatId === c.id));
  const unseen = others.filter((c) => statuses.some((item) => item.chatId === c.id && !item.seen)).length;
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <img src="/logo-mark.png?v=3" alt="Fulgor" className="h-12 w-12 shrink-0 object-contain" />
          <h1 className="truncate text-lg font-semibold tracking-tight">
            Fulgor<span className="text-accent">Chat</span>
          </h1>
        </div>
        <div className="flex shrink-0 items-center">
          <button className="relative grid h-11 w-11 place-items-center" onClick={() => setOthersOpen(true)} aria-label={t("statusOthers")}>
            <svg viewBox="0 0 36 36" className={`pointer-events-none absolute h-10 w-10 ${unseen ? "status-ring-spin text-accent" : "text-line"}`} aria-hidden="true">
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray={(() => {
                  const length = 2 * Math.PI * 15.5;
                  if (!unseen) return `${length}`;
                  const parts = Math.min(4, unseen);
                  const gap = parts === 1 ? 18 : 5;
                  const dash = (length - gap * parts) / parts;
                  return Array.from({ length: parts }, () => `${dash} ${gap}`).join(" ");
                })()}
              />
            </svg>
            <img src="/logo-mark.png?v=3" alt="" className="h-[26px] w-[26px] object-contain" />
            {unseen > 0 && (
              <span className="absolute -top-0.5 -end-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-ink">
                {unseen}
              </span>
            )}
          </button>
          <button className="grid h-11 w-11 place-items-center text-accent" onClick={onStore} aria-label={t("store")}>
            <Store size={22} />
          </button>
          {onNewChat && (
            <button className="grid h-11 w-11 place-items-center text-accent" onClick={onNewChat} aria-label={t("realNewChat")}>
              <MessageCircle size={22} />
            </button>
          )}
          <button className="grid h-11 w-11 place-items-center text-fg" onClick={onSettings} aria-label={t("tabSettings")}>
            <Settings size={22} />
          </button>
        </div>
      </header>
      <div className="px-4 pb-2">
        <label className="flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-muted">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchChats")}
            className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-faint"
          />
        </label>
      </div>
      <div className="flex gap-3 overflow-x-auto px-4 py-2">
        {showMarket && (
          <button className="flex w-16 shrink-0 flex-col items-center gap-1" onClick={onOpenMarket} aria-label={t("marketTitle")}>
            <span className="rounded-full bg-accent p-0.5">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-surface text-accent">
                <TrendingUp size={22} />
              </span>
            </span>
            <span className="w-full truncate text-center text-xs text-muted">{t("marketLabel")}</span>
          </button>
        )}
        {showMyStatus ? (
          <div className="flex w-16 shrink-0 flex-col items-center gap-1">
            <span className="relative">
              <button
                className={`rounded-full p-0.5 ${mine.length ? "bg-accent" : "bg-line"}`}
                onClick={() => (mine.length ? onViewStatus("me") : onAddStatus())}
                aria-label={t("statusMine")}
              >
                <Avatar initials="TU" av="av-0" skin={mePhoto || undefined} />
              </button>
              <button
                className="absolute -bottom-0.5 -end-0.5 grid h-5 w-5 place-items-center rounded-full bg-accent text-ink"
                onClick={onAddStatus}
                aria-label={t("statusAdd")}
              >
                <Plus size={12} />
              </button>
            </span>
            <span className="w-full truncate text-center text-xs text-muted">{t("statusMine")}</span>
          </div>
        ) : (
          <div className="flex w-16 shrink-0 flex-col items-center gap-1">
            <button
              className="grid h-12 w-12 place-items-center rounded-full bg-surface text-accent"
              onClick={onAddStatus}
              aria-label={t("statusAdd")}
            >
              <Plus size={20} />
            </button>
          </div>
        )}
        {others.map((c) => {
          const fresh = statuses.some((item) => item.chatId === c.id && !item.seen);
          return (
            <button key={c.id} className="flex w-16 shrink-0 flex-col items-center gap-1" onClick={() => onViewStatus(c.id)}>
              <span className={`rounded-full p-0.5 ${fresh ? "bg-accent" : "bg-line"}`}>
                <Avatar initials={c.initials} av={c.av} />
              </span>
              <span className="w-full truncate text-center text-xs text-muted">{nameOf(c, t).split(" ")[0]}</span>
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))]">
        <button className="flex w-full items-center gap-3 px-4 py-3 text-start text-accent" onClick={onOpenCommunity}>
          <Users size={18} />
          <span className="flex-1 font-medium">{t("community")}</span>
          <ChevronRight size={16} className="text-faint" />
        </button>
        {chats.some((c) => flags[c.id]?.archive && !lockedChatIds.includes(c.id)) && (
          <button className="flex w-full items-center gap-3 px-4 py-3 text-start text-accent" onClick={() => { setShowArchive((v) => !v); setShowLocked(false); }}>
            <Archive size={18} />
            <span className="flex-1 font-medium">{t("archivedChats")}</span>
            <span className="text-sm text-muted">{chats.filter((c) => flags[c.id]?.archive && !lockedChatIds.includes(c.id)).length}</span>
          </button>
        )}
        {lockedChatIds.length > 0 && (
          <button
            className="flex w-full items-center gap-3 px-4 py-3 text-start text-accent"
            onClick={() => {
              if (lockedUnlocked) {
                setShowLocked((v) => !v);
                setShowArchive(false);
              } else {
                lockedPending.current = true;
                onRequestLockedFolder();
              }
            }}
          >
            <Lock size={18} />
            <span className="flex-1 font-medium">{t("lockedChats")}</span>
            <span className="text-sm text-muted">{lockedChatIds.length}</span>
          </button>
        )}
        {listed.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t("noResults")}</p>}
        {listed.map((c) => (
          <button
            key={c.id}
            className="flex w-full items-center gap-3 px-4 py-3 text-start select-none"
            onPointerDown={(e) => {
              held.current = false;
              holdAt.current = { x: e.clientX, y: e.clientY };
              hold.current = window.setTimeout(() => {
                held.current = true;
                menuAt.current = Date.now();
                setMenuId(c.id);
              }, 420);
            }}
            onPointerMove={(e) => {
              const start = holdAt.current;
              if (!start || !hold.current) return;
              if (Math.abs(e.clientX - start.x) > 8 || Math.abs(e.clientY - start.y) > 8) {
                window.clearTimeout(hold.current);
                hold.current = null;
              }
            }}
            onPointerUp={() => {
              if (hold.current) window.clearTimeout(hold.current);
              hold.current = null;
            }}
            onPointerCancel={() => {
              if (hold.current) window.clearTimeout(hold.current);
              hold.current = null;
            }}
            onClick={() => {
              if (held.current) {
                held.current = false;
                return;
              }
              onOpen(c.id);
            }}
          >
            <span className="relative">
              {c.saved ? (
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-ink">
                  <Bookmark size={22} />
                </span>
              ) : (
                <Avatar initials={c.initials} av={c.av} skin={c.agent ? agentSkin : (c.photo ?? undefined)} clip={c.agent ? agentClip : undefined} />
              )}
              {presence && visiblePresence(c) !== "offline" && (
                <span
                  className={`absolute end-0 bottom-0 h-3 w-3 rounded-full ring-2 ring-bg ${visiblePresence(c) === "online" ? "bg-online" : visiblePresence(c) === "away" ? "bg-accent" : "bg-danger"}`}
                />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1 truncate font-medium">
                  <span className="truncate">{nameOf(c, t)}</span>
                  {c.agent && <span className="shrink-0 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-ink">AI</span>}
                  {c.channel && (
                    <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-ink">
                      <Megaphone size={10} /> {t("channelLabel")}
                    </span>
                  )}
                  {c.isBroadcast && (
                    <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-ink">
                      <Megaphone size={10} /> {t("broadcastList")}
                    </span>
                  )}
                  {c.channel && <BadgeCheck size={14} className="shrink-0 text-accent" />}
                  {flags[c.id]?.pin && <Pin size={12} className="shrink-0 text-accent" />}
                  {lockedChatIds.includes(c.id) && <Lock size={12} className="shrink-0 text-accent" />}
                  {isMutedFlag(flags[c.id]) && <BellOff size={12} className="shrink-0 text-faint" />}
                </span>
                <span className="shrink-0 text-xs text-faint">{timeOf(c, t)}</span>
              </span>
              <span className="mt-0.5 block truncate text-sm text-muted">
                {lockedChatIds.includes(c.id)
                  ? t("lockedChatPreview")
                  : (
                    <>
                      {c.private ? `${t("privateChat")} · ` : ""}
                      {previewOf(c, t)}
                    </>
                  )}
              </span>
            </span>
            {c.unread > 0 && !isMutedFlag(flags[c.id]) && !lockedChatIds.includes(c.id) && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-ink">
                {c.unread}
              </span>
            )}
            {(() => {
              // Badge "@": l'ultimo messaggio del gruppo menziona me.
              if (!c.group) return null;
              const last = [...c.messages].reverse().find((m) => !m.deletedForMe && !m.removed);
              if (!last) return null;
              const mentioned =
                last.mentions?.includes(ME_ID) ||
                mentionIdsInText(last.text ?? (last.key ? t(last.key) : ""), groupMembers(c, chats.filter((x) => !x.group && !x.agent), meName, t)).includes(ME_ID);
              if (!mentioned) return null;
              return (
                <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent/20 px-1 text-xs font-bold text-accent" title={t("mentionYou")}>
                  @
                </span>
              );
            })()}
          </button>
        ))}
        {!channelFollow && channel && (
          <button type="button" className="mx-4 mt-2 mb-2 flex h-12 items-center gap-3 rounded-2xl bg-surface px-4 text-start" onClick={() => setChannelsOpen(true)}>
            <Megaphone size={20} className="shrink-0 text-accent" />
            <span className="font-medium">{t("channels")}</span>
          </button>
        )}
      </div>
      {menuId && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => { if (Date.now() - menuAt.current < 700) return; setMenuId(null); setDropAsk(false); }}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-3 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            {showLocked ? (
              <button
                className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium"
                onClick={() => {
                  onToggleLockedChat(menuId);
                  if (lockedChatIds.length <= 1) setShowLocked(false);
                  setMenuId(null);
                }}
              >
                {t("unlockChat")}
              </button>
            ) : (
              <>
                {(["pin", "mute", "archive"] as const).map((key) => (
                  <button
                    key={key}
                    className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium"
                    onClick={() => {
                      // Ripristinando dall'archivio si torna alla lista principale.
                      if (key === "archive" && flags[menuId]?.archive) setShowArchive(false);
                      onFlag(menuId, key);
                      setMenuId(null);
                    }}
                  >
                    {t(key === "pin" ? (flags[menuId]?.pin ? "pinOff" : "pinOn") : key === "mute" ? (isMutedFlag(flags[menuId]) ? "muteOff" : "muteOn") : flags[menuId]?.archive ? "archiveOff" : "archiveOn")}
                  </button>
                ))}
                <button
                  className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium"
                  onClick={() => {
                    onToggleLockedChat(menuId);
                    setMenuId(null);
                  }}
                >
                  {t("lockChat")}
                </button>
              </>
            )}
            <button className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium" onClick={() => { onUnread(menuId); setMenuId(null); setDropAsk(false); }}>
              {t("markUnread")}
            </button>
            <button
              className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-semibold text-danger"
              onClick={() => {
                if (!dropAsk) {
                  setDropAsk(true);
                  return;
                }
                onDeleteChat(menuId);
                setMenuId(null);
                setDropAsk(false);
              }}
            >
              {t("deleteChat")}
            </button>
          </div>
        </div>
      )}
      {channelsOpen && channel && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setChannelsOpen(false)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("channels")}</p>
            <div className="flex items-center gap-3">
              <Avatar initials={channel.initials} av={channel.av} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 font-medium">
                  {nameOf(channel, t)} <BadgeCheck size={16} className="shrink-0 text-accent" />
                </span>
                <span className="block truncate text-sm text-muted">{t("channelDesc")}</span>
              </span>
              <button
                type="button"
                className="h-10 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-ink"
                onClick={() => {
                  onToggleChannelFollow();
                  setChannelsOpen(false);
                }}
              >
                {t("channelFollow")}
              </button>
            </div>
          </div>
        </div>
      )}
      {othersOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setOthersOpen(false)}>
          <div className="flex max-h-[80%] w-full max-w-[430px] flex-col rounded-t-3xl bg-bg pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center gap-2 px-2 py-2">
              <button className="grid h-11 w-11 place-items-center text-accent" onClick={() => setOthersOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
              <h2 className="text-base font-semibold">{t("statusOthers")}</h2>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {others.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t("statusNone")}</p>}
              {others.map((c) => {
                const latest = [...statuses].reverse().find((item) => item.chatId === c.id);
                const fresh = statuses.some((item) => item.chatId === c.id && !item.seen);
                if (!latest) return null;
                return (
                  <button
                    key={c.id}
                    className="flex w-full items-center gap-3 px-4 py-3 text-start"
                    onClick={() => {
                      setOthersOpen(false);
                      onViewStatus(c.id);
                    }}
                  >
                    <span className={`rounded-full p-0.5 ${fresh ? "bg-accent" : "bg-line"}`}>
                      <Avatar initials={c.initials} av={c.av} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{nameOf(c, t)}</span>
                      <span className="block truncate text-sm text-muted">{statusBody(latest, t)}</span>
                    </span>
                    <span className="shrink-0 text-xs text-faint">{statusAge(latest.at, t)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// Regalo con biglietto: disegni semplici in CSS/SVG, oro su scuro, uno per occasione.
const GIFT_DESIGNS: Record<GiftDesign, { label: CopyKey; bg: string; ring: string; icon: "birthday" | "thanks" | "love" }> = {
  birthday: { label: "giftBirthday", bg: "from-[#3a2c10] via-[#241c0c] to-[#171208]", ring: "border-accent/70", icon: "birthday" },
  thanks: { label: "giftThanks", bg: "from-[#12281f] via-[#0f1f1a] to-[#0d130f]", ring: "border-[#7fc8a9]/60", icon: "thanks" },
  love: { label: "giftLove", bg: "from-[#33121f] via-[#22101a] to-[#180d12]", ring: "border-[#e78ba7]/60", icon: "love" },
};

function GiftDesignIcon({ design, size = 20 }: { design: GiftDesign; size?: number }) {
  if (design === "birthday") return <Cake size={size} />;
  if (design === "thanks") return <HandHeart size={size} />;
  return <Heart size={size} />;
}

// Carta regalo in chat. Chiusa (destinatario, non ancora aperta): busta dorata,
// solo "Regalo" e l'invito ad aprirla — importo e messaggio restano nascosti.
// Aperta (o mittente): disegno, importo e messaggio, con animazione di apertura.
function GiftCard({
  m,
  t,
  onOpen,
}: {
  m: Msg;
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  onOpen: (messageId: string) => void;
}) {
  const gift = m.gift!;
  const design = GIFT_DESIGNS[gift.design] ?? GIFT_DESIGNS.birthday;
  const opened = m.mine || gift.opened;
  if (!opened) {
    return (
      <button
        type="button"
        aria-label={t("giftTapToOpen")}
        onClick={() => onOpen(m.id)}
        className={`block w-full rounded-2xl border bg-gradient-to-br p-4 text-left text-fg transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] ${design.bg} ${design.ring}`}
      >
        <span className="flex items-center justify-center gap-2 text-sm font-semibold text-accent">
          <Gift size={18} /> {t("giftTitle")}
        </span>
        <span className="mt-3 grid place-items-center">
          <span className="grid h-16 w-16 place-items-center rounded-full border border-accent/50 bg-black/30 text-accent">
            <GiftDesignIcon design={gift.design} size={28} />
          </span>
        </span>
        <span className="mt-3 block text-center text-xs opacity-70">{t("giftTapToOpen")}</span>
      </button>
    );
  }
  return (
    <div className={`gift-open w-full rounded-2xl border bg-gradient-to-br p-4 text-fg ${design.bg} ${design.ring}`}>
      <span className="flex items-center gap-2 text-sm font-semibold text-accent">
        <GiftDesignIcon design={gift.design} size={18} /> {t("giftTitle")} · {t(design.label)}
      </span>
      <span className="mt-2 block text-center text-xl font-bold tracking-wide">{fmtUnits(gift.amountUnits)} {TICKERS[gift.coin]}</span>
      {gift.message && <span className="mt-2 block text-center text-sm italic opacity-90">“{gift.message}”</span>}
      <span className="mt-2 block text-center text-xs opacity-60">{m.mine ? t("giftSentLabel") : t("giftReceivedLabel")}</span>
    </div>
  );
}

function Thread({
  t,
  chat,
  draft,
  setDraft,
  spoilerOn,
  setSpoilerOn,
  emojiOpen,
  setEmojiOpen,
  onBack,
  onSend,
  onSendSilent,
  onSchedule,
  scheduled,
  onCancelScheduled,
  onPay,
  onCall,
  onVideo,
  attachOpen,
  setAttachOpen,
  enterSends,
  textScale,
  wall,
  fallbackWall,
  themeBackground,
  onWall,
  onMedia,
  onMicFail,
  onStopLive,
  onViewOnce,
  thinking,
  typingText,
  speaking,
  onReadThread,
  onReadLine,
  seePresence = true,
  lang,
  voiceId,
  onAgentTurn,
  onDelete,
  onDeleteForMe,
  onEdit,
  onInfo,
  onVote,
  onPayRequest,
  onDeclineRequest,
  onPayShare,
  onContribute,
  onPotClose,
  onSendGift,
  onOpenGift,
  meName,
  allContacts,
  replyTo,
  onReply,
  onForward,
  onSaveToSaved,
  onReact,
  onChannelReact,
  channelFollow,
  onToggleChannelFollow,
  onStar,
  onPinMessage,
  pulse,
  skin,
  clip,
  mediaQuality,
  hint = false,
  onDismissHint,
  e2eeActive = false,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  chat: Chat;
  draft: string;
  setDraft: (v: string) => void;
  spoilerOn: boolean;
  setSpoilerOn: (v: boolean) => void;
  emojiOpen: boolean;
  setEmojiOpen: (v: boolean) => void;
  onBack: () => void;
  onSend: () => void;
  onSendSilent: () => void;
  onSchedule: (text: string, at: number, silent: boolean) => void;
  scheduled: ScheduledMsg[];
  onCancelScheduled: (id: string) => void;
  onPay: () => void;
  onCall: () => void;
  onVideo: () => void;
  attachOpen: boolean;
  setAttachOpen: (v: boolean) => void;
  enterSends: boolean;
  textScale: "s" | "m" | "l";
  wall: string;
  fallbackWall: string;
  themeBackground: string;
  onWall: (value: string) => void;
  onMedia: (kind: MediaKind, url: string, duration?: number, extra?: Partial<Msg>) => void;
  onMicFail: () => void;
  onStopLive: (messageId: string) => void;
  onViewOnce: (messageId: string) => void;
  thinking: boolean;
  typingText?: string;
  speaking: boolean;
  onReadThread: () => void;
  onReadLine: (text: string) => void;
  seePresence?: boolean;
  lang: string;
  voiceId: string;
  onAgentTurn: (user: string, reply: string) => void;
  onDelete: (messageId: string) => void;
  onDeleteForMe: (messageId: string) => void;
  onEdit: (messageId: string, text: string) => void;
  onInfo: () => void;
  onVote: (messageId: string, optionIdx: number) => void;
  onPayRequest: (messageId: string) => void;
  onDeclineRequest: (messageId: string) => void;
  onPayShare: (messageId: string) => void;
  onContribute: (messageId: string, units: number) => void;
  onPotClose: (messageId: string) => void;
  onSendGift: (gift: { coin: CoinId; units: number; design: GiftDesign; message: string }) => void;
  onOpenGift: (messageId: string) => void;
  meName: string;
  allContacts: Chat[];
  replyTo: ReplyRef | null;
  onReply: (ref: ReplyRef | null) => void;
  onForward: (text: string, sourceId?: string) => void;
  onSaveToSaved: (text: string, sourceId?: string) => void;
  onReact: (messageId: string, emoji: string) => void;
  onChannelReact: (messageId: string, emoji: string) => void;
  channelFollow: boolean;
  onToggleChannelFollow: () => void;
  onStar: (messageId: string) => void;
  onPinMessage: (messageId: string) => void;
  pulse?: number;
  skin?: string;
  clip?: string;
  mediaQuality: MediaQuality;
  hint?: boolean;
  onDismissHint?: () => void;
  /** Chat 1:1 reale con cifratura attiva: mostra il badge E2EE in testata. */
  e2eeActive?: boolean;
}) {
  const shown = visiblePresence(chat);
  const canWrite = (!chat.group || chat.sendMode !== "admins" || isGroupAdmin(chat)) && !chat.channel;
  const status = typingText
    ? typingText
    : chat.saved
      ? ""
    : chat.agent
      ? thinking
        ? t("agentThinking")
        : t("agentStatus")
      : chat.channel
        ? t("channelLabel")
        : chat.private
          ? t("privateChat")
          : chat.group
            ? t("members", { n: chat.members ?? 0 })
            : !seePresence
              ? ""
              : presenceText(shown, t) || t("seenRecent");
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const miniRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const discardRef = useRef(false);
  const liveRef = useRef(false);
  const lockRef = useRef(false);
  const cancelRef = useRef(false);
  const gesture = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const [recording, setRecording] = useState(false);
  const [armed, setArmed] = useState(false);
  const [locked, setLocked] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [lift, setLift] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  // Video messaggio tondo: foglio di registrazione con anteprima live.
  const [vmOpen, setVmOpen] = useState(false);
  const [vmRecording, setVmRecording] = useState(false);
  const [vmElapsed, setVmElapsed] = useState(0);
  const [vmDenied, setVmDenied] = useState(false);
  const [vmReady, setVmReady] = useState(false);
  const [vmPreview, setVmPreview] = useState<string | null>(null);
  const vmStream = useRef<MediaStream | null>(null);
  const vmRecRef = useRef<MediaRecorder | null>(null);
  const vmChunks = useRef<Blob[]>([]);
  const vmStarted = useRef(0);
  const vmLiveRef = useRef<HTMLVideoElement>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceDenied, setVoiceDenied] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [petMood, setPetMood] = useState<"idle" | "tap" | "think" | "speak">("idle");
  const [petLine, setPetLine] = useState("");
  const bootStream = useRef<MediaStream | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  // Spoiler: id dei messaggi spoiler già rivelati con un tap (solo locale,
  // non persistito: dopo un reload lo spoiler torna nascosto).
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [flashId, setFlashId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [infoId, setInfoId] = useState<string | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqCoin, setReqCoin] = useState<CoinId>("fulgor");
  const [reqAmount, setReqAmount] = useState("");
  const [reqNote, setReqNote] = useState("");
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitCoin, setSplitCoin] = useState<CoinId>("fulgor");
  const [splitAmount, setSplitAmount] = useState("");
  const [splitDesc, setSplitDesc] = useState("");
  const [potOpen, setPotOpen] = useState(false);
  const [potCoin, setPotCoin] = useState<CoinId>("fulgor");
  const [potName, setPotName] = useState("");
  const [potGoal, setPotGoal] = useState("");
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftCoin, setGiftCoin] = useState<CoinId>("fulgor");
  const [giftAmount, setGiftAmount] = useState("");
  const [giftDesign, setGiftDesign] = useState<GiftDesign>("birthday");
  const [giftMessage, setGiftMessage] = useState("");
  const [contributeId, setContributeId] = useState<string | null>(null);
  const [contributeAmount, setContributeAmount] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  // Visualizza una volta: vale per la prossima foto/video inviata dal foglio allegati.
  const [viewOnce, setViewOnce] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  // Long-press su Invia: foglio opzioni (silenzioso / programma), selettore
  // data-ora e vista dei messaggi programmati di questa chat.
  const [sendSheet, setSendSheet] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [scheduleSilent, setScheduleSilent] = useState(false);
  const [scheduledOpen, setScheduledOpen] = useState(false);
  const sendTimer = useRef<number | null>(null);
  const sendLongPressed = useRef(false);
  const clearSendTimer = () => {
    if (sendTimer.current !== null) {
      window.clearTimeout(sendTimer.current);
      sendTimer.current = null;
    }
  };
  // Valore datetime-local ("YYYY-MM-DDTHH:MM") in ora locale.
  function toLocalInput(d: Date) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const [viewOnceOpen, setViewOnceOpen] = useState<Msg | null>(null);
  const msgHold = useRef<number | null>(null);
  // Swipe-right-to-reply (stile WhatsApp): trascina la bolla a destra per citarla.
  const swipeStart = useRef<{ id: string; x: number; y: number; dx: number } | null>(null);
  const [swipe, setSwipe] = useState<{ id: string; dx: number } | null>(null);
  const [editSrc, setEditSrc] = useState<string | null>(null);
  const [tray, setTray] = useState<"emoji" | "sticker" | "gif">("emoji");
  // Scheda sticker a slide (stile WhatsApp): indice del pacchetto corrente e
  // ref al contenitore del pager per il salto da selettore.
  const [stickerPackIdx, setStickerPackIdx] = useState(0);
  const stickerPagerRef = useRef<HTMLDivElement>(null);
  const [gifQuery, setGifQuery] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const holdAt = useRef<{ x: number; y: number } | null>(null);
  const [away, setAway] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [find, setFind] = useState("");
  // Menzioni @ nei gruppi: picker chiuso con Esc o toccando fuori (si riapre
  // al prossimo carattere digitato).
  const [mentionClosed, setMentionClosed] = useState(false);
  const [mentionIdx, setMentionIdx] = useState(0);
  const visibleMessages = chat.messages
    .filter((m) => !m.deletedForMe)
    .filter((message) => !find.trim() || plainOf(message, t).toLowerCase().includes(find.trim().toLowerCase()));
  // Messaggi fissati in chat, in ordine di fissaggio; i messaggi rimossi o
  // eliminati per me non compaiono nella barra.
  const pinnedMessages = (chat.pinned ?? [])
    .map((id) => chat.messages.find((m) => m.id === id))
    .filter((m): m is Msg => m !== undefined && !m.removed && !m.deletedForMe);
  // Citazione in bozza: se l'originale è stato eliminato (per tutti o per
  // me) dopo aver aperto la bozza, la bozza mostra il segnaposto e mai il testo.
  const replyOrig = replyTo ? chat.messages.find((x) => x.id === replyTo.id) : undefined;
  const replyGone = !!replyTo && (!replyOrig || !!replyOrig.removed || !!replyOrig.deletedForMe);
  const bubble =
    textScale === "s" ? "text-[13px]" : textScale === "l" ? "text-[18px]" : "text-[15px]";

  // Menzioni @ (solo gruppi): "@" in coda alla bozza — preceduto da inizio
  // riga o spazio e seguito solo da lettere — apre il selettore dei membri.
  const mentionAt = draft.lastIndexOf("@");
  const mentionQuery =
    chat.group && mentionAt >= 0 && (mentionAt === 0 || draft[mentionAt - 1] === " " || draft[mentionAt - 1] === "\n")
      ? draft.slice(mentionAt + 1)
      : null;
  const mentionActive = mentionQuery !== null && !mentionQuery.includes(" ") && !mentionQuery.includes("\n");
  const mentionMembers = useMemo(
    () => (chat.group ? groupMembers(chat, allContacts, meName, t) : []),
    [chat, allContacts, meName, t],
  );
  const mentionFiltered = mentionActive
    ? mentionMembers.filter((m) => m.name.toLowerCase().includes(mentionQuery.toLowerCase()))
    : [];
  const mentionOpen = mentionActive && !mentionClosed && mentionFiltered.length > 0;
  const mentionSel = mentionOpen ? mentionFiltered[Math.min(mentionIdx, mentionFiltered.length - 1)] : undefined;
  function pickMention(member: MemberRef) {
    setDraft(`${draft.slice(0, mentionAt)}@${member.name} `);
    setMentionClosed(false);
    setMentionIdx(0);
  }

  // Salto alla citazione: scorre fino al messaggio originale e lo evidenzia.
  function jumpToMessage(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashId(id);
    window.setTimeout(() => setFlashId((cur) => (cur === id ? null : cur)), 1600);
  }

  const lastPhotoSize = useRef(0);

  function pick(file: File | undefined, kind: MediaKind) {
    if (!file) return;
    if (kind === "photo") {
      lastPhotoSize.current = file.size;
      void (async () => {
        const maxDim = mediaQuality === "saver" ? 1024 : mediaQuality === "auto" && file.size > 1_500_000 ? 1600 : 0;
        if (maxDim) {
          const small = await downscaleImage(file, maxDim);
          if (small) {
            setEditSrc(small);
            return;
          }
        }
        const reader = new FileReader();
        reader.onload = () => setEditSrc(String(reader.result ?? ""));
        reader.readAsDataURL(file);
      })();
      return;
    }
    // Video/mini: l'interruttore "Visualizza una volta" vale per questo invio e poi si azzera.
    const once = viewOnce;
    if (once) setViewOnce(false);
    onMedia(kind, URL.createObjectURL(file), undefined, { fileSize: file.size, viewOnce: once || undefined });
  }

  function sendDoc(file: File | undefined) {
    if (!file) return;
    onMedia("doc", URL.createObjectURL(file), undefined, { fileName: file.name, fileSize: file.size });
  }

  function sendLocation() {
    if (!navigator.geolocation) {
      setShareNote(t("locationDenied"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        onMedia("location", `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`, undefined, { lat, lng });
      },
      () => setShareNote(t("locationDenied")),
      { timeout: 8000 },
    );
  }

  // Posizione in tempo reale: se la geolocalizzazione non è disponibile,
  // ripiega sulla posizione demo di Arco.
  function sendLiveLocation(minutes: number) {
    setLiveOpen(false);
    setAttachOpen(false);
    const send = (lat: number, lng: number) => {
      onMedia(
        "livelocation",
        `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`,
        undefined,
        { lat, lng, liveUntil: Date.now() + minutes * 60 * 1000 },
      );
    };
    if (!navigator.geolocation) {
      send(45.92, 10.88);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => send(pos.coords.latitude, pos.coords.longitude),
      () => send(45.92, 10.88),
      { timeout: 8000 },
    );
  }

  function sendPoll() {
    const question = pollQuestion.trim();
    const options = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!question || options.length < 2) {
      setShareNote(t("pollNeed"));
      return;
    }
    onMedia("poll", "", undefined, { poll: { question, options: options.map((text) => ({ text, votes: 0 })) } });
    setPollOpen(false);
    setPollQuestion("");
    setPollOptions(["", ""]);
  }

  function sendRequest() {
    const units = toUnits(reqAmount);
    if (!units) {
      setShareNote(t("insufficient"));
      return;
    }
    onMedia("request", "", undefined, { request: { coin: reqCoin, amountUnits: units, note: reqNote.trim() || undefined, status: "pending" } });
    setRequestOpen(false);
    setReqAmount("");
    setReqNote("");
    setReqCoin("fulgor");
  }

  function sendSplit() {
    const total = toUnits(splitAmount);
    const description = splitDesc.trim();
    if (!total || !description) {
      setShareNote(t("splitNeed"));
      return;
    }
    const memberIds = [ME_ID, ...(chat.memberIds ?? [])];
    const n = memberIds.length;
    const each = Math.floor(total / n);
    // Chi crea la spesa ha anticipato i soldi: la sua quota è già pagata (con l'eventuale resto).
    const shares: SplitShare[] = memberIds.map((id) => ({
      memberId: id,
      units: id === ME_ID ? total - each * (n - 1) : each,
      paid: id === ME_ID,
    }));
    onMedia("split", "", undefined, { split: { coin: splitCoin, totalUnits: total, description, shares } });
    setSplitOpen(false);
    setSplitAmount("");
    setSplitDesc("");
    setSplitCoin("fulgor");
  }

  function sendPot() {
    const name = potName.trim();
    if (!name) {
      setShareNote(t("potNeed"));
      return;
    }
    const goalUnits = potGoal.trim() ? toUnits(potGoal) : undefined;
    onMedia("pot", "", undefined, { pot: { coin: potCoin, name, goalUnits, contributions: [], closed: false } });
    setPotOpen(false);
    setPotName("");
    setPotGoal("");
    setPotCoin("fulgor");
  }

  // Regalo con biglietto: importo e controlli li fa onSendGift (saldo, limite,
  // biometria); qui si chiude solo il foglio e si azzerano i campi.
  function submitGift() {
    const units = toUnits(giftAmount);
    if (!units) {
      setShareNote(t("insufficient"));
      return;
    }
    onSendGift({ coin: giftCoin, units, design: giftDesign, message: giftMessage.trim() });
    setGiftOpen(false);
    setGiftAmount("");
    setGiftMessage("");
    setGiftDesign("birthday");
    setGiftCoin("fulgor");
  }

  function submitContribution() {
    if (!contributeId) return;
    const units = toUnits(contributeAmount);
    if (!units) return;
    onContribute(contributeId, units);
    setContributeId(null);
    setContributeAmount("");
  }

  // Selettore moneta condiviso dai fogli Richiedi / Dividi spesa / Cassa comune.
  function coinRow(value: CoinId, onChange: (c: CoinId) => void) {
    return (
      <div className="mt-2 grid grid-cols-4 gap-2">
        {(Object.keys(TICKERS) as CoinId[]).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={`h-10 rounded-xl text-sm font-semibold ${value === c ? "bg-accent text-ink" : "bg-raised"}`}
          >
            {TICKERS[c]}
          </button>
        ))}
      </div>
    );
  }

  async function beginRec() {
    if (liveRef.current || recRef.current) return;
    liveRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!gesture.current?.active && !lockRef.current) {
        liveRef.current = false;
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recRef.current = null;
        liveRef.current = false;
        setRecording(false);
        setLocked(false);
        lockRef.current = false;
        const drop = discardRef.current;
        discardRef.current = false;
        if (drop || chunks.current.length === 0) return;
        const blob = new Blob(chunks.current, { type: recorder.mimeType || "audio/webm" });
        const seconds = Math.max(1, Math.round((Date.now() - started.current) / 1000));
        onMedia("voice", URL.createObjectURL(blob), seconds);
      };
      started.current = Date.now();
      recorder.start();
      recRef.current = recorder;
      setElapsed(0);
      setRecording(true);
    } catch {
      liveRef.current = false;
      onMicFail();
    }
  }

  function stopRec(send: boolean) {
    if (!send) discardRef.current = true;
    const recorder = recRef.current;
    setCanceling(false);
    cancelRef.current = false;
    setLift(0);
    setArmed(false);
    if (recorder && recorder.state === "recording") recorder.stop();
    else {
      liveRef.current = false;
      setRecording(false);
      setLocked(false);
      lockRef.current = false;
    }
  }

  // Video messaggio: getUserMedia (video) + MediaRecorder, con anteprima live.
  // In headless / senza fotocamera la registrazione vera non parte: il foglio
  // offre "Simula registrazione", che riusa un clip già presente nell'app.
  function stopVmStream() {
    vmStream.current?.getTracks().forEach((track) => track.stop());
    vmStream.current = null;
    setVmReady(false);
  }

  async function openVm() {
    setVmOpen(true);
    setVmDenied(false);
    setVmPreview(null);
    setVmRecording(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVmDenied(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      vmStream.current = stream;
      if (vmLiveRef.current) vmLiveRef.current.srcObject = stream;
      setVmReady(true);
    } catch {
      setVmDenied(true);
    }
  }

  function closeVm() {
    if (vmRecRef.current?.state === "recording") {
      vmRecRef.current.onstop = null;
      vmRecRef.current.stop();
    }
    vmRecRef.current = null;
    stopVmStream();
    setVmOpen(false);
    setVmRecording(false);
    setVmPreview(null);
  }

  async function startVmRec() {
    const stream = vmStream.current;
    if (!stream || vmRecRef.current) return;
    const mime = MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    vmChunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) vmChunks.current.push(e.data);
    };
    rec.onstop = () => {
      vmRecRef.current = null;
      setVmRecording(false);
      if (vmChunks.current.length === 0) return;
      const blob = new Blob(vmChunks.current, { type: rec.mimeType || "video/webm" });
      setVmPreview(URL.createObjectURL(blob));
    };
    vmStarted.current = Date.now();
    rec.start();
    vmRecRef.current = rec;
    setVmElapsed(0);
    setVmRecording(true);
  }

  function stopVmRec() {
    const rec = vmRecRef.current;
    if (rec?.state === "recording") rec.stop();
  }

  function sendVm() {
    if (!vmPreview) return;
    const seconds = Math.max(1, Math.round((Date.now() - vmStarted.current) / 1000));
    onMedia("videomsg", vmPreview, seconds);
    closeVm();
  }

  function simulateVm() {
    // Demo senza fotocamera: riusa il clip già presente in public/skins
    // (6 secondi). Essendo un URL di asset e non un blob, sopravvive al reload.
    onMedia("videomsg", "/skins/cat.mp4", 6);
    closeVm();
  }

  function onMicDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (draft.trim()) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { x: e.clientX, y: e.clientY, active: true };
    cancelRef.current = false;
    lockRef.current = false;
    setCanceling(false);
    setLocked(false);
    setLift(0);
    setArmed(true);
  }

  function onMicMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const g = gesture.current;
    if (!g?.active) return;
    const up = g.y - e.clientY;
    const left = g.x - e.clientX;
    setLift(Math.max(0, Math.min(up, 150)));
    if (up > 52 && !liveRef.current) void beginRec();
    if (liveRef.current && up > 120) {
      lockRef.current = true;
      setLocked(true);
    }
    const cancel = liveRef.current && left > 80 && !lockRef.current;
    cancelRef.current = cancel;
    setCanceling(cancel);
  }

  function onMicUp() {
    const g = gesture.current;
    if (g) g.active = false;
    gesture.current = null;
    setArmed(false);
    setLift(0);
    if (!liveRef.current) return;
    if (lockRef.current) return;
    stopRec(!cancelRef.current);
  }

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setElapsed(Math.max(0, Math.round((Date.now() - started.current) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  useEffect(() => {
    if (!vmRecording) return;
    const id = window.setInterval(() => {
      setVmElapsed(Math.max(0, Math.round((Date.now() - vmStarted.current) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [vmRecording]);

  useEffect(() => {
    if (vmOpen && vmStream.current && vmLiveRef.current) vmLiveRef.current.srcObject = vmStream.current;
  }, [vmOpen, vmReady]);

  useEffect(() => {
    stick.current = true;
    setAway(false);
    setFind("");
    setFindOpen(false);
  }, [chat.id]);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !stick.current) return;
    el.scrollTop = el.scrollHeight;
  }, [chat.id, chat.messages.length, thinking, emojiOpen, attachOpen]);

  useEffect(() => {
    if (!chat.agent || !clip) return;
    if (thinking) {
      setPetMood("think");
      setPetLine(t("voiceThink"));
      return;
    }
    if (speaking) {
      setPetMood("speak");
      setPetLine(t("voiceSpeak"));
      return;
    }
    const last = chat.messages[chat.messages.length - 1];
    if (!last || last.mine || last.removed) return;
    setPetMood("speak");
    setPetLine(last.text ?? (last.key ? t(last.key) : t("voiceSpeak")));
    const id = window.setTimeout(() => {
      setPetMood("idle");
      setPetLine("");
    }, 2200);
    return () => window.clearTimeout(id);
  }, [chat.agent, clip, thinking, speaking, chat.messages.length]);

  function pokePet() {
    setPetMood("tap");
    setPetLine(t("petHi"));
    window.setTimeout(() => {
      setPetMood((current) => (current === "tap" ? "idle" : current));
      setPetLine((current) => (current === t("petHi") ? "" : current));
    }, 1400);
  }

  async function shareChat() {
    const lines = chat.messages
      .filter((m) => !m.kind && !m.removed && !m.pay)
      .slice(-8)
      // plainOf: lo spoiler esce come segnaposto, mai in chiaro.
      .map((m) => plainOf(m, t))
      .filter(Boolean);
    const text = [nameOf(chat, t), ...lines].join("\n");
    try {
      if (navigator.share) {
        await navigator.share({ title: nameOf(chat, t), text });
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareNote(t("shareCopied"));
    } catch {
      setShareNote(t("shareFail"));
    }
    window.setTimeout(() => setShareNote(""), 1800);
  }

  async function openVoice() {
    setVoiceDenied(false);
    bootStream.current?.getTracks().forEach((track) => track.stop());
    bootStream.current = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceDenied(true);
      setVoiceOpen(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      bootStream.current = stream;
      setVoiceOpen(true);
    } catch {
      setVoiceDenied(true);
      setVoiceOpen(true);
    }
  }

  // Sfondo a tutto schermo (per-chat > globale > tema): applicato al contenitore
  // esterno della chat, così copre header, messaggi e compositore senza tagli.
  // Lo sfondo globale scelto dall'utente vince sullo sfondo del tema, altrimenti
  // l'impostazione "Sfondo chat" non si vedrebbe mai in nessuna chat.
  const threadBg = wall || fallbackWall || themeBackground;
  const threadBgStyle: CSSProperties | undefined = !threadBg
    ? undefined
    : threadBg.startsWith("data:") || threadBg.startsWith("/") || threadBg.startsWith("http")
      ? { backgroundImage: `url(${threadBg})`, backgroundSize: "cover", backgroundPosition: "center" }
      : { background: threadBg };
  // Velo traslucido per header/compositore e strisce informative: lascia vedere
  // lo sfondo dietro ma tiene leggibili testi e icone su tutti gli sfondi.
  const veilStyle: CSSProperties = { backgroundColor: "color-mix(in srgb, var(--color-bg) 62%, transparent)" };

  return (
    <section className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-bg text-fg" style={threadBgStyle}>
      <header className="flex shrink-0 flex-wrap items-center gap-x-1 border-b border-line px-1 py-1" style={veilStyle}>
        <button className="grid h-11 w-11 shrink-0 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        {chat.saved ? (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-ink">
            <Bookmark size={22} />
          </span>
        ) : (
          <Avatar initials={chat.initials} av={chat.av} skin={chat.agent ? skin : (chat.photo ?? undefined)} clip={chat.agent ? clip : undefined} />
        )}
        <button className="min-w-[7.5rem] flex-1 text-start" onClick={onInfo}>
          <p className="truncate font-semibold">{nameOf(chat, t)}</p>
          <p className={`flex items-center gap-1 truncate text-xs ${shown === "online" ? "text-online" : shown === "busy" ? "text-danger" : "text-muted"}`}>
            {chat.private && <Shield size={12} />}
            {status}
            {e2eeActive && (
              <span className="inline-flex items-center gap-0.5 text-accent">
                · <Lock size={12} /> {t("e2eeBadge")}
              </span>
            )}
          </p>
        </button>
        <div className="ms-auto flex shrink-0">
          <button className="relative grid h-11 w-11 place-items-center text-fg" onClick={() => setScheduledOpen(true)} aria-label={t("scheduledTitle")}>
            <Clock size={18} />
            {scheduled.length > 0 && (
              <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-ink">
                {scheduled.length}
              </span>
            )}
          </button>
          <button className={`grid h-11 w-11 place-items-center ${findOpen ? "text-accent" : "text-fg"}`} onClick={() => setFindOpen((v) => !v)} aria-label={t("searchIn")}>
            <Search size={18} />
          </button>
          {chat.agent && (
            <button className="grid h-11 w-11 place-items-center text-accent" onClick={() => void openVoice()} aria-label={t("voiceMode")}>
              <Mic size={18} />
            </button>
          )}
          <button
            className={`grid h-11 w-11 place-items-center ${speaking ? "text-accent" : "text-fg"}`}
            onClick={onReadThread}
            aria-label={speaking ? t("stopRead") : t("readAloud")}
          >
            <Volume2 size={18} />
          </button>
          {chat.channel ? (
            <button
              type="button"
              className={`mx-1 h-9 shrink-0 self-center rounded-full px-3 text-sm font-semibold ${channelFollow ? "bg-raised text-fg" : "bg-accent text-ink"}`}
              onClick={onToggleChannelFollow}
            >
              {channelFollow ? t("channelFollowing") : t("channelFollow")}
            </button>
          ) : chat.saved ? null : (
            <>
              <button className="grid h-11 w-11 place-items-center text-accent" onClick={onCall} aria-label={t("voiceCall")}>
                <Phone size={20} />
              </button>
              <button className="grid h-11 w-11 place-items-center text-accent" onClick={onVideo} aria-label={t("videoCall")} title={t("videoCall")}>
                <Video size={20} />
              </button>
            </>
          )}
        </div>
      </header>
      {findOpen && (
        <label className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4 text-muted" style={veilStyle}>
          <Search size={16} />
          <input
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={t("searchIn")}
            className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-faint"
          />
        </label>
      )}
      {chat.agent && clip && (
        <div className="flex shrink-0 justify-center border-b border-line py-3" style={veilStyle}>
          <FulgorPet clip={clip} poster={skin} pulse={speaking ? pulse : 0} line={petLine} onTap={pokePet} />
        </div>
      )}
      {chat.private && <p className="shrink-0 px-4 py-2 text-center text-xs text-accent" style={veilStyle}>{t("privateOn")}</p>}
      {chat.disappearing ? (
        <p className="flex shrink-0 items-start justify-center gap-1.5 px-4 py-2 text-center text-xs text-accent" style={veilStyle}>
          <Timer size={12} className="mt-0.5 shrink-0" />
          <span>{t("disappearingBanner", { time: disappearLabel(chat.disappearing, t) })}</span>
        </p>
      ) : null}
      {hint && (
        <div className="flex shrink-0 items-center gap-2 px-4 py-2 text-xs text-muted" style={veilStyle}>
          <span className="min-w-0 flex-1">{t("longPressHint")}</span>
          <button type="button" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted" onClick={onDismissHint} aria-label={t("voiceClose")}>
            <X size={14} />
          </button>
        </div>
      )}
      {pinnedMessages.length > 0 && (
        <div className="shrink-0 border-b border-line px-3 py-2" role="region" aria-label={t("pinnedMsgs")} style={veilStyle}>
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <Pin size={12} />
            {t("pinnedMsgs")}
          </p>
          <div className="mt-1 flex flex-col gap-1">
            {pinnedMessages.map((m) => (
              <div key={m.id} className="flex items-center gap-2">
                <button type="button" className="min-w-0 flex-1 text-start" onClick={() => jumpToMessage(m.id)}>
                  <span className="block truncate text-xs font-semibold">{m.mine ? meName : nameOf(chat, t)}</span>
                  <span className="block truncate text-xs text-muted">{plainOf(m, t)}</span>
                </button>
                <button
                  type="button"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted"
                  aria-label={t("unpinMsg")}
                  onClick={() => onPinMessage(m.id)}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <div
        ref={scroller}
        onScroll={() => {
          const el = scroller.current;
          if (!el) return;
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
          stick.current = near;
          setAway((current) => (current === !near ? current : !near));
        }}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain bg-transparent px-3 py-4"
      >
        <p className="mx-auto rounded-full bg-raised px-3 py-1 text-xs text-muted">{t("today")}</p>
        {chat.messages.length === 0 && <p className="py-8 text-center text-sm text-muted">{t("emptyThread")}</p>}
        {chat.messages.length > 0 && visibleMessages.length === 0 && <p className="py-8 text-center text-sm text-muted">{t("noResults")}</p>}
        {visibleMessages.map((m) => (
          <div
            key={m.id}
            id={`msg-${m.id}`}
            className={`relative flex max-w-full flex-col ${m.mine ? "items-end" : "items-start"}${flashId === m.id ? " rounded-2xl ring-2 ring-accent/70" : ""}`}
            style={{
              touchAction: "pan-y",
              transform: swipe?.id === m.id ? `translateX(${swipe.dx}px)` : undefined,
              transition: swipe?.id === m.id ? undefined : "transform 180ms ease-out",
            }}
            onPointerDown={(e) => {
              if (m.removed) return;
              holdAt.current = { x: e.clientX, y: e.clientY };
              swipeStart.current = { id: m.id, x: e.clientX, y: e.clientY, dx: 0 };
              msgHold.current = window.setTimeout(() => setActionId(m.id), 380);
            }}
            onPointerMove={(e) => {
              const start = holdAt.current;
              if (start && msgHold.current && (Math.abs(e.clientX - start.x) > 8 || Math.abs(e.clientY - start.y) > 8)) {
                window.clearTimeout(msgHold.current);
                msgHold.current = null;
              }
              const s = swipeStart.current;
              if (s && s.id === m.id && !m.removed) {
                const dx = e.clientX - s.x;
                const dy = e.clientY - s.y;
                if (dx > 10 && Math.abs(dx) > Math.abs(dy)) {
                  s.dx = Math.min(100, dx);
                  setSwipe({ id: m.id, dx: s.dx });
                } else if (dx <= 0) {
                  s.dx = 0;
                  setSwipe((cur) => (cur?.id === m.id ? null : cur));
                }
              }
            }}
            onPointerUp={() => {
              if (msgHold.current) window.clearTimeout(msgHold.current);
              msgHold.current = null;
              const s = swipeStart.current;
              swipeStart.current = null;
              setSwipe((cur) => (cur?.id === m.id ? null : cur));
              if (s && s.id === m.id && s.dx >= 70) {
                onReply(makeReplyRef(m, m.mine ? t("splitYou") : nameOf(chat, t), t));
              }
            }}
            onPointerCancel={() => {
              if (msgHold.current) window.clearTimeout(msgHold.current);
              msgHold.current = null;
              swipeStart.current = null;
              setSwipe((cur) => (cur?.id === m.id ? null : cur));
            }}
          >
            {swipe?.id === m.id && swipe.dx > 12 && (
              <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-accent" style={{ opacity: Math.min(1, swipe.dx / 70) }}>
                <Reply size={20} />
              </span>
            )}
            <div className={`flex w-full max-w-full items-end gap-1 ${m.mine ? "flex-row-reverse" : ""}`}>
              {m.removed ? (
                <div className="max-w-[78%] rounded-2xl bubble-theirs px-3 py-2 text-sm italic text-muted">{m.text}</div>
              ) : m.pay ? (
                <div className={`w-[78%] rounded-2xl border border-accent bubble-surface p-3${actionId === m.id ? (m.mine ? " brightness-95" : " brightness-125") : ""}`}>
                  {m.replyTo && <ReplyQuoteBlock replyTo={m.replyTo} messages={chat.messages} mine={m.mine} t={t} onJump={jumpToMessage} />}
                  <p className="flex items-center gap-2 whitespace-nowrap text-sm font-medium text-accent">
                    <Zap size={14} /> {t("fulgorSent")}
                  </p>
                  <p className="mt-1 text-sm">{m.pay}</p>
                  {m.note && <p className="mt-1 text-sm text-muted">“{m.note}”</p>}
                  <MsgMeta m={m} t={t} onGold={false} />
                </div>
              ) : m.gift ? (
                <div className={`w-[78%] rounded-2xl p-1${actionId === m.id ? (m.mine ? " brightness-95" : " brightness-125") : ""}`}>
                  {m.replyTo && <ReplyQuoteBlock replyTo={m.replyTo} messages={chat.messages} mine={m.mine} t={t} onJump={jumpToMessage} />}
                  <GiftCard m={m} t={t} onOpen={onOpenGift} />
                  <MsgMeta m={m} t={t} onGold={false} />
                </div>
              ) : m.kind === "sticker" || m.kind === "gif" ? (
                <div className={`relative${actionId === m.id ? " rounded-2xl ring-2 ring-accent/70" : ""}`}>
                  {m.replyTo && (
                    <span className={`mb-1 block ${m.kind === "sticker" ? "w-28" : "max-w-[220px]"}`}>
                      <ReplyQuoteBlock replyTo={m.replyTo} messages={chat.messages} mine={m.mine} t={t} onJump={jumpToMessage} />
                    </span>
                  )}
                  <img src={m.mediaUrl} alt={m.kind === "gif" ? t("gif") : t("stickers")} loading="lazy" decoding="async" className={m.kind === "sticker" ? "h-28 w-28 object-contain" : "max-h-48 max-w-[220px] rounded-2xl"} />
                  <button type="button" className="absolute bottom-1 start-1 grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white" aria-label={t("folderSave")} onClick={() => void saveToPhone([{ url: m.mediaUrl!, kind: m.kind! }]).then((result) => result === "ok" && setShareNote(t("folderSaved")))}>
                    <Download size={14} />
                  </button>
                  {m.mine ? (
                    <span className="absolute right-1 bottom-1 flex items-center gap-1 rounded-full bg-black/45 px-1.5 py-0.5 text-white">
                      {msgTime(m) && <span className="text-[11px]">{msgTime(m)}</span>}
                      <Ticks receipt={m.receipt ?? "read"} onGold={false} label={tickLabel(m.receipt, t)} />
                    </span>
                  ) : (
                    msgTime(m) ? (
                      <span className="absolute right-1 bottom-1 rounded-full bg-black/45 px-1.5 py-0.5 text-[11px] text-white">{msgTime(m)}</span>
                    ) : null
                  )}
                </div>
              ) : m.kind === "doc" || m.kind === "location" || m.kind === "livelocation" || m.kind === "contact" || m.kind === "poll" || m.kind === "request" || m.kind === "split" || m.kind === "pot" ? (
                <div className={`w-[78%] rounded-2xl px-3 py-2 ${m.mine ? "bubble-mine text-ink" : "bubble-theirs text-fg"}${actionId === m.id ? (m.mine ? " brightness-95" : " brightness-125") : ""}`}>
                  {m.forwarded && <p className="mb-1 text-xs italic opacity-70">{t("forwarded")}</p>}
                  {m.replyTo ? (
                    <ReplyQuoteBlock replyTo={m.replyTo} messages={chat.messages} mine={m.mine} t={t} onJump={jumpToMessage} />
                  ) : (
                    m.quote && <p className={`mb-1 truncate rounded-lg px-2 py-1 text-xs ${m.mine ? "bg-black/10" : "bg-black/20"}`}>{m.quote}</p>
                  )}
                  {m.kind === "doc" && (
                    <a href={m.mediaUrl} download={m.fileName} className="flex items-center gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/10">
                        <FileText size={20} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{m.fileName ?? t("doc")}</span>
                        <span className="block text-xs opacity-70">{m.fileSize ? `${(m.fileSize / 1024).toFixed(0)} KB` : ""}</span>
                      </span>
                      <Download size={16} className="shrink-0" />
                    </a>
                  )}
                  {m.kind === "location" && (
                    <span className="block">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <MapPin size={16} /> {m.lat?.toFixed(5)}, {m.lng?.toFixed(5)}
                      </span>
                      <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mt-1 block text-sm underline">
                        {t("locationOpen")}
                      </a>
                    </span>
                  )}
                  {m.kind === "livelocation" && (
                    <span className="block">
                      {m.liveEnded || (m.liveUntil && m.liveUntil <= Date.now()) ? (
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <MapPin size={16} /> {t("liveEnded")}
                        </span>
                      ) : (
                        <>
                          <span className="flex items-center gap-2 text-sm font-medium">
                            <MapPin size={16} /> {m.mine ? t("liveLocationSharing") : t("liveLocationSharingOther", { name: nameOf(chat, t) })}
                          </span>
                          <span className="mt-1 block text-sm opacity-80">
                            {t("liveUntilAt", {
                              time: new Date(m.liveUntil ?? Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }),
                            })}
                          </span>
                          <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mt-1 block text-sm underline">
                            {t("locationOpen")}
                          </a>
                          {m.mine && (
                            <button type="button" className="mt-2 h-10 w-full rounded-full bg-black/10 text-sm font-semibold" onClick={() => onStopLive(m.id)}>
                              {t("liveStop")}
                            </button>
                          )}
                        </>
                      )}
                    </span>
                  )}
                  {m.kind === "contact" &&
                    (() => {
                      const person = allContacts.find((c) => c.id === m.contactId);
                      if (!person) return <span className="text-sm">{t("contact")}</span>;
                      return (
                        <span className="flex items-center gap-3">
                          <Avatar initials={person.initials} av={person.av} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{nameOf(person, t)}</span>
                            <span className="block truncate text-xs opacity-70">{person.handle}</span>
                          </span>
                        </span>
                      );
                    })()}
                  {m.kind === "poll" && m.poll && (
                    <span className="block">
                      <span className="block text-sm font-semibold">{m.poll.question}</span>
                      <span className="mt-2 flex flex-col gap-1.5">
                        {m.poll.options.map((opt, i) => {
                          const total = m.poll!.options.reduce((sum, o) => sum + o.votes, 0) || 1;
                          const pct = Math.round((opt.votes / total) * 100);
                          return (
                            <button
                              key={i}
                              type="button"
                              className={`relative overflow-hidden rounded-xl px-3 py-2 text-start text-sm ${m.poll!.voted === i ? "ring-2 ring-accent" : "bg-black/10"}`}
                              onClick={() => onVote(m.id, i)}
                            >
                              <span className="absolute inset-y-0 left-0 bg-black/10" style={{ width: `${pct}%` }} />
                              <span className="relative flex items-center justify-between gap-2">
                                <span>{opt.text}</span>
                                <span className="text-xs opacity-70">
                                  {opt.votes} {t("pollVotes")} · {pct}%
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </span>
                    </span>
                  )}
                  {m.kind === "request" && m.request && (
                    <span className="block">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <HandCoins size={16} /> {t("requestTitle")}
                      </span>
                      <span className="mt-1 block text-sm">
                        {m.mine
                          ? t("requestYouAsked", { amount: `${fmtUnits(m.request.amountUnits)} ${TICKERS[m.request.coin]}`, name: nameOf(chat, t) })
                          : t("requestTheyAsk", { name: nameOf(chat, t), amount: `${fmtUnits(m.request.amountUnits)} ${TICKERS[m.request.coin]}` })}
                      </span>
                      {m.request.note && <span className="mt-1 block text-sm opacity-80">“{m.request.note}”</span>}
                      <span className="mt-1 block text-xs opacity-70">
                        {m.request.status === "paid" ? t("requestPaid") : m.request.status === "declined" ? t("requestDeclined") : t("requestPending")}
                      </span>
                      {!m.mine && m.request.status === "pending" && (
                        <span className="mt-2 flex gap-2">
                          <button
                            type="button"
                            className="h-10 flex-1 rounded-full bg-accent text-sm font-semibold text-ink"
                            onClick={() => onPayRequest(m.id)}
                          >
                            {t("requestPay")}
                          </button>
                          <button
                            type="button"
                            className="h-10 flex-1 rounded-full bg-black/10 text-sm font-semibold"
                            onClick={() => onDeclineRequest(m.id)}
                          >
                            {t("requestDecline")}
                          </button>
                        </span>
                      )}
                    </span>
                  )}
                  {m.kind === "split" && m.split && (
                    <span className="block">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <Split size={16} /> {m.split.description}
                      </span>
                      <span className="mt-1 block text-sm">
                        {t("splitTotal", { total: `${fmtUnits(m.split.totalUnits)} ${TICKERS[m.split.coin]}` })}
                      </span>
                      <span className="mt-1 block text-xs opacity-70">
                        {t("splitCollected", {
                          got: fmtUnits(m.split.shares.filter((s) => s.paid).reduce((sum, s) => sum + s.units, 0)),
                          total: fmtUnits(m.split.totalUnits),
                          ticker: TICKERS[m.split.coin],
                        })}
                      </span>
                      <span className="mt-2 flex flex-col gap-1.5">
                        {m.split.shares.map((s) => {
                          const person = s.memberId === ME_ID ? null : allContacts.find((c) => c.id === s.memberId);
                          const label = s.memberId === ME_ID ? `${meName} (${t("splitYou")})` : person ? nameOf(person, t) : s.memberId;
                          return (
                            <span key={s.memberId} className="flex items-center justify-between gap-2 rounded-xl bg-black/10 px-3 py-2 text-sm">
                              <span className="min-w-0 flex-1 truncate">{label}</span>
                              <span className="shrink-0 text-xs opacity-70">
                                {fmtUnits(s.units)} {TICKERS[m.split!.coin]}
                              </span>
                              {s.paid ? (
                                <span className="shrink-0 text-xs font-semibold text-accent">{t("splitPaid")}</span>
                              ) : s.memberId === ME_ID ? (
                                <button
                                  type="button"
                                  className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-ink"
                                  onClick={() => onPayShare(m.id)}
                                >
                                  {t("splitPayShare")}
                                </button>
                              ) : (
                                <span className="shrink-0 text-xs opacity-70">{t("splitToPay")}</span>
                              )}
                            </span>
                          );
                        })}
                      </span>
                    </span>
                  )}
                  {m.kind === "pot" && m.pot && (
                    <span className="block">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <PiggyBank size={16} /> {m.pot.name}
                      </span>
                      <span className="mt-1 block text-sm">
                        {m.pot.goalUnits
                          ? t("potCollected", {
                              got: fmtUnits(m.pot.contributions.reduce((sum, c) => sum + c.units, 0)),
                              total: fmtUnits(m.pot.goalUnits),
                              ticker: TICKERS[m.pot.coin],
                            })
                          : t("potCollectedNoGoal", {
                              got: fmtUnits(m.pot.contributions.reduce((sum, c) => sum + c.units, 0)),
                              ticker: TICKERS[m.pot.coin],
                            })}
                      </span>
                      {m.pot.goalUnits ? (
                        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-black/10">
                          <span
                            className="block h-full rounded-full bg-accent"
                            style={{
                              width: `${Math.min(100, Math.round((m.pot.contributions.reduce((sum, c) => sum + c.units, 0) / m.pot.goalUnits) * 100))}%`,
                            }}
                          />
                        </span>
                      ) : null}
                      <span className="mt-2 flex flex-col gap-1.5">
                        {m.pot.contributions.length === 0 ? (
                          <span className="block text-xs opacity-70">{t("potEmpty")}</span>
                        ) : (
                          m.pot.contributions.map((c, i) => {
                            const person = c.memberId === ME_ID ? null : allContacts.find((x) => x.id === c.memberId);
                            const label = c.memberId === ME_ID ? `${meName} (${t("splitYou")})` : person ? nameOf(person, t) : c.memberId;
                            return (
                              <span key={`${c.memberId}-${i}`} className="flex items-center justify-between gap-2 rounded-xl bg-black/10 px-3 py-2 text-sm">
                                <span className="min-w-0 flex-1 truncate">{label}</span>
                                <span className="shrink-0 text-xs opacity-70">
                                  {fmtUnits(c.units)} {TICKERS[m.pot!.coin]} · {new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </span>
                            );
                          })
                        )}
                      </span>
                      {m.pot.closed ? (
                        <span className="mt-2 block text-xs font-semibold opacity-70">{t("potClosed")}</span>
                      ) : (
                        <span className="mt-2 flex gap-2">
                          <button
                            type="button"
                            className="h-10 flex-1 rounded-full bg-accent text-sm font-semibold text-ink"
                            onClick={() => {
                              setContributeId(m.id);
                              setContributeAmount("");
                            }}
                          >
                            {t("potContribute")}
                          </button>
                          {m.mine && (
                            <button
                              type="button"
                              className="h-10 flex-1 rounded-full bg-black/10 text-sm font-semibold"
                              onClick={() => onPotClose(m.id)}
                            >
                              {t("potClose")}
                            </button>
                          )}
                        </span>
                      )}
                    </span>
                  )}
                  {m.mine && <MsgMeta m={m} t={t} onGold />}
                </div>
              ) : (
                <div
                  className={`max-w-[78%] whitespace-pre-wrap rounded-2xl px-3 py-2 leading-snug ${bubble} ${m.mine ? "bubble-mine text-ink" : "bubble-theirs text-fg"}${actionId === m.id ? (m.mine ? " brightness-95" : " brightness-125") : ""}`}
                >
                  {m.forwarded && <p className="mb-1 text-xs italic opacity-70">{t("forwarded")}</p>}
                  {m.replyTo ? (
                    <ReplyQuoteBlock replyTo={m.replyTo} messages={chat.messages} mine={m.mine} t={t} onJump={jumpToMessage} />
                  ) : (
                    m.quote && <p className={`mb-1 truncate rounded-lg px-2 py-1 text-xs ${m.mine ? "bg-black/10" : "bg-black/20"}`}>{m.quote}</p>
                  )}
                  {m.viewOnce && (m.kind === "photo" || m.kind === "video" || m.kind === "mini") && (
                    <span className="block">
                      {m.viewedOnce ? (
                        <span className="flex items-center gap-2 text-sm italic opacity-70">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-current text-xs font-bold">1</span>
                          {t("viewedOnce")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="flex items-center gap-2 text-sm font-medium"
                          onClick={() => {
                            onViewOnce(m.id);
                            // Dopo un reload il mediaUrl può essere stato azzerato
                            // dal salvataggio (come per tutti i media blob/data:):
                            // in quel caso non c'è più nulla da aprire.
                            if (m.mediaUrl) setViewOnceOpen(m);
                          }}
                        >
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-current text-xs font-bold">1</span>
                          {m.kind === "photo" ? t("viewOncePhoto") : t("viewOnceVideo")}
                        </button>
                      )}
                    </span>
                  )}
                  {!m.viewOnce && m.kind === "photo" && m.mediaUrl && (
                    <span className="relative block">
                      <img src={m.mediaUrl} alt={t("photo")} loading="lazy" decoding="async" className="max-h-56 rounded-xl" />
                      <button type="button" className="absolute bottom-2 start-2 grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white" aria-label={t("folderSave")} onClick={() => void saveToPhone([{ url: m.mediaUrl!, kind: "photo" }]).then((result) => result === "ok" && setShareNote(t("folderSaved")))}>
                        <Download size={14} />
                      </button>
                    </span>
                  )}
                  {!m.viewOnce && (m.kind === "video" || m.kind === "mini") && m.mediaUrl && (
                    <span className="relative block">
                      {m.kind === "mini" && <span className="mb-1 block text-xs opacity-80">{t("miniVideo")}</span>}
                      <video src={m.mediaUrl} controls preload="metadata" className={`w-full rounded-xl ${m.kind === "mini" ? "max-h-40" : "max-h-56"}`} />
                      <button type="button" className="absolute bottom-2 start-2 grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white" aria-label={t("folderSave")} onClick={() => void saveToPhone([{ url: m.mediaUrl!, kind: m.kind! }]).then((result) => result === "ok" && setShareNote(t("folderSaved")))}>
                        <Download size={14} />
                      </button>
                    </span>
                  )}
                  {!m.viewOnce && m.kind === "videomsg" && (
                    <span className="relative block">
                      {m.mediaUrl ? (
                        <VideoMsgBubble url={m.mediaUrl} seconds={m.duration ?? 0} label={t("videomsg")} />
                      ) : (
                        <span
                          data-videomsg="true"
                          aria-label={t("videomsg")}
                          className="grid h-44 w-44 place-items-center bg-black/20 text-fg"
                          style={{ borderRadius: "50%" }}
                        >
                          <Video size={28} />
                        </span>
                      )}
                    </span>
                  )}
                  {m.kind === "voice" && m.mediaUrl && (
                    <span className="flex items-center gap-1">
                      <VoiceNote url={m.mediaUrl} seconds={m.duration ?? 1} label={t("sentVoice")} />
                      <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-black/20 text-fg" aria-label={t("folderSave")} onClick={() => void saveToPhone([{ url: m.mediaUrl!, kind: "voice" }]).then((result) => result === "ok" && setShareNote(t("folderSaved")))}>
                        <Download size={14} />
                      </button>
                    </span>
                  )}
                  {!m.kind && editingId === m.id && !m.removed ? (
                    <span className="block">
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        rows={2}
                        className="w-full rounded-lg bg-black/10 px-2 py-1 text-sm text-ink outline-none"
                      />
                      <span className="mt-1 flex gap-3 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => {
                            onEdit(m.id, editText);
                            setEditingId(null);
                            setActionId(null);
                          }}
                        >
                          {t("save")}
                        </button>
                        <button type="button" className="font-normal opacity-70" onClick={() => setEditingId(null)}>
                          {t("cancel")}
                        </button>
                      </span>
                    </span>
                  ) : !m.kind && m.spoiler && !revealedSpoilers.has(m.id) ? (
                    <button
                      type="button"
                      data-spoiler="hidden"
                      className="relative block w-full overflow-hidden rounded-lg text-start"
                      aria-label={t("spoilerHint")}
                      onClick={() => setRevealedSpoilers((prev) => new Set(prev).add(m.id))}
                    >
                      <span aria-hidden="true" className="block select-none blur-md" data-spoiler-blur>
                        <MentionText text={m.text ?? (m.key ? t(m.key) : "")} members={chat.group ? mentionMembers : []} />
                      </span>
                      <span className="absolute inset-0 grid place-items-center gap-0.5 bg-black/55 text-xs font-semibold text-white">
                        <EyeOff size={16} />
                        {t("spoilerLabel")}
                      </span>
                    </button>
                  ) : (
                    !m.kind && (m.secret ? <SecretText packed={m.secret} /> : <MentionText text={m.text ?? (m.key ? t(m.key) : "")} members={chat.group ? mentionMembers : []} />)
                  )}
                  {m.edited && !m.removed && editingId !== m.id && <span className="mt-0.5 block text-[11px] italic opacity-60">{t("editedLabel")}</span>}
                  {!m.kind && !m.pay && (m.text || m.key || m.secret) && !(m.spoiler && !revealedSpoilers.has(m.id)) && (
                    <button
                      type="button"
                      className={`mt-1 grid h-7 w-7 place-items-center rounded-full ${m.mine ? "bg-black/10 text-ink" : "bg-black/20 text-accent"}`}
                      aria-label={t("readAloud")}
                      onClick={() => {
                        if (m.secret) void openText(m.secret).then((text) => onReadLine(text));
                        else onReadLine(m.text ?? (m.key ? t(m.key) : ""));
                      }}
                    >
                      <Volume2 size={13} />
                    </button>
                  )}
                  {chat.channel && !m.removed && (
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {["👍", "❤️", "🔥"].map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => onChannelReact(m.id, emoji)}
                          className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs ${m.reaction === emoji ? "bg-accent font-semibold text-ink" : "bg-black/10"}`}
                        >
                          <span>{emoji}</span>
                          <span>{m.reactionCounts?.[emoji] ?? 0}</span>
                        </button>
                      ))}
                    </span>
                  )}
                  <MsgMeta m={m} t={t} onGold />
                </div>
              )}
            </div>
            {(m.reaction || m.starred) && !m.removed && (
              <span className="-mt-1 flex items-center gap-1">
                {m.starred && <Star size={12} className="fill-accent text-accent" />}
                {m.reaction && <span className="rounded-full bg-surface px-1.5 text-sm shadow">{m.reaction}</span>}
              </span>
            )}
            {actionId === m.id && !m.removed && (
              <div className="mt-1 flex max-w-full flex-col gap-1">
                <div className="flex gap-0.5 rounded-full bg-raised px-1">
                  {REACTIONS.map((emoji) => (
                    <button key={emoji} type="button" className="grid h-8 w-8 place-items-center text-base" onClick={() => { onReact(m.id, m.reaction === emoji ? "" : emoji); setActionId(null); }}>
                      {emoji}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-raised text-fg" aria-label={t("forward")} onClick={() => { onForward(plainOf(m, t), m.sourceId ?? m.id); setActionId(null); }}>
                    <Share2 size={14} />
                  </button>
                  {!chat.saved && (
                    <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-raised text-fg" aria-label={t("saveToSaved")} onClick={() => { onSaveToSaved(plainOf(m, t), m.sourceId ?? m.id); setActionId(null); }}>
                      <Bookmark size={14} />
                    </button>
                  )}
                  <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-raised text-fg" aria-label={t("copied")} onClick={() => {
                    const text = plainOf(m, t);
                    const write = navigator.clipboard?.writeText(text);
                    void Promise.resolve(write).catch(() => {
                      const area = document.createElement("textarea");
                      area.value = text;
                      document.body.appendChild(area);
                      area.select();
                      document.execCommand("copy");
                      area.remove();
                    }).finally(() => setShareNote(t("copied")));
                    setActionId(null);
                  }}>
                    <Copy size={14} />
                  </button>
                  <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-raised text-accent" aria-label={m.starred ? t("starOff") : t("starOn")} onClick={() => { onStar(m.id); setActionId(null); }}>
                    <Star size={14} className={m.starred ? "fill-accent" : ""} />
                  </button>
                  <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-raised text-accent" aria-label={(chat.pinned ?? []).includes(m.id) ? t("unpinMsg") : t("pinMsg")} onClick={() => { onPinMessage(m.id); setActionId(null); }}>
                    <Pin size={14} className={(chat.pinned ?? []).includes(m.id) ? "fill-accent" : ""} />
                  </button>
                  {m.mine && !m.kind && !m.pay && m.text && (
                    <button
                      type="button"
                      className="grid h-8 w-8 place-items-center rounded-full bg-raised text-fg"
                      aria-label={t("editMessage")}
                      onClick={() => {
                        setEditText(m.text ?? "");
                        setEditingId(m.id);
                        setActionId(null);
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  {m.mine && (
                    <button
                      type="button"
                      className="grid h-8 w-8 place-items-center rounded-full bg-raised text-fg"
                      aria-label={t("msgInfo")}
                      onClick={() => {
                        setInfoId(m.id);
                        setActionId(null);
                      }}
                    >
                      <Info size={14} />
                    </button>
                  )}
                  <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-raised text-danger" aria-label={t("deleteMsg")} onClick={() => { setDeleteId(m.id); setActionId(null); }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )}
            {deleteId === m.id && (
              <div className="mt-1 flex flex-col items-start gap-1 text-xs">
                <span className="text-muted">{chat.group ? t("deleteAskAll") : t("deleteAskFor", { name: nameOf(chat, t) })}</span>
                <span className="flex items-center gap-3">
                  <button type="button" className="font-semibold text-danger" onClick={() => { onDeleteForMe(m.id); setDeleteId(null); }}>
                    {t("deleteForMe")}
                  </button>
                  {m.mine && (
                    <button type="button" className="font-semibold text-danger" onClick={() => { onDelete(m.id); setDeleteId(null); }}>
                      {t("deleteForAll")}
                    </button>
                  )}
                  <button type="button" className="text-muted" onClick={() => setDeleteId(null)}>
                    {t("cancel")}
                  </button>
                </span>
              </div>
            )}
          </div>
        ))}
        {thinking && <p className="max-w-[78%] rounded-2xl bg-raised px-3 py-2 text-sm text-muted">{t("agentThinking")}</p>}
      </div>
      {away && (
        <button
          type="button"
          className="absolute end-3 bottom-24 z-10 grid h-10 w-10 place-items-center rounded-full bg-raised text-fg shadow-lg"
          aria-label={t("jumpDown")}
          onClick={() => {
            const el = scroller.current;
            if (!el) return;
            stick.current = true;
            el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
            setAway(false);
          }}
        >
          <ChevronDown size={18} />
        </button>
      )}
      {emojiOpen && (
        <div className="shrink-0 border-t border-line bg-surface">
          <div className="flex gap-2 px-3 pt-2">
            {(["emoji", "sticker", "gif"] as const).map((tab) => (
              <button
                key={tab}
                className={`h-9 rounded-full px-3 text-sm ${tray === tab ? "bg-accent text-ink" : "bg-raised text-muted"}`}
                onClick={() => setTray(tab)}
              >
                {tab === "emoji" ? "Emoji" : tab === "sticker" ? t("stickers") : t("gif")}
              </button>
            ))}
          </div>
          {tray === "emoji" && (
            <div className="flex gap-1 overflow-x-auto px-2 py-2">
              {EMOJIS.map((e) => (
                <button key={e} className="grid h-11 w-11 shrink-0 place-items-center text-xl" onClick={() => setDraft(draft + e)}>
                  {e}
                </button>
              ))}
            </div>
          )}
          {tray === "sticker" && (
            <div className="max-h-[52vh] overflow-y-auto px-3 py-2">
              <div
                ref={stickerPagerRef}
                className="flex snap-x snap-mandatory overflow-x-auto"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const idx = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
                  if (idx !== stickerPackIdx && idx >= 0 && idx < STICKER_PACKS.length) setStickerPackIdx(idx);
                }}
              >
                {STICKER_PACKS.map((pack) => (
                  <div key={pack.id} className="w-full shrink-0 snap-start">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-accent">
                      <Zap size={12} /> {t(pack.label)}
                    </p>
                    <div className="grid grid-cols-4 gap-2">
                      {pack.items.map((item) => (
                        <button key={item.id} className="grid h-16 place-items-center rounded-2xl bg-raised" onClick={() => onMedia("sticker", item.src)}>
                          <img src={item.src} alt="" className="h-12 w-12" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-center gap-2">
                {STICKER_PACKS.map((pack, i) => (
                  <button
                    key={pack.id}
                    type="button"
                    aria-label={t(pack.label)}
                    className={`h-2 rounded-full transition-all ${i === stickerPackIdx ? "w-6 bg-accent" : "w-2 bg-raised"}`}
                    onClick={() => {
                      setStickerPackIdx(i);
                      const el = stickerPagerRef.current;
                      if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          {tray === "gif" && (
            <div className="px-3 py-2">
              <input
                value={gifQuery}
                onChange={(e) => setGifQuery(e.target.value)}
                placeholder={t("gifSearch")}
                className="mb-2 h-10 w-full rounded-full bg-raised px-3 text-sm outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                {GIFS.filter((item) => item.tags.includes(gifQuery.trim().toLowerCase()) || !gifQuery.trim()).map((item) => (
                  <button key={item.id} className="overflow-hidden rounded-2xl bg-raised" onClick={() => onMedia("gif", item.src)}>
                    <img src={item.src} alt={t("gif")} className="h-24 w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {attachOpen && (
        <div className="grid shrink-0 grid-cols-4 gap-2 border-t border-line bg-surface px-3 py-3">
          <AttachTile label={t("photo")} onClick={() => photoRef.current?.click()}>
            <ImageIcon size={20} />
          </AttachTile>
          <AttachTile label={t("video")} onClick={() => videoRef.current?.click()}>
            <Video size={20} />
          </AttachTile>
          <AttachTile label={t("miniVideo")} onClick={() => miniRef.current?.click()}>
            <Film size={20} />
          </AttachTile>
          <AttachTile
            label={t("videomsg")}
            onClick={() => {
              setAttachOpen(false);
              void openVm();
            }}
          >
            <Video size={20} />
          </AttachTile>
          <AttachTile
            label={t("voice")}
            onClick={() => {
              setArmed(true);
              window.setTimeout(() => setArmed(false), 1400);
            }}
          >
            <Mic size={20} />
          </AttachTile>
          <AttachTile
            label={t("stickers")}
            onClick={() => {
              setTray("sticker");
              setAttachOpen(false);
              setEmojiOpen(true);
            }}
          >
            <Sticker size={20} />
          </AttachTile>
          <AttachTile
            label={t("gif")}
            onClick={() => {
              setTray("gif");
              setAttachOpen(false);
              setEmojiOpen(true);
            }}
          >
            <span className="text-xs font-bold">GIF</span>
          </AttachTile>
          <AttachTile
            label={t("doc")}
            onClick={() => {
              setAttachOpen(false);
              docRef.current?.click();
            }}
          >
            <FileText size={20} />
          </AttachTile>
          <AttachTile
            label={t("camera")}
            onClick={() => {
              setAttachOpen(false);
              cameraRef.current?.click();
            }}
          >
            <Camera size={20} />
          </AttachTile>
          <AttachTile
            label={t("location")}
            onClick={() => {
              setAttachOpen(false);
              sendLocation();
            }}
          >
            <MapPin size={20} />
          </AttachTile>
          <AttachTile
            label={t("liveLocation")}
            onClick={() => {
              setAttachOpen(false);
              setLiveOpen(true);
            }}
          >
            <MapPin size={20} />
          </AttachTile>
          <AttachTile
            label={t("contact")}
            onClick={() => {
              setAttachOpen(false);
              setContactOpen(true);
            }}
          >
            <User size={20} />
          </AttachTile>
          <AttachTile
            label={t("poll")}
            onClick={() => {
              setAttachOpen(false);
              setPollOpen(true);
            }}
          >
            <BarChart2 size={20} />
          </AttachTile>
          {!chat.group && (
            <AttachTile
              label={t("requestMoney")}
              onClick={() => {
                setAttachOpen(false);
                setRequestOpen(true);
              }}
            >
              <HandCoins size={20} />
            </AttachTile>
          )}
          {chat.group && (
            <AttachTile
              label={t("splitExpense")}
              onClick={() => {
                setAttachOpen(false);
                setSplitOpen(true);
              }}
            >
              <Split size={20} />
            </AttachTile>
          )}
          {chat.group && (
            <AttachTile
              label={t("potTitle")}
              onClick={() => {
                setAttachOpen(false);
                setPotOpen(true);
              }}
            >
              <PiggyBank size={20} />
            </AttachTile>
          )}
          <AttachTile label="Fulgor" onClick={onPay}>
            <Zap size={20} />
          </AttachTile>
          <AttachTile
            label={t("giftTitle")}
            onClick={() => {
              setAttachOpen(false);
              setGiftOpen(true);
            }}
          >
            <Gift size={20} />
          </AttachTile>
        </div>
      )}
      {attachOpen && (
        <button
          type="button"
          className="flex shrink-0 items-center gap-3 border-t border-line bg-surface px-4 py-3 text-start"
          onClick={() => setViewOnce((v) => !v)}
          aria-pressed={viewOnce}
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-accent text-sm font-bold text-accent">1</span>
          <span className="min-w-0 flex-1 text-sm font-medium">{t("viewOnce")}</span>
          <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${viewOnce ? "bg-accent" : "bg-raised"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${viewOnce ? "start-5" : "start-0.5"}`} />
          </span>
        </button>
      )}
      {recording && (
        <div className={`flex shrink-0 items-center justify-between border-t border-line px-4 py-3 text-sm ${canceling ? "bg-danger/15 text-danger" : "bg-surface text-accent"}`}>
          <span>{canceling ? t("slideCancel") : locked ? t("recLocked") : t("recordingNow")}</span>
          <span className="tabular-nums text-fg">
            {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </span>
        </div>
      )}
      {shareNote && <p className="px-4 pb-1 text-center text-sm text-accent">{shareNote}</p>}
      {replyTo && (
        <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-2" style={veilStyle}>
          <span className="w-1 self-stretch rounded-full bg-accent" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium text-accent">{replyTo.sender}</span>
            <span className="block truncate text-sm text-muted">{replyGone ? t("replyUnavailable") : replyTo.snippet}</span>
          </span>
          <button className="grid h-8 w-8 place-items-center text-faint" onClick={() => onReply(null)} aria-label={t("voiceClose")}>
            <X size={16} />
          </button>
        </div>
      )}
      {canWrite ? (
      <div className={`relative flex shrink-0 items-center gap-0.5 border-t border-line px-1 py-2 pb-[max(1rem,env(safe-area-inset-bottom))] ${mentionOpen ? "z-40" : ""}`} style={veilStyle}>
        {mentionOpen && (
          <>
            <div className="fixed inset-0 z-30" onPointerDown={() => setMentionClosed(true)} />
            <div className="absolute bottom-full left-2 right-2 z-40 mb-2 max-h-64 overflow-y-auto rounded-2xl bg-raised shadow-lg">
              <p className="px-3 pt-2 pb-1 text-xs font-semibold text-muted">{t("mentionMembers")}</p>
              {mentionFiltered.map((member, i) => (
                <button
                  key={member.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickMention(member)}
                  onMouseEnter={() => setMentionIdx(i)}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-start ${i === mentionIdx ? "bg-surface" : ""}`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-fg ${member.av}`}>
                    {member.initials}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {member.name}
                    {member.id === ME_ID && <span className="text-muted"> ({t("splitYou")})</span>}
                  </span>
                  <span className="shrink-0 text-xs text-faint">@</span>
                </button>
              ))}
            </div>
          </>
        )}
        {chat.agent && !recording && (
          <button
            className="absolute -top-14 left-3 right-3 flex h-12 items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-ink"
            onClick={() => void openVoice()}
          >
            <Mic size={18} />
            {t("voiceMode")}
          </button>
        )}
        {armed && !recording && (
          <div className="pointer-events-none absolute bottom-16 end-4 flex flex-col items-center text-accent">
            <ChevronUp size={18} />
            <span className="text-[11px]">{t("slideUp")}</span>
          </div>
        )}
        {recording && !locked && (
          <div className="pointer-events-none absolute bottom-16 end-4 flex flex-col items-center text-muted">
            <Lock size={16} className={lift > 100 ? "text-accent" : ""} />
          </div>
        )}
        {!recording && (
          <>
            <button
              className="grid h-10 w-10 place-items-center text-accent"
              onClick={() => setAttachOpen(!attachOpen)}
              aria-label={t("attach")}
              title={t("attach")}
            >
              <Plus size={22} />
            </button>
            <button className="grid h-10 w-10 place-items-center text-accent" onClick={() => void shareChat()} aria-label={t("share")} title={t("share")}>
              <Share2 size={20} />
            </button>
          </>
        )}
        {locked && recording ? (
          <button className="h-12 flex-1 rounded-full bg-surface text-sm text-danger" onClick={() => stopRec(false)}>
            {t("cancel")}
          </button>
        ) : recording ? (
          <p className="min-w-0 flex-1 truncate px-3 text-sm text-muted">{canceling ? t("slideCancel") : t("slideUp")}</p>
        ) : (
          <>
          <div className="flex h-12 min-w-0 flex-1 items-center rounded-full bg-surface pl-3 pr-1">
            <input
              value={draft}
              onChange={(e) => { setDraft(e.target.value); setMentionClosed(false); setMentionIdx(0); }}
              onKeyDown={(e) => {
                if (e.key === "Escape" && mentionOpen) { setMentionClosed(true); return; }
                if (mentionOpen && e.key === "ArrowDown") { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentionFiltered.length); return; }
                if (mentionOpen && e.key === "ArrowUp") { e.preventDefault(); setMentionIdx((i) => (i - 1 + mentionFiltered.length) % mentionFiltered.length); return; }
                if (mentionOpen && e.key === "Enter" && mentionSel) { e.preventDefault(); pickMention(mentionSel); return; }
                if (e.key === "Enter" && enterSends) onSend();
              }}
              placeholder={t("messagePh")}
              onFocus={() => {
                const el = scroller.current;
                if (!el) return;
                window.setTimeout(() => {
                  el.scrollTop = el.scrollHeight;
                }, 60);
              }}
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
            />
            <button
              type="button"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted"
              onClick={() => setEmojiOpen(!emojiOpen)}
              aria-label="emoji"
              title="emoji"
            >
              <Smile size={18} />
            </button>
          </div>
          <button
            type="button"
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${spoilerOn ? "text-accent" : "text-faint"}`}
            onClick={() => setSpoilerOn(!spoilerOn)}
            aria-label={t("spoilerToggle")}
            aria-pressed={spoilerOn}
            title={t("spoilerToggle")}
            data-spoiler-toggle={spoilerOn ? "on" : "off"}
          >
            <EyeOff size={18} />
          </button>
          </>
        )}
        {draft.trim() && !recording ? (
          <button
            className="grid h-10 w-10 touch-none place-items-center rounded-full bg-accent text-ink"
            onPointerDown={() => {
              sendLongPressed.current = false;
              sendTimer.current = window.setTimeout(() => {
                sendLongPressed.current = true;
                setSendSheet(true);
              }, 500);
            }}
            onPointerUp={clearSendTimer}
            onPointerLeave={clearSendTimer}
            onPointerCancel={clearSendTimer}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (sendLongPressed.current) {
                sendLongPressed.current = false;
                return;
              }
              onSend();
            }}
            aria-label={t("send")}
          >
            <Send size={16} />
          </button>
        ) : locked && recording ? (
          <button className="grid h-10 w-10 place-items-center rounded-full bg-accent text-ink" onClick={() => stopRec(true)} aria-label={t("send")}>
            <Send size={16} />
          </button>
        ) : (
          <button
            className="grid h-10 w-10 touch-none place-items-center rounded-full bg-accent text-ink"
            style={{ transform: `translateY(${-lift}px)` }}
            aria-label={t("slideUp")}
            onPointerDown={onMicDown}
            onPointerMove={onMicMove}
            onPointerUp={onMicUp}
            onPointerCancel={onMicUp}
          >
            <Mic size={18} />
          </button>
        )}
      </div>
      ) : (
        <p className="flex shrink-0 items-center justify-center gap-2 border-t border-line px-4 py-3 text-center text-xs text-muted" style={veilStyle}>
          {chat.channel ? <Megaphone size={14} /> : <Shield size={14} />} {chat.channel ? t("channelReadOnly") : t("groupOnlyAdminsWrite")}
        </p>
      )}
      <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0], "photo"); e.target.value = ""; }} />
      <input ref={videoRef} type="file" accept="video/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0], "video"); e.target.value = ""; }} />
      <input ref={miniRef} type="file" accept="video/*" capture="user" className="hidden" onChange={(e) => { pick(e.target.files?.[0], "mini"); e.target.value = ""; }} />
      <input ref={docRef} type="file" className="hidden" onChange={(e) => { sendDoc(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { pick(e.target.files?.[0], "photo"); e.target.value = ""; }} />
      {editSrc && (
        <PhotoEditor
          src={editSrc}
          t={t}
          onCancel={() => setEditSrc(null)}
          onDone={(url) => {
            const once = viewOnce;
            if (once) setViewOnce(false);
            onMedia("photo", url, undefined, { fileSize: lastPhotoSize.current, viewOnce: once || undefined });
            setEditSrc(null);
          }}
        />
      )}
      {vmOpen && (
        <div className="absolute inset-0 z-30 flex flex-col bg-black text-white">
          <div className="flex shrink-0 items-center justify-between p-3">
            <p className="text-sm font-semibold">{t("videomsgTitle")}</p>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-white" aria-label={t("cancel")} onClick={closeVm}>
              <X size={20} />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4">
            {vmPreview ? (
              <video src={vmPreview} controls autoPlay loop muted playsInline className="h-72 w-72 object-cover" style={{ borderRadius: "50%" }} />
            ) : (
              <video ref={vmLiveRef} autoPlay muted playsInline className="h-72 w-72 object-cover bg-neutral-900" style={{ borderRadius: "50%" }} />
            )}
          </div>
          <div className="shrink-0 space-y-3 p-4">
            <p className="text-center text-xs opacity-70">{t("videomsgDemoNote")}</p>
            {vmDenied && <p className="text-center text-sm text-danger">{t("videomsgDenied")}</p>}
            {vmRecording && <p className="text-center text-sm font-semibold text-danger">● {vmElapsed}s</p>}
            <div className="flex gap-2">
              {vmPreview ? (
                <>
                  <button type="button" className="h-11 flex-1 rounded-full bg-white/15 font-semibold" onClick={() => setVmPreview(null)}>
                    {t("cancel")}
                  </button>
                  <button type="button" className="h-11 flex-1 rounded-full bg-accent font-semibold text-ink" onClick={sendVm}>
                    {t("send")}
                  </button>
                </>
              ) : vmRecording ? (
                <button type="button" className="h-11 flex-1 rounded-full bg-accent font-semibold text-ink" onClick={stopVmRec}>
                  {t("videomsgStop")}
                </button>
              ) : (
                <>
                  <button type="button" className="h-11 flex-1 rounded-full bg-white/15 font-semibold" onClick={simulateVm}>
                    {t("videomsgSimulate")}
                  </button>
                  <button type="button" className="h-11 flex-1 rounded-full bg-accent font-semibold text-ink disabled:opacity-40" disabled={!vmReady} onClick={() => void startVmRec()}>
                    {t("videomsgRec")}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {viewOnceOpen && (
        <div className="absolute inset-0 z-30 flex flex-col bg-black" onClick={() => setViewOnceOpen(null)}>
          <div className="flex shrink-0 justify-end p-3">
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-white"
              aria-label={t("voiceClose")}
              onClick={() => setViewOnceOpen(null)}
            >
              <X size={20} />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-2" onClick={(e) => e.stopPropagation()}>
            {viewOnceOpen.kind === "video" || viewOnceOpen.kind === "mini" ? (
              <video src={viewOnceOpen.mediaUrl} controls autoPlay className="max-h-full max-w-full rounded-xl" />
            ) : (
              <img src={viewOnceOpen.mediaUrl} alt={t("photo")} className="max-h-full max-w-full rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
      {sendSheet && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setSendSheet(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("sendOptions")}</p>
            <button
              type="button"
              className="flex h-11 w-full items-center rounded-2xl bg-raised px-3 text-sm font-medium"
              onClick={() => {
                setSendSheet(false);
                onSendSilent();
              }}
            >
              <BellOff size={16} className="me-2 text-accent" /> {t("sendSilent")}
            </button>
            <button
              type="button"
              className="mt-2 flex h-11 w-full items-center rounded-2xl bg-raised px-3 text-sm font-medium"
              onClick={() => {
                setSendSheet(false);
                setScheduleSilent(false);
                setScheduleAt(toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
                setScheduleOpen(true);
              }}
            >
              <Clock size={16} className="me-2 text-accent" /> {t("scheduleMessage")}
            </button>
            <p className="mt-3 text-xs text-muted">{t("silentNote")}</p>
          </div>
        </div>
      )}
      {scheduleOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setScheduleOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-1 font-semibold">{t("scheduleMessage")}</p>
            <p className="mb-3 line-clamp-2 text-sm text-muted">{draft.trim()}</p>
            <label className="block text-sm text-muted">{t("scheduledPickTime")}</label>
            <input
              type="datetime-local"
              value={scheduleAt}
              min={toLocalInput(new Date())}
              onChange={(e) => setScheduleAt(e.target.value)}
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none"
            />
            <button
              type="button"
              className="mt-3 flex h-11 w-full items-center rounded-2xl bg-raised px-3 text-sm font-medium"
              onClick={() => setScheduleSilent((v) => !v)}
              aria-pressed={scheduleSilent}
            >
              <BellOff size={16} className="me-2 text-accent" /> {t("sendSilent")}
              <span className="ms-auto text-accent">{scheduleSilent ? "●" : "○"}</span>
            </button>
            <button
              type="button"
              className="mt-3 flex h-11 w-full items-center justify-center rounded-2xl bg-accent text-sm font-semibold text-ink disabled:opacity-50"
              disabled={!scheduleAt || new Date(scheduleAt).getTime() <= Date.now()}
              onClick={() => {
                const at = new Date(scheduleAt).getTime();
                if (!scheduleAt || Number.isNaN(at) || at <= Date.now()) return;
                setScheduleOpen(false);
                onSchedule(draft, at, scheduleSilent);
              }}
            >
              {t("scheduleConfirm")}
            </button>
          </div>
        </div>
      )}
      {scheduledOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setScheduledOpen(false)}>
          <div className="w-full max-h-[75%] overflow-y-auto rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="font-semibold">{t("scheduledTitle")}</p>
              <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-muted" aria-label={t("voiceClose")} onClick={() => setScheduledOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {scheduled.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted">{t("scheduledEmpty")}</p>
            ) : (
              scheduled.map((item) => (
                <div key={item.id} className="mb-2 rounded-2xl bg-raised p-3">
                  <p className="text-sm font-medium">{item.text}</p>
                  <p className="mt-1 text-xs text-muted">
                    {new Date(item.at).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })}
                    {item.silent ? ` · ${t("sendSilent")}` : ""}
                  </p>
                  <button
                    type="button"
                    className="mt-2 flex h-9 items-center rounded-full bg-surface px-3 text-sm font-medium text-danger"
                    onClick={() => onCancelScheduled(item.id)}
                  >
                    <Trash2 size={14} className="me-1.5" /> {t("cancel")}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {liveOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setLiveOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-1 font-semibold">{t("liveLocation")}</p>
            <p className="mb-3 text-sm text-muted">{t("liveDuration")}</p>
            {[
              { minutes: 15, label: t("liveDuration15") },
              { minutes: 60, label: t("liveDuration60") },
              { minutes: 480, label: t("liveDuration480") },
            ].map((opt) => (
              <button
                key={opt.minutes}
                type="button"
                className="mt-2 flex h-11 w-full items-center rounded-2xl bg-raised px-3 text-sm font-medium"
                onClick={() => sendLiveLocation(opt.minutes)}
              >
                <Timer size={16} className="me-2 text-accent" /> {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {pollOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setPollOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("poll")}</p>
            <label className="block text-sm text-muted">{t("pollQuestion")}</label>
            <input
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder={t("pollQuestionPh")}
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            <div className="mt-3 flex flex-col gap-2">
              {pollOptions.map((opt, i) => (
                <input
                  key={i}
                  value={opt}
                  onChange={(e) => setPollOptions((prev) => prev.map((o, j) => (j === i ? e.target.value : o)))}
                  placeholder={t("pollOptionPh", { n: i + 1 })}
                  className="h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                />
              ))}
            </div>
            <button type="button" className="mt-2 flex items-center gap-1 text-sm font-medium text-accent" onClick={() => setPollOptions((prev) => [...prev, ""])}>
              <Plus size={16} /> {t("pollAddOption")}
            </button>
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2}
              onClick={sendPoll}
            >
              {t("pollCreate")}
            </button>
          </div>
        </div>
      )}
      {requestOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setRequestOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("requestMoney")}</p>
            <label className="block text-sm text-muted">{t("requestAmount")}</label>
            <input
              value={reqAmount}
              onChange={(e) => setReqAmount(sanitizeAmount(e.target.value))}
              placeholder="0,00"
              inputMode="decimal"
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            {coinRow(reqCoin, setReqCoin)}
            <label className="mt-3 block text-sm text-muted">{t("requestNote")}</label>
            <input
              value={reqNote}
              onChange={(e) => setReqNote(e.target.value)}
              placeholder={t("requestNotePh")}
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!toUnits(reqAmount)}
              onClick={sendRequest}
            >
              {t("requestSend")}
            </button>
          </div>
        </div>
      )}
      {giftOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setGiftOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 flex items-center gap-2 font-semibold">
              <Gift size={18} className="text-accent" /> {t("giftTitle")}
            </p>
            <label className="block text-sm text-muted">{t("giftAmount")}</label>
            <input
              value={giftAmount}
              onChange={(e) => setGiftAmount(sanitizeAmount(e.target.value))}
              placeholder="0,00"
              inputMode="decimal"
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            {coinRow(giftCoin, setGiftCoin)}
            <label className="mt-3 block text-sm text-muted">{t("giftDesign")}</label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(Object.keys(GIFT_DESIGNS) as GiftDesign[]).map((d) => {
                const design = GIFT_DESIGNS[d];
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setGiftDesign(d)}
                    className={`flex flex-col items-center gap-1 rounded-2xl border bg-gradient-to-br px-2 py-3 text-fg ${design.bg} ${giftDesign === d ? "border-accent ring-2 ring-accent/50" : design.ring}`}
                  >
                    <GiftDesignIcon design={d} size={22} />
                    <span className="text-xs font-semibold">{t(design.label)}</span>
                  </button>
                );
              })}
            </div>
            <label className="mt-3 block text-sm text-muted">{t("giftMessage")}</label>
            <textarea
              value={giftMessage}
              onChange={(e) => setGiftMessage(e.target.value)}
              placeholder={t("giftMessagePh")}
              rows={3}
              className="mt-1 w-full resize-none rounded-2xl bg-raised px-3 py-2 text-sm outline-none placeholder:text-faint"
            />
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!toUnits(giftAmount)}
              onClick={submitGift}
            >
              {t("giftSend")}
            </button>
          </div>
        </div>
      )}
      {splitOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setSplitOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("splitExpense")}</p>
            <label className="block text-sm text-muted">{t("splitAmount")}</label>
            <input
              value={splitAmount}
              onChange={(e) => setSplitAmount(sanitizeAmount(e.target.value))}
              placeholder="0,00"
              inputMode="decimal"
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            {coinRow(splitCoin, setSplitCoin)}
            <label className="mt-3 block text-sm text-muted">{t("splitDesc")}</label>
            <input
              value={splitDesc}
              onChange={(e) => setSplitDesc(e.target.value)}
              placeholder={t("splitDescPh")}
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            {(() => {
              const total = toUnits(splitAmount);
              const n = (chat.memberIds ?? []).length + 1;
              if (!total) return null;
              return (
                <p className="mt-2 text-sm text-muted">
                  {t("splitEach", { amount: fmtUnits(Math.floor(total / n)), ticker: TICKERS[splitCoin] })} · {n} {t("infoMembers")}
                </p>
              );
            })()}
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!toUnits(splitAmount) || !splitDesc.trim()}
              onClick={sendSplit}
            >
              {t("splitCreate")}
            </button>
          </div>
        </div>
      )}
      {potOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setPotOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 flex items-center gap-2 font-semibold">
              <PiggyBank size={18} className="text-accent" /> {t("potTitle")}
            </p>
            <label className="block text-sm text-muted">{t("potName")}</label>
            <input
              value={potName}
              onChange={(e) => setPotName(e.target.value)}
              placeholder={t("potNamePh")}
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            <label className="mt-3 block text-sm text-muted">{t("potGoal")}</label>
            <input
              value={potGoal}
              onChange={(e) => setPotGoal(sanitizeAmount(e.target.value))}
              placeholder={t("potGoalPh")}
              inputMode="decimal"
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            {coinRow(potCoin, setPotCoin)}
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!potName.trim()}
              onClick={sendPot}
            >
              {t("potCreate")}
            </button>
          </div>
        </div>
      )}
      {contributeId &&
        (() => {
          const potMsg = chat.messages.find((item) => item.id === contributeId);
          if (!potMsg?.pot) return null;
          const pot = potMsg.pot;
          return (
            <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setContributeId(null)}>
              <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
                <p className="mb-3 font-semibold">{t("potContribute")}</p>
                <p className="text-sm text-muted">
                  {pot.name} · {t("potCollectedNoGoal", { got: fmtUnits(pot.contributions.reduce((sum, c) => sum + c.units, 0)), ticker: TICKERS[pot.coin] })}
                </p>
                <label className="mt-3 block text-sm text-muted">{t("potAmount")}</label>
                <input
                  value={contributeAmount}
                  onChange={(e) => setContributeAmount(sanitizeAmount(e.target.value))}
                  placeholder="0,00"
                  inputMode="decimal"
                  className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                />
                <button
                  type="button"
                  className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                  disabled={!toUnits(contributeAmount)}
                  onClick={submitContribution}
                >
                  {t("potContribute")}
                </button>
              </div>
            </div>
          );
        })()}
      {contactOpen && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setContactOpen(false)}>
          <div className="max-h-[70%] w-full overflow-y-auto rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("contact")}</p>
            {allContacts.map((c) => (
              <button
                key={c.id}
                type="button"
                className="flex w-full items-center gap-3 py-2.5 text-start"
                onClick={() => {
                  onMedia("contact", "", undefined, { contactId: c.id });
                  setContactOpen(false);
                }}
              >
                <Avatar initials={c.initials} av={c.av} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{nameOf(c, t)}</span>
                  <span className="block truncate text-xs text-muted">{c.handle}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {infoId &&
        (() => {
          const m = chat.messages.find((item) => item.id === infoId);
          if (!m) return null;
          return (
            <div className="absolute inset-0 z-20 flex items-end bg-black/50" onClick={() => setInfoId(null)}>
              <div className="w-full rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
                <p className="mb-1 font-semibold">{t("msgInfo")}</p>
                {m.text && <p className="mb-2 truncate text-sm text-muted">{m.text}</p>}
                <p className="flex items-center justify-between py-1 text-sm">
                  <span>{t("infoSent")}</span>
                  <span className="text-muted">{m.sentAt ? new Date(m.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
                </p>
                <p className="flex items-center justify-between py-1 text-sm">
                  <span>{t("infoDelivered")}</span>
                  <span>{m.receipt === "delivered" || m.receipt === "read" ? <Check size={14} className="text-accent" /> : "—"}</span>
                </p>
                <p className="flex items-center justify-between py-1 text-sm">
                  <span>{t("infoRead")}</span>
                  <span>{m.receipt === "read" ? <Check size={14} className="text-accent" /> : "—"}</span>
                </p>
                <button type="button" className="mt-3 h-11 w-full rounded-full bg-raised font-medium" onClick={() => setInfoId(null)}>
                  {t("cancel")}
                </button>
              </div>
            </div>
          );
        })()}
      {voiceOpen && chat.agent && (
        <VoiceTalk
          t={t}
          lang={lang}
          voiceId={voiceId}
          denied={voiceDenied}
          initialStream={bootStream.current}
          history={chat.messages
            .filter((m) => !m.kind && !m.pay && !m.removed)
            .slice(-6)
            .map((m) => ({
              role: m.mine ? ("user" as const) : ("assistant" as const),
              content: m.text ?? (m.key ? t(m.key) : ""),
            }))
            .filter((m) => m.content)}
          onClose={() => {
            bootStream.current = null;
            setVoiceOpen(false);
          }}
          onTurn={onAgentTurn}
          clip={clip}
          poster={skin}
        />
      )}
    </section>
  );
}

function VoiceTalk({
  t,
  lang,
  voiceId,
  history,
  denied,
  initialStream,
  onClose,
  onTurn,
  clip,
  poster,
}: {
  t: (k: CopyKey) => string;
  lang: string;
  voiceId: string;
  history: { role: "user" | "assistant"; content: string }[];
  denied: boolean;
  initialStream: MediaStream | null;
  onClose: () => void;
  onTurn: (user: string, reply: string) => void;
  clip?: string;
  poster?: string;
}) {
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSpeak = useRef<string | null>(null);
  const dead = useRef(false);
  const historyRef = useRef(history);
  historyRef.current = history;
  const [phase, setPhase] = useState<"idle" | "listen" | "think" | "speak">("idle");
  const [pulse, setPulse] = useState(0);
  const [line, setLine] = useState("");
  const [heard, setHeard] = useState("");
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    return () => {
      dead.current = true;
      audioRef.current?.pause();
      pendingSpeak.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function playAudio(b64: string) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const player = playWithPulse(bytes, (level) => {
      if (!dead.current) setPulse(level);
    });
    const stop = () => player.stop();
    audioRef.current = { pause: stop } as HTMLAudioElement;
    const played = await player.done;
    if (audioRef.current && (audioRef.current as { pause?: () => void }).pause === stop) audioRef.current = null;
    if (played === "blocked") return "blocked";
    return played === "ok" ? "ok" : "err";
  }

  async function sendTurn(mime: string) {
    stopTracks();
    const blob = new Blob(chunks.current, { type: mime || "audio/webm" });
    chunks.current = [];
    if (dead.current) return;
    if (blob.size < 300) {
      setPhase("idle");
      setProblem(true);
      setLine(t("voiceEmpty"));
      return;
    }
    setPhase("think");
    setProblem(false);
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsDataURL(blob);
    });
    const audio = dataUrl.split(",")[1] ?? "";
    try {
      const res = await talkFulgor({
        data: { audio, mime: mime || "audio/webm", lang, messages: historyRef.current, voice: voiceId },
      });
      if (dead.current) return;
      if (!res.ok || !res.reply) {
        setPhase("idle");
        setProblem(true);
        setHeard(res.transcript || "");
        setLine(res.reason === "stt" || !res.transcript ? t("voiceEmpty") : t("voiceFail"));
        return;
      }
      onTurn(res.transcript || "…", res.reply);
      setHeard(res.transcript);
      setLine(res.reply);
      let spoken = res.audio;
      if (!spoken) {
        const again = await speakFulgor({ data: { text: res.reply, lang, voice: voiceId } });
        if (again.ok) spoken = again.audio;
      }
      if (!spoken) {
        // Voce Gemini non disponibile: la risposta si sente comunque con la
        // voce del telefono, poi si continua ad ascoltare.
        setPhase("speak");
        const local = speakLocal(res.reply, lang, (level) => {
          if (!dead.current) setPulse(level);
        });
        const stopLocal = () => local.stop();
        audioRef.current = { pause: stopLocal } as HTMLAudioElement;
        const done = await local.done;
        if (audioRef.current && (audioRef.current as { pause?: () => void }).pause === stopLocal) audioRef.current = null;
        if (dead.current) return;
        if (done === "error") {
          setPhase("idle");
          setProblem(true);
          setLine(t("voiceFail"));
          return;
        }
        setPhase("idle");
        void listen();
        return;
      }
      setPhase("speak");
      const played = await playAudio(spoken);
      if (dead.current) return;
      if (played === "blocked") {
        pendingSpeak.current = spoken;
        setProblem(true);
        setLine(t("voiceTap"));
        setPhase("speak");
        return;
      }
      setPhase("idle");
      void listen();
    } catch {
      if (!dead.current) {
        setPhase("idle");
        setProblem(true);
        setLine(t("voiceFail"));
      }
    }
  }

  function arm(stream: MediaStream) {
    streamRef.current = stream;
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      stopTracks();
      setPhase("idle");
      setProblem(true);
      setLine(t("voiceMic"));
      return;
    }
    chunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.current.push(e.data);
    };
    let stopped = false;
    const finish = () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(watch);
      window.clearTimeout(cap);
      if (rec.state === "recording") rec.stop();
    };
    rec.onstop = () => void sendTurn(rec.mimeType || mime || "audio/webm");
    rec.start(250);
    recRef.current = rec;
    setPhase("listen");
    setProblem(false);
    setLine("");

    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let speechMs = 0;
    let silenceMs = 0;
    const watch = window.setInterval(() => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const value of data) {
        const n = (value - 128) / 128;
        sum += n * n;
      }
      const rms = Math.sqrt(sum / data.length);
      if (rms > 0.018) {
        speechMs += 120;
        silenceMs = 0;
      } else if (speechMs > 350) {
        silenceMs += 120;
        if (silenceMs > 1100) finish();
      }
    }, 120);
    const cap = window.setTimeout(finish, 20000);
  }

  async function listen() {
    if (dead.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (dead.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      arm(stream);
    } catch {
      setPhase("idle");
      setProblem(true);
      setLine(t("voiceMic"));
    }
  }

  useEffect(() => {
    if (denied || !initialStream) {
      setProblem(true);
      setLine(t("voiceMic"));
      return;
    }
    arm(initialStream);
    // The first stream is started by the tap that opened this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onOrb() {
    const waiting = pendingSpeak.current;
    if (waiting) {
      pendingSpeak.current = null;
      setProblem(false);
      setPhase("speak");
      void playAudio(waiting).then((played) => {
        if (dead.current) return;
        if (played === "blocked") {
          pendingSpeak.current = waiting;
          setProblem(true);
          setLine(t("voiceTap"));
          setPhase("speak");
          return;
        }
        setPhase("idle");
        void listen();
      });
      return;
    }
    if (phase === "listen" && recRef.current?.state === "recording") recRef.current.stop();
    else if (phase === "idle") void listen();
    else if (phase === "speak") {
      audioRef.current?.pause();
      setPhase("idle");
    }
  }

  function close() {
    dead.current = true;
    if (recRef.current && recRef.current.state === "recording") {
      recRef.current.onstop = null;
      recRef.current.stop();
    }
    stopTracks();
    audioRef.current?.pause();
    pendingSpeak.current = null;
    onClose();
  }

  const label =
    phase === "listen" ? t("voiceListen") : phase === "think" ? t("voiceThink") : phase === "speak" ? t("voiceSpeak") : t("voiceTap");

  return (
    <div className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col bg-bg px-6 text-fg">
      <button className="mt-3 flex h-11 items-center gap-2 self-start text-sm text-muted" onClick={close}>
        <X size={18} /> {t("voiceClose")}
      </button>
      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        {clip ? (
          <FulgorPet
            clip={clip}
            poster={poster}
            size={210}
            pulse={phase === "speak" ? pulse : 0}
            line={problem ? line : phase === "listen" ? t("voiceListen") : phase === "think" ? t("voiceThink") : phase === "speak" ? t("voiceSpeak") : t("petHi")}
            onTap={onOrb}
          />
        ) : (
          <button
            className={`grid h-40 w-40 place-items-center rounded-full bg-accent text-ink ${phase === "listen" || phase === "speak" ? "animate-pulse" : ""}`}
            onClick={onOrb}
            aria-label={t("voiceTap")}
          >
            <Mic size={42} />
          </button>
        )}
        <p className="text-center text-lg font-medium">{label}</p>
        <p className="text-center text-sm text-muted">{t("voiceMode")}</p>
        {heard && <p className="max-w-sm text-center text-sm text-muted">“{heard}”</p>}
        {line && <p className={`max-w-sm text-center text-sm leading-relaxed ${problem ? "font-medium text-danger" : "text-fg"}`}>{line}</p>}
      </div>
    </div>
  );
}

function AttachTile({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button className="flex flex-col items-center gap-1 rounded-2xl bg-raised py-3 text-accent" onClick={onClick}>
      {children}
      <span className="text-[11px] text-fg">{label}</span>
    </button>
  );
}

function VoiceNote({ url, seconds, label }: { url: string; seconds: number; label: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <span className="flex items-center gap-2">
      <audio ref={audio} src={url} onEnded={() => setPlaying(false)} />
      <button
        type="button"
        className="grid h-8 w-8 place-items-center rounded-full bg-black/15"
        aria-label={label}
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (el.paused) {
            void el.play();
            setPlaying(true);
          } else {
            el.pause();
            setPlaying(false);
          }
        }}
      >
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <span className="text-sm">{seconds}s</span>
    </span>
  );
}

// Video messaggio tondo stile Telegram: bolla circolare, tap = play/pausa.
// Il video è muto e in loop; il tap controlla la riproduzione. Se il mediaUrl
// è stato azzerato dal salvataggio (come per tutti i media blob/data), il
// chiamante mostra un cerchio segnaposto al suo posto.
function VideoMsgBubble({ url, seconds, label }: { url: string; seconds: number; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <button
      type="button"
      data-videomsg="true"
      aria-label={label}
      className="relative block h-44 w-44 overflow-hidden bg-black"
      style={{ borderRadius: "50%" }}
      onClick={() => {
        const el = video.current;
        if (!el) return;
        if (el.paused) {
          void el.play();
          setPlaying(true);
        } else {
          el.pause();
          setPlaying(false);
        }
      }}
    >
      <video
        ref={video}
        src={url}
        muted
        loop
        playsInline
        preload="metadata"
        className="h-full w-full object-cover"
        onEnded={() => setPlaying(false)}
      />
      {!playing && (
        <span className="absolute inset-0 grid place-items-center bg-black/25 text-white">
          <Play size={28} />
        </span>
      )}
      {seconds > 0 && (
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-2 py-0.5 text-[11px] text-white">
          {seconds}s
        </span>
      )}
    </button>
  );
}

function GroupScreen({
  t,
  people,
  onBack,
  onCreate,
}: {
  t: (k: CopyKey) => string;
  people: Chat[];
  onBack: () => void;
  onCreate: (name: string, memberIds: string[], photo?: string) => void;
}) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [photo, setPhoto] = useState("");

  function toggle(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("newGroup")}</h1>
      </header>
      <div className="flex items-center gap-3 px-4 pb-2">
        <label className="relative grid h-16 w-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full bg-raised text-accent" aria-label={t("groupPhoto")}>
          {photo ? (
            <img src={photo} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon size={24} />
          )}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setPhoto(String(reader.result ?? ""));
              reader.readAsDataURL(file);
            }}
          />
        </label>
        <div className="min-w-0 flex-1">
          <label className="block text-sm text-muted">{t("groupName")}</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("groupNamePh")}
            className="mt-2 h-12 w-full rounded-2xl bg-surface px-4 text-sm outline-none placeholder:text-faint"
          />
        </div>
      </div>
      <p className="px-4 pt-3 pb-1 text-xs font-medium tracking-wide text-accent">{t("groupPick")}</p>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {people.map((c) => {
          const on = picked.includes(c.id);
          return (
            <button key={c.id} className="flex w-full items-center gap-3 px-4 py-3 text-start" onClick={() => toggle(c.id)}>
              <Avatar initials={c.initials} av={c.av} ring={on} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{nameOf(c, t)}</span>
                <span className="text-sm text-muted">{c.handle}</span>
              </span>
              <span className={`h-5 w-5 rounded-full border ${on ? "border-accent bg-accent" : "border-line"}`} />
            </button>
          );
        })}
      </div>
      <div className="shrink-0 px-4 pt-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        <button
          className="h-12 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
          disabled={!name.trim() || picked.length === 0}
          onClick={() => onCreate(name, picked, photo || undefined)}
        >
          {t("groupCreate")}
          {picked.length > 0 ? ` · ${picked.length}` : ""}
        </button>
      </div>
    </section>
  );
}

// Creazione lista broadcast: nome + almeno 2 destinatari (come WhatsApp).
function BroadcastScreen({
  t,
  people,
  onBack,
  onCreate,
}: {
  t: (k: CopyKey) => string;
  people: Chat[];
  onBack: () => void;
  onCreate: (name: string, memberIds: string[]) => void;
}) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState(false);

  function toggle(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setError(false);
  }

  function create() {
    if (picked.length < 2) {
      setError(true);
      return;
    }
    onCreate(name, picked);
  }

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("newBroadcast")}</h1>
      </header>
      <div className="flex items-center gap-3 px-4 pb-2">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-raised text-accent">
          <Megaphone size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <label className="block text-sm text-muted">{t("broadcastName")}</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("broadcastNamePh")}
            className="mt-2 h-12 w-full rounded-2xl bg-surface px-4 text-sm outline-none placeholder:text-faint"
          />
        </div>
      </div>
      <p className="px-4 pt-3 pb-1 text-xs font-medium tracking-wide text-accent">{t("broadcastPick")}</p>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {people.map((c) => {
          const on = picked.includes(c.id);
          return (
            <button key={c.id} className="flex w-full items-center gap-3 px-4 py-3 text-start" onClick={() => toggle(c.id)}>
              <Avatar initials={c.initials} av={c.av} ring={on} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{nameOf(c, t)}</span>
                <span className="text-sm text-muted">{c.handle}</span>
              </span>
              <span className={`h-5 w-5 rounded-full border ${on ? "border-accent bg-accent" : "border-line"}`} />
            </button>
          );
        })}
      </div>
      {error && <p className="px-4 pb-2 text-sm text-danger">{t("broadcastNeed2")}</p>}
      <div className="shrink-0 px-4 pt-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        <button
          className="h-12 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
          disabled={!name.trim()}
          onClick={create}
        >
          {t("broadcastCreate")}
          {picked.length > 0 ? ` · ${picked.length}` : ""}
        </button>
      </div>
    </section>
  );
}

// Community: elenco community, home di una community (gruppi membri +
// gruppo annunci in sola lettura), fogli di creazione e aggiunta gruppi.
function CommunityScreen({
  t,
  communities,
  activeId,
  chats,
  onBack,
  onSelect,
  onCreate,
  onOpenGroup,
  onRemoveGroup,
  onAddGroups,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  communities: Community[];
  activeId: string | null;
  chats: Chat[];
  onBack: () => void;
  onSelect: (id: string | null) => void;
  onCreate: (name: string, description: string, photo?: string) => void;
  onOpenGroup: (id: string) => void;
  onRemoveGroup: (communityId: string, groupId: string) => void;
  onAddGroups: (communityId: string, groupIds: string[]) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const community = communities.find((c) => c.id === activeId) ?? null;
  const memberGroups = community ? chats.filter((c) => community.groupIds.includes(c.id) && c.id !== community.announcementId) : [];
  const announcement = community?.announcementId ? chats.find((c) => c.id === community.announcementId) : undefined;
  const addable = chats.filter((c) => c.group && !c.isBroadcast && !c.communityId);

  function submitCreate() {
    if (!name.trim()) return;
    onCreate(name, description, photo || undefined);
    setCreateOpen(false);
    setName("");
    setDescription("");
    setPhoto("");
  }

  function submitAdd() {
    if (!community || picked.length === 0) return;
    onAddGroups(community.id, picked);
    setAddOpen(false);
    setPicked([]);
  }

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={() => (community ? onSelect(null) : onBack())} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{community ? community.name : t("community")}</h1>
        {community && (
          <button className="h-10 shrink-0 rounded-full bg-raised px-4 text-sm font-semibold text-accent" onClick={() => setAddOpen(true)}>
            {t("addGroups")}
          </button>
        )}
      </header>
      {!community && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto pb-2">
            {communities.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t("communityEmpty")}</p>}
            {communities.map((c) => (
              <button key={c.id} className="flex w-full items-center gap-3 px-4 py-3 text-start" onClick={() => onSelect(c.id)}>
                <Avatar initials={c.name.slice(0, 2).toUpperCase()} av="av-4" skin={c.photo || undefined} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  {c.description && <span className="block truncate text-sm text-muted">{c.description}</span>}
                </span>
                <ChevronRight size={16} className="shrink-0 text-faint" />
              </button>
            ))}
          </div>
          <div className="shrink-0 px-4 pt-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
            <button className="h-12 w-full rounded-full bg-accent font-semibold text-ink" onClick={() => setCreateOpen(true)}>
              {t("createCommunity")}
            </button>
          </div>
        </>
      )}
      {community && (
        <div className="min-h-0 flex-1 overflow-y-auto pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
          {community.description && <p className="px-4 pb-2 text-sm text-muted">{community.description}</p>}
          {announcement && (
            <button className="flex w-full items-center gap-3 px-4 py-3 text-start" onClick={() => onOpenGroup(announcement.id)}>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-raised text-accent">
                <Megaphone size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{nameOf(announcement, t)}</span>
                <span className="text-sm text-muted">{t("announcements")}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-faint" />
            </button>
          )}
          <p className="px-4 pt-3 pb-1 text-xs font-medium tracking-wide text-accent">{t("communityGroups")}</p>
          {memberGroups.length === 0 && <p className="px-4 py-4 text-sm text-muted">{t("noResults")}</p>}
          {memberGroups.map((g) => (
            <div key={g.id} className="flex w-full items-center gap-3 px-4 py-3">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-start" onClick={() => onOpenGroup(g.id)}>
                <Avatar initials={g.initials} av={g.av} skin={g.photo ?? undefined} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{nameOf(g, t)}</span>
                  <span className="text-sm text-muted">{t("members", { n: g.members ?? 0 })}</span>
                </span>
              </button>
              <button className="h-9 shrink-0 rounded-full bg-raised px-3 text-sm font-semibold text-danger" onClick={() => onRemoveGroup(community.id, g.id)}>
                {t("groupRemoveMember")}
              </button>
            </div>
          ))}
        </div>
      )}
      {createOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setCreateOpen(false)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("createCommunity")}</p>
            <div className="flex items-center gap-3 pb-3">
              <label className="relative grid h-16 w-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full bg-raised text-accent" aria-label={t("communityPhoto")}>
                {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <ImageIcon size={24} />}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setPhoto(String(reader.result ?? ""));
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              <div className="min-w-0 flex-1">
                <label className="block text-sm text-muted">{t("communityName")}</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("communityNamePh")}
                  className="mt-2 h-12 w-full rounded-2xl bg-surface px-4 text-sm outline-none placeholder:text-faint"
                />
              </div>
            </div>
            <label className="block text-sm text-muted">{t("communityDesc")}</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("communityDescPh")}
              className="mt-2 h-12 w-full rounded-2xl bg-surface px-4 text-sm outline-none placeholder:text-faint"
            />
            <button
              className="mt-4 h-12 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!name.trim()}
              onClick={submitCreate}
            >
              {t("createCommunity")}
            </button>
          </div>
        </div>
      )}
      {addOpen && community && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setAddOpen(false)}>
          <div className="flex max-h-[80%] w-full max-w-[430px] flex-col rounded-t-3xl bg-bg pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center gap-2 px-2 py-2">
              <button className="grid h-11 w-11 place-items-center text-accent" onClick={() => setAddOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
              <h2 className="text-base font-semibold">{t("addGroupsTitle")}</h2>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {addable.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t("noResults")}</p>}
              {addable.map((g) => {
                const on = picked.includes(g.id);
                return (
                  <button
                    key={g.id}
                    className="flex w-full items-center gap-3 px-4 py-3 text-start"
                    onClick={() => setPicked((prev) => (prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]))}
                  >
                    <Avatar initials={g.initials} av={g.av} ring={on} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{nameOf(g, t)}</span>
                      <span className="text-sm text-muted">{t("members", { n: g.members ?? 0 })}</span>
                    </span>
                    <span className={`h-5 w-5 rounded-full border ${on ? "border-accent bg-accent" : "border-line"}`} />
                  </button>
                );
              })}
            </div>
            <div className="shrink-0 px-4 pt-2">
              <button
                className="h-12 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                disabled={picked.length === 0}
                onClick={submitAdd}
              >
                {t("addGroups")}
                {picked.length > 0 ? ` · ${picked.length}` : ""}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Contacts({
  t,
  query,
  setQuery,
  chats,
  onOpen,
  seePresence = true,
  onNewChat,
}: {
  t: (k: CopyKey) => string;
  query: string;
  setQuery: (v: string) => void;
  chats: Chat[];
  onOpen: (id: string) => void;
  seePresence?: boolean;
  onNewChat?: () => void;
}) {
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
        <h1 className="text-xl font-semibold">{t("contactsTitle")}</h1>
        {onNewChat && (
          <button
            className="flex h-11 cursor-pointer items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-ink"
            onClick={onNewChat}
          >
            <Plus size={16} /> {t("realNewChat")}
          </button>
        )}
      </header>
      <div className="px-4 pb-2">
        <label className="flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-muted">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchContacts")}
            className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-faint"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))]">
        {chats.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t("noResults")}</p>}
        {chats.map((c) => (
          <button key={c.id} className="flex w-full items-center gap-3 px-4 py-3 text-start" onClick={() => onOpen(c.id)}>
            <Avatar initials={c.initials} av={c.av} />
            <span>
              <span className="block font-medium">{nameOf(c, t)}</span>
              <span className="text-sm text-muted">
                {c.private ? t("privateChat") : seePresence ? presenceText(visiblePresence(c), t) || c.handle : c.handle}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function WalletScreen({
  t,
  balance,
  flux,
  stables,
  accruedUnits,
  onClaimAccrued,
  fiat,
  cardHistory,
  cardAdded,
  onConvert,
  onSpend,
  onToggleGoogleWallet,
  linkedCard,
  linkedHistory,
  onLinkCard,
  onUnlinkCard,
  onTransferToCard,
  onSend,
  onReceive,
  onShowQr,
  onScanQr,
  onBackup,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  balance: number;
  flux: number;
  stables: { id: CoinId; ticker: string; full: string; amount: number }[];
  accruedUnits: number;
  onClaimAccrued: () => void;
  fiat: { eur: number; usd: number };
  cardHistory: CardHistoryEntry[];
  cardAdded: boolean;
  onConvert: (from: MoneyId, to: MoneyId, amountMinor: number) => void;
  onSpend: (cur: "eur" | "usd", cents: number) => void;
  onToggleGoogleWallet: () => void;
  linkedCard: LinkedCard | null;
  linkedHistory: LinkedHistoryEntry[];
  onLinkCard: () => void;
  onUnlinkCard: () => void;
  onTransferToCard: (cur: "eur" | "usd", cents: number) => void;
  onSend: (pick?: CoinId) => void;
  onReceive: () => void;
  onShowQr: () => void;
  onScanQr: () => void;
  onBackup: () => void;
}) {
  const [stableOpen, setStableOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [convFrom, setConvFrom] = useState<MoneyId>("fulgor");
  const [convTo, setConvTo] = useState<MoneyId>("eur");
  const [convAmount, setConvAmount] = useState("");
  const [spendOpen, setSpendOpen] = useState(false);
  const [spendCur, setSpendCur] = useState<"eur" | "usd">("eur");
  const [spendAmount, setSpendAmount] = useState("");
  const [gwOpen, setGwOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [trCur, setTrCur] = useState<"eur" | "usd">("eur");
  const [trAmount, setTrAmount] = useState("");
  const convMinor =
    convFrom === "eur" || convFrom === "usd" ? Math.round((Number(convAmount.replace(",", ".")) || 0) * 100) : toUnits(convAmount);
  const convOut = convMinor && convFrom !== convTo ? convertAmount(convFrom, convTo, convMinor) : 0;
  const spendCents = Math.round((Number(spendAmount) || 0) * 100);
  const trCents = Math.round((Number(trAmount) || 0) * 100);
  function walletMoneyBalance(id: MoneyId): number {
    if (id === "fulgor") return balance;
    if (id === "fluxus") return flux;
    if (id === "eur") return fiat.eur;
    if (id === "usd") return fiat.usd;
    return stables.find((s) => s.id === id)?.amount ?? 0;
  }
  const usd = fmtUsd(balance, COIN_PRICES.fulgor);
  const stableTotal = stables.reduce((sum, s) => sum + s.amount, 0);
  const stableUsd = fmtUsd(stableTotal, 1);
  const rows = [
    { label: t("assetFulgor"), sub: `${fmtUnits(balance)} FULGOR`, onClick: () => onSend("fulgor") },
    { label: t("assetFluxus"), sub: `${fmtUnits(flux)} FLX`, onClick: () => onSend("fluxus") },
    ...stables.map((s) => ({ label: s.full, sub: `${fmtUnits(s.amount)} ${s.ticker}`, onClick: () => onSend(s.id) })),
  ];
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <h1 className="text-xl font-semibold">{t("walletTitle")}</h1>
      <div className="mt-4 rounded-3xl border border-line bg-surface p-5">
        <p className="text-sm text-muted">{t("availableBalance")}</p>
        <p className="mt-2 text-3xl font-semibold tracking-tight">
          {fmtUnits(balance)} <span className="text-base text-accent">FULGOR</span>
        </p>
        <p className="mt-1 text-sm text-muted">{t("usdApprox", { n: usd })}</p>
        <button className="mt-4 flex w-full items-center justify-between rounded-2xl bg-bg px-3 py-3 text-start" onClick={() => setStableOpen(true)}>
          <span>
            <span className="block text-sm font-medium">{t("assetStable")}</span>
            <span className="text-xs text-muted">{fmtUnits(stableTotal)} USD · {stables.length} stablecoin</span>
          </span>
          <span className="text-sm font-semibold text-accent">${stableUsd}</span>
        </button>
        <p className="mt-3 text-xs leading-relaxed text-faint">{t("fluxusNote")}</p>
      </div>
      <div className="mt-4 rounded-3xl border border-line bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Sprout size={16} className="shrink-0 text-accent" /> {t("fluxusAccrued")}
            </span>
            <span className="mt-1 block text-2xl font-semibold">
              {fmtUnits(accruedUnits)} <span className="text-base text-accent">FLX</span>
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-muted">{t("fluxusAccrualRate")}</span>
          </span>
          <button
            type="button"
            className="h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-ink disabled:opacity-40"
            disabled={Math.floor(accruedUnits / COIN) <= 0}
            onClick={onClaimAccrued}
          >
            {t("fluxusClaim")}
          </button>
        </div>
      </div>
      <div className="mt-4 grid gap-3">
        <button className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-accent text-lg font-semibold text-ink" onClick={() => onSend()}>
          <ArrowUpRight size={22} /> {t("send")}
        </button>
        <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-raised font-semibold" onClick={onReceive}>
          <ArrowDownLeft size={18} /> {t("receive")}
        </button>
        <div className="grid grid-cols-2 gap-3">
          <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-raised px-2 text-sm font-semibold" onClick={onShowQr}>
            <QrCode size={18} /> {t("qrShowTitle")}
          </button>
          <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-raised px-2 text-sm font-semibold" onClick={onScanQr}>
            <ScanLine size={18} /> {t("qrScanTitle")}
          </button>
        </div>
      </div>
      <div className="mt-6 rounded-3xl border border-line bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted">{t("cardTitle")}</h2>
          <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold tracking-widest text-ink">DEMO</span>
        </div>
        <div className="mt-3 rounded-2xl border border-accent/40 bg-[#171204] p-4 text-[#f5d97e]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold tracking-wide">
              <Zap size={18} /> FULGOR
            </span>
            <span className="text-[11px] font-bold tracking-widest">DEMO</span>
          </div>
          <p className="mt-4 font-mono text-lg tracking-widest">4242 •••• •••• 4242</p>
          <div className="mt-3 flex justify-between text-xs">
            <span>
              <span className="block text-[10px] opacity-60">{t("cardHolder")}</span>
              FULGOR DEMO
            </span>
            <span>
              <span className="block text-[10px] opacity-60">{t("cardExpires")}</span>
              12/28
            </span>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <div className="flex-1 rounded-2xl bg-bg px-3 py-2">
            <span className="block text-xs text-muted">EUR</span>
            <span className="font-semibold">{fmtFiat(fiat.eur, "eur")}</span>
          </div>
          <div className="flex-1 rounded-2xl bg-bg px-3 py-2">
            <span className="block text-xs text-muted">USD</span>
            <span className="font-semibold">{fmtFiat(fiat.usd, "usd")}</span>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className="flex h-11 items-center justify-center rounded-full bg-raised font-semibold" onClick={() => setConvertOpen(true)}>
            {t("cardConvert")}
          </button>
          <button type="button" className="flex h-11 items-center justify-center rounded-full bg-raised font-semibold" onClick={() => setSpendOpen(true)}>
            {t("cardSpend")}
          </button>
        </div>
        {cardAdded ? (
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-accent/15 px-3 py-2">
            <span className="flex items-center gap-2 text-sm font-medium text-accent">
              <Check size={16} /> {t("cardAddedWallet")}
            </span>
            <button type="button" className="text-sm font-semibold text-danger" onClick={onToggleGoogleWallet}>
              {t("cardRemoveWallet")}
            </button>
          </div>
        ) : (
          <button type="button" className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-accent font-semibold text-ink" onClick={() => setGwOpen(true)}>
            {t("cardAddWallet")}
          </button>
        )}
        <h3 className="mt-4 mb-2 text-sm font-medium text-muted">{t("cardHistory")}</h3>
        {cardHistory.length === 0 ? (
          <p className="text-sm text-faint">{t("cardHistoryEmpty")}</p>
        ) : (
          <div className="grid gap-1.5">
            {cardHistory.slice(0, 8).map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-2 rounded-xl bg-bg px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {h.kind === "convert" && h.toId !== undefined && h.toAmount !== undefined
                    ? `${moneyLabel(h.fromId, h.fromAmount)} → ${moneyLabel(h.toId, h.toAmount)}`
                    : `${t("cardSpend")} ${h.fromId === "eur" ? fmtFiat(h.fromAmount, "eur") : fmtFiat(h.fromAmount, "usd")}`}
                </span>
                <span className="shrink-0 text-xs text-faint">{new Date(h.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-faint">{t("cardIssuerNote")}</p>
      </div>
      <div className="mt-6 rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-sm font-medium text-muted">{t("linkedTitle")}</h2>
        {linkedCard ? (
          <>
            <div className="mt-3 rounded-2xl bg-bg p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{linkedCard.bank}</span>
                <span className="text-xs font-bold tracking-widest text-accent">VISA · DEMO</span>
              </div>
              <p className="mt-2 font-mono tracking-widest">•••• •••• •••• {linkedCard.last4}</p>
              <p className="mt-1 text-sm text-muted">{linkedCard.holder}</p>
              <p className="mt-2 text-lg font-bold">{fmtFiat(linkedCard.balanceCents, "eur")}</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" className="h-11 rounded-full bg-raised text-sm font-semibold" onClick={() => setTransferOpen(true)}>
                {t("linkedTransfer")}
              </button>
              <button type="button" className="h-11 rounded-full bg-raised text-sm font-semibold text-danger" onClick={onUnlinkCard}>
                {t("linkedRemove")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted">{t("linkedEmpty")}</p>
            <button type="button" className="mt-3 h-11 w-full rounded-full bg-accent font-semibold text-ink" onClick={() => setLinkOpen(true)}>
              {t("linkedAdd")}
            </button>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-raised font-semibold" onClick={() => setTransferOpen(true)}>
              {t("linkedTransfer")}
            </button>
          </>
        )}
        {linkedHistory.length > 0 && (
          <>
            <h3 className="mt-4 mb-2 text-sm font-medium text-muted">{t("linkedHistory")}</h3>
            <div className="grid gap-1.5">
              {linkedHistory.slice(0, 8).map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-2 rounded-xl bg-bg px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {h.kind === "pay" ? `${t("linkedPay")} ${h.label ?? ""}` : t("linkedTopup")} · {h.kind === "pay" ? "−" : "+"}
                    {fmtFiat(h.amountCents, "eur")}
                  </span>
                  <span className="shrink-0 text-xs text-faint">{new Date(h.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <h2 className="mt-6 mb-2 text-sm font-medium text-muted">{t("activity")}</h2>
      {rows.map((row) => (
        <button key={row.label} className="flex w-full items-center justify-between border-b border-line py-3 text-start" onClick={row.onClick}>
          <span>
            <span className="block font-medium">{row.label}</span>
            <span className="text-sm text-muted">{row.sub}</span>
          </span>
          <ChevronRight size={16} className="text-faint" />
        </button>
      ))}
      <button type="button" className="mt-4 flex h-14 w-full items-center justify-between rounded-2xl bg-surface px-4" onClick={onBackup}>
        <span className="flex items-center gap-3">
          <KeyRound size={20} className="shrink-0 text-accent" />
          <span className="text-start">
            <span className="block font-medium">{t("walletBackup")}</span>
            <span className="block text-xs text-muted">{t("walletBackupSub")}</span>
          </span>
        </span>
        <ChevronRight size={16} className="text-faint" />
      </button>
      {stableOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setStableOpen(false)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("assetStable")}</h2>
              <button className="grid h-11 w-11 place-items-center" onClick={() => setStableOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-muted">{t("stableLead")}</p>
            <p className="mt-2 text-2xl font-semibold">${stableUsd}</p>
            <div className="mt-4 grid max-h-[50vh] gap-3 overflow-y-auto">
              {stables.map((coin) => (
                <div key={coin.id} className="flex items-center justify-between rounded-2xl bg-surface px-4 py-3">
                  <span>
                    <span className="block font-semibold">{coin.ticker}</span>
                    <span className="text-sm text-muted">{coin.full} · 1 USD</span>
                  </span>
                  <span className="text-end">
                    <span className="block font-semibold">{fmtUnits(coin.amount)}</span>
                    <span className="text-xs text-accent">${fmtUsd(coin.amount, 1)}</span>
                  </span>
                </div>
              ))}
            </div>
            <button className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink" onClick={onReceive}>
              <ArrowDownLeft size={18} /> {t("receive")}
            </button>
          </div>
        </div>
      )}
      {convertOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setConvertOpen(false)}>
          <div className="max-h-[85vh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("cardConvertTitle")}</h2>
              <button className="grid h-11 w-11 place-items-center" onClick={() => setConvertOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
            </div>
            <label className="mt-3 block text-sm text-muted">{t("cardFrom")}</label>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {MONEY_OPTIONS.map((m) => (
                <button key={m.id} type="button" onClick={() => setConvFrom(m.id)} className={`h-10 rounded-xl text-sm font-semibold ${convFrom === m.id ? "bg-accent text-ink" : "bg-raised"}`}>
                  {m.label}
                </button>
              ))}
            </div>
            <label className="mt-3 block text-sm text-muted">{t("cardTo")}</label>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {MONEY_OPTIONS.map((m) => (
                <button key={m.id} type="button" onClick={() => setConvTo(m.id)} className={`h-10 rounded-xl text-sm font-semibold ${convTo === m.id ? "bg-accent text-ink" : "bg-raised"}`}>
                  {m.label}
                </button>
              ))}
            </div>
            <label className="mt-3 block text-sm text-muted">{t("cardAmount")}</label>
            <input
              value={convAmount}
              onChange={(e) => setConvAmount(sanitizeAmount(e.target.value))}
              placeholder="0,00"
              inputMode="decimal"
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            {convFrom !== convTo && (
              <p className="mt-2 text-sm text-muted">
                {convMinor > 0 && (
                  <>
                    ≈ {moneyLabel(convTo, convOut)}
                    <br />
                  </>
                )}
                <span className="text-xs text-faint">
                  {t("cardRate", { rate: `1 ${MONEY_OPTIONS.find((m) => m.id === convFrom)?.label} = ${moneyLabel(convTo, convertAmount(convFrom, convTo, convFrom === "eur" || convFrom === "usd" ? 100 : COIN))}` })}
                </span>
              </p>
            )}
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!convMinor || convFrom === convTo || convMinor > walletMoneyBalance(convFrom)}
              onClick={() => {
                onConvert(convFrom, convTo, convMinor);
                setConvertOpen(false);
                setConvAmount("");
              }}
            >
              {t("cardConvert")}
            </button>
          </div>
        </div>
      )}
      {spendOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setSpendOpen(false)}>
          <div className="max-h-[85vh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("cardSpendTitle")}</h2>
              <button className="grid h-11 w-11 place-items-center" onClick={() => setSpendOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(["eur", "usd"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSpendCur(c)}
                  className={`h-12 rounded-2xl px-3 text-start ${spendCur === c ? "bg-accent text-ink" : "bg-raised"}`}
                >
                  <span className="block text-sm font-semibold">{c === "eur" ? "EUR" : "USD"}</span>
                  <span className="block text-xs opacity-70">{fmtFiat(fiat[c], c)}</span>
                </button>
              ))}
            </div>
            <label className="mt-3 block text-sm text-muted">{t("cardAmount")}</label>
            <input
              value={spendAmount}
              onChange={(e) => setSpendAmount(e.target.value.replace(/,/g, ".").replace(/[^0-9.]/g, ""))}
              placeholder="0,00"
              inputMode="decimal"
              className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
            />
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={!spendCents || spendCents > fiat[spendCur]}
              onClick={() => {
                onSpend(spendCur, spendCents);
                setSpendOpen(false);
                setSpendAmount("");
              }}
            >
              {t("cardSpend")}
            </button>
          </div>
        </div>
      )}
      {gwOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setGwOpen(false)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-2xl font-bold text-[#1a73e8]">G</span>
              <span>
                <span className="block font-semibold">Google Wallet</span>
                <span className="block text-sm text-muted">{t("cardWalletLead")}</span>
              </span>
            </div>
            <div className="mt-4 rounded-2xl bg-surface p-4 text-sm">
              <p className="font-semibold">FULGOR DEMO</p>
              <p className="font-mono text-muted">4242 •••• •••• 4242</p>
              <p className="text-xs text-faint">
                DEMO · {t("cardExpires")} 12/28
              </p>
            </div>
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink"
              onClick={() => {
                onToggleGoogleWallet();
                setGwOpen(false);
              }}
            >
              {t("cardAddWallet")}
            </button>
            <p className="mt-3 text-center text-xs leading-relaxed text-faint">{t("cardWalletSim")}</p>
          </div>
        </div>
      )}
      {linkOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setLinkOpen(false)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("linkedAddTitle")}</h2>
              <button className="grid h-11 w-11 place-items-center" onClick={() => setLinkOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t("linkedAddLead")}</p>
            <div className="mt-3 rounded-2xl border border-accent/40 bg-[#171204] p-4 text-[#f5d97e]">
              <div className="flex items-center justify-between">
                <span className="font-bold tracking-wide">BANCA DEMO</span>
                <span className="text-[11px] font-bold tracking-widest">VISA · DEMO</span>
              </div>
              <p className="mt-4 font-mono text-lg tracking-widest">4242 •••• •••• 4242</p>
              <div className="mt-3 flex justify-between text-xs">
                <span>
                  <span className="block text-[10px] opacity-60">{t("cardHolder")}</span>
                  FULGOR DEMO
                </span>
                <span>
                  <span className="block text-[10px] opacity-60">{t("cardExpires")}</span>
                  12/28
                </span>
              </div>
            </div>
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink"
              onClick={() => {
                onLinkCard();
                setLinkOpen(false);
              }}
            >
              {t("linkedUseTest")}
            </button>
            <p className="mt-3 text-center text-xs leading-relaxed text-faint">{t("linkedNoReal")}</p>
          </div>
        </div>
      )}
      {transferOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setTransferOpen(false)}>
          <div className="max-h-[85vh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("linkedTransferTitle")}</h2>
              <button className="grid h-11 w-11 place-items-center" onClick={() => setTransferOpen(false)} aria-label={t("voiceClose")}>
                <X />
              </button>
            </div>
            {linkedCard ? (
              <>
                <p className="mt-2 text-sm text-muted">{t("linkedTransferLead", { balance: fmtFiat(linkedCard.balanceCents, "eur") })}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["eur", "usd"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTrCur(c)}
                      className={`h-12 rounded-2xl px-3 text-start ${trCur === c ? "bg-accent text-ink" : "bg-raised"}`}
                    >
                      <span className="block text-sm font-semibold">{c === "eur" ? "EUR" : "USD"}</span>
                      <span className="block text-xs opacity-70">{fmtFiat(fiat[c], c)}</span>
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-sm text-muted">{t("cardAmount")}</label>
                <input
                  value={trAmount}
                  onChange={(e) => setTrAmount(e.target.value.replace(/,/g, ".").replace(/[^0-9.]/g, ""))}
                  placeholder="0,00"
                  inputMode="decimal"
                  className="mt-1 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                />
                <button
                  type="button"
                  className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                  disabled={!trCents || trCents > fiat[trCur]}
                  onClick={() => {
                    onTransferToCard(trCur, trCents);
                    setTransferOpen(false);
                    setTrAmount("");
                  }}
                >
                  {t("linkedTransfer")}
                </button>
              </>
            ) : (
              <>
                <p className="mt-3 text-sm leading-relaxed text-muted">{t("linkedNeedCard")}</p>
                <button
                  type="button"
                  className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink"
                  onClick={() => {
                    setTransferOpen(false);
                    setLinkOpen(true);
                  }}
                >
                  {t("linkedAdd")}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// Backup del portafoglio con frase di recupero (12 parole). La frase è generata
// alla prima apertura e salvata cifrata con la chiave del dispositivo (fc-seed,
// AES-GCM): il ripristino verifica le 12 parole contro quella salvata.
// Frase di recupero: una sola generazione per caricamento della pagina.
// Senza questa cache, il doppio mount degli effetti in dev (StrictMode)
// avviava due generazioni concorrenti: la frase mostrata e quella salvata
// in fc-seed potevano divergere.
let seedPhrasePromise: Promise<string[]> | null = null;
function loadOrCreateSeedPhrase(address: string): Promise<string[]> {
  if (!seedPhrasePromise) {
    seedPhrasePromise = (async () => {
      try {
        const raw = localStorage.getItem("fc-seed");
        if (raw) {
          const data = JSON.parse(await openText(raw)) as { address: string; words: string[] };
          if (data && data.address === address && Array.isArray(data.words) && data.words.length === 12) return data.words;
        }
      } catch {
        /* frase assente o illeggibile: se ne genera una nuova */
      }
      const words = generateSeedPhrase();
      try {
        localStorage.setItem("fc-seed", await sealText(JSON.stringify({ address, words })));
      } catch {
        /* la frase resta in memoria per la sessione */
      }
      return words;
    })();
  }
  return seedPhrasePromise;
}

function WalletBackupSheet({
  t,
  address,
  onClose,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  address: string;
  onClose: () => void;
}) {
  const [phrase, setPhrase] = useState<string[] | null>(null);
  const [step, setStep] = useState<"show" | "verify" | "verified" | "restore">("show");
  const [copied, setCopied] = useState(false);
  const [positions, setPositions] = useState<number[]>([]);
  const [answers, setAnswers] = useState<string[]>(["", "", ""]);
  const [verifyError, setVerifyError] = useState(false);
  const [restoreInput, setRestoreInput] = useState("");
  const [restoreState, setRestoreState] = useState<"idle" | "ok" | "fail">("idle");

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    void loadOrCreateSeedPhrase(address).then((words) => {
      if (!cancelled) setPhrase(words);
    });
    return () => {
      cancelled = true;
    };
  }, [address]);

  function startVerify() {
    setPositions(pickVerifyPositions());
    setAnswers(["", "", ""]);
    setVerifyError(false);
    setStep("verify");
  }

  function checkVerify() {
    if (!phrase) return;
    const ok = positions.every((pos, i) => (answers[i] ?? "").trim().toLowerCase() === phrase[pos]);
    if (ok) setStep("verified");
    else setVerifyError(true);
  }

  function checkRestore() {
    if (!phrase) return;
    if (!isValidSeedPhrase(restoreInput)) {
      setRestoreState("fail");
      return;
    }
    setRestoreState(seedPhraseMatches(restoreInput, phrase) ? "ok" : "fail");
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <KeyRound size={20} className="text-accent" /> {t("walletBackup")}
          </h2>
          <button className="grid h-11 w-11 place-items-center" onClick={onClose} aria-label={t("voiceClose")}>
            <X />
          </button>
        </div>
        {!phrase ? (
          <p className="mt-4 text-sm text-muted">{t("seedLoading")}</p>
        ) : step === "verified" ? (
          <div className="mt-4 flex flex-col items-center gap-3 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-accent text-ink">
              <Check size={26} />
            </span>
            <p className="font-semibold">{t("seedVerified")}</p>
            <p className="text-sm text-muted">{t("seedVerifiedLead")}</p>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-accent font-semibold text-ink" onClick={onClose}>
              {t("voiceClose")}
            </button>
          </div>
        ) : step === "restore" ? (
          <div className="mt-4">
            <p className="text-sm leading-relaxed text-muted">{t("seedRestoreLead")}</p>
            <textarea
              value={restoreInput}
              onChange={(e) => {
                setRestoreInput(e.target.value);
                setRestoreState("idle");
              }}
              rows={3}
              placeholder={t("seedRestorePh")}
              className="mt-3 w-full rounded-2xl bg-raised px-3 py-2 text-sm outline-none placeholder:text-faint"
            />
            {restoreState === "ok" && (
              <p className="mt-2 rounded-2xl bg-accent/15 px-3 py-2 text-sm text-accent">{t("seedRestoreOk")}</p>
            )}
            {restoreState === "ok" && <p className="mt-2 break-all text-center text-xs text-muted">{address}</p>}
            {restoreState === "fail" && <p className="mt-2 text-sm text-danger">{t("seedRestoreFail")}</p>}
            <button
              type="button"
              className="mt-3 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={normalizeSeedPhrase(restoreInput).length !== 12}
              onClick={checkRestore}
            >
              {t("seedRestore")}
            </button>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-raised font-medium" onClick={() => setStep("show")}>
              {t("back")}
            </button>
          </div>
        ) : step === "verify" ? (
          <div className="mt-4">
            <p className="text-sm leading-relaxed text-muted">{t("seedVerifyLead")}</p>
            <div className="mt-3 grid gap-2">
              {positions.map((pos, i) => (
                <label key={pos} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 text-sm text-muted">
                    {t("seedWord", { n: pos + 1 })}
                  </span>
                  <input
                    value={answers[i] ?? ""}
                    onChange={(e) => {
                      const next = [...answers];
                      next[i] = e.target.value;
                      setAnswers(next);
                      setVerifyError(false);
                    }}
                    placeholder={t("seedWordPh")}
                    className="h-11 min-w-0 flex-1 rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                  />
                </label>
              ))}
            </div>
            {verifyError && <p className="mt-2 text-sm text-danger">{t("seedWrong")}</p>}
            <button
              type="button"
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
              disabled={answers.some((a) => !a.trim())}
              onClick={checkVerify}
            >
              {t("seedCheck")}
            </button>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-raised font-medium" onClick={() => setStep("show")}>
              {t("back")}
            </button>
          </div>
        ) : (
          <div className="mt-4">
            <p className="rounded-2xl bg-accent/15 px-3 py-2 text-sm leading-relaxed text-accent">{t("seedWarning")}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {phrase.map((word, i) => (
                <span key={i} className="rounded-xl bg-raised px-2 py-2 text-center text-sm">
                  <span className="text-xs text-faint">{i + 1}. </span>
                  {word}
                </span>
              ))}
            </div>
            <button
              type="button"
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-raised font-medium"
              onClick={() => {
                void navigator.clipboard?.writeText(seedPhraseToString(phrase)).catch(() => undefined);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              }}
            >
              <Copy size={16} /> {copied ? t("seedCopied") : t("seedCopy")}
            </button>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-accent font-semibold text-ink" onClick={startVerify}>
              {t("seedSaved")}
            </button>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-raised font-medium" onClick={() => setStep("restore")}>
              {t("seedRestore")}
            </button>
            <p className="mt-3 text-center text-xs leading-relaxed text-faint">{t("seedDemoNote")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function SendScreen({
  t,
  coins,
  coin,
  onCoin,
  amount,
  note,
  setNote,
  recipient,
  handle,
  initials,
  av,
  canPickRecipient,
  onPickRecipient,
  pickList,
  linkedCard,
  paySource,
  onPaySource,
  onBack,
  onKey,
  onMax,
  onSubmit,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  coins: { id: CoinId; name: string; ticker: string; balance: number; usd: number }[];
  coin: CoinId;
  onCoin: (id: CoinId) => void;
  amount: string;
  note: string;
  setNote: (v: string) => void;
  recipient: string;
  handle: string;
  initials: string;
  av: string;
  canPickRecipient: boolean;
  onPickRecipient: (id: string) => void;
  pickList: { id: string; name: string; handle: string; initials: string; av: string }[];
  linkedCard: LinkedCard | null;
  paySource: "wallet" | "card";
  onPaySource: (s: "wallet" | "card") => void;
  onBack: () => void;
  onKey: (k: string) => void;
  onMax: () => void;
  onSubmit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const current = coins.find((item) => item.id === coin) ?? coins[0]!;
  const shown = amount || "0";
  const usd = ((Number(amount) || 0) * current.usd).toFixed(2);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];
  // Con la carta collegata il massimo pagabile è il controvalore del conto in euro.
  const cardBalanceFor = (id: CoinId) => (linkedCard ? convertAmount("eur", id, linkedCard.balanceCents) : 0);
  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <header className="flex shrink-0 items-center gap-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold">{t("send")}</h1>
        <span className="w-11" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mt-3">
          <button className="flex w-full items-center justify-between rounded-2xl bg-surface px-4 py-3 text-start" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
            <span>
              <span className="block font-semibold">{current.name}</span>
              <span className="text-sm text-muted">
                {paySource === "card" && linkedCard
                  ? `${fmtUnits(cardBalanceFor(coin))} ${current.ticker}`
                  : `${fmtUnits(current.balance)} ${current.ticker}`}
              </span>
            </span>
            <ChevronDown size={18} className={`text-accent ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-surface">
              {coins.map((item) => (
                <button
                  key={item.id}
                  className={`flex w-full items-center justify-between px-4 py-3 text-start ${item.id === coin ? "bg-raised" : ""}`}
                  onClick={() => {
                    onCoin(item.id);
                    setOpen(false);
                  }}
                >
                  <span className="font-medium">{item.name}</span>
                  <span className="text-sm text-muted">
                    {paySource === "card" && linkedCard ? `${fmtUnits(cardBalanceFor(item.id))} ${item.ticker}` : `${fmtUnits(item.balance)} ${item.ticker}`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="mt-4 text-xs text-muted">{t("paySource")}</p>
        <div className="mt-1 grid gap-2">
          <button
            type="button"
            onClick={() => onPaySource("wallet")}
            className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-start ${paySource === "wallet" ? "bg-accent text-ink" : "bg-surface"}`}
          >
            <span className="font-medium">{t("paySourceWallet")}</span>
            <span className="text-sm opacity-70">
              {fmtUnits(current.balance)} {current.ticker}
            </span>
          </button>
          {linkedCard ? (
            <button
              type="button"
              onClick={() => onPaySource("card")}
              className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-start ${paySource === "card" ? "bg-accent text-ink" : "bg-surface"}`}
            >
              <span className="font-medium">{t("paySourceCard", { last4: linkedCard.last4 })}</span>
              <span className="text-sm opacity-70">{fmtFiat(linkedCard.balanceCents, "eur")}</span>
            </button>
          ) : (
            <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-muted">{t("linkedNeedCardSend")}</p>
          )}
        </div>
        <p className="mt-4 text-xs text-muted">{t("recipient")}</p>
        {canPickRecipient ? (
          <button className="mt-1 flex w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2 text-start" onClick={() => setPickOpen(true)}>
            <Avatar initials={initials} av={av} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{recipient}</span>
              <span className="block truncate text-sm text-muted">{handle}</span>
            </span>
            <ChevronDown size={18} className="shrink-0 text-accent" />
          </button>
        ) : (
          <div className="mt-1 flex items-center gap-3 rounded-2xl bg-surface px-3 py-2">
            <Avatar initials={initials} av={av} />
            <span>
              <span className="block font-medium">{recipient}</span>
              <span className="text-sm text-muted">{handle}</span>
            </span>
          </div>
        )}
        {pickOpen && (
          <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setPickOpen(false)}>
            <div className="flex max-h-[70%] w-full max-w-[430px] flex-col rounded-t-3xl bg-bg pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
              <header className="flex items-center gap-2 px-2 py-2">
                <button className="grid h-11 w-11 place-items-center" onClick={() => setPickOpen(false)} aria-label={t("back")}>
                  <X />
                </button>
                <h2 className="text-base font-semibold">{t("pickRecipient")}</h2>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {pickList.map((c) => (
                  <button
                    key={c.id}
                    className="flex w-full items-center gap-3 px-4 py-3 text-start"
                    onClick={() => {
                      onPickRecipient(c.id);
                      setPickOpen(false);
                    }}
                  >
                    <Avatar initials={c.initials} av={c.av} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="block truncate text-sm text-muted">{c.handle}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="text-xs text-muted">{t("amount")}</p>
            <p className="text-3xl font-semibold break-all">
              <Zap className="me-1 inline text-accent" size={22} />
              {shown} <span className="text-base text-accent">{current.ticker}</span>
            </p>
            <p className="text-xs text-faint">{t("usdApprox", { n: usd })}</p>
          </div>
          <button className="text-sm font-semibold text-accent" onClick={onMax}>
            {t("max")}
          </button>
        </div>
        <label className="mt-3 block text-xs text-muted">
          {t("noteOptional")}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("addNote")}
            className="mt-1 h-11 w-full rounded-2xl bg-surface px-3 text-sm text-fg outline-none placeholder:text-faint"
          />
        </label>
      </div>
      <div className="mt-2 grid shrink-0 grid-cols-3 gap-2">
        {keys.map((k) => (
          <button key={k} className="h-11 rounded-2xl bg-raised text-lg font-medium" onClick={() => onKey(k)}>
            {k === "⌫" ? <Delete className="mx-auto" size={18} /> : k}
          </button>
        ))}
      </div>
      <button className="mt-3 flex h-16 shrink-0 items-center justify-center gap-2 rounded-2xl bg-accent text-lg font-semibold text-ink" onClick={onSubmit}>
        <Zap size={20} /> {t("send")}
      </button>
      <p className="mt-1.5 shrink-0 text-center text-xs text-faint">{t("fastSecure")}</p>
    </section>
  );
}

function AgentScreen({
  t,
  onBack,
  onPreview,
}: {
  t: (k: CopyKey) => string;
  onBack: () => void;
  onPreview: () => void;
}) {
  // Una sola voce: Gemini "Sulafat" (maschile, calda), gratis. La scelta tra
  // voci e la clonazione (ex xAI) sono state rimosse: non sono gratis.
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-8">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("agentVoiceTitle")}</h1>
      </header>
      <p className="px-4 pb-3 text-sm text-muted">{t("agentVoiceHint")}</p>
      <h2 className="px-4 pt-2 pb-1 text-xs font-medium tracking-wide text-accent">{t("voicePreview")}</h2>
      <button className="flex h-14 w-full items-center justify-between px-4 text-start" onClick={() => onPreview()}>
        <span>
          <span className="block text-base">{t("agentName")}</span>
          <span className="block text-sm text-muted">Gemini · Sulafat</span>
        </span>
        <span className="h-2.5 w-2.5 rounded-full bg-accent" />
      </button>
    </section>
  );
}


function StoreScreen({
  t,
  skinId,
  owned,
  balance,
  onBack,
  onEquip,
  onBuy,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  skinId: string;
  owned: string[];
  balance: number;
  onBack: () => void;
  onEquip: (id: string) => void;
  onBuy: (id: string) => void;
}) {
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-8">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("storeTitle")}</h1>
      </header>
      <p className="px-4 pb-1 text-sm text-muted">{t("storeHint")}</p>
      <p className="px-4 pb-3 text-sm text-accent">{fmtUnits(balance)} FULGOR</p>
      <div className="grid gap-4 px-4">
        {SKINS.map((skin) => {
          const mine = skin.price === 0 || owned.includes(skin.id);
          const on = skinId === skin.id;
          return (
            <article key={skin.id} className="overflow-hidden rounded-3xl bg-surface">
              <video src={skin.clip} poster={skin.src} autoPlay muted loop playsInline className="aspect-square w-full object-cover" />
              <div className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t(skin.name)}</p>
                  <p className="text-sm text-muted">{skin.price === 0 ? t("skinFree") : t("skinPrice", { n: skin.price })}</p>
                </div>
                <button
                  className="h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-ink disabled:opacity-70"
                  disabled={on}
                  onClick={() => (mine ? onEquip(skin.id) : onBuy(skin.id))}
                >
                  {on ? t("skinUsing") : mine ? t("skinUse") : t("skinBuy")}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function QrBox({ text }: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let dead = false;
    setOk(true);
    void import("qrcode")
      .then((mod) => {
        if (dead || !ref.current) return;
        return mod.default.toCanvas(ref.current, text, {
          margin: 1,
          width: 232,
          errorCorrectionLevel: "M",
          color: { dark: "#1a1408", light: "#ffffff" },
        });
      })
      .catch(() => {
        if (!dead) setOk(false);
      });
    return () => {
      dead = true;
    };
  }, [text]);
  if (!ok) return null;
  return <canvas ref={ref} className="rounded-2xl bg-white p-2" />;
}

// ---------------------------------------------------------------------------
// Paga di persona con QR.
//
// Formato del QR Fulgor (stesso per il QR mostrato in "Mostra QR per ricevere"
// e per quello letto in "Inquadra per pagare"):
//   fulgor://pay?addr=<indirizzo tful1>&amount=<decimale>&coin=<FULGOR|FLX|USDT|USDC|USDS|USDE|DAI|RLUSD|PYUSD>
// L'importo è in unità intere della moneta (es. 10 = 10 FULGOR); coin è
// predefinita FULGOR. Un QR che contiene il solo indirizzo testnet
// ("tful1...") è valido: l'importo lo sceglie chi paga nel foglio di conferma.
// ---------------------------------------------------------------------------
const QR_TICKER_TO_COIN: Record<string, CoinId> = {
  FULGOR: "fulgor",
  FLX: "fluxus",
  USDT: "usdt",
  USDC: "usdc",
  USDS: "usds",
  USDE: "usde",
  DAI: "dai",
  RLUSD: "rlusd",
  PYUSD: "pyusd",
};
const QR_DEMO_PAYLOAD =
  "fulgor://pay?addr=tful1deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdead&amount=10&coin=FULGOR";

function parseFulgorQr(raw: string): { addr: string; coin: CoinId; units: number | null } | null {
  const s = raw.trim();
  if (/^tful1[0-9a-f]{44}$/.test(s)) return { addr: s, coin: "fulgor", units: null };
  try {
    const u = new URL(s);
    if (u.protocol !== "fulgor:" || u.hostname !== "pay") return null;
    const addr = u.searchParams.get("addr") ?? "";
    if (!/^tful1[0-9a-f]{44}$/.test(addr)) return null;
    const coin = QR_TICKER_TO_COIN[(u.searchParams.get("coin") ?? "FULGOR").toUpperCase()];
    if (!coin) return null;
    const amountRaw = u.searchParams.get("amount");
    if (amountRaw === null) return { addr, coin, units: null };
    const units = toUnits(amountRaw);
    if (!units) return null;
    return { addr, coin, units };
  } catch {
    return null;
  }
}

function buildFulgorQr(addr: string, amount: string): string {
  const units = toUnits(amount);
  if (!addr || !units) return addr;
  return `fulgor://pay?addr=${addr}&amount=${fromUnits(units)}&coin=FULGOR`;
}

function QrShowSheet({
  t,
  address,
  onClose,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  address: string;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-[430px] rounded-t-3xl bg-surface p-5 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
        <h2 className="text-lg font-semibold">{t("qrShowTitle")}</h2>
        <div className="mt-4 flex flex-col items-center gap-3">
          <QrBox text={buildFulgorQr(address, amount)} />
          <p className="break-all text-center font-medium">{address}</p>
          <p className="text-center text-sm leading-relaxed text-muted">{t("qrShowHint")}</p>
        </div>
        <label className="mt-4 block text-sm font-medium text-muted" htmlFor="qr-show-amount">
          {t("qrAmountOptional")} · FULGOR
        </label>
        <input
          id="qr-show-amount"
          className="mt-1 h-12 w-full rounded-2xl bg-raised px-3 text-base outline-none"
          inputMode="decimal"
          placeholder={t("qrAmountPh")}
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(",", "."))}
        />
        <button className="mt-4 h-12 w-full rounded-2xl bg-accent font-semibold text-ink" onClick={onClose}>
          {t("back")}
        </button>
      </div>
    </div>
  );
}

function QrScanScreen({
  t,
  onClose,
  onScanned,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  onClose: () => void;
  onScanned: (parsed: { addr: string; coin: CoinId; units: number | null }) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cameraError, setCameraError] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [paste, setPaste] = useState("");
  const doneRef = useRef(false);
  // onScanned è una arrow inline del padre: tenerla in un ref evita di
  // riavviare la fotocamera a ogni render del padre.
  const onScannedRef = useRef(onScanned);
  onScannedRef.current = onScanned;

  // Scansione reale: getUserMedia + jsQR sui frame del video. In headless (o
  // senza fotocamera) getUserMedia fallisce: resta il percorso demo e
  // l'incolla-codice, e la riga in UI lo dice onestamente.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let dead = false;
    let jsqrMod: typeof import("jsqr").default | null = null;
    void import("jsqr").then((mod) => {
      if (!dead) jsqrMod = mod.default;
    });
    const tick = () => {
      if (dead || doneRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && jsqrMod) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w > 0 && h > 0) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const found = jsqrMod(ctx.getImageData(0, 0, w, h).data, w, h);
            if (found) {
              const parsed = parseFulgorQr(found.data);
              if (parsed) {
                doneRef.current = true;
                onScannedRef.current(parsed);
                return;
              }
              setInvalid(true);
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(true);
      return () => {
        dead = true;
      };
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        if (dead) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          void videoRef.current.play().catch(() => {});
        }
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {
        if (!dead) setCameraError(true);
      });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const checkPaste = () => {
    const parsed = parseFulgorQr(paste);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    onScanned(parsed);
  };
  const simulate = () => {
    const parsed = parseFulgorQr(QR_DEMO_PAYLOAD);
    if (parsed) onScanned(parsed);
  };
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg">
      <header className="flex items-center gap-2 px-2 pt-2 pb-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onClose} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <p className="font-semibold">{t("qrScanTitle")}</p>
      </header>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-8">
        <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-black">
          <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
          <canvas ref={canvasRef} className="hidden" />
          <div className="pointer-events-none absolute inset-6 rounded-3xl border-2 border-accent/80" />
          <p className="absolute inset-x-0 bottom-3 text-center text-sm font-medium text-white">
            {cameraError ? t("qrScanNoCamera") : t("qrScanning")}
          </p>
        </div>
        <p className="text-sm leading-relaxed text-muted">{t("qrScanHint")}</p>
        <p className="text-sm leading-relaxed text-muted">{t("qrScanDemoNote")}</p>
        {invalid && <p className="text-sm font-medium text-red-400">{t("qrInvalid")}</p>}
        <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink" onClick={simulate}>
          <ScanLine size={18} /> {t("qrScanSimulate")}
        </button>
        <div>
          <label className="block text-sm font-medium text-muted" htmlFor="qr-paste">
            {t("qrScanPaste")}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="qr-paste"
              className="h-12 min-w-0 flex-1 rounded-2xl bg-raised px-3 text-sm outline-none"
              placeholder="fulgor://pay?addr=tful1…"
              value={paste}
              onChange={(e) => {
                setPaste(e.target.value);
                setInvalid(false);
              }}
            />
            <button className="h-12 shrink-0 rounded-2xl bg-raised px-4 text-sm font-semibold" onClick={checkPaste}>
              {t("qrScanCheck")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function QrConfirmSheet({
  t,
  pay,
  available,
  spendMax,
  onClose,
  onConfirm,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  pay: { addr: string; coin: CoinId; units: number | null };
  available: number;
  spendMax: number;
  onClose: () => void;
  onConfirm: (units: number) => void;
}) {
  // Se il QR non ha importo, chi paga lo sceglie qui.
  const [amount, setAmount] = useState(pay.units !== null ? String(fromUnits(pay.units)) : "");
  const units = pay.units ?? toUnits(amount);
  const overBalance = units > 0 && units > available;
  const overLimit = pay.coin === "fulgor" && units > spendMax * COIN;
  const canPay = units > 0 && !overBalance && !overLimit;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-[430px] rounded-t-3xl bg-surface p-5 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
        <h2 className="text-lg font-semibold">{t("qrConfirmTitle")}</h2>
        <div className="mt-4 flex flex-col gap-3">
          <div>
            <p className="text-sm text-muted">{t("qrPayTo")}</p>
            <p className="break-all font-medium">{pay.addr}</p>
          </div>
          {pay.units !== null ? (
            <p className="text-2xl font-semibold">
              {fmtUnits(pay.units)} <span className="text-base text-accent">{TICKERS[pay.coin]}</span>
            </p>
          ) : (
            <div>
              <label className="block text-sm font-medium text-muted" htmlFor="qr-confirm-amount">
                {t("qrAmountOptional")} · {TICKERS[pay.coin]}
              </label>
              <input
                id="qr-confirm-amount"
                className="mt-1 h-12 w-full rounded-2xl bg-raised px-3 text-base outline-none"
                inputMode="decimal"
                placeholder={t("qrAmountPh")}
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(",", "."))}
              />
            </div>
          )}
          {overBalance && <p className="text-sm font-medium text-red-400">{t("insufficient")}</p>}
          {overLimit && <p className="text-sm font-medium text-red-400">{t("prefLimit", { n: spendMax })}</p>}
        </div>
        <button
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink disabled:opacity-40"
          disabled={!canPay}
          onClick={() => onConfirm(units)}
        >
          {t("qrConfirmPay")}
        </button>
        <button className="mt-3 h-11 w-full text-sm text-muted" onClick={onClose}>
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}

function InfoScreen({
  t,
  chat,
  onBack,
  onCall,
  onVideo,
  onMessage,
  onWall,
  wall,
  disappearing,
  onDisappearing,
  muted,
  mutedUntil,
  onSetMute,
  isBlocked,
  onToggleBlock,
  isChatLocked,
  onToggleChatLock,
  mediaCount,
  starredCount,
  onStarred,
  onExport,
  allContacts,
  isAdmin,
  onDescription,
  onPhoto,
  onSendMode,
  onAddMembers,
  onRemoveMember,
  onToggleAdmin,
}: {
  t: (k: CopyKey, vars?: Record<string, string | number>) => string;
  chat: Chat;
  onBack: () => void;
  onCall: () => void;
  onVideo: () => void;
  onMessage: () => void;
  onWall: (value: string) => void;
  wall: string;
  disappearing: number;
  onDisappearing: (seconds: number) => void;
  muted: boolean;
  mutedUntil?: number | null;
  onSetMute: (duration: MuteDuration | null) => void;
  isBlocked: boolean;
  onToggleBlock: () => void;
  isChatLocked: boolean;
  onToggleChatLock: () => void;
  mediaCount: number;
  starredCount: number;
  onStarred: () => void;
  onExport: () => void;
  allContacts: Chat[];
  isAdmin: boolean;
  onDescription: (text: string) => void;
  onPhoto: (dataUrl: string) => void;
  onSendMode: (mode: "all" | "admins") => void;
  onAddMembers: (ids: string[]) => void;
  onRemoveMember: (id: string) => void;
  onToggleAdmin: (id: string, makeAdmin: boolean) => void;
}) {
  const shown = visiblePresence(chat);
  const [descText, setDescText] = useState(chat.description ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const [addPicked, setAddPicked] = useState<string[]>([]);
  const [linkCopied, setLinkCopied] = useState(false);
  const [muteSheetOpen, setMuteSheetOpen] = useState(false);
  // Etichetta della durata attiva: null (per sempre) o assente (vecchio booleano) = "Sempre".
  const muteLabel = !muted
    ? null
    : mutedUntil === null || mutedUntil === undefined
      ? t("muteForever")
      : mutedUntil - Date.now() <= 8 * 3600 * 1000 + 60000
        ? t("mute8h")
        : t("muteWeek");
  const memberIds = chat.memberIds ?? [];
  const inviteLink = `${APP_URL}/?join=${chat.id}`;
  const status = chat.agent
    ? t("agentStatus")
    : chat.group
      ? t("members", { n: chat.members ?? 0 })
      : presenceText(shown, t) || t("seenRecent");
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-24">
      <header className="flex items-center gap-2 px-2 pt-2 pb-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <p className="font-semibold">{chat.group ? t("groupInfo") : t("contactInfo")}</p>
      </header>
      <div className="flex flex-col items-center px-4 pt-2">
        {chat.group && isAdmin ? (
          <label className="relative cursor-pointer" aria-label={t("groupPhoto")}>
            <Avatar initials={chat.initials} av={chat.av} skin={chat.photo} />
            <span className="absolute end-0 bottom-0 grid h-6 w-6 place-items-center rounded-full bg-accent text-ink">
              <Pencil size={12} />
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => onPhoto(String(reader.result ?? ""));
                reader.readAsDataURL(file);
              }}
            />
          </label>
        ) : (
          <Avatar initials={chat.initials} av={chat.av} skin={chat.photo} />
        )}
        <p className="mt-2 text-lg font-semibold">{nameOf(chat, t)}</p>
        <p className="text-sm text-muted">{status}</p>
        {chat.handle && <p className="text-sm text-muted">{chat.handle}</p>}
        {chat.group && isAdmin && <p className="mt-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-ink">{t("groupYouAdmin")}</p>}
      </div>
      {!chat.channel && (
        <div className="mt-4 grid grid-cols-4 gap-2 px-4">
          {[
            { icon: <MessageCircle size={20} />, label: t("infoMessage"), fn: onMessage },
            { icon: <Phone size={20} />, label: t("infoCall"), fn: onCall },
            { icon: <Video size={20} />, label: t("infoVideo"), fn: onVideo },
            { icon: <Search size={20} />, label: t("infoSearch"), fn: onMessage },
          ].map((action) => (
            <button key={action.label} type="button" className="flex flex-col items-center gap-1 rounded-2xl bg-surface py-3 text-accent" onClick={action.fn}>
              {action.icon}
              <span className="text-xs text-fg">{action.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-4 px-4">
        <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("infoAbout")}</h2>
        <div className="rounded-2xl bg-surface p-4 text-sm">
          {chat.group ? (
            <>
              <p className="text-muted">{t("infoDescription")}</p>
              {isAdmin ? (
                <>
                  <textarea
                    value={descText}
                    onChange={(e) => setDescText(e.target.value)}
                    placeholder={t("groupDescPh")}
                    rows={2}
                    className="mt-1 w-full rounded-xl bg-raised px-3 py-2 text-sm outline-none placeholder:text-faint"
                  />
                  <button
                    type="button"
                    className="mt-2 h-9 rounded-full bg-accent px-4 text-sm font-semibold text-ink disabled:opacity-40"
                    disabled={descText.trim() === (chat.description ?? "")}
                    onClick={() => onDescription(descText)}
                  >
                    {t("save")}
                  </button>
                </>
              ) : (
                <p className="mt-1">{chat.description || "—"}</p>
              )}
              <p className="mt-4 text-muted">{t("groupInvite")}</p>
              <span className="mt-1 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-accent">{inviteLink}</span>
                <button
                  type="button"
                  className="shrink-0 rounded-full bg-raised px-3 py-1.5 text-xs font-semibold"
                  onClick={() => {
                    const write = navigator.clipboard?.writeText(inviteLink);
                    void Promise.resolve(write)
                      .catch(() => undefined)
                      .finally(() => {
                        setLinkCopied(true);
                        window.setTimeout(() => setLinkCopied(false), 2000);
                      });
                  }}
                >
                  {linkCopied ? t("groupLinkCopied") : t("groupCopyLink")}
                </button>
              </span>
            </>
          ) : (
            <>
              <p className="text-muted">{t("infoPhone")}</p>
              <p className="mt-1">{chat.handle || "—"}</p>
              <p className="mt-3 text-muted">{t("infoAbout")}</p>
              <p className="mt-1">{status || "—"}</p>
            </>
          )}
        </div>
      </div>
      {chat.group && (
        <div className="mt-4 px-4">
          <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("infoMembers")}</h2>
          <div className="rounded-2xl bg-surface p-2">
            <p className="px-2 py-1 text-sm text-muted">{t("members", { n: chat.members ?? 0 })}</p>
            {memberIds.map((id) => {
              const member = allContacts.find((c) => c.id === id);
              if (!member) return null;
              const memberIsAdmin = (chat.admins ?? []).includes(id);
              return (
                <div key={id} className="flex items-center gap-3 px-2 py-2">
                  <Avatar initials={member.initials} av={member.av} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{nameOf(member, t)}</span>
                    {memberIsAdmin && <span className="text-xs text-accent">{t("groupAdmins")}</span>}
                  </span>
                  {isAdmin && (
                    <span className="flex shrink-0 items-center gap-2 text-xs">
                      <button type="button" className="font-semibold text-accent" onClick={() => onToggleAdmin(id, !memberIsAdmin)}>
                        {memberIsAdmin ? t("groupRemoveAdmin") : t("groupMakeAdmin")}
                      </button>
                      <button type="button" className="font-semibold text-danger" onClick={() => onRemoveMember(id)}>
                        {t("groupRemoveMember")}
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
            {isAdmin && (
              <button type="button" className="mt-1 flex w-full items-center gap-2 rounded-xl bg-raised px-3 py-2.5 text-sm font-medium text-accent" onClick={() => { setAddPicked([]); setAddOpen(true); }}>
                <UserPlus size={16} /> {t("groupAddMembers")}
              </button>
            )}
          </div>
          {addOpen && isAdmin && (
            <div className="mt-2 rounded-2xl bg-surface p-3">
              {allContacts
                .filter((c) => !memberIds.includes(c.id))
                .map((c) => {
                  const on = addPicked.includes(c.id);
                  return (
                    <button key={c.id} type="button" className="flex w-full items-center gap-3 px-2 py-2 text-start" onClick={() => setAddPicked((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))}>
                      <Avatar initials={c.initials} av={c.av} ring={on} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{nameOf(c, t)}</span>
                      <span className={`h-5 w-5 rounded-full border ${on ? "border-accent bg-accent" : "border-line"}`} />
                    </button>
                  );
                })}
              <span className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="h-10 flex-1 rounded-full bg-accent text-sm font-semibold text-ink disabled:opacity-40"
                  disabled={addPicked.length === 0}
                  onClick={() => {
                    onAddMembers(addPicked);
                    setAddPicked([]);
                    setAddOpen(false);
                  }}
                >
                  {t("groupAddMembers")}
                </button>
                <button type="button" className="h-10 rounded-full bg-raised px-4 text-sm" onClick={() => setAddOpen(false)}>
                  {t("cancel")}
                </button>
              </span>
            </div>
          )}
        </div>
      )}
      {chat.group && isAdmin && (
        <div className="mt-4 px-4">
          <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("groupWhoCanWrite")}</h2>
          <div className="flex gap-2 rounded-2xl bg-surface p-3">
            {(["all", "admins"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`flex-1 rounded-full px-3 py-2 text-sm ${(chat.sendMode ?? "all") === mode ? "bg-accent font-semibold text-ink" : "bg-raised text-fg"}`}
                onClick={() => onSendMode(mode)}
              >
                {mode === "all" ? t("groupSendAll") : t("groupSendAdmins")}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 px-4">
        <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("disappearing")}</h2>
        <div className="flex flex-wrap gap-2 rounded-2xl bg-surface p-3">
          {DISAPPEAR_OPTIONS.map((seconds) => {
            const label = seconds === 0 ? t("disappearingOff") : disappearLabel(seconds, t);
            const active = disappearing === seconds;
            return (
              <button
                key={seconds}
                type="button"
                className={`rounded-full px-3 py-1.5 text-sm ${active ? "bg-accent font-semibold text-ink" : "bg-raised text-fg"}`}
                onClick={() => onDisappearing(seconds)}
              >
                {label}
              </button>
            );
          })}
        </div>
        {disappearing ? <p className="mt-2 text-xs leading-relaxed text-muted">{t("disappearingOn", { time: disappearLabel(disappearing, t) })}</p> : null}
      </div>
      <div className="mt-4 px-4">
        <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("infoMedia")}</h2>
        <button type="button" className="flex w-full items-center justify-between rounded-2xl bg-surface p-4 text-sm" onClick={onMessage}>
          <span>{t("infoMedia")}</span>
          <span className="text-muted">{mediaCount}</span>
        </button>
        <button type="button" className="mt-2 flex w-full items-center justify-between rounded-2xl bg-surface p-4 text-sm" onClick={onStarred}>
          <span>{t("infoStarred")}</span>
          <span className="text-muted">{starredCount}</span>
        </button>
        <button type="button" className="mt-2 flex w-full items-center justify-between rounded-2xl bg-surface p-4 text-sm" onClick={onExport}>
          <span>{t("exportChat")}</span>
          <Download size={16} />
        </button>
      </div>
      <div className="mt-4 px-4">
        <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("infoWallpaper")}</h2>
        <div className="rounded-2xl bg-surface p-4">
          <div className="flex flex-wrap gap-3">
            {WALL_COLORS.map((color) => (
              <button
                key={color || "default"}
                className={`h-11 w-11 rounded-full border border-line ${wall === color ? "ring-2 ring-accent" : ""}`}
                style={{ background: color || "#0c1014" }}
                onClick={() => onWall(color)}
                aria-label={color || t("wallReset")}
              />
            ))}
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {WALLPAPERS.map((wp) => (
              <button
                key={wp.src}
                className={`h-20 overflow-hidden rounded-xl border border-line ${wall === wp.src ? "ring-2 ring-accent" : ""}`}
                onClick={() => onWall(wp.src)}
                aria-label={wp.name}
              >
                <img src={wp.src} alt={wp.name} className="h-full w-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <label className="grid h-11 cursor-pointer place-items-center rounded-full bg-accent text-sm font-semibold text-ink">
              {t("wallPhoto")}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  void chatWall(file).then((url) => {
                    if (url) onWall(url);
                  });
                }}
              />
            </label>
            <button className="h-11 rounded-full bg-raised text-sm font-medium" onClick={() => onWall("")}>
              {t("wallReset")}
            </button>
          </div>
        </div>
      </div>
      <div className="mt-4 px-4">
        <button type="button" className="flex w-full items-center justify-between rounded-2xl bg-surface p-4 text-sm" onClick={() => setMuteSheetOpen(true)}>
          <span>{t("infoMute")}</span>
          <span className="text-accent">{muteLabel ?? "○"}</span>
        </button>
        <button type="button" className="mt-2 flex w-full items-center justify-between rounded-2xl bg-surface p-4 text-sm text-danger" onClick={onToggleBlock}>
          <span>{isBlocked ? t("infoUnblock") : t("infoBlock")}</span>
          <Shield size={16} />
        </button>
        <button type="button" className="mt-2 flex w-full items-center justify-between rounded-2xl bg-surface p-4 text-sm" onClick={onToggleChatLock}>
          <span>{isChatLocked ? t("unlockChat") : t("lockChat")}</span>
          <Lock size={16} />
        </button>
      </div>
      {muteSheetOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setMuteSheetOpen(false)}>
          <div className="w-full max-w-[430px] rounded-t-3xl bg-bg p-3 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <p className="px-3 pt-2 pb-1 text-sm font-semibold">{t("infoMute")}</p>
            {(["8h", "week", "forever"] as const).map((d) => (
              <button
                key={d}
                type="button"
                className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium"
                onClick={() => {
                  onSetMute(d);
                  setMuteSheetOpen(false);
                }}
              >
                {t(d === "8h" ? "mute8h" : d === "week" ? "muteWeek" : "muteForever")}
              </button>
            ))}
            {muted && (
              <button
                type="button"
                className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium text-danger"
                onClick={() => {
                  onSetMute(null);
                  setMuteSheetOpen(false);
                }}
              >
                {t("muteOff")}
              </button>
            )}
            <button type="button" className="flex h-12 w-full items-center rounded-2xl px-3 text-start font-medium text-muted" onClick={() => setMuteSheetOpen(false)}>
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function StarredScreen({
  t,
  chats,
  onBack,
  onOpenChat,
}: {
  t: (k: CopyKey) => string;
  chats: Chat[];
  onBack: () => void;
  onOpenChat: (chatId: string) => void;
}) {
  const items = chats.flatMap((c) =>
    c.messages.filter((m) => m.starred && !m.removed && !m.deletedForMe).map((m) => ({ chat: c, msg: m })),
  );
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-24">
      <header className="flex items-center gap-2 px-2 pt-2 pb-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <p className="font-semibold">{t("infoStarred")}</p>
      </header>
      {items.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">{t("emptyThread")}</p>
      ) : (
        <div className="flex flex-col gap-2 px-3">
          {items.map(({ chat, msg }) => (
            <button key={msg.id} type="button" className="rounded-2xl bg-surface p-3 text-start" onClick={() => onOpenChat(chat.id)}>
              <span className="flex items-center gap-1 text-xs text-accent">
                <Star size={12} className="fill-accent" /> {nameOf(chat, t)}
              </span>
              <span className="mt-1 block whitespace-pre-wrap text-sm">{plainOf(msg, t)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function BackupScreen({
  t,
  onBack,
  build,
  apply,
  onNote,
  autoBackup,
  onAutoBackup,
  autoBackupAt,
}: {
  t: (k: CopyKey) => string;
  onBack: () => void;
  build: (kind: BackupKind) => Promise<BackupFile>;
  apply: (text: string, mode: BackupKind) => void;
  onNote: (text: string) => void;
  autoBackup: boolean;
  onAutoBackup: (v: boolean) => void;
  autoBackupAt: number | null;
}) {
  const [made, setMade] = useState<BackupFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [importMode, setImportMode] = useState<BackupKind>("full");
  const [code, setCode] = useState("");
  const [scanOn, setScanOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const applyRef = useRef(apply);
  const noteRef = useRef(onNote);
  applyRef.current = apply;
  noteRef.current = onNote;
  const qr = made ? encodeBackup(made) : "";
  const qrOk = qr.length > 4 && qr.length < 2200;

  useEffect(() => {
    if (!scanOn) return;
    let dead = false;
    let stream: MediaStream | null = null;
    const Detector = (
      window as Window & {
        BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (src: HTMLVideoElement) => Promise<{ rawValue?: string }[]> };
      }
    ).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      noteRef.current(t("backupNoScan"));
      setScanOn(false);
      return;
    }
    const detector = new Detector({ formats: ["qr_code"] });
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (dead || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const tick = async () => {
          if (dead || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            const value = found.find((item) => item.rawValue)?.rawValue;
            if (value) {
              setScanOn(false);
              applyRef.current(value, importMode);
              return;
            }
          } catch {
            /* keep scanning */
          }
          if (!dead) window.setTimeout(() => void tick(), 280);
        };
        void tick();
      } catch {
        if (!dead) {
          noteRef.current(t("backupNoScan"));
          setScanOn(false);
        }
      }
    })();
    return () => {
      dead = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [scanOn, importMode, t]);

  async function make(kind: BackupKind) {
    setBusy(true);
    try {
      setMade(await build(kind));
      onNote(t("backupReady"));
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!made) return;
    const blob = new Blob([JSON.stringify(made)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = made.kind === "full" ? "fulgorchat-completo.json" : "fulgorchat-chat.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function email() {
    if (!made) return;
    const blob = new Blob([JSON.stringify(made)], { type: "application/json" });
    const file = new File([blob], made.kind === "full" ? "fulgorchat-completo.json" : "fulgorchat-chat.json", { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "FulgorChat", text: t("backupTitle") });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    if (qrOk) {
      window.location.href = `mailto:?subject=${encodeURIComponent("FulgorChat")}&body=${encodeURIComponent(qr)}`;
      return;
    }
    download();
    onNote(t("backupBig"));
  }

  function readFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => apply(String(reader.result ?? ""), importMode);
    reader.readAsText(file);
  }

  return (
    <section className="flex-1 overflow-y-auto pb-8">
      <header className="flex items-center gap-2 px-2 pt-2 pb-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-xl font-semibold">{t("backupTitle")}</h1>
      </header>
      <div className="px-4">
        <button
          className="flex w-full items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-start"
          onClick={() => onAutoBackup(!autoBackup)}
          aria-label={t("autoBackup")}
        >
          <span>
            <span className="block font-medium">{t("autoBackup")}</span>
            <span className="mt-0.5 block text-xs text-muted">
              {autoBackupAt ? `${t("autoBackupLast")}: ${new Date(autoBackupAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : t("autoBackupLast")}
            </span>
          </span>
          <span className={autoBackup ? "text-accent" : "text-faint"}>{autoBackup ? "●" : "○"}</span>
        </button>
        <h2 className="mt-4 text-sm font-medium text-accent">{t("backupMake")}</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button className="rounded-2xl bg-surface px-3 py-4 text-start" disabled={busy} onClick={() => void make("full")}>
            <span className="block font-semibold">{t("backupFull")}</span>
            <span className="mt-1 block text-xs text-muted">{t("backupFullSub")}</span>
          </button>
          <button className="rounded-2xl bg-surface px-3 py-4 text-start" disabled={busy} onClick={() => void make("chats")}>
            <span className="block font-semibold">{t("backupChats")}</span>
            <span className="mt-1 block text-xs text-muted">{t("backupChatsSub")}</span>
          </button>
        </div>
        {made && (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-3xl bg-surface p-4">
            {qrOk ? <QrBox text={qr} /> : <p className="text-center text-sm text-muted">{t("backupBig")}</p>}
            {qrOk && <p className="text-center text-sm text-muted">{t("backupQrHint")}</p>}
            <div className="grid w-full grid-cols-2 gap-2">
              <button className="h-11 rounded-full bg-accent font-semibold text-ink" onClick={() => void email()}>
                {t("backupEmail")}
              </button>
              <button className="h-11 rounded-full bg-raised font-medium" onClick={download}>
                {t("backupFile")}
              </button>
            </div>
          </div>
        )}

        <h2 className="mt-8 text-sm font-medium text-accent">{t("backupNew")}</h2>
        <p className="mt-1 text-sm text-muted">{t("backupNewSub")}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["full", "chats"] as const).map((kind) => (
            <button
              key={kind}
              className={`rounded-2xl px-3 py-4 text-start ${importMode === kind ? "bg-accent text-ink" : "bg-surface"}`}
              onClick={() => setImportMode(kind)}
            >
              <span className="block font-semibold">{t(kind === "full" ? "backupFull" : "backupChats")}</span>
              <span className={`mt-1 block text-xs ${importMode === kind ? "text-ink/70" : "text-muted"}`}>
                {t(kind === "full" ? "backupFullSub" : "backupChatsSub")}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-2">
          <button className="h-11 rounded-full bg-accent font-semibold text-ink" onClick={() => setScanOn(true)}>
            {t("backupScan")}
          </button>
          <label className="grid h-11 cursor-pointer place-items-center rounded-full bg-surface font-medium">
            {t("backupPick")}
            <input
              type="file"
              accept="application/json,.json,text/plain"
              className="hidden"
              onChange={(e) => {
                readFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t("backupPaste")}
            rows={3}
            className="rounded-2xl bg-surface px-3 py-2 text-sm outline-none"
          />
          <button className="h-11 rounded-full bg-raised font-medium" onClick={() => apply(code, importMode)}>
            {t("backupGo")}
          </button>
        </div>
      </div>
      {scanOn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black">
          <video ref={videoRef} className="h-full w-full max-w-[430px] object-cover" muted playsInline />
          <button className="absolute top-4 right-4 grid h-11 w-11 place-items-center rounded-full bg-black/50 text-white" onClick={() => setScanOn(false)} aria-label={t("voiceClose")}>
            <X />
          </button>
        </div>
      )}
    </section>
  );
}

type DrawPoint = { x: number; y: number };
type DrawStroke = { color: string; size: number; points: DrawPoint[]; alpha?: number };
type DrawLabel = { text: string; x: number; y: number; color: string; size: number; bg?: boolean };
type PhotoFilter = "none" | "warm" | "bw" | "gold" | "cool" | "vivid";

const PHOTO_COLORS = ["#ffffff", "#e2b657", "#111111", "#e26d6d", "#53bdeb", "#7dcea0", "#c39bd3", "#f5b041", "#e74c3c", "#1abc9c", "#af7ac5", "#f4d03f", "#2e86ab", "#d5d8dc", "#ff7f50", "#8e44ad"];
const PHOTO_EMOJIS = ["😀", "😂", "😍", "🔥", "❤️", "✨", "⚡", "👍", "🎉", "⭐", "😎", "🥳", "💯", "🍀", "🖤", "👋", "🙌", "😴", "🤝", "💎"];
const PHOTO_FILTERS: { id: PhotoFilter; name: CopyKey; css: string }[] = [
  { id: "none", name: "editNone", css: "none" },
  { id: "warm", name: "editWarm", css: "sepia(0.45) saturate(1.25)" },
  { id: "cool", name: "editCool", css: "saturate(0.85) hue-rotate(12deg)" },
  { id: "vivid", name: "editVivid", css: "saturate(1.6) contrast(1.08)" },
  { id: "bw", name: "editBw", css: "grayscale(1) contrast(1.08)" },
  { id: "gold", name: "editGold", css: "sepia(0.75) saturate(1.45)" },
];

function clampBox(box: { x: number; y: number; w: number; h: number }) {
  const w = Math.min(1, Math.max(0.18, box.w));
  const h = Math.min(1, Math.max(0.18, box.h));
  return {
    x: Math.min(1 - w, Math.max(0, box.x)),
    y: Math.min(1 - h, Math.max(0, box.y)),
    w,
    h,
  };
}

function PhotoEditor({
  src,
  t,
  square,
  onCancel,
  onDone,
}: {
  src: string;
  t: (k: CopyKey) => string;
  square?: boolean;
  onCancel: () => void;
  onDone: (url: string) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);
  const history = useRef<string[]>([]);
  const drawing = useRef<DrawStroke | null>(null);
  const [rev, setRev] = useState(0);
  const [tool, setTool] = useState<"pen" | "mark" | "text" | "emoji" | "crop" | "filter">("pen");
  const [color, setColor] = useState("#ffffff");
  const [brush, setBrush] = useState(6);
  const [textSize, setTextSize] = useState(0.07);
  const [textBg, setTextBg] = useState(false);
  const [sheet, setSheet] = useState(true);
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [labels, setLabels] = useState<DrawLabel[]>([]);
  const [filter, setFilter] = useState<PhotoFilter>("none");
  const [draft, setDraft] = useState("");
  const [stamp, setStamp] = useState("");
  const [sel, setSel] = useState({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const [undos, setUndos] = useState(0);
  const cropDrag = useRef<{ mode: "move" | "resize"; x: number; y: number; sel: typeof sel } | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setRev((n) => n + 1);
    };
    img.src = src;
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const max = 1280;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.filter = PHOTO_FILTERS.find((item) => item.id === filter)?.css ?? "none";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const live = drawing.current;
    const all = live ? [...strokes.slice(0, -1), live] : strokes;
    for (const stroke of all) {
      if (stroke.points.length < 2) continue;
      ctx.globalAlpha = stroke.alpha ?? 1;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size * (canvas.width / 360);
      ctx.beginPath();
      stroke.points.forEach((point, index) => {
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const label of labels) {
      const font = Math.round(label.size * canvas.width);
      ctx.font = `700 ${font}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const x = label.x * canvas.width;
      const y = label.y * canvas.height;
      if (label.bg) {
        const width = ctx.measureText(label.text).width + font * 0.8;
        const height = font * 1.4;
        ctx.fillStyle = label.color;
        ctx.beginPath();
        ctx.roundRect(x - width / 2, y - height / 2, width, height, height / 2);
        ctx.fill();
        ctx.fillStyle = label.color === "#ffffff" || label.color === "#e2b657" || label.color === "#f4d03f" || label.color === "#d5d8dc" ? "#111111" : "#ffffff";
      } else {
        ctx.fillStyle = label.color;
      }
      ctx.fillText(label.text, x, y);
    }
    if (square && !fitted.current && canvas.width && canvas.height) {
      fitted.current = true;
      const side = Math.min(canvas.width, canvas.height);
      setSel({
        x: (canvas.width - side) / 2 / canvas.width,
        y: (canvas.height - side) / 2 / canvas.height,
        w: side / canvas.width,
        h: side / canvas.height,
      });
    }
    const stage = stageRef.current;
    if (stage && canvas.width && canvas.height) {
      const rect = stage.getBoundingClientRect();
      const scale = Math.min((rect.width - 8) / canvas.width, (rect.height - 8) / canvas.height);
      const w = Math.max(1, Math.floor(canvas.width * scale));
      const h = Math.max(1, Math.floor(canvas.height * scale));
      setBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    }
  }, [rev, strokes, labels, filter, square, sheet]);

  function remember() {
    const current = imgRef.current?.src;
    if (!current) return;
    history.current.push(current);
    if (history.current.length > 12) history.current.shift();
    setUndos(history.current.length);
  }

  function loadFlat(url: string) {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setStrokes([]);
      setLabels([]);
      setFilter("none");
      setRev((n) => n + 1);
    };
    img.src = url;
  }

  function flatten() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    remember();
    loadFlat(canvas.toDataURL("image/jpeg", 0.86));
  }

  function undo() {
    const prev = history.current.pop();
    setUndos(history.current.length);
    if (prev) loadFlat(prev);
  }

  function pointOf(event: ReactPointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
      y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)),
    };
  }

  function onCanvasDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (tool === "pen" || tool === "mark") {
      const stroke = { color, size: tool === "mark" ? brush * 2.4 : brush, alpha: tool === "mark" ? 0.35 : 1, points: [pointOf(event)] };
      drawing.current = stroke;
      setStrokes((prev) => [...prev, stroke]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "text" && draft.trim()) {
      setLabels((prev) => [...prev, { text: draft.trim(), x: pointOf(event).x, y: pointOf(event).y, color, size: textSize, bg: textBg }]);
      return;
    }
    if (tool === "emoji" && stamp) {
      setLabels((prev) => [...prev, { text: stamp, x: pointOf(event).x, y: pointOf(event).y, color: "#fff", size: 0.14 }]);
    }
  }

  function onCanvasMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    drawing.current.points.push(pointOf(event));
    const live = { ...drawing.current, points: drawing.current.points.slice() };
    setStrokes((prev) => prev.map((stroke, index) => (index === prev.length - 1 ? live : stroke)));
  }

  function onCanvasUp() {
    if (!drawing.current) return;
    drawing.current = null;
    flatten();
  }

  function flip() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    ctx.translate(out.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(canvas, 0, 0);
    remember();
    loadFlat(out.toDataURL("image/jpeg", 0.86));
  }

  function setRatio(kind: "free" | "1" | "45" | "169") {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (kind === "free" && !square) {
      setSel({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
      return;
    }
    const target = kind === "169" ? 16 / 9 : kind === "45" ? 4 / 5 : 1;
    const view = canvas.width / canvas.height;
    let w = 0.9;
    let h = 0.9;
    if (view > target) {
      h = 0.9;
      w = (h * target) / view;
    } else {
      w = 0.9;
      h = (w * view) / target;
    }
    setSel(clampBox({ x: (1 - w) / 2, y: (1 - h) / 2, w, h }));
  }

  function rotate() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = document.createElement("canvas");
    out.width = canvas.height;
    out.height = canvas.width;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    remember();
    loadFlat(out.toDataURL("image/jpeg", 0.86));
  }

  function applyCrop() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = document.createElement("canvas");
    const sx = sel.x * canvas.width;
    const sy = sel.y * canvas.height;
    const sw = Math.max(1, Math.round(sel.w * canvas.width));
    const sh = Math.max(1, Math.round(sel.h * canvas.height));
    out.width = sw;
    out.height = sh;
    out.getContext("2d")?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    remember();
    loadFlat(out.toDataURL("image/jpeg", 0.86));
    setTool("pen");
  }

  function finish() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const source = tool === "crop" ? cropCanvas(canvas, sel) : canvas;
    if (!square || source.width === source.height) {
      onDone(source.toDataURL("image/jpeg", 0.86));
      return;
    }
    const side = Math.min(source.width, source.height, 512);
    const out = document.createElement("canvas");
    out.width = side;
    out.height = side;
    const sx = (source.width - Math.min(source.width, source.height)) / 2;
    const sy = (source.height - Math.min(source.width, source.height)) / 2;
    const cut = Math.min(source.width, source.height);
    out.getContext("2d")?.drawImage(source, sx, sy, cut, cut, 0, 0, side, side);
    onDone(out.toDataURL("image/jpeg", 0.86));
  }

  function onCropDown(event: ReactPointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    const near = x > sel.x + sel.w - 0.16 && y > sel.y + sel.h - 0.16;
    cropDrag.current = { mode: near ? "resize" : "move", x, y, sel: { ...sel } };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onCropMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = cropDrag.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    const dx = x - drag.x;
    const dy = y - drag.y;
    if (drag.mode === "move") {
      setSel(clampBox({ ...drag.sel, x: drag.sel.x + dx, y: drag.sel.y + dy }));
      return;
    }
    let w = drag.sel.w + dx;
    let h = drag.sel.h + dy;
    if (square) {
      const side = Math.max(w * canvas.width, h * canvas.height);
      w = side / canvas.width;
      h = side / canvas.height;
    }
    setSel(clampBox({ ...drag.sel, w, h }));
  }

  const tools = [
    { id: "pen" as const, label: t("editPen"), icon: <Pencil size={18} /> },
    { id: "mark" as const, label: t("editMark"), icon: <Pencil size={18} /> },
    { id: "text" as const, label: t("editText"), icon: <Type size={18} /> },
    { id: "emoji" as const, label: t("editEmoji"), icon: <Smile size={18} /> },
    { id: "crop" as const, label: t("editCrop"), icon: <Crop size={18} /> },
    { id: "filter" as const, label: t("editFilter"), icon: <ImageIcon size={18} /> },
  ];

  return (
    <div className="fixed inset-y-0 left-1/2 z-[60] flex w-full max-w-[430px] -translate-x-1/2 flex-col bg-black text-white">
      <header className="flex shrink-0 items-center justify-between px-2 py-1">
        <button className="grid h-11 w-11 place-items-center" onClick={onCancel} aria-label={t("cancel")}>
          <X />
        </button>
        <p className="text-sm font-medium text-white/80">{t("editTools")}</p>
        <div className="flex">
          <button className="grid h-11 w-11 place-items-center disabled:opacity-30" onClick={undo} disabled={!undos} aria-label={t("editUndo")}>
            <Undo2 size={20} />
          </button>
          <button className="grid h-11 w-11 place-items-center text-accent" onClick={finish} aria-label={t("send")}>
            <Check />
          </button>
        </div>
      </header>
      <div ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="relative" style={box.w ? { width: box.w, height: box.h } : { width: "100%" }}>
          <canvas
            ref={canvasRef}
            className="block h-auto w-full touch-none"
            style={box.w ? { width: box.w, height: box.h } : undefined}
            onPointerDown={onCanvasDown}
            onPointerMove={onCanvasMove}
            onPointerUp={onCanvasUp}
            onPointerCancel={onCanvasUp}
          />
          {tool === "crop" && (
            <div className="absolute inset-0 touch-none" onPointerDown={onCropDown} onPointerMove={onCropMove} onPointerUp={() => (cropDrag.current = null)}>
              <div
                className="absolute border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.55)]"
                style={{ left: `${sel.x * 100}%`, top: `${sel.y * 100}%`, width: `${sel.w * 100}%`, height: `${sel.h * 100}%` }}
              >
                <span className="absolute right-0 bottom-0 h-5 w-5 rounded-sm bg-accent" />
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="max-h-[46%] shrink-0 overflow-y-auto rounded-t-3xl bg-[#141414] px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button className="mx-auto mb-2 grid h-6 w-full place-items-center" onClick={() => setSheet((open) => !open)} aria-label={t("editTools")}>
          <span className="h-1.5 w-12 rounded-full bg-white/40" />
        </button>
        {sheet && (
          <div className="grid gap-3 pb-1">
            <div className="grid grid-cols-3 gap-2">
              {tools.map((item) => (
                <button
                  key={item.id}
                  className={`flex h-12 items-center justify-center gap-2 rounded-2xl text-sm ${tool === item.id ? "bg-accent text-ink" : "bg-white/10 text-white"}`}
                  onClick={() => setTool(item.id)}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
              <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/10 text-sm" onClick={rotate}>
                <RotateCw size={18} />
                {t("editRotate")}
              </button>
              <button className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/10 text-sm" onClick={flip}>
                <FlipHorizontal2 size={18} />
                {t("editFlip")}
              </button>
            </div>
            {(tool === "pen" || tool === "mark" || tool === "text") && (
              <div className="grid grid-cols-8 gap-2">
                {PHOTO_COLORS.map((item) => (
                  <button
                    key={item}
                    className={`h-8 w-8 justify-self-center rounded-full ${color === item ? "ring-2 ring-white ring-offset-2 ring-offset-[#141414]" : ""}`}
                    style={{ background: item }}
                    onClick={() => setColor(item)}
                    aria-label={item}
                  />
                ))}
              </div>
            )}
            {(tool === "pen" || tool === "mark") && (
              <div className="flex items-center justify-center gap-4">
                {[3, 6, 11].map((size) => (
                  <button key={size} className={`grid h-10 w-10 place-items-center rounded-full ${brush === size ? "bg-white/15" : ""}`} onClick={() => setBrush(size)} aria-label={t("editSize")}>
                    <span className="rounded-full bg-white" style={{ width: size + 4, height: size + 4 }} />
                  </button>
                ))}
              </div>
            )}
            {tool === "text" && (
              <div className="grid gap-2">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t("editHint")}
                  className="h-11 rounded-full bg-white/10 px-4 text-sm outline-none"
                />
                <div className="flex gap-2">
                  {[0.045, 0.07, 0.1].map((size) => (
                    <button key={size} className={`h-10 flex-1 rounded-full text-sm ${textSize === size ? "bg-accent text-ink" : "bg-white/10"}`} onClick={() => setTextSize(size)}>
                      {size === 0.045 ? "A" : size === 0.07 ? "A+" : "A++"}
                    </button>
                  ))}
                  <button className={`h-10 flex-1 rounded-full text-sm ${textBg ? "bg-accent text-ink" : "bg-white/10"}`} onClick={() => setTextBg((value) => !value)}>
                    {t("editTextBg")}
                  </button>
                </div>
              </div>
            )}
            {tool === "emoji" && (
              <div className="grid grid-cols-5 gap-2">
                {PHOTO_EMOJIS.map((emoji) => (
                  <button key={emoji} className={`grid h-11 place-items-center rounded-2xl text-2xl ${stamp === emoji ? "bg-accent" : "bg-white/10"}`} onClick={() => setStamp(emoji)}>
                    {emoji}
                  </button>
                ))}
              </div>
            )}
            {tool === "crop" && (
              <div className="grid gap-2">
                <div className="grid grid-cols-4 gap-2">
                  {([
                    ["free", t("editCrop")],
                    ["1", "1:1"],
                    ["45", "4:5"],
                    ["169", "16:9"],
                  ] as const).map(([kind, label]) => (
                    <button key={kind} className="h-10 rounded-full bg-white/10 text-xs" onClick={() => setRatio(kind === "free" ? "free" : kind)}>
                      {label}
                    </button>
                  ))}
                </div>
                <button className="h-11 rounded-full bg-accent font-semibold text-ink" onClick={applyCrop}>
                  {t("editApply")}
                </button>
              </div>
            )}
            {tool === "filter" && (
              <div className="grid grid-cols-3 gap-2">
                {PHOTO_FILTERS.map((item) => (
                  <button key={item.id} className={`h-11 rounded-2xl text-sm ${filter === item.id ? "bg-accent text-ink" : "bg-white/10"}`} onClick={() => setFilter(item.id)}>
                    {t(item.name)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function chatWall(file: File) {
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 720;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve("");
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.62));
      };
      img.onerror = () => resolve("");
      img.src = String(reader.result ?? "");
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

function cropCanvas(canvas: HTMLCanvasElement, sel: { x: number; y: number; w: number; h: number }) {
  const out = document.createElement("canvas");
  const sx = sel.x * canvas.width;
  const sy = sel.y * canvas.height;
  const sw = Math.max(1, Math.round(sel.w * canvas.width));
  const sh = Math.max(1, Math.round(sel.h * canvas.height));
  out.width = sw;
  out.height = sh;
  out.getContext("2d")?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

function SecretText({ packed }: { packed: string }) {
  const [text, setText] = useState("••••");
  useEffect(() => {
    let live = true;
    void openText(packed)
      .then((value) => {
        if (live) setText(value);
      })
      .catch(() => {
        if (live) setText("••••");
      });
    return () => {
      live = false;
    };
  }, [packed]);
  return <>{text}</>;
}

function PresencePicker({
  t,
  value,
  onPick,
}: {
  t: (k: CopyKey) => string;
  value: Presence;
  onPick: (value: Presence) => void;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-xs font-medium tracking-wide text-accent">{t("presenceTitle")}</p>
      <div className="grid grid-cols-2 gap-2">
        {PRESENCES.map((id) => (
          <button
            key={id}
            className={`h-11 rounded-full text-sm ${value === id ? "bg-accent font-semibold text-ink" : "bg-surface text-fg"}`}
            onClick={() => onPick(id)}
          >
            {t(presenceKey(id))}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted">{t("presenceHint")}</p>
    </div>
  );
}

function PrefsScreen({
  t,
  page,
  name,
  setName,
  about,
  setAbout,
  phone,
  setPhone,
  photo,
  setPhoto,
  lastSeen,
  setLastSeen,
  presence,
  setPresence,
  receipts,
  setReceipts,
  photoPrivacy,
  setPhotoPrivacy,
  aboutPrivacy,
  setAboutPrivacy,
  statusPrivacy,
  setStatusPrivacy,
  twoStepPin,
  setTwoStepPin,
  appLock,
  setAppLock,
  spendMax,
  setSpendMax,
  address,
  blocked,
  chats,
  onToggleBlock,
  onTogglePrivate,
  storageLabel,
  onClearMedia,
  tone,
  setTone,
  onPlayTone,
  mediaQuality,
  setMediaQuality,
  dataStats,
  onClearChat,
  onLogout,
  onCopy,
  onBack,
  onSaved,
  wall,
  setWall,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  page: PrefsPage;
  name: string;
  setName: (v: string) => void;
  about: string;
  setAbout: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  photo: string;
  setPhoto: (v: string) => void;
  lastSeen: PrivacyLevel;
  setLastSeen: (v: PrivacyLevel) => void;
  presence: Presence;
  setPresence: (v: Presence) => void;
  receipts: boolean;
  setReceipts: (v: boolean) => void;
  photoPrivacy: PrivacyLevel;
  setPhotoPrivacy: (v: PrivacyLevel) => void;
  aboutPrivacy: PrivacyLevel;
  setAboutPrivacy: (v: PrivacyLevel) => void;
  statusPrivacy: PrivacyLevel;
  setStatusPrivacy: (v: PrivacyLevel) => void;
  twoStepPin: string | null;
  setTwoStepPin: (pin: string | null) => void;
  appLock: "off" | "pin" | "bio";
  setAppLock: (mode: "off" | "pin" | "bio") => void;
  spendMax: number;
  setSpendMax: (v: number) => void;
  address: string;
  blocked: string[];
  chats: Chat[];
  onToggleBlock: (id: string) => void;
  onTogglePrivate: (id: string) => void;
  storageLabel: string;
  onClearMedia: () => void;
  tone: ToneId;
  setTone: (v: ToneId) => void;
  onPlayTone: (id: ToneId) => void;
  mediaQuality: MediaQuality;
  setMediaQuality: (v: MediaQuality) => void;
  dataStats: { sent: number; received: number; mediaBytes: number };
  onClearChat: (chatId: string) => void;
  onLogout: () => void;
  onCopy: () => void;
  onBack: () => void;
  onSaved: () => void;
  wall: string;
  setWall: (v: string) => void;
}) {
  const title =
    page === "profile"
      ? t("profile")
      : page === "phone"
        ? t("phoneNumber")
        : page === "privacy"
          ? t("privacy")
          : page === "security"
            ? t("security")
            : page === "tones"
              ? t("tones")
              : page === "private"
                ? t("privateManage")
              : page === "blocked"
                ? t("blocked")
                : page === "limits"
                  ? t("spendLimits")
                  : page === "storage"
                    ? t("storageMgmt")
                    : page === "help"
                      ? t("help")
                      : page === "terms"
                        ? t("terms")
                        : page === "logout"
                          ? t("logout")
                          : page === "wallpaper"
                            ? t("wallpaper")
                            : t("receive");
  const people = chats.filter((chat) => !chat.group && !chat.agent);
  const [editSrc, setEditSrc] = useState<string | null>(null);
  const [openFolder, setOpenFolder] = useState<"photo" | "media" | null>(null);
  const [folderNote, setFolderNote] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [pinOld, setPinOld] = useState("");
  const [pinNew, setPinNew] = useState("");
  const [pinNote, setPinNote] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [sentCode, setSentCode] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [codeNote, setCodeNote] = useState("");
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [deletePin, setDeletePin] = useState("");
  const [deleteNote, setDeleteNote] = useState("");
  const library = chats.flatMap((chat) =>
    chat.messages.flatMap((message) => {
      if (!message.mediaUrl || !message.kind || message.removed || message.viewOnce) return [];
      const bucket = message.kind === "photo" ? "photo" : "media";
      return [{ id: `${chat.id}-${message.id}`, url: message.mediaUrl, kind: message.kind, bucket, chat: nameOf(chat, t) }];
    }),
  );
  async function saveFolder(bucket: "photo" | "media") {
    const files = library.filter((item) => item.bucket === bucket);
    const result = await saveToPhone(files.map((item) => ({ url: item.url, kind: item.kind })));
    setFolderNote(result === "empty" ? t("folderEmpty") : result === "ok" ? t("folderSaved") : "");
  }
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-8">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{title}</h1>
      </header>
      <div className="grid gap-3 px-4">
        {page === "profile" && (
          <>
            <div className="flex flex-col items-center gap-3 py-2">
              <Avatar initials={name.slice(0, 2).toUpperCase() || "TU"} av="av-0" skin={photo || undefined} />
              <label className="grid h-11 cursor-pointer place-items-center rounded-full bg-accent px-5 text-sm font-semibold text-ink">
                {t("prefPhoto")}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setEditSrc(String(reader.result ?? ""));
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              {photo && (
                <button className="text-sm text-muted" onClick={() => setPhoto("")}>
                  {t("prefPhotoRemove")}
                </button>
              )}
            </div>
            <label className="grid gap-1 text-sm text-muted">
              {t("prefName")}
              <input value={name} onChange={(e) => setName(e.target.value)} className="h-11 rounded-2xl bg-surface px-3 text-fg outline-none" />
            </label>
            {editSrc && (
              <PhotoEditor
                src={editSrc}
                t={t}
                square
                onCancel={() => setEditSrc(null)}
                onDone={(url) => {
                  setPhoto(url);
                  setEditSrc(null);
                }}
              />
            )}
            <label className="grid gap-1 text-sm text-muted">
              {t("prefAbout")}
              <input value={about} onChange={(e) => setAbout(e.target.value)} className="h-11 rounded-2xl bg-surface px-3 text-fg outline-none" />
            </label>
            <PresencePicker t={t} value={presence} onPick={setPresence} />
            <button className="h-11 rounded-full bg-accent font-semibold text-ink" onClick={onSaved}>
              {t("prefSave")}
            </button>
          </>
        )}
        {page === "phone" && (
          <>
            <p className="text-sm text-muted">
              {t("phoneNumber")}: {phone}
            </p>
            <input
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              placeholder={t("phoneNumber")}
              inputMode="tel"
              className="h-11 rounded-2xl bg-surface px-3 outline-none"
            />
            {!sentCode ? (
              <button
                type="button"
                className="h-11 rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                disabled={!newNumber.trim() || newNumber.trim() === phone}
                onClick={() => {
                  setSentCode(String(Math.floor(100000 + Math.random() * 900000)));
                  setCodeInput("");
                  setCodeNote("");
                }}
              >
                {t("changeNumberSend")}
              </button>
            ) : (
              <>
                <p className="rounded-2xl bg-surface p-3 text-sm text-muted">
                  {t("changeNumberDemo")}: <span className="font-semibold text-fg">{sentCode}</span>
                </p>
                <input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={t("changeNumberCode")}
                  inputMode="numeric"
                  className="h-11 rounded-2xl bg-surface px-3 outline-none placeholder:text-faint"
                />
                {codeNote && <p className="text-sm text-danger">{codeNote}</p>}
                <button
                  type="button"
                  className="h-11 rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                  disabled={codeInput.length !== 6}
                  onClick={() => {
                    if (codeInput !== sentCode) {
                      setCodeNote(t("changeNumberWrong"));
                      return;
                    }
                    setPhone(newNumber.trim());
                    setNewNumber("");
                    setSentCode("");
                    setCodeInput("");
                    setCodeNote("");
                    onSaved();
                  }}
                >
                  {t("changeNumberVerify")}
                </button>
                <button type="button" className="h-11 rounded-full bg-raised font-medium" onClick={() => { setSentCode(""); setCodeInput(""); setCodeNote(""); }}>
                  {t("cancel")}
                </button>
              </>
            )}
          </>
        )}
        {page === "privacy" && (
          <>
            <PresencePicker t={t} value={presence} onPick={setPresence} />
            {(
              [
                { label: t("prefLastSeen"), value: lastSeen, set: setLastSeen },
                { label: t("prefPhoto"), value: photoPrivacy, set: setPhotoPrivacy },
                { label: t("privacyAbout"), value: aboutPrivacy, set: setAboutPrivacy },
                { label: t("privacyStatus"), value: statusPrivacy, set: setStatusPrivacy },
              ] as { label: string; value: PrivacyLevel; set: (v: PrivacyLevel) => void }[]
            ).map((row) => (
              <div key={row.label} className="rounded-2xl bg-surface p-3">
                <p className="mb-2 text-sm font-medium">{row.label}</p>
                <div className="flex gap-2">
                  {PRIVACY_LEVELS.map((level) => (
                    <button
                      key={level}
                      type="button"
                      className={`flex-1 rounded-full px-2 py-2 text-xs ${row.value === level ? "bg-accent font-semibold text-ink" : "bg-raised text-fg"}`}
                      onClick={() => row.set(level)}
                    >
                      {privacyLabel(level, t)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <ToggleRow label={t("prefReceipts")} on={receipts} onClick={() => setReceipts(!receipts)} onLabel={t("prefOn")} offLabel={t("prefOff")} />
          </>
        )}
        {page === "security" && (
          <>
            <div className="rounded-2xl bg-surface p-4">
              <p className="mb-1 text-sm font-medium">{t("twoStep")}</p>
              <p className="mb-3 text-xs leading-relaxed text-muted">{t("bioRequiredSub")}</p>
              {!twoStepPin ? (
                <>
                  <input
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t("twoStepPinPh")}
                    inputMode="numeric"
                    className="h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                  />
                  <button
                    type="button"
                    className="mt-2 h-11 w-full rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                    disabled={pinInput.length !== 6}
                    onClick={() => {
                      setTwoStepPin(pinInput);
                      setPinInput("");
                    }}
                  >
                    {t("twoStepSet")}
                  </button>
                </>
              ) : (
                <>
                  <input
                    value={pinOld}
                    onChange={(e) => setPinOld(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t("twoStepPinPh")}
                    inputMode="numeric"
                    className="h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                  />
                  <input
                    value={pinNew}
                    onChange={(e) => setPinNew(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t("twoStepChange")}
                    inputMode="numeric"
                    className="mt-2 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                  />
                  <span className="mt-2 flex gap-2">
                    <button
                      type="button"
                      className="h-11 flex-1 rounded-full bg-accent font-semibold text-ink disabled:opacity-40"
                      disabled={pinOld.length !== 6 || pinNew.length !== 6}
                      onClick={() => {
                        if (pinOld === twoStepPin) {
                          setTwoStepPin(pinNew);
                          setPinOld("");
                          setPinNew("");
                          setPinNote("");
                        } else {
                          setPinNote(t("twoStepWrong"));
                        }
                      }}
                    >
                      {t("twoStepChange")}
                    </button>
                    <button
                      type="button"
                      className="h-11 rounded-full bg-raised px-4 text-sm font-medium"
                      disabled={pinOld.length !== 6}
                      onClick={() => {
                        if (pinOld === twoStepPin) {
                          setTwoStepPin(null);
                          setPinOld("");
                          setPinNew("");
                          setPinNote("");
                        } else {
                          setPinNote(t("twoStepWrong"));
                        }
                      }}
                    >
                      {t("twoStepOff")}
                    </button>
                  </span>
                </>
              )}
              {pinNote && <p className="mt-2 text-xs text-danger">{pinNote}</p>}
            </div>
            <div className="rounded-2xl bg-surface p-4">
              <p className="mb-2 text-sm font-medium">{t("appLock")}</p>
              <div className="flex gap-2">
                {(["off", "pin", "bio"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`flex-1 rounded-full px-2 py-2 text-xs ${appLock === mode ? "bg-accent font-semibold text-ink" : "bg-raised text-fg"}`}
                    onClick={() => setAppLock(mode)}
                  >
                    {mode === "off" ? t("appLockOff") : mode === "pin" ? t("appLockPin") : t("appLockBio")}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        {page === "private" &&
          people.map((chat) => (
            <ToggleRow
              key={chat.id}
              label={nameOf(chat, t)}
              on={Boolean(chat.private)}
              onClick={() => onTogglePrivate(chat.id)}
              onLabel={t("privateOn")}
              offLabel={t("prefOff")}
            />
          ))}
        {page === "blocked" && (
          <>
            {people.length === 0 && <p className="text-sm text-muted">{t("prefBlockedEmpty")}</p>}
            {people.map((chat) => (
              <button key={chat.id} className="flex h-12 items-center justify-between rounded-2xl bg-surface px-3" onClick={() => onToggleBlock(chat.id)}>
                <span>{nameOf(chat, t)}</span>
                <span className="text-sm text-accent">{blocked.includes(chat.id) ? t("prefUnblock") : t("prefBlock")}</span>
              </button>
            ))}
          </>
        )}
        {page === "limits" && (
          <>
            <p className="text-sm text-muted">{t("prefLimit", { n: spendMax })}</p>
            <input
              type="number"
              value={spendMax}
              min={1}
              onChange={(e) => setSpendMax(Math.max(1, Number(e.target.value) || 1))}
              className="h-11 rounded-2xl bg-surface px-3 outline-none"
            />
          </>
        )}
        {page === "tones" && (
          <div className="rounded-2xl bg-surface p-3">
            {TONES.map((item) => (
              <button
                key={item.id}
                className="flex w-full items-center justify-between gap-3 border-b border-line py-3 text-start last:border-0"
                onClick={() => {
                  setTone(item.id);
                  onPlayTone(item.id);
                }}
                aria-label={t(item.key)}
              >
                <span className="font-medium">{t(item.key)}</span>
                <span className={tone === item.id ? "text-accent" : "text-faint"}>{tone === item.id ? "●" : "○"}</span>
              </button>
            ))}
          </div>
        )}
        {page === "wallpaper" && (
          <div className="rounded-2xl bg-surface p-4">
            <div className="flex flex-wrap gap-3">
              {WALL_COLORS.map((color) => (
                <button
                  key={color || "default"}
                  className={`h-11 w-11 rounded-full border border-line ${wall === color ? "ring-2 ring-accent" : ""}`}
                  style={{ background: color || "#0c1014" }}
                  onClick={() => setWall(color)}
                  aria-label={color || t("wallReset")}
                />
              ))}
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {WALLPAPERS.map((wp) => (
                <button
                  key={wp.src}
                  className={`h-20 overflow-hidden rounded-xl border border-line ${wall === wp.src ? "ring-2 ring-accent" : ""}`}
                  onClick={() => setWall(wp.src)}
                  aria-label={wp.name}
                >
                  <img src={wp.src} alt={wp.name} className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <label className="grid h-11 cursor-pointer place-items-center rounded-full bg-accent text-sm font-semibold text-ink">
                {t("wallPhoto")}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    void chatWall(file).then((url) => {
                      if (url) setWall(url);
                    });
                  }}
                />
              </label>
              <button className="h-11 rounded-full bg-raised text-sm font-medium" onClick={() => setWall("")}>
                {t("wallReset")}
              </button>
            </div>
          </div>
        )}
        {page === "storage" && (
          <>
            <p className="text-sm leading-relaxed text-muted">{t("folderHint")}</p>
            <p className="rounded-2xl bg-surface p-4 text-sm">
              {t("prefStorage")}: {storageLabel}
            </p>
            {folderNote && <p className="text-sm text-accent">{folderNote}</p>}
            {!openFolder && (
              <div className="grid grid-cols-2 gap-3">
                {(["photo", "media"] as const).map((bucket) => {
                  const count = library.filter((item) => item.bucket === bucket).length;
                  return (
                    <button key={bucket} className="rounded-3xl bg-surface p-4 text-start" onClick={() => { setFolderNote(""); setOpenFolder(bucket); }}>
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-raised text-accent">
                        {bucket === "photo" ? <ImageIcon size={22} /> : <Folder size={22} />}
                      </span>
                      <span className="mt-3 block font-semibold">{t(bucket === "photo" ? "folderPhotos" : "folderMedia")}</span>
                      <span className="block text-sm text-muted">{count}</span>
                      <span className="mt-1 block text-xs leading-snug text-faint">{t(bucket === "photo" ? "folderPhotosSub" : "folderMediaSub")}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {openFolder && (
              <>
                <button className="flex items-center gap-2 text-sm text-accent" onClick={() => setOpenFolder(null)}>
                  <ChevronLeft size={16} /> {t(openFolder === "photo" ? "folderPhotos" : "folderMedia")}
                </button>
                {library.filter((item) => item.bucket === openFolder).length === 0 ? (
                  <p className="rounded-2xl bg-surface p-4 text-sm text-muted">{t("folderEmpty")}</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {library.filter((item) => item.bucket === openFolder).map((item) => (
                      <button
                        key={item.id}
                        className="relative aspect-square overflow-hidden rounded-xl bg-raised"
                        aria-label={t("folderSave")}
                        onClick={() => void saveToPhone([{ url: item.url, kind: item.kind }]).then((result) => result === "ok" && setFolderNote(t("folderSaved")))}
                      >
                        {item.kind === "voice" ? (
                          <span className="grid h-full place-items-center text-accent"><Mic /></span>
                        ) : item.kind === "video" || item.kind === "mini" || item.kind === "videomsg" ? (
                          <video src={item.url} className="h-full w-full object-cover" />
                        ) : (
                          <img src={item.url} alt={item.chat} className="h-full w-full object-cover" />
                        )}
                        <Download size={14} className="absolute end-1 bottom-1 text-white" />
                      </button>
                    ))}
                  </div>
                )}
                <button className="h-11 rounded-full bg-accent font-semibold text-ink" onClick={() => void saveFolder(openFolder)}>
                  {t("folderSave")}
                </button>
              </>
            )}
            <button className="h-11 rounded-full bg-raised font-medium" onClick={onClearMedia}>
              {t("prefClearMedia")}
            </button>
            <div className="rounded-2xl bg-surface p-3">
              <p className="mb-2 text-sm font-semibold">{t("mediaQuality")}</p>
              <div className="flex flex-wrap gap-2">
                {MEDIA_QUALITIES.map((q) => (
                  <button
                    key={q}
                    className={`h-9 rounded-full px-4 text-sm font-medium ${mediaQuality === q ? "bg-accent text-ink" : "bg-raised"}`}
                    onClick={() => setMediaQuality(q)}
                  >
                    {mediaQualityLabel(q, t)}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl bg-surface p-3">
              <p className="mb-2 text-sm font-semibold">{t("storageStats")}</p>
              <p className="text-sm text-muted">
                {t("statsSent")}: {dataStats.sent} · {t("statsReceived")}: {dataStats.received}
              </p>
              <p className="text-sm text-muted">
                {t("statsMedia")}: {(dataStats.mediaBytes / 1024).toFixed(0)} KB
              </p>
            </div>
            <div className="rounded-2xl bg-surface p-3">
              <p className="mb-2 text-sm font-semibold">{t("storagePerChat")}</p>
              {chats.map((chat) => {
                const msgCount = chat.messages.length;
                const mediaCount = chat.messages.filter((m) => m.mediaUrl).length;
                return (
                  <div key={chat.id} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{nameOf(chat, t)}</p>
                      <p className="text-xs text-muted">
                        {msgCount} {t("messages")} · {mediaCount} {t("statsMedia").toLowerCase()}
                      </p>
                    </div>
                    <button
                      className="shrink-0 rounded-full bg-raised px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                      disabled={msgCount === 0}
                      onClick={() => onClearChat(chat.id)}
                    >
                      {t("storageClearChat")}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {page === "help" && (
          <div className="flex flex-col gap-3">
            <p className="rounded-2xl bg-surface p-4 text-sm leading-relaxed">{t("prefHelp")}</p>
            {([1, 2, 3, 4] as const).map((n) => (
              <div key={n} className="rounded-2xl bg-surface p-4">
                <p className="text-sm font-semibold">{t(`faqQ${n}` as CopyKey)}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{t(`faqA${n}` as CopyKey)}</p>
              </div>
            ))}
          </div>
        )}
        {page === "terms" && <p className="rounded-2xl bg-surface p-4 text-sm leading-relaxed">{t("prefTerms")}</p>}
        {page === "logout" && (
          <div className="flex flex-col gap-3">
            <button className="h-11 rounded-full bg-danger font-semibold text-white" onClick={onLogout}>
              {t("prefLogout")}
            </button>
            <div className="rounded-2xl bg-surface p-4">
              <p className="mb-1 text-sm font-medium text-danger">{t("deleteAccount")}</p>
              <p className="mb-3 text-xs leading-relaxed text-muted">{t("deleteAccountWarn")}</p>
              {!deleteAsk ? (
                <button type="button" className="h-11 w-full rounded-full bg-danger font-semibold text-white" onClick={() => setDeleteAsk(true)}>
                  {t("deleteAccount")}
                </button>
              ) : (
                <>
                  {twoStepPin && (
                    <input
                      value={deletePin}
                      onChange={(e) => setDeletePin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder={t("deleteAccountPin")}
                      inputMode="numeric"
                      className="mb-2 h-11 w-full rounded-2xl bg-raised px-3 text-sm outline-none placeholder:text-faint"
                    />
                  )}
                  {deleteNote && <p className="mb-2 text-sm text-danger">{deleteNote}</p>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="h-11 flex-1 rounded-full bg-danger font-semibold text-white"
                      onClick={() => {
                        if (twoStepPin && deletePin !== twoStepPin) {
                          setDeleteNote(t("deleteAccountWrongPin"));
                          return;
                        }
                        onLogout();
                      }}
                    >
                      {t("deleteAccountConfirm")}
                    </button>
                    <button
                      type="button"
                      className="h-11 flex-1 rounded-full bg-raised font-medium"
                      onClick={() => {
                        setDeleteAsk(false);
                        setDeletePin("");
                        setDeleteNote("");
                      }}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        {page === "receive" && (
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-surface p-4">
            <QrBox text={address || "fulgor"} />
            <p className="text-center text-sm text-muted">{t("prefReceive")}</p>
            <p className="break-all text-center font-medium">{address}</p>
            <p className="text-center text-xs leading-relaxed text-faint">{t("testnetNote")}</p>
            <button className="h-11 w-full rounded-full bg-accent font-semibold text-ink" onClick={onCopy}>
              {t("prefCopied")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function ToggleRow({
  label,
  on,
  onClick,
  onLabel,
  offLabel,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  onLabel: string;
  offLabel: string;
}) {
  return (
    <button className="flex h-14 items-center justify-between rounded-2xl bg-surface px-3 text-start" onClick={onClick}>
      <span className="font-medium">{label}</span>
      <span className={`text-sm ${on ? "text-accent" : "text-muted"}`}>{on ? onLabel : offLabel}</span>
    </button>
  );
}

function SettingsScreen({
  t,
  langLabel,
  onLanguage,
  onTheme,
  onThemes,
  themeName,
  onAgent,
  onStore,
  onBackup,
  showMarket,
  onToggleMarket,
  bubbleOpacity,
  onBubbleOpacity,
  name,
  photo,
  onProfile,
  onBack,
  onRow,
  marks,
  authEnabled = false,
  signedIn = false,
  accountLabel = null,
  demoMode = false,
  onToggleDemoMode,
  onSignIn,
  onSignOut,
}: {
  t: (k: CopyKey) => string;
  langLabel: string;
  onLanguage: () => void;
  onTheme: () => void;
  onThemes: () => void;
  themeName: string;
  onAgent: () => void;
  onStore: () => void;
  onBackup: () => void;
  showMarket: boolean;
  onToggleMarket: (v: boolean) => void;
  bubbleOpacity: number;
  onBubbleOpacity: (v: number) => void;
  name: string;
  photo: string;
  onProfile: () => void;
  onBack: () => void;
  onRow: (key: CopyKey) => void;
  marks: Partial<Record<CopyKey, string>>;
  authEnabled?: boolean;
  signedIn?: boolean;
  accountLabel?: string | null;
  demoMode?: boolean;
  onToggleDemoMode?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
}) {
  const sections: { title: CopyKey; rows: { label: CopyKey; sub: CopyKey; action?: "lang" | "theme" | "themes" | "agent" | "store" | "backup"; toggle?: "market" }[] }[] = [
    {
      title: "secAgent",
      rows: [
        { label: "agentSettings", sub: "agentSettingsSub", action: "agent" },
        { label: "store", sub: "storeSub", action: "store" },
      ],
    },
    {
      title: "secAccount",
      rows: [
        { label: "profile", sub: "profileSub" },
        { label: "phoneNumber", sub: "phoneSub" },
        { label: "privacy", sub: "privacySub" },
        { label: "security", sub: "securitySub" },
        { label: "privateManage", sub: "privateSub" },
        { label: "blocked", sub: "blockedSub" },
      ],
    },
    {
      title: "secChat",
      rows: [
        { label: "wallpaper", sub: "wallpaperSub" },
        { label: "textSize", sub: "textSizeSub" },
        { label: "enterSends", sub: "enterSub" },
        { label: "autodownload", sub: "autodownloadSub" },
        { label: "backup", sub: "backupSub", action: "backup" },
        { label: "marketSetting", sub: "marketSettingHint", toggle: "market" },
        { label: "clearHistory", sub: "clearSub" },
      ],
    },
    {
      title: "secThemes",
      rows: [{ label: "themes", sub: "themesSub", action: "themes" }],
    },
    {
      title: "secNotif",
      rows: [
        { label: "notifMessages", sub: "notifMessagesSub" },
        { label: "notifGroups", sub: "notifGroupsSub" },
        { label: "notifCalls", sub: "notifCallsSub" },
        { label: "notifInapp", sub: "notifInappSub" },
      ],
    },
    {
      title: "secWallet",
      rows: [
        { label: "assetFulgor", sub: "availableBalance" },
        { label: "assetFluxus", sub: "fluxusNote" },
        { label: "assetStable", sub: "stableSub" },
        { label: "bioRequired", sub: "bioRequiredSub" },
        { label: "spendLimits", sub: "spendLimitsSub" },
      ],
    },
    {
      title: "secData",
      rows: [
        { label: "networkUse", sub: "networkSub" },
        { label: "storageMgmt", sub: "storageSub" },
        { label: "mediaQuality", sub: "mediaSub" },
      ],
    },
    {
      title: "secLang",
      rows: [{ label: "appLanguage", sub: "langHint", action: "lang" }],
    },
    {
      title: "secCustom",
      rows: [
        { label: "themeColors", sub: "themeSub", action: "theme" },
        { label: "tones", sub: "tonesSub" },
        { label: "soundMsg", sub: "soundSub" },
        { label: "soundSend", sub: "soundSendSub" },
        { label: "vibration", sub: "vibrationSub" },
      ],
    },
    {
      title: "secApp",
      rows: [
        { label: "version", sub: "about" },
        { label: "terms", sub: "privacy" },
        { label: "help", sub: "about" },
        { label: "logout", sub: "cancel" },
      ],
    },
  ];

  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-24">
      <header className="flex items-center gap-2 px-2 pt-2 pb-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <button className="flex min-w-0 flex-1 items-center gap-2" onClick={onProfile}>
          <Avatar initials={name.slice(0, 2).toUpperCase() || "TU"} av="av-0" skin={photo || undefined} />
          <span className="min-w-0 text-start">
            <span className="block truncate text-base font-semibold">{name || t("settingsTitle")}</span>
            <span className="block truncate text-xs text-muted">{t("prefPhoto")}</span>
          </span>
        </button>
      </header>
      {authEnabled && (
        <div className="mt-3 px-4">
          <h2 className="pb-1 text-xs font-medium tracking-wide text-accent">{t("realAccount")}</h2>
          {signedIn ? (
            <>
              <div className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate font-medium">{accountLabel ?? ""}</span>
                <button
                  className="shrink-0 cursor-pointer rounded-full bg-raised px-4 py-2 text-sm font-semibold"
                  onClick={onSignOut}
                >
                  {t("realSignOut")}
                </button>
              </div>
              <button
                className="flex w-full cursor-pointer items-center justify-between gap-3 py-2 text-start"
                onClick={onToggleDemoMode}
                aria-pressed={demoMode}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t("realDemoMode")}</span>
                  <span className="block truncate text-sm text-muted">{t("realDemoModeSub")}</span>
                </span>
                <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${demoMode ? "bg-accent" : "bg-raised"}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${demoMode ? "start-5" : "start-0.5"}`} />
                </span>
              </button>
            </>
          ) : (
            <button
              className="mt-1 w-full cursor-pointer rounded-2xl bg-accent py-3 text-sm font-semibold text-ink"
              onClick={onSignIn}
            >
              {t("realSignIn")}
            </button>
          )}
        </div>
      )}
      {sections.map((section) => (
        <div key={section.title} className="mt-3">
          <h2 className="px-4 pb-1 text-xs font-medium tracking-wide text-accent">{t(section.title)}</h2>
          {section.title === "secNotif" && <p className="px-4 pb-2 text-xs leading-relaxed text-muted">{t("notifSystem")}</p>}
          {section.rows.map((row) => (
            <button
              key={row.label + section.title}
              className="flex w-full items-center gap-3 px-4 py-3 text-start"
              onClick={() => {
                if (row.toggle === "market") {
                  onToggleMarket(!showMarket);
                  return;
                }
                if (row.action === "lang") onLanguage();
                else if (row.action === "theme") onTheme();
                else if (row.action === "themes") onThemes();
                else if (row.action === "agent") onAgent();
                else if (row.action === "store") onStore();
                else if (row.action === "backup") onBackup();
                else onRow(row.label);
              }}
              aria-pressed={row.toggle === "market" ? showMarket : undefined}
            >
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${row.label === "logout" ? "text-danger" : ""}`}>{t(row.label)}</span>
                <span className="block truncate text-sm text-muted">
                  {row.action === "lang" ? `${langLabel} · ${t(row.sub)}` : row.action === "themes" ? `${themeName} · ${t(row.sub)}` : t(row.sub)}
                </span>
              </span>
              {row.toggle === "market" ? (
                <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${showMarket ? "bg-accent" : "bg-raised"}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${showMarket ? "start-5" : "start-0.5"}`} />
                </span>
              ) : (
                <ChevronRight size={16} className="shrink-0 text-faint" />
              )}
              {marks[row.label] && <span className="w-4 text-center text-xs text-accent">{marks[row.label]}</span>}
            </button>
          ))}
          {section.title === "secChat" && (
            <div className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t("bubbleOpacity")}</span>
                <span className="shrink-0 text-sm font-semibold text-accent">{Math.round(bubbleOpacity * 100)}%</span>
              </div>
              <p className="mt-0.5 text-sm text-muted">{t("bubbleOpacitySub")}</p>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={Math.round(bubbleOpacity * 100)}
                onChange={(e) => onBubbleOpacity(Number(e.target.value) / 100)}
                className="mt-2 w-full accent-accent"
                aria-label={t("bubbleOpacity")}
              />
              <div className="mt-3 flex flex-col items-start gap-2 rounded-2xl bg-surface p-3">
                <span className="bubble-theirs max-w-[85%] rounded-2xl px-3 py-2 text-sm text-fg">Ciao, come va?</span>
                <span className="bubble-mine max-w-[85%] self-end rounded-2xl px-3 py-2 text-sm text-ink">Bene, grazie!</span>
              </div>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

function LanguageScreen({
  t,
  current,
  onBack,
  onPick,
}: {
  t: (k: CopyKey) => string;
  current: LangId;
  onBack: () => void;
  onPick: (id: LangId) => void;
}) {
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("chooseLang")}</h1>
      </header>
      <p className="px-4 pb-2 text-sm text-muted">{t("langHint")}</p>
      <ul>
        {LANGUAGES.map((l) => (
          <li key={l.id}>
            <button className="flex h-14 w-full items-center justify-between px-4 text-start" onClick={() => onPick(l.id)}>
              <span className="flex items-center gap-3">
                <Languages size={18} className="text-accent" />
                <span className="text-base">{l.native}</span>
              </span>
              {current === l.id && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ThemeScreen({
  t,
  accent,
  onBack,
  onPick,
}: {
  t: (k: CopyKey, v?: Record<string, string | number>) => string;
  accent: string;
  onBack: () => void;
  onPick: (color: string, name: string) => void;
}) {
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("themeColors")}</h1>
      </header>
      <div className="grid grid-cols-2 gap-3 px-4 pt-2">
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            className="flex h-24 flex-col items-start justify-between rounded-2xl bg-surface p-3 text-start"
            onClick={() => onPick(theme.color, t(theme.label))}
          >
            <span className="h-6 w-6 rounded-full" style={{ background: theme.color }} />
            <span className="font-medium">
              {t(theme.label)}
              {accent === theme.color ? " ·" : ""}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

// Sezione Temi: 50 temi in due gruppi (Fulgor + altri). Ogni scheda mostra
// una mini-anteprima live con i colori del tema (sfondo + due mini-bolle);
// il tap applica subito il tema a tutta l'app e allinea l'accento.
function ThemesScreen({
  t,
  current,
  onBack,
  onPick,
}: {
  t: (k: CopyKey) => string;
  current: string;
  onBack: () => void;
  onPick: (id: string) => void;
}) {
  const groups: { title: CopyKey; items: typeof THEME_LIST }[] = [
    { title: "themesFulgor", items: THEME_LIST.filter((item) => item.fulgor) },
    { title: "themesOther", items: THEME_LIST.filter((item) => !item.fulgor) },
  ];
  return (
    <section className="h-full min-h-0 flex-1 overflow-y-auto pb-24">
      <header className="flex items-center gap-2 px-2 py-2">
        <button className="grid h-11 w-11 place-items-center text-accent" onClick={onBack} aria-label={t("back")}>
          <ChevronLeft />
        </button>
        <h1 className="text-base font-semibold">{t("themes")}</h1>
      </header>
      <p className="px-4 pb-2 text-sm text-muted">{t("themesSub")}</p>
      {groups.map((group) => (
        <div key={group.title}>
          <h2 className="px-4 pt-2 pb-1 text-xs font-medium tracking-wide text-accent">{t(group.title)}</h2>
          <div className="grid grid-cols-2 gap-3 px-4 pt-1 pb-2">
            {group.items.map((item) => {
              const active = item.id === current;
              const c = item.colors;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-theme-id={item.id}
                  aria-pressed={active}
                  onClick={() => onPick(item.id)}
                  className={`overflow-hidden rounded-2xl text-start ${active ? "ring-2 ring-accent" : "ring-1 ring-line"}`}
                  style={{ backgroundColor: c.bg, backgroundImage: `url(${item.background})`, backgroundSize: "cover", backgroundPosition: "center" }}
                >
                  <span className="flex flex-col items-start gap-1.5 p-2.5">
                    <span className="max-w-[85%] rounded-xl px-2 py-1 text-[11px] leading-tight" style={{ background: c.raised, color: c.fg }}>
                      Ciao, come va?
                    </span>
                    <span className="max-w-[85%] self-end rounded-xl px-2 py-1 text-[11px] leading-tight" style={{ background: c.accent, color: c.ink }}>
                      Bene, grazie!
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2 px-2.5 py-2" style={{ background: c.surface }}>
                    <span className="min-w-0 truncate text-sm font-medium" style={{ color: c.fg }}>
                      {item.name}
                    </span>
                    {active ? (
                      <Check size={16} className="shrink-0" color={c.accent} />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: c.accent }} />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

function CallsScreen({
  t,
  people,
  onVoice,
  onVideo,
  seePresence = true,
  history,
  onCallBack,
  onGroupCall,
  onSimulate,
  links,
  onCreateLink,
  onCopyLink,
  onJoinLink,
}: {
  t: (k: CopyKey) => string;
  people: Chat[];
  onVoice: (id: string) => void;
  onVideo: (id: string) => void;
  seePresence?: boolean;
  history: CallLog[];
  onCallBack: (entry: CallLog) => void;
  onGroupCall: (ids: string[]) => void;
  onSimulate: () => void;
  links: CallLink[];
  onCreateLink: () => void;
  onCopyLink: (link: CallLink) => void;
  onJoinLink: (link: CallLink) => void;
}) {
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupPicked, setGroupPicked] = useState<string[]>([]);

  function callTime(at: number) {
    const d = new Date(at);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return sameDay ? time : `${d.toLocaleDateString([], { day: "2-digit", month: "2-digit" })} ${time}`;
  }

  function linkTime(at: number) {
    const d = new Date(at);
    const sameDay = d.toDateString() === new Date().toDateString();
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return sameDay ? `${t("callLinkToday")} ${time}` : `${d.toLocaleDateString([], { day: "2-digit", month: "2-digit" })} ${time}`;
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between px-4 pt-4 pb-2">
        <h1 className="text-xl font-semibold">{t("notifCalls")}</h1>
        <button type="button" className="rounded-full bg-raised px-3 py-1.5 text-xs font-semibold text-accent" onClick={onSimulate}>
          {t("callSimulate")}
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))]">
        <h2 className="px-4 pt-2 pb-1 text-xs font-medium tracking-wide text-accent">{t("callHistory")}</h2>
        {history.length === 0 ? (
          <p className="px-4 py-2 text-sm text-muted">{t("callNoHistory")}</p>
        ) : (
          history.map((entry) => {
            const person = people.find((c) => c.id === entry.chatId);
            const name = person ? nameOf(person, t) : entry.chatId;
            const mins = Math.floor(entry.seconds / 60);
            const stamp = `${mins}:${String(entry.seconds % 60).padStart(2, "0")}`;
            return (
              <button key={entry.id} type="button" className="flex w-full items-center gap-3 px-4 py-2.5 text-start" onClick={() => onCallBack(entry)}>
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${entry.missed ? "bg-danger/15 text-danger" : "bg-raised text-accent"}`}>
                  {entry.video ? <Video size={16} /> : <Phone size={16} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-medium ${entry.missed ? "text-danger" : ""}`}>{name}</span>
                  <span className="block text-xs text-muted">
                    {entry.missed ? t("callMissed") : entry.incoming ? t("callIncoming") : t("callOutgoing")} · {callTime(entry.at)}
                    {entry.seconds > 0 ? ` · ${stamp}` : ""}
                  </span>
                </span>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-raised text-accent" aria-label={t("voiceCall")}>
                  {entry.video ? <Video size={16} /> : <Phone size={16} />}
                </span>
              </button>
            );
          })
        )}
        <button
          type="button"
          className="mx-4 mt-2 flex h-11 items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-ink"
          onClick={() => {
            setGroupPicked([]);
            setGroupOpen(true);
          }}
        >
          <Users size={16} /> {t("callGroup")}
        </button>
        {groupOpen && (
          <div className="mx-4 mt-2 rounded-2xl bg-surface p-3">
            {people.map((c) => {
              const on = groupPicked.includes(c.id);
              return (
                <button key={c.id} type="button" className="flex w-full items-center gap-3 py-2 text-start" onClick={() => setGroupPicked((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))}>
                  <Avatar initials={c.initials} av={c.av} ring={on} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{nameOf(c, t)}</span>
                  <span className={`h-5 w-5 rounded-full border ${on ? "border-accent bg-accent" : "border-line"}`} />
                </button>
              );
            })}
            <span className="mt-2 flex gap-2">
              <button
                type="button"
                className="h-10 flex-1 rounded-full bg-accent text-sm font-semibold text-ink disabled:opacity-40"
                disabled={groupPicked.length === 0}
                onClick={() => {
                  onGroupCall(groupPicked);
                  setGroupOpen(false);
                }}
              >
                {t("callGroup")}
              </button>
              <button type="button" className="h-10 rounded-full bg-raised px-4 text-sm" onClick={() => setGroupOpen(false)}>
                {t("cancel")}
              </button>
            </span>
          </div>
        )}
        <h2 className="px-4 pt-4 pb-1 text-xs font-medium tracking-wide text-accent">{t("callLinkTitle")}</h2>
        <p className="px-4 pb-2 text-xs text-muted">{t("callLinkDemo")}</p>
        <button
          type="button"
          className="mx-4 flex h-11 items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-ink"
          onClick={onCreateLink}
        >
          <Plus size={16} /> {t("callLinkCreate")}
        </button>
        {links.map((link) => (
          <div key={link.id} className="mx-4 mt-2 rounded-2xl bg-surface p-3">
            <button type="button" className="flex w-full items-center gap-3 text-start" onClick={() => onJoinLink(link)}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-raised text-accent">
                <Phone size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-accent">{link.url}</span>
                <span className="block text-xs text-muted">
                  {t("callLinkCreatedBy")} · {linkTime(link.at)}
                </span>
              </span>
            </button>
            <span className="mt-2 flex gap-2">
              <button
                type="button"
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-raised text-xs font-semibold"
                onClick={() => onCopyLink(link)}
              >
                <Copy size={14} /> {t("groupCopyLink")}
              </button>
              <button
                type="button"
                className="h-9 flex-1 rounded-full bg-accent text-xs font-semibold text-ink"
                onClick={() => onJoinLink(link)}
              >
                {t("callLinkJoin")}
              </button>
            </span>
          </div>
        ))}
        <h2 className="px-4 pt-4 pb-1 text-xs font-medium tracking-wide text-accent">{t("tabContacts")}</h2>
        {people.map((c) => (
          <div key={c.id} className="flex items-center gap-3 px-4 py-3">
            <Avatar initials={c.initials} av={c.av} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{nameOf(c, t)}</span>
              <span className="text-sm text-muted">{seePresence ? presenceText(visiblePresence(c), t) || c.handle : c.handle}</span>
            </span>
            <button className="grid h-11 w-11 place-items-center rounded-full bg-raised text-accent" onClick={() => onVoice(c.id)} aria-label={t("voiceCall")}>
              <Phone size={18} />
            </button>
            <button className="grid h-11 w-11 place-items-center rounded-full bg-raised text-accent" onClick={() => onVideo(c.id)} aria-label={t("videoCall")}>
              <Video size={18} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function IncomingCall({
  t,
  chat,
  video,
  onAccept,
  onDecline,
}: {
  t: (k: CopyKey) => string;
  chat: Chat | null | undefined;
  video: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  if (!chat) return null;
  return (
    <div className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col bg-bg text-fg">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6">
        <Avatar initials={chat.initials} av={chat.av} skin={chat.photo} />
        <p className="text-center text-2xl font-semibold">{nameOf(chat, t)}</p>
        <p className="flex items-center gap-2 text-sm text-muted">
          {video ? <Video size={16} /> : <Phone size={16} />} {t("callIncoming")}
        </p>
      </div>
      <div className="flex items-center justify-center gap-10 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <span className="flex flex-col items-center gap-1">
          <button className="grid h-16 w-16 place-items-center rounded-full bg-danger text-white" onClick={onDecline} aria-label={t("callDecline")}>
            <PhoneOff />
          </button>
          <span className="text-xs text-muted">{t("callDecline")}</span>
        </span>
        <span className="flex flex-col items-center gap-1">
          <button className="grid h-16 w-16 place-items-center rounded-full bg-online text-white" onClick={onAccept} aria-label={t("callAccept")}>
            <Phone />
          </button>
          <span className="text-xs text-muted">{t("callAccept")}</span>
        </span>
      </div>
    </div>
  );
}

function CallScreen({
  t,
  name,
  initials,
  av,
  photo,
  video,
  participants,
  allContacts,
  onAddParticipant,
  onEnd,
  onToast,
}: {
  t: (k: CopyKey) => string;
  name: string;
  initials: string;
  av: string;
  photo?: string;
  video: boolean;
  participants: Chat[];
  allContacts: Chat[];
  onAddParticipant: (id: string) => void;
  onEnd: (seconds: number) => void;
  onToast?: (msg: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Flusso video mostrato ora (flusso iniziale, o quello della fotocamera
  // scelta con il flip) e track video live: dopo un flip lo stream in
  // streamRef ha la vecchia track video ferma, quindi cam on/off e
  // riattacco usano questi ref.
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const flippingRef = useRef(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [live, setLive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cam, setCam] = useState(video);
  const [seconds, setSeconds] = useState(0);
  const [note, setNote] = useState("");
  const [speaker, setSpeaker] = useState(false);
  const [held, setHeld] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const shareVideoRef = useRef<HTMLVideoElement>(null);
  const shareStreamRef = useRef<MediaStream | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareSimulated, setShareSimulated] = useState(false);

  const stopSharing = () => {
    shareStreamRef.current?.getTracks().forEach((track) => track.stop());
    shareStreamRef.current = null;
    setSharing(false);
    setShareSimulated(false);
  };

  const toggleShare = async () => {
    if (sharing) {
      stopSharing();
      return;
    }
    const dm = navigator.mediaDevices?.getDisplayMedia;
    if (typeof dm === "function") {
      try {
        const stream = await dm.call(navigator.mediaDevices, { video: true });
        shareStreamRef.current = stream;
        stream.getVideoTracks()[0]?.addEventListener("ended", () => stopSharing());
        setShareSimulated(false);
        setSharing(true);
        return;
      } catch {
        // User denied or no screen available: fall through to simulated preview.
      }
    }
    setShareSimulated(true);
    setSharing(true);
  };

  useEffect(() => {
    if (sharing && !shareSimulated && shareVideoRef.current && shareStreamRef.current) {
      shareVideoRef.current.srcObject = shareStreamRef.current;
      void shareVideoRef.current.play().catch(() => undefined);
    }
  }, [sharing, shareSimulated]);

  useEffect(() => {
    return () => {
      shareStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // Gira la fotocamera in diretta (anteriore <-> posteriore) senza
  // interrompere la chiamata: ferma solo la track video corrente e ne
  // acquisisce una nuova con la facingMode opposta. L'audio resta quello
  // dello stream iniziale. Se la nuova acquisizione fallisce (es. nessuna
  // fotocamera posteriore) la chiamata resta sulla fotocamera corrente.
  async function flipCam() {
    if (!video || flippingRef.current) return;
    const next = facing === "user" ? "environment" : "user";
    flippingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: next } });
      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((tr) => tr.stop());
        throw new Error("no video track");
      }
      videoTrackRef.current?.stop();
      videoTrackRef.current = track;
      videoStreamRef.current = stream;
      if (videoRef.current) {
        try {
          videoRef.current.srcObject = stream;
        } catch {
          /* stream non valido per l'elemento: lo stato resta comunque aggiornato */
        }
        void videoRef.current.play().catch(() => undefined);
      }
      const actual = track.getSettings?.().facingMode;
      setFacing(actual === "environment" ? "environment" : actual === "user" ? "user" : next);
    } catch {
      onToast?.(t("flipCamFailed"));
    } finally {
      flippingRef.current = false;
    }
  }

  // Se la camera viene riaccesa dopo essere stata spenta, l'elemento video
  // è stato rimontato senza srcObject: riattacca il flusso corrente.
  useEffect(() => {
    if (video && cam && videoRef.current && videoStreamRef.current && !videoRef.current.srcObject) {
      try {
        videoRef.current.srcObject = videoStreamRef.current;
      } catch {
        /* ignore */
      }
      void videoRef.current.play().catch(() => undefined);
    }
  }, [video, cam]);

  useEffect(() => {
    let gone = false;
    const wait = window.setTimeout(() => {
      if (!gone) setLive(true);
    }, 800);
    navigator.mediaDevices
      .getUserMedia({ audio: true, video: video ? { facingMode: "user" } : false })
      .then((stream) => {
        if (gone) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoStreamRef.current) {
          // Un flip ha già sostituito l'anteprima: di questo flusso serve
          // solo l'audio, la track video va fermata.
          stream.getVideoTracks().forEach((track) => track.stop());
          return;
        }
        videoStreamRef.current = stream;
        videoTrackRef.current = stream.getVideoTracks()[0] ?? null;
        if (videoRef.current) {
          try {
            videoRef.current.srcObject = stream;
          } catch {
            /* stream non valido per l'elemento: la chiamata resta attiva */
          }
          void videoRef.current.play().catch(() => undefined);
        }
      })
      .catch(() => setNote(video ? t("noCam") : t("micDenied")));
    return () => {
      gone = true;
      window.clearTimeout(wait);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      videoStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [video, t]);

  useEffect(() => {
    if (!live || held) return;
    const id = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [live, held]);

  const stamp = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col bg-bg text-fg">
      {video && cam && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={facing === "user" ? { transform: "scaleX(-1)" } : undefined}
        />
      )}
      <div className="relative flex flex-1 flex-col items-center justify-center gap-3 px-6">
        {!(video && cam) && <Avatar initials={initials} av={av} skin={photo} />}
        <p className="text-center text-2xl font-semibold">{name}</p>
        <p className="text-sm text-muted">{held ? t("callHold") : live ? `${t("inCall")} · ${stamp}` : t("calling")}</p>
        {video && cam && <p className="text-xs text-muted">{facing === "user" ? t("camFront") : t("camBack")}</p>}
        {participants.length > 1 && (
          <span className="flex flex-col items-center gap-1">
            <span className="flex -space-x-2">
              {participants.slice(0, 5).map((p) => (
                <span key={p.id} className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-raised text-xs font-semibold ring-2 ring-bg">
                  {p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" /> : p.initials}
                </span>
              ))}
            </span>
            <span className="text-xs text-muted">
              {t("callParticipants")}: {participants.length}
            </span>
          </span>
        )}
        {note && <p className="text-center text-sm text-muted">{note}</p>}
        {sharing && (
          <div className="w-full max-w-[320px] overflow-hidden rounded-2xl bg-raised ring-1 ring-accent/40">
            <div className="flex items-center gap-2 bg-surface px-3 py-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-danger" />
              <p className="min-w-0 flex-1 truncate text-sm font-medium">{t("sharingScreen")}</p>
            </div>
            {shareSimulated ? (
              <div className="flex flex-col items-center gap-2 px-4 py-5">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent/20 text-accent">
                  <ScreenShare size={26} />
                </span>
                <p className="text-center text-xs text-muted">FulgorChat</p>
                <p className="text-center text-[11px] text-muted">{t("shareSimulated")}</p>
              </div>
            ) : (
              <video ref={shareVideoRef} autoPlay playsInline muted className="aspect-video w-full bg-black object-contain" />
            )}
          </div>
        )}
      </div>
      <div className="relative flex flex-wrap items-center justify-center gap-4 px-6 pb-3">
        <button
          className={`grid h-12 w-12 place-items-center rounded-full ${speaker ? "bg-accent text-ink" : "bg-raised"}`}
          onClick={() => setSpeaker((v) => !v)}
          aria-label={t("callSpeaker")}
        >
          <Volume2 />
        </button>
        <button
          className={`grid h-12 w-12 place-items-center rounded-full ${held ? "bg-accent text-ink" : "bg-raised"}`}
          onClick={() => setHeld((v) => !v)}
          aria-label={held ? t("callResume") : t("callHold")}
        >
          {held ? <Play /> : <Pause />}
        </button>
        <button className="grid h-12 w-12 place-items-center rounded-full bg-raised" onClick={() => setAddOpen(true)} aria-label={t("callAdd")}>
          <UserPlus />
        </button>
        <button
          className={`grid h-12 w-12 place-items-center rounded-full ${sharing ? "bg-accent text-ink" : "bg-raised"}`}
          onClick={() => void toggleShare()}
          aria-label={sharing ? t("stopShareScreen") : t("shareScreen")}
        >
          <ScreenShare />
        </button>
        {video && (
          <button
            className={`grid h-12 w-12 place-items-center rounded-full ${facing === "environment" ? "bg-accent text-ink" : "bg-raised"}`}
            onClick={() => void flipCam()}
            aria-label={t("flipCam")}
          >
            <SwitchCamera />
          </button>
        )}
      </div>
      <div className="relative flex items-center justify-center gap-5 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <button
          className="grid h-14 w-14 place-items-center rounded-full bg-raised"
          onClick={() => {
            const next = !muted;
            streamRef.current?.getAudioTracks().forEach((track) => {
              track.enabled = !next;
            });
            setMuted(next);
          }}
          aria-label={muted ? t("unmute") : t("mute")}
        >
          {muted ? <MicOff /> : <Mic />}
        </button>
        {video && (
          <button
            className="grid h-14 w-14 place-items-center rounded-full bg-raised"
            onClick={() => {
              const next = !cam;
              if (videoTrackRef.current) videoTrackRef.current.enabled = next;
              setCam(next);
            }}
            aria-label={cam ? t("camOff") : t("camOn")}
          >
            {cam ? <Video /> : <VideoOff />}
          </button>
        )}
        <button className="grid h-16 w-16 place-items-center rounded-full bg-danger text-white" onClick={() => onEnd(seconds)} aria-label={t("endCall")}>
          <PhoneOff />
        </button>
      </div>
      {addOpen && (
        <div className="absolute inset-0 z-10 flex items-end bg-black/50" onClick={() => setAddOpen(false)}>
          <div className="max-h-[60%] w-full overflow-y-auto rounded-t-3xl bg-surface p-4 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 font-semibold">{t("callAdd")}</p>
            {allContacts
              .filter((c) => !participants.some((p) => p.id === c.id))
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="flex w-full items-center gap-3 py-2.5 text-start"
                  onClick={() => {
                    onAddParticipant(c.id);
                    setAddOpen(false);
                  }}
                >
                  <Avatar initials={c.initials} av={c.av} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{nameOf(c, t)}</span>
                    <span className="block truncate text-xs text-muted">{c.handle}</span>
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AppLockScreen({
  t,
  mode,
  hasPin,
  onUnlockBio,
  onUnlockPin,
  onCancel,
}: {
  t: (k: CopyKey) => string;
  mode: "pin" | "bio";
  hasPin: boolean;
  onUnlockBio: () => void;
  onUnlockPin: (pin: string) => boolean;
  onCancel?: () => void;
}) {
  const [pin, setPin] = useState("");
  const [usePin, setUsePin] = useState(mode === "pin");
  const [error, setError] = useState(false);

  function press(digit: string) {
    const next = (pin + digit).slice(0, 6);
    setPin(next);
    setError(false);
    if (next.length === 6) {
      const ok = onUnlockPin(next);
      if (!ok) {
        setPin("");
        setError(true);
      }
    }
  }

  return (
    <div className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col items-center justify-center gap-4 bg-bg px-6 text-fg">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-raised text-accent">
        <Lock size={28} />
      </span>
      <p className="text-xl font-semibold">{t("appLocked")}</p>
      {mode === "bio" && !usePin ? (
        <>
          <button type="button" className="h-12 w-full rounded-full bg-accent font-semibold text-ink" onClick={onUnlockBio}>
            {t("appUnlockBio")}
          </button>
          {hasPin && (
            <button type="button" className="text-sm text-accent" onClick={() => setUsePin(true)}>
              {t("appUnlockPin")}
            </button>
          )}
        </>
      ) : (
        <>
          <span className="flex gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < pin.length ? "bg-accent" : "bg-raised"}`} />
            ))}
          </span>
          {error && <p className="text-sm text-danger">{t("twoStepWrong")}</p>}
          <span className="grid w-56 grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((key, i) => (
              <button
                key={i}
                type="button"
                className="grid h-14 place-items-center rounded-full bg-raised text-lg font-semibold disabled:opacity-0"
                disabled={key === ""}
                onClick={() => {
                  if (key === "⌫") setPin((v) => v.slice(0, -1));
                  else press(key);
                }}
              >
                {key}
              </button>
            ))}
          </span>
          {mode === "bio" && (
            <button type="button" className="text-sm text-accent" onClick={() => setUsePin(false)}>
              {t("appUnlockBio")}
            </button>
          )}
        </>
      )}
      {onCancel && (
        <button type="button" className="text-sm text-muted" onClick={onCancel}>
          {t("cancel")}
        </button>
      )}
    </div>
  );
}

function TabBar({
  tab,
  t,
  onChange,
}: {
  tab: TabId;
  t: (k: CopyKey) => string;
  onChange: (tab: TabId) => void;
}) {
  const items = [
    { id: "chats" as const, label: t("tabChats"), icon: MessageCircle },
    { id: "calls" as const, label: t("notifCalls"), icon: Phone },
    { id: "contacts" as const, label: t("tabContacts"), icon: Users },
    { id: "wallet" as const, label: t("tabWallet"), icon: Wallet },
    { id: "group" as const, label: t("newGroup"), icon: UserPlus },
    { id: "broadcast" as const, label: t("newBroadcast"), icon: Megaphone },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-[430px] border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      {items.map((item) => {
        const Icon = item.icon;
        const on = tab === item.id;
        return (
          <button key={item.id} className={`flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${on ? "text-accent" : "text-faint"}`} onClick={() => onChange(item.id)} aria-label={item.label}>
            {item.id === "group" ? (
              <span className={`grid h-9 w-9 place-items-center rounded-full ${on ? "bg-accent text-ink" : "bg-raised text-accent"}`}>
                <UserPlus size={18} />
              </span>
            ) : item.id === "broadcast" ? (
              <span className={`grid h-9 w-9 place-items-center rounded-full ${on ? "bg-accent text-ink" : "bg-raised text-accent"}`}>
                <Megaphone size={18} />
              </span>
            ) : (
              <>
                <Icon size={20} />
                {item.label}
              </>
            )}
          </button>
        );
      })}
    </nav>
  );
}
