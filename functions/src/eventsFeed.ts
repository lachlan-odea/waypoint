import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { eventsFeedXml, feedEvents, type FeedEventDoc } from "./eventsFeedXml";

// The events feed: one public XML page of every event switched on for the
// website, for the website to read. No sign-in and no secret, because what
// it carries is what the website prints anyway; eventsFeedXml.ts takes only
// the listing fields off each event, so nothing internal goes with them.
//
//   GET https://us-central1-<project>.cloudfunctions.net/eventsFeed
//   GET …/eventsFeed?past=1   also lists events that have finished
//
// Answers are cacheable for five minutes, so a change made in Waypoint can
// take that long to show.
export const eventsFeed = onRequest(
  { region: "us-central1", cors: true, invoker: "public", memory: "256MiB", maxInstances: 5 },
  async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.set("Allow", "GET, HEAD").status(405).send("GET only");
      return;
    }
    try {
      const snap = await getFirestore().collection("events").where("website.publish", "==", true).get();
      const docs = snap.docs.map((d) => ({ ...(d.data() as FeedEventDoc), id: d.id }));
      const includePast = ["1", "true"].includes(String(req.query.past ?? ""));
      // A day's grace, so an event is not dropped while it is still its last
      // day somewhere west of UTC.
      const today = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const xml = eventsFeedXml(feedEvents(docs, today, includePast), new Date().toISOString());
      res
        .status(200)
        .set("Content-Type", "application/xml; charset=utf-8")
        .set("Cache-Control", "public, max-age=300")
        .set("X-Content-Type-Options", "nosniff")
        .send(xml);
    } catch (err) {
      logger.error("eventsFeed failed", err);
      res
        .status(500)
        .set("Content-Type", "application/xml; charset=utf-8")
        .send(`<?xml version="1.0" encoding="UTF-8"?>\n<error>The events feed is unavailable.</error>\n`);
    }
  },
);
