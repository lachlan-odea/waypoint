import type { KitValue } from "./types";
import { TRADE_SECTIONS, tradeDef } from "./tradeEvent";
import { taskSection, type FieldSpec, type KindSpec, type KitDef, type SectionSpec } from "./webinarKit";

// What is inside the Trade Events Workflow's nine sections: each one's
// tasks, in the workflow's own words, the notes the workflow keeps beside
// them (who to contact, the email to send), the fields that record what
// the tasks settle, and the repeatable rows (organizer deadlines and the
// CargoWise representatives). The outline it hangs on (roles, sections,
// due dates) and the helpers that tie the kit to its event are in
// tradeEvent.ts.
//
// Kept apart from that file because it is mostly words, and only the
// event's own page needs them: the page is loaded on demand, and this with
// it. No React.
//
// The repository is public, so people are named here as the workflow names
// them but only shared mailboxes carry an address.

const str = (v: KitValue | undefined): string => (typeof v === "string" ? v : v == null ? "" : String(v));

// ── Repeatable rows ─────────────────────────────────────────────────────

const KINDS: Record<string, KindSpec> = {
  deadline: {
    noun: "an organizer deadline", add: "Add deadline", empty: "No organizer deadlines logged yet.",
    title: (d, i) => `${str(d.what) || `Deadline ${i + 1}`}${d.date ? ` · ${str(d.date)}` : ""}`,
    fields: {
      what: { t: "text", label: "What is due", ph: "Registration, badges, sponsor documents, power, A/V", half: true },
      date: { t: "date", label: "Deadline", half: true },
      note: { t: "text", label: "Note or link", half: true },
      done: { t: "check", label: "Done", half: true },
    },
  },
  rep: {
    noun: "a representative", add: "Add person", empty: "Nobody listed yet.",
    title: (d, i) => `${str(d.name) || `Person ${i + 1}`}${d.team ? ` · ${str(d.team)}` : ""}`,
    fields: {
      name: { t: "text", label: "Name", half: true },
      team: { t: "select", label: "From", opts: ["Sales", "Business Development", "Marketing", "Partner", "WiseTech Academy", "Other"], half: true },
      registered: { t: "check", label: "Registered for the event", third: true },
      flights: { t: "check", label: "Flights booked", third: true },
      hotel: { t: "check", label: "Hotel booked", third: true },
      cards: { t: "check", label: "Has business cards (printed and QR)", half: true },
      clothing: { t: "check", label: "Has branded clothing", half: true },
    },
  },
};

// ── The notes kept beside tasks ─────────────────────────────────────────

type Guide = NonNullable<FieldSpec["guide"]>[number];

const email = (text: string, label = "Email to send"): Guide => ({ label, text, copy: true });
const note = (label: string, text: string): Guide => ({ label, text });

const INVOICE_EMAIL = `Hi Account team,

I hope you are doing well. Could you please proceed with the payment of the attached invoice?

@P2P Shared Services Mailbox, I filled out the PO forms today. Could you please create the PO?`;

const SUPPLIER_EMAIL = `Hi [Supplier contact],

I hope you are doing well. I am taking this opportunity to ask you to fill out our supply forms too. Could you fill out and send the details mentioned below?

A document is required to support the above bank details.`;

const EVENT_INFO_EMAIL = `Hi [Attendee name],

I hope you are doing well. We are happy to have you representing CargoWise at the [Name of the event] in [City]. Could you please check the event details below and take the actions required?

- Dates:
- Venue:
- Accommodation: Please go ahead and book your hotel through this link:
- Travel: Please proceed with booking your flights. As per our travel policy, all flights for events must be in economy class. If your flight is long, you may arrive one or two days before the event to allow time to rest.
- Exhibitor list:
- Agenda: Please check the agenda here:
- Registration: Please go ahead and register for the conference:`;

const QR_CARD_EMAIL = `Hi [Attendee name], hope this mail finds you well.

Please find attached your QR Business Card: [link]

The QR Code business card is a great way to stay in touch with any contacts you meet, especially for inviting them to connect with you on LinkedIn and turning 'offline' events into your 'online' social activity and outreach.

Main benefits:
- Save your QR Code on your mobile phone, something you'll always have with you.`;

