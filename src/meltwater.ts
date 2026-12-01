// Social listening from Meltwater, for the Comms Dashboard. A placeholder
// for now: the Meltwater account isn't set up, nothing writes these
// documents yet, and the dashboard shows what each panel will hold.
//
// The plan, so the pieces line up when it's built: a function
// (functions/src/meltwater.ts, on the model of linkedin.ts) holds the API
// token as a secret, reads each saved search nightly and writes what the
// app shows to /meltwater, read-only to members (firestore.rules already
// has the collections). Meltwater's API, as documented at
// developer.meltwater.com: requests go to https://api.meltwater.com with
// an `apikey` header (a token an API admin creates in the Meltwater app
// under Account → Meltwater API); saved searches are GET /v3/searches;
// analytics on one are GET /v3/analytics/{searchId} and its top_sources,
// top_keyphrases, top_topics, top_locations, top_entities, top_mentions
// and top_shared, each taking start, end and tz. Limits to design around:
// 100 calls a minute per endpoint, and a daily analytics credit limit set
// by the package, so the numbers are read on a schedule and stored, never
// fetched as the page opens.

import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";

// /meltwater/status.
export type MeltwaterStatus = {
  connected: boolean;
  lastSyncAt?: string;
  lastSyncError?: string | null;
};

// /meltwater/search-{id}: one saved search (a brand, a topic, a
// competitor) over the last 30 days. Provisional: the fields will settle
// once the account exists and the API's answers can be seen.
export type MeltwaterSearch = {
  id: string;
  name: string;
  mentions?: number;
  // Mentions in the 30 days before, for the change.
  mentionsPrevious?: number;
  // Estimated views of the content the mentions were in.
  reach?: number;
  sentiment?: { positive: number; neutral: number; negative: number };
  daily?: { date: string; mentions: number }[];
  topSources?: { name: string; mentions: number; reach?: number }[];
  topKeyphrases?: { phrase: string; mentions: number }[];
  topMentions?: { title: string; source: string; url: string; publishedAt: string; reach?: number }[];
  updatedAt?: string;
};

export type MeltwaterData = {
  // null until the first read lands (or when the rules refuse it).
  status: MeltwaterStatus | null;
  searches: MeltwaterSearch[];
};

// Whatever has been published to /meltwater, live. Until the function
// exists that's nothing, and the status reads as not connected. A refused
// read (the rules not deployed yet) is treated the same way: this is a
// placeholder, so there's no error worth showing.
export function useMeltwater(): MeltwaterData {
  const [status, setStatus] = useState<MeltwaterStatus | null>(null);
  const [searches, setSearches] = useState<MeltwaterSearch[]>([]);

  useEffect(
    () =>
      onSnapshot(
        collection(db, "meltwater"),
        (snap) => {
          let nextStatus: MeltwaterStatus = { connected: false };
          const nextSearches: MeltwaterSearch[] = [];
          snap.docs.forEach((d) => {
            if (d.id === "status") nextStatus = d.data() as MeltwaterStatus;
            else if (d.id.startsWith("search-")) nextSearches.push(d.data() as MeltwaterSearch);
          });
          setStatus(nextStatus);
          setSearches(nextSearches.sort((a, b) => a.name.localeCompare(b.name)));
        },
        () => setStatus({ connected: false }),
      ),
    [],
  );

  return { status, searches };
}
