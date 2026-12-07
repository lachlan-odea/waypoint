// Looking up a country's public holidays for a year, for Settings → Public
// holidays → Import (src/components/HolidayImportPanel.tsx). The list comes
// from Calendarific (https://calendarific.com), whose API key must not
// reach the browser, so the app asks this function and the function asks
// Calendarific.
//
// Nothing is stored here. The function returns what Calendarific lists and
// the super user picks which of them to add; the app then writes those to
// /publicHolidays itself, under the same rules as a holiday typed by hand.
//
// Set-up, once: `firebase functions:secrets:set CALENDARIFIC_API_KEY` with
// the key from the Calendarific account, then deploy the functions. Each
// look-up is one request against the account's monthly allowance.

import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { ALLOWED_ORIGINS, SUPER_USER_EMAILS } from "./linkedin";

const REGION = "us-central1";
const API = "https://calendarific.com/api/v2/holidays";
const CALENDARIFIC_API_KEY = defineSecret("CALENDARIFIC_API_KEY");

// Keep in step with LookupHoliday in src/holidayLookup.ts.
export type LookupHoliday = {
  date: string;
  name: string;
  // Calendarific's own word for it: "National holiday", "State holiday"…
  kind: string;
  // The states or regions it is limited to. Empty means the whole country.
  regions: { code: string; name: string }[];
};

type LookupResult = { countryCode: string; year: number; holidays: LookupHoliday[] };

async function requireSuperUser(req: CallableRequest<unknown>): Promise<void> {
  const auth = req.auth;
  if (!auth || auth.token.firebase?.sign_in_provider === "anonymous") {
    throw new HttpsError("unauthenticated", "Sign in to Waypoint first.");
  }
  const snap = await getFirestore().collection("designers").doc(auth.uid).get();
  const designer = (snap.data() ?? {}) as { isSuperUser?: boolean };
  const email = String(auth.token.email ?? "").toLowerCase();
  if (designer.isSuperUser !== true && !SUPER_USER_EMAILS.includes(email)) {
    throw new HttpsError("permission-denied", "Only super users can import public holidays.");
  }
}

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

// Calendarific says "All" for a nationwide holiday. For a regional one the
// documentation doesn't pin the shape down, so read whatever comes: a list
// of state objects, a list of names, or names in one comma-separated string.
function regionsFrom(states: unknown, locations: unknown): { code: string; name: string }[] {
  const out: { code: string; name: string }[] = [];
  const add = (code: string, name: string) => {
    const label = name || code;
    if (!label || /^all$/i.test(label)) return;
    if (!out.some((r) => r.name.toLowerCase() === label.toLowerCase())) out.push({ code: code.toUpperCase(), name: label });
  };
  const read = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const s of value) {
        if (typeof s === "string") add("", s.trim());
        else if (s && typeof s === "object") {
          const o = s as Record<string, unknown>;
          add(text(o.iso) || text(o.abbrev), text(o.name) || text(o.exonym));
        }
      }
    } else if (typeof value === "string") {
      for (const part of value.split(",")) add("", part.trim());
    }
  };
  read(states);
  if (out.length === 0) read(locations);
  return out;
}

// Calendarific's answer as the app's list: one entry per day and name,
// in date order. Exported for testing.
export function holidaysFromResponse(body: unknown): LookupHoliday[] {
  const list = (body as { response?: { holidays?: unknown } } | null)?.response?.holidays;
  if (!Array.isArray(list)) return [];
  const byKey = new Map<string, LookupHoliday>();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const h = raw as Record<string, unknown>;
    const name = text(h.name).replace(/\s+/g, " ");
    // Some entries carry a time ("2027-03-20T15:24:00+11:00"); the day is enough.
    const date = text((h.date as { iso?: unknown } | undefined)?.iso).slice(0, 10);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const types = Array.isArray(h.type) ? h.type.filter((t): t is string => typeof t === "string") : [];
    const kind = text(h.primary_type) || types[0] || "";
    const regions = regionsFrom(h.states, h.locations);
    const key = `${date}|${name.toLowerCase()}`;
    const seen = byKey.get(key);
    if (!seen) {
      byKey.set(key, { date, name, kind, regions });
    } else if (seen.regions.length > 0) {
      // Listed twice: nationwide wins, otherwise the regions add up.
      if (regions.length === 0) seen.regions = [];
      else for (const r of regions) if (!seen.regions.some((x) => x.name === r.name)) seen.regions.push(r);
    }
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export const publicHolidaysLookup = onCall(
  { region: REGION, cors: ALLOWED_ORIGINS, invoker: "public", secrets: [CALENDARIFIC_API_KEY], timeoutSeconds: 30 },
  async (req): Promise<LookupResult> => {
    await requireSuperUser(req);
    const data = (req.data ?? {}) as { countryCode?: unknown; year?: unknown };
    const countryCode = text(data.countryCode).toUpperCase();
    const year = Number(data.year);
    if (!/^[A-Z]{2}$/.test(countryCode)) throw new HttpsError("invalid-argument", "Choose a country.");
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpsError("invalid-argument", "Choose a year.");

    const key = CALENDARIFIC_API_KEY.value().trim();
    if (!key) {
      throw new HttpsError(
        "failed-precondition",
        "No Calendarific key is set. Run firebase functions:secrets:set CALENDARIFIC_API_KEY, then deploy the functions.",
      );
    }

    // Days off only: national and local (state) holidays, not observances.
    const url = `${API}?${new URLSearchParams({ api_key: key, country: countryCode, year: String(year), type: "national,local" })}`;
    let status: number;
    let body: unknown;
    try {
      const res = await fetch(url);
      status = res.status;
      body = await res.json().catch(() => null);
    } catch (err) {
      logger.error("Calendarific couldn't be reached", { message: err instanceof Error ? err.message : String(err) });
      throw new HttpsError("unavailable", "Calendarific couldn't be reached. Try again in a moment.");
    }

    const meta = ((body as { meta?: unknown } | null)?.meta ?? {}) as { code?: unknown; error_detail?: unknown };
    const code = Number(meta.code) || status;
    if (code !== 200) {
      const detail = text(meta.error_detail);
      logger.warn("Calendarific refused a look-up", { code, detail, countryCode, year });
      if (code === 401) throw new HttpsError("failed-precondition", "Calendarific didn't accept the API key. Check CALENDARIFIC_API_KEY.");
      if (code === 403) throw new HttpsError("failed-precondition", "The Calendarific subscription has expired.");
      if (code === 429) throw new HttpsError("resource-exhausted", "This month's Calendarific allowance is used up. Try again next month, or add holidays by hand.");
      throw new HttpsError("internal", detail ? `Calendarific: ${detail}` : `Calendarific answered with an error (${code}).`);
    }
    return { countryCode, year, holidays: holidaysFromResponse(body) };
  },
);