const CAMPAIGN_GUIDE_EMAIL = `Hi [Attendee name(s)], hope this mail finds you well.

Attached you'll find a guide on how to tag the campaign and properly attach Comms and Opps to the campaign code.

CargoWise_How to attach Comms and Opps to the Campaign Code.pdf

Please let me know if you have any questions.

Best regards,`;

const SIGNATURE_EMAIL = `Hi [Attendee name], hope this mail finds you well.

Please find attached the email signature to promote the [Name of the event] which you will be attending.

[Add the email signature as is shown in the guide]

Kindly follow the attached guide to add it to your email signature:

CargoWise_How to use the Industry Trade Event Email Signature_V1.1.pdf

Your support in using this signature will help us increase the event's visibility and generate greater interest among your contacts.

Thanks in advance for your support.

If you need anything else from my side, please don't hesitate to get in touch. I'll be happy to assist.

Best regards,`;

const BOOKING_EMAIL = `Hi team,

I'm sharing with you the guide for creating a Booking with Me, which you can find at the following link:`;

const COMMUNITY_CONTENT = `We have two options for recording: during the event or post-event.

Option 1: During the event
Day 1: Capture photos of memorable moments at the event and share them directly on LinkedIn. Once posted, please share the link in the Social Amplification Channel so the team can engage with it.
Day 2 or 3: Record footage of the event using the Filmic Pro app and record yourself. You can call to action everyone who is planning to visit the event and can meet you in the CargoWise booth. Save the video and share it with us so our video team can handle the editing. I'll then upload the final video to DSMN8, and you can share it on your LinkedIn profile.
Bonus video: If possible, consider interviewing a client to add more insights and perspective.

Option 2: Post-event
Day 1: Capture photos of memorable moments at the event and share them directly on LinkedIn. Once posted, please share the link in the Social Amplification Channel for team engagement.
Day 2 or 3: Capture footage of the event using the Filmic Pro app. Save the video for our video team to edit.
After the event: Record yourself sharing insights on key themes.`;

const FEEDBACK_EMAIL = `Hi [Attendee name], hope you are doing well.

Also, I hope the [Name of the event] went exceptionally well and that it was successful.

To review our participation, can you please spend 20-30 minutes adding your feedback to this form: [link]`;

const PAYMENT_EMAIL = `Hi Account team,

I hope you are doing well. Could you proceed with the payment of the attached invoices, please?

It refers to the [giveaways and printed materials] for the upcoming [events].

Please, let me know if you have questions.`;

// ── Sections ────────────────────────────────────────────────────────────

// One of the workflow's tasks: its full wording, the short form the
// section's "Ready when" list and the activity log use, and the notes the
// workflow keeps beside it.
const T = (k: string, short: string, label: string, ...guide: Guide[]): FieldSpec => ({
  k, t: "task", label, short, ...(guide.length ? { guide } : {}),
});
const H = (label: string, hint?: string): FieldSpec => ({ t: "heading", label, hint });

type SectionBody = { fields: FieldSpec[]; reqs?: SectionSpec["reqs"] };

