// Seasonal themes: a bit of fun hidden in the global search. Searching for
// a theme's phrase ("Jingle Bells") dresses Waypoint up for the person who
// searched; searching for it again takes it off.
//
// Two things decide whether a theme shows. The person's own choice is kept
// per browser, like dark mode. Whether themes are allowed at all is one
// switch for everyone, set by an admin in Settings and kept in Firestore at
// /settings/themes. With the switch off the search phrase does nothing and
// anyone who had a theme on sees the normal look again.

import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";

export type SeasonalThemeId =
  | "christmas"
  | "lights"
  | "homealone"
  | "newyear"
  | "halloween"
  | "valentine";

export type SeasonalTheme = {
  id: SeasonalThemeId;
  label: string;
  // What to search for, shown back as written here.
  phrase: string;
  // Put on <html> while the theme is on; src/seasonal.css hangs off it.
  className: string;
  emoji: string;
};

export const SEASONAL_THEMES: SeasonalTheme[] = [
  {
    id: "christmas",
    label: "Christmas",
    phrase: "Jingle Bells",
    className: "theme-christmas",
    emoji: "🎄",
  },
  // A string of coloured bulbs across the top; the colours stay Waypoint's.
  {
    id: "lights",
    label: "Christmas lights",
    phrase: "Deck the Halls",
    className: "theme-lights",
    emoji: "✨",
  },
  // A nod to the film, drawn from scratch. Turning it on plays a scene
  // over the whole window (the house lighting up, paint cans, the scream);
  // after that it's a snowy night, and every so often a paint can swings
  // right across the window on a rope.
  {
    id: "homealone",
    label: "Home Alone",
    phrase: "Merry Christmas you filthy animals",
    className: "theme-homealone",
    emoji: "🏠",
  },
  {
    id: "newyear",
    label: "New Year",
    phrase: "Auld Lang Syne",
    className: "theme-newyear",
    emoji: "🎆",
  },
  {
    id: "halloween",
    label: "Halloween",
    phrase: "Trick or Treat",
    className: "theme-halloween",
    emoji: "🎃",
  },
  {
    id: "valentine",
    label: "Valentine's Day",
    phrase: "Be My Valentine",
    className: "theme-valentine",
    emoji: "💘",
  },
];

export function seasonalTheme(id: SeasonalThemeId | null): SeasonalTheme | null {
  return SEASONAL_THEMES.find((t) => t.id === id) ?? null;
}

// Letters and digits only, so "Merry Christmas, you filthy animals!" counts.
const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// The theme a search is asking for, if the whole search is its phrase.
// Case, spacing and punctuation don't matter.
export function seasonalThemeForSearch(query: string): SeasonalTheme | null {
  const q = normalise(query);
  return SEASONAL_THEMES.find((t) => normalise(t.phrase) === q) ?? null;
}

const STORAGE_KEY = "waypoint.seasonalTheme";

export function loadSeasonalTheme(): SeasonalThemeId | null {
  try {
    return seasonalTheme(localStorage.getItem(STORAGE_KEY) as SeasonalThemeId | null)?.id ?? null;
  } catch {
    return null;
  }
}

export function storeSeasonalTheme(id: SeasonalThemeId | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // per-browser preference only
  }
}

const themesDoc = () => doc(collection(db, "settings"), "themes");

// Whether an admin has allowed seasonal themes. Off until one turns it on.
export function subscribeThemesEnabled(
  onChange: (enabled: boolean) => void,
  onError: (err: Error) => void,
): () => void {
  return onSnapshot(themesDoc(), (snap) => onChange(snap.data()?.enabled === true), onError);
}

export async function saveThemesEnabled(enabled: boolean, savedBy: string): Promise<void> {
  await setDoc(themesDoc(), { enabled, updatedAt: new Date().toISOString(), updatedBy: savedBy });
}
