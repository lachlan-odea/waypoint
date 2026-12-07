// The app's side of the public holiday look-up
// (functions/src/publicHolidays.ts): ask for a country's holidays in a
// year, for a super user to pick from. The list comes from Calendarific;
// the app never talks to it directly, since the API key stays with the
// function.

import { getFunctions, httpsCallable } from "firebase/functions";
import { firebaseApp } from "./firebase";

const functions = getFunctions(firebaseApp, "us-central1");

// Keep in step with LookupHoliday in functions/src/publicHolidays.ts.
export type LookupHoliday = {
  date: string;
  name: string;
  // Calendarific's own word for it: "National holiday", "State holiday"…
  kind: string;
  // The states or regions it is limited to. Empty means the whole country.
  regions: { code: string; name: string }[];
};

export async function lookupPublicHolidays(countryCode: string, year: number): Promise<LookupHoliday[]> {
  const call = httpsCallable<{ countryCode: string; year: number }, { holidays: LookupHoliday[] }>(
    functions,
    "publicHolidaysLookup",
    { timeout: 40_000 },
  );
  return (await call({ countryCode, year })).data.holidays ?? [];
}

// What a failed look-up should say on screen; the function phrases its own
// errors for people, so only the can't-reach-it case needs words here.
export function holidayLookupErrorMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  const message = err instanceof Error ? err.message : String(err);
  const bareInternal = code === "functions/internal" && /^internal$/i.test(message.trim());
  if (code === "functions/not-found" || bareInternal) {
    return "The holiday look-up couldn't be reached. It probably hasn't been deployed yet: set CALENDARIFIC_API_KEY, then run firebase deploy --only functions.";
  }
  return message;
}