// By section key (TRADE_SECTIONS in tradeEvent.ts). The task keys that
// CHECKLIST_TASKS names there must stay as they are.
const BODIES: Record<string, SectionBody> = {
  decision: {
    fields: [
      T("options", "Organizer contacted; options, location and dates checked", "Contact the event organizer and check all the options (booth, sponsor, speaking opportunity), location and dates."),
      T("bde", "Opportunities checked with the BDE and presented to the RSM", "Check the event opportunities with the BDE and present them to the RSM."),
      T("goNoGo", "Go/no-go confirmed with the RSM", "Go/no-go decision: confirm whether to exhibit, visit or skip with the RSM."),
      T("select", "Participation option selected and contract requested", "Select the event participation option (booth, sponsor, speaking opportunity) with the event organizer and request the contract."),
      T("approval", "Head of Marketing signature requested after RSM approval", "Present the event opportunities to the Head of Marketing and request the contract signature after the RSM approval."),
      H("The decision", "What the tasks above settle."),
      { k: "outcome", t: "select", label: "Go/no-go", opts: ["Exhibit", "Visit", "Skip"], ph: "Not decided yet", half: true },
      { k: "option", t: "text", label: "Participation option", ph: "Booth size, sponsorship level, speaking slot", half: true },
      { k: "organizer", t: "text", label: "Organizer contact", half: true },
      { k: "approvedBy", t: "text", label: "Approved by", ph: "RSM and Head of Marketing", half: true },
      { k: "why", t: "area", label: "Why we are (or are not) going", rows: 2 },
    ],
  },
  contract: {
    fields: [
      T("signed", "Contract signed and shared with Procurement", "Contract signed and shared with the Procurement team.",
        note("Who to send it to", "P2P Shared Services Mailbox: P2PSharedServices.Mailbox@wisetechglobal.com")),
      T("invoice", "Invoice sent to Accounts and Procurement", "Send the invoice to the Accounts team and the Procurement team.", email(INVOICE_EMAIL)),
      T("po", "Purchase order requested", "Fill out the Procurement team forms to request a PO.",
        note("How", "Submit the request through the Procurement request form.")),
      T("supplier", "New supplier onboarded", "Onboard the new supplier.", email(SUPPLIER_EMAIL, "Email to the supplier")),
      T("forecast", "Event forecast updated with the confirmed cost", "Update the event forecast with the confirmed cost."),
      T("manual", "Exhibitor manual reviewed and organizer deadlines logged", "Review the exhibitor manual and log all organizer deadlines (registration, badges, sponsor documents, power, A/V)."),
      T("sheet", "Trade shows spreadsheet updated", "Update the information in the trade shows spreadsheet (Waypoint)."),
      T("calendar", "SharePoint calendar updated", "Update the event information in the SharePoint calendar."),
      T("webpage", "Events webpage updated", "Update the events webpage.", note("Who to brief", "Brief Cristina and Steve Crook."),
        note("In Waypoint", "Fill in the event's Website tab and switch on Show on website: the listing goes into the events feed the website reads.")),
      T("share", "Event shared with the Partner and WTA teams", "Share the event with the Partner and WTA teams."),
      H("Contract and cost"),
      { k: "contractUrl", t: "url", label: "Signed contract (link)", half: true },
      { k: "poNumber", t: "text", label: "Purchase order number", half: true },
      { k: "cost", t: "text", label: "Confirmed cost", ph: "Amount and currency", half: true },
      { k: "manualUrl", t: "url", label: "Exhibitor manual (link)", half: true },
      { k: "deadlines", t: "group", kind: "deadline", label: "Organizer deadlines", hint: "One row per deadline in the exhibitor manual, so none is missed." },
    ],
  },
  team: {
    fields: [
      T("confirm", "RSM attendance and CargoWise representatives confirmed", "Confirm RSM attendance and the CargoWise representatives.",
        note("Regional Sales Managers", "Americas: Phil LeBlanc\nEMEA: Simon Clark\nChina: Harry Liu\nA2PC: Martin Lee")),
      T("register", "Representatives registered for the event", "Register the CargoWise representatives for the event."),
      T("code", "Event campaign code created", "Create the event campaign code."),
      T("info", "Event information sent and attendees confirmed", "Send the event information and confirm attendees.", email(EVENT_INFO_EMAIL)),
      T("chat", "Teams group chat created with the attendees", "Create a Teams group chat with the attendees."),
      H("Event information", "What the email to attendees points them to."),
      { k: "hotelUrl", t: "url", label: "Hotel booking link", half: true },
      { k: "registrationUrl", t: "url", label: "Registration link", half: true },
      { k: "agendaUrl", t: "url", label: "Agenda", half: true },
      { k: "exhibitorsUrl", t: "url", label: "Exhibitor list", half: true },
      { k: "reps", t: "group", kind: "rep", label: "CargoWise representatives", hint: "Who is going, and whether each is registered, booked and kitted out." },
    ],
  },
  booth: {
    fields: [
      T("contractor", "Official booth contractor and dimensions confirmed", "Confirm the official booth contractor and the booth dimensions."),
      T("brief", "Booth design brief shared with the Design team", "Share the booth design brief with the Design team."),
      T("design", "Booth design sent to our booth supplier", "Send the booth design to our booth supplier."),
      T("leadApp", "Lead-scanning app ordered", "Order the app to scan leads."),
      T("catering", "Catering ordered", "Order catering."),
      T("furniture", "Furniture, power, wifi, TV and A/V ordered", "Order furniture, electricity, power, wifi, TV and A/V."),
      T("rooms", "Private meeting rooms organised", "Organise private meeting rooms at the booth or the event venue."),
      T("shipping", "Shipping to the venue and the return planned (US events only)", "Plan shipping of materials to the venue and the return shipment (US events only)."),
      T("handling", "Material handling, install and dismantle arranged", "Arrange material handling and booth install and dismantle."),
      T("app", "Event app checked", "Check the event app (if it has one)."),
      T("access", "Exhibitor access and parking checked", "Check exhibitor access and parking."),
      H("The booth"),
      { k: "number", t: "text", label: "Booth number", third: true },
      { k: "size", t: "text", label: "Dimensions", third: true },
      { k: "contractorName", t: "text", label: "Official booth contractor", third: true },
      { k: "install", t: "text", label: "Install and dismantle times", half: true },
      { k: "shippingNotes", t: "text", label: "Shipping and return", half: true },
    ],
  },
  materials: {
    fields: [
      T("brochures", "Printed product brochures ordered", "Order printed marketing product brochures."),
      T("cards", "Printed business cards created", "Create printed business cards.",
        note("How", "Follow the Business Card Guide: how to create a business card using IntelligenceBank.")),
      T("cardsShare", "Printed business cards shared with attendees and the print supplier", "Share the printed business cards with the attendees and with our print supplier."),
      T("qr", "QR business cards created", "Create QR business cards.", note("How", "Use the QR Code Generator.")),
      T("qrShare", "QR business cards shared with the attendees", "Share the QR business cards with the attendees.", email(QR_CARD_EMAIL)),
      T("giveaways", "Giveaways ordered", "Order giveaways."),
      T("lanyards", "Lanyards ordered", "Order lanyards."),
      T("clothing", "Salespeople have branded clothing", "Check that salespeople have branded shirts and clothing to wear at the event.",
        note("Who and where", "Send to Shannon Radley. Review the Branded Clothing for Business Development guide, found on The Source > Business Development > Team Site.")),
      T("videos", "Promotional videos ready for the booth TV", "Prepare promotional videos for the booth TV.", note("Where", "IntelligenceBank.")),
      T("presentation", "General event presentation created", "Create the general event presentation with all the details."),
      T("bio", "Professional biography written for the panel or speaking slot", "Create a brief professional biography (panel discussion or speaking opportunity)."),
      T("speech", "Speech prepared with the Comms team", "Prepare the speech with the Comms team (if there is a speaking opportunity)."),
      H("Links"),
      { k: "presentationUrl", t: "url", label: "Event presentation", half: true },
      { k: "videosUrl", t: "url", label: "Booth videos", half: true },
    ],
  },
  enablement: {
    fields: [
      T("campaignGuide", "Campaign code guide sent to the attendees", "Send an email to the attendees with the guide: How to attach the campaign to comms and opps.", email(CAMPAIGN_GUIDE_EMAIL)),
      T("signature", "Email signature created", "Create the email signature."),
      T("signatureShare", "Email signature guide and image shared with the attendees", "Share the email signature guide and image with the attendees by email.", email(SIGNATURE_EMAIL)),
      T("booking", "Booking with Me or event landing page created", "Create the Booking with Me or event landing page on the CargoWise website.", email(BOOKING_EMAIL, "Email to the team")),
      T("prebook", "Pre-booked meetings spreadsheet created", "Create a pre-booked meetings spreadsheet if we have a private meeting room."),
      T("edm", "EDM created and Robert Bozek briefed", "Create the EDM and brief Robert Bozek."),
      T("edmSend", "EDMs sent to schedule pre-meetings", "Send EDMs to schedule pre-meetings (Booking with Me or event landing page).",
        note("Who to send it to", "Send an email with the EDM to Robert Bozek, cc Muhammad Nawaz.")),
      T("posts", "Social posts created", "Create social posts (general, personalized, panel discussion)."),
      T("dsmn8", "Social posts scheduled in DSMN8", "Schedule social posts in DSMN8."),
      T("linkedin", "Social posts scheduled on CargoWise LinkedIn", "Schedule social posts on CargoWise LinkedIn."),
      T("dsmn8Link", "DSMN8 link shared in the Teams chat", "Share the DSMN8 link with the attendees in the Teams chat."),
      T("filming", "Venue's filming rules checked", "Check the venue's filming rules."),
      T("videoTeam", "Community content agreed with the Video team", "Reach out to the Video team to determine community content creation.",
        { label: "The two options for recording", text: COMMUNITY_CONTENT, copy: true }),
      T("filmic", "Attendees have Filmic Pro set up", "Check that attendees have installed and set up Filmic Pro on their mobile phones."),
      T("leadSetup", "Event app or lead-scanning app set up", "Set up the event app or lead-scanning app before the event and use it on site."),
      T("feedbackForm", "Event feedback form prepared", "Prepare the event feedback form."),
      T("preMeeting", "Pre-event meeting held with the attendees", "Pre-event meeting with the CargoWise attendees (Q&A)."),
      H("Links and dates"),
      { k: "bookingUrl", t: "url", label: "Booking with Me or landing page", half: true },
      { k: "dsmn8Url", t: "url", label: "DSMN8 link", half: true },
      { k: "feedbackUrl", t: "url", label: "Feedback form", half: true },
      { k: "meetingDate", t: "date", label: "Pre-event meeting", half: true },
    ],
  },
  event: {
    fields: [
      T("shareVideo", "Community content video shared with the Video team", "Share the community content video with the Video team."),
      T("uploadVideo", "Community content video uploaded to DSMN8", "Upload the community content video to DSMN8."),
      T("photoPost", "Social post with event photos created and in DSMN8", "Create a social post with event photos and upload it to DSMN8."),
      { k: "log", t: "area", label: "Notes from the event", ph: "What happened, who we met, what to follow up", rows: 4 },
    ],
  },
  post: {
    fields: [
      T("feedback", "Feedback forms shared with the attendees", "Share the feedback forms with the attendees.", email(FEEDBACK_EMAIL)),
      T("debrief", "Debrief held with the attendees", "Debrief session with the attendees."),
      T("attendeeList", "Event attendee list shared", "Share the event attendee list."),
      T("numbers", "Comm and opp numbers filled in", "Fill in the comm and opp numbers in the trade events spreadsheet."),
      T("analyse", "Event results analysed", "Analyse the event results: leads, opportunities and cost."),
      T("afterPost", "After-event social post created (DSMN8)", "Create the after-event social post (DSMN8)."),
      T("blog", "Blog written to amplify our message", "Create a blog to amplify our message after the event."),
      T("buzz", "Text for the Buzz written", "Create the text to share the event participation in the Buzz."),
      T("bigDeal", "Events blog (Big Deal) written", "Create the events blog (Big Deal)."),
      H("What we learned", "The conversations, opportunities and spend themselves are logged on the Results and Details tabs."),
      { k: "debriefDate", t: "date", label: "Debrief session", half: true },
      { k: "reportUrl", t: "url", label: "Event report (link)", half: true },
      { k: "learned", t: "area", label: "What worked, and what to do differently", rows: 3 },
    ],
  },
  close: {
    fields: [
      T("invoices", "Supplier invoices processed", "Process supplier invoices (booth, print, giveaways, brochures, lanyards): PO → goods receipt → payment → remittance advice to the organizer.",
        note("Accounting teams", "Americas: Accounts Payable North America, apna@wisetechglobal.com"),
        email(PAYMENT_EMAIL)),
      T("paid", "All supplier payments confirmed; remittance advice shared", "Confirm all supplier payments are complete and share the remittance advice with the organizer."),
      T("actual", "Actual cost recorded against the forecast", "Record the actual event cost against the forecast."),
      T("returns", "Materials returned to storage or disposed of", "Return event materials to storage or dispose of them."),
      T("rebook", "Rebooking for next year decided", "Decide whether to rebook for next year (check early-booking deadlines)."),
      H("Next year"),
      { k: "rebookDecision", t: "select", label: "Rebook for next year", opts: ["Rebook", "Don't rebook", "Undecided"], ph: "Not decided yet", half: true },
      { k: "rebookBy", t: "date", label: "Early-booking deadline", half: true },
      { k: "actualCost", t: "text", label: "Actual cost", ph: "Amount and currency, against the forecast" },
    ],
  },
};

export const TRADE_DEF: KitDef = tradeDef(
  TRADE_SECTIONS.map((s) => taskSection(s, BODIES[s.k] ?? { fields: [] })),
  KINDS,
);
