// The orientation: every section and field of the Sales Playbook.
// Section editors, the interview, readiness and the AI drafter are all driven from this file.

export type SectionKey =
  | "customers"
  | "offer"
  | "buyers"
  | "proof"
  | "triggers"
  | "objections"
  | "voice"
  | "conversion"
  | "dnc";

export type ItemField = {
  key: string;
  label: string;
  kind: "text" | "longtext" | "select";
  options?: string[];
  placeholder?: string;
};

export type FieldDef = {
  key: string;
  section: SectionKey;
  label: string;
  type: "text" | "longtext" | "list" | "items";
  required?: boolean;
  minItems?: number;
  hint?: string;
  placeholder?: string;
  /** Asked in the interview when the field is missing or only inferred. */
  question: string;
  /** One line on why it matters, shown under the question. */
  why: string;
  /** What the AI drafter should look for. */
  aiGuide: string;
  itemFields?: ItemField[];
  /** Singular noun for one item, e.g. "customer". */
  itemNoun?: string;
};

export type SectionDef = {
  key: SectionKey;
  title: string;
  question: string;
  summary: string;
};

export const SECTIONS: SectionDef[] = [
  { key: "customers", title: "Ideal customers", question: "Who buys, and who should we never chase?", summary: "Your best customers, bad fits, and the filters that find more like them." },
  { key: "offer", title: "Offerings", question: "What exactly are we selling?", summary: "Each product or service, the problem it solves, and what it costs." },
  { key: "buyers", title: "Buying committee", question: "Who signs, who uses it, who blocks it?", summary: "The people to reach at each customer, and what they care about." },
  { key: "proof", title: "Proof", question: "What can we truthfully cite?", summary: "Results, case studies and testimonials, with permission for each." },
  { key: "triggers", title: "Triggers & angles", question: "What makes someone need you now?", summary: "Events that create urgency, and what to say when you see one." },
  { key: "objections", title: "Objections & competitors", question: "Why do deals stall, and what do you say?", summary: "Real objections with your real answers, and how you compare." },
  { key: "voice", title: "Voice & rules", question: "How should it sound, and what must it never say?", summary: "Language, tone, sender, and claims that are off-limits." },
  { key: "conversion", title: "Conversion", question: "What counts as a win?", summary: "The ask, what makes a lead qualified, and how meetings get booked." },
  { key: "dnc", title: "Do-not-contact", question: "Who is off-limits?", summary: "Customers, competitors and partners that must never be contacted." },
];

export const FIELDS: FieldDef[] = [
  // Ideal customers
  {
    key: "customers.best",
    section: "customers",
    label: "Best customers",
    type: "items",
    required: true,
    minItems: 2,
    itemNoun: "customer",
    hint: "Real customers you would love ten more of. Add their website so we can study what they have in common.",
    question: "Who are two or three of your best customers?",
    why: "Real examples beat descriptions. We find more companies like them.",
    aiGuide: "Named customers or clients the sources mention (logos, case studies, testimonials, 'trusted by'). Never invent a name. 'why' is what the source says about them.",
    itemFields: [
      { key: "name", label: "Name", kind: "text", placeholder: "e.g. Lone Star Distribution" },
      { key: "website", label: "Website", kind: "text", placeholder: "lonestar.com" },
      { key: "why", label: "Why they're a great customer", kind: "longtext" },
    ],
  },
  {
    key: "customers.badFits",
    section: "customers",
    label: "Bad fits",
    type: "items",
    itemNoun: "bad fit",
    hint: "Customers who churned, complained, or cost more than they paid.",
    question: "Which customers turned out to be a bad fit, and why?",
    why: "Knowing who to avoid saves your callers' time.",
    aiGuide: "Rarely stated in public material. Only include if a source clearly describes customers the company does not serve well.",
    itemFields: [
      { key: "name", label: "Name or type", kind: "text" },
      { key: "website", label: "Website", kind: "text" },
      { key: "why", label: "What went wrong", kind: "longtext" },
    ],
  },
  {
    key: "customers.profile",
    section: "customers",
    label: "Ideal customer in a sentence",
    type: "longtext",
    required: true,
    placeholder: "e.g. Homeowners in North Texas with roofs over 15 years old, in neighborhoods hit by recent hail.",
    question: "Describe your ideal customer in one or two sentences.",
    why: "This is the brief every search and every message starts from.",
    aiGuide: "One or two sentences describing who the company serves best, based on the sources.",
  },
  {
    key: "customers.industries",
    section: "customers",
    label: "Industries or segments",
    type: "list",
    required: true,
    hint: "One per line. For homeowners, use segments like 'single-family homes'.",
    question: "Which industries or segments do you sell to?",
    why: "This becomes the first filter when we search for leads.",
    aiGuide: "Industries, verticals or customer segments served. Short labels of a few words.",
  },
  {
    key: "customers.regions",
    section: "customers",
    label: "Regions",
    type: "list",
    required: true,
    hint: "Countries, states, cities or service areas. One per line.",
    question: "Where are your customers?",
    why: "We only look for leads where you can actually serve them.",
    aiGuide: "Countries, regions, cities or service areas the company serves.",
  },
  {
    key: "customers.size",
    section: "customers",
    label: "Size",
    type: "text",
    placeholder: "e.g. 20–500 employees, or homes over 2,000 sq ft",
    question: "What size are your best customers?",
    why: "Too small and they can't buy; too big and the deal stalls.",
    aiGuide: "Company size (employees, revenue, locations) or home profile, only if the sources indicate it.",
  },
  {
    key: "customers.mustHaves",
    section: "customers",
    label: "Must-haves",
    type: "list",
    hint: "Things a lead must have to be worth calling. One per line.",
    question: "What must a lead have before it's worth calling?",
    why: "These turn a long list into a short, good one.",
    aiGuide: "Conditions a prospect must meet (for example uses a certain system, owns their home, has several locations).",
  },
  {
    key: "customers.disqualifiers",
    section: "customers",
    label: "Disqualifiers",
    type: "list",
    hint: "Anything that rules a lead out. One per line.",
    question: "What rules a lead out straight away?",
    why: "So nobody wastes a call on someone you can't help.",
    aiGuide: "Conditions that rule a prospect out, only if stated or strongly implied.",
  },

  // Offerings
  {
    key: "offer.summary",
    section: "offer",
    label: "What you sell, in a paragraph",
    type: "longtext",
    required: true,
    question: "In one paragraph, what do you sell and to whom?",
    why: "The writer uses this to explain you in a sentence that sounds human.",
    aiGuide: "A plain-language paragraph: what the company sells, to whom, and the main result. No slogans.",
  },
  {
    key: "offer.offerings",
    section: "offer",
    label: "Products and services",
    type: "items",
    required: true,
    minItems: 1,
    itemNoun: "offering",
    question: "What are your main products or services?",
    why: "Campaigns are aimed at one offering, so each needs its own story.",
    aiGuide: "Each distinct product or service. Leave a key empty when the sources don't say; never guess prices.",
    itemFields: [
      { key: "name", label: "Name", kind: "text" },
      { key: "problem", label: "Problem it solves", kind: "longtext" },
      { key: "outcome", label: "Outcome, with numbers if you have them", kind: "longtext" },
      { key: "pricing", label: "Pricing model", kind: "text", placeholder: "e.g. per inspection, monthly per seat" },
      { key: "dealSize", label: "Typical deal size", kind: "text" },
      { key: "salesCycle", label: "Typical sales cycle", kind: "text", placeholder: "e.g. 2 weeks" },
      { key: "notFor", label: "Who it's not for", kind: "longtext" },
    ],
  },

  // Buying committee
  {
    key: "buyers.roles",
    section: "buyers",
    label: "People to reach",
    type: "items",
    required: true,
    minItems: 1,
    itemNoun: "role",
    question: "Who makes the decision, and who else is involved?",
    why: "We search for these titles and write to what each one cares about.",
    aiGuide: "Roles or job titles the company sells to, from the sources. For homeowners, the homeowner is the decision maker.",
    itemFields: [
      { key: "role", label: "Role in the deal", kind: "select", options: ["Decision maker", "Champion", "User", "Blocker"] },
      { key: "titles", label: "Titles to search for", kind: "text", placeholder: "e.g. Operations Director, Head of Ops" },
      { key: "caresAbout", label: "What they care about", kind: "longtext" },
      { key: "measuredOn", label: "What they're measured on", kind: "text" },
    ],
  },

  // Proof
  {
    key: "proof.items",
    section: "proof",
    label: "Proof points",
    type: "items",
    itemNoun: "proof point",
    hint: "Only what you can truthfully say. Set permission for each one.",
    question: "What results or customer stories can we mention?",
    why: "One real result makes a message believable. Messages may only cite these.",
    aiGuide: "Case studies, measurable results, testimonials, logos or awards stated in the sources, with the metric exactly as written. Set permission to 'Name them publicly' only if the source names the customer publicly.",
    itemFields: [
      { key: "type", label: "Type", kind: "select", options: ["Case study", "Result", "Testimonial", "Customer logo", "Award"] },
      { key: "title", label: "Headline", kind: "text" },
      { key: "metric", label: "The number", kind: "text", placeholder: "e.g. 70% faster stock counts" },
      { key: "detail", label: "Details", kind: "longtext" },
      { key: "permission", label: "Can we name them?", kind: "select", options: ["Name them publicly", "Anonymize", "Internal only"] },
    ],
  },

  // Triggers
  {
    key: "triggers.events",
    section: "triggers",
    label: "Buying triggers",
    type: "items",
    itemNoun: "trigger",
    question: "What events make a customer need you right now?",
    why: "A real reason to call today beats a generic pitch every time.",
    aiGuide: "Events or situations that create urgency for this offer (a storm, a new location, hiring, regulation, growth). Mark as inferred unless a source says it.",
    itemFields: [
      { key: "event", label: "Event", kind: "text", placeholder: "e.g. Hail in their zip code" },
      { key: "why", label: "Why it creates urgency", kind: "longtext" },
      { key: "angle", label: "What to say when you see it", kind: "longtext" },
    ],
  },
  {
    key: "triggers.fallback",
    section: "triggers",
    label: "Fallback angle",
    type: "longtext",
    question: "When there's no specific trigger, what's your best reason to talk?",
    why: "Used when research finds nothing timely about a lead.",
    aiGuide: "The strongest general reason to talk, based on the main value of the offer.",
  },

  // Objections & competitors
  {
    key: "objections.items",
    section: "objections",
    label: "Objections and your answers",
    type: "items",
    itemNoun: "objection",
    question: "What objections do you hear, and what do you say back?",
    why: "The reply assistant answers with your words, not invented ones.",
    aiGuide: "Common objections and answers, only if the sources (FAQ, sales material) address them.",
    itemFields: [
      { key: "objection", label: "Objection", kind: "text" },
      { key: "answer", label: "Your answer", kind: "longtext" },
    ],
  },
  {
    key: "objections.competitors",
    section: "objections",
    label: "Competitors and alternatives",
    type: "items",
    itemNoun: "competitor",
    question: "Who else do customers consider, and how do you compare?",
    why: "So messages can position you without naming names unfairly.",
    aiGuide: "Competitors or alternatives the sources mention or compare against.",
    itemFields: [
      { key: "name", label: "Name", kind: "text" },
      { key: "whyWeWin", label: "Why you win", kind: "longtext" },
      { key: "whyWeLose", label: "Why you lose", kind: "longtext" },
    ],
  },
  {
    key: "objections.statusQuo",
    section: "objections",
    label: "What they do today instead",
    type: "longtext",
    question: "What do customers do today instead of buying from you?",
    why: "Often the real competitor is doing nothing, or a spreadsheet.",
    aiGuide: "The status quo or do-it-yourself alternative, if the sources describe it.",
  },

  // Voice
  {
    key: "voice.languages",
    section: "voice",
    label: "Languages",
    type: "list",
    required: true,
    hint: "Include the dialect where it matters, e.g. Gulf Arabic, US English.",
    question: "Which languages should we write and speak in?",
    why: "Messages in the right language and dialect get answered.",
    aiGuide: "Languages the company communicates in, from the sources' language and markets.",
  },
  {
    key: "voice.tone",
    section: "voice",
    label: "Tone",
    type: "longtext",
    required: true,
    placeholder: "e.g. Friendly and direct, like a neighbor who knows roofs. No hype.",
    question: "How should your messages sound?",
    why: "The writer follows this for every message and call opener.",
    aiGuide: "The company's tone of voice as shown in its own writing.",
  },
  {
    key: "voice.sender",
    section: "voice",
    label: "Who messages come from",
    type: "text",
    placeholder: "e.g. Sam Kerr, Inspections Coordinator",
    question: "Who should messages come from? Name and title.",
    why: "A real person gets replies; a brand rarely does.",
    aiGuide: "Leave empty unless the sources name a sales or contact person.",
  },
  {
    key: "voice.banned",
    section: "voice",
    label: "Never say",
    type: "list",
    hint: "Claims, words or promises that are off-limits. One per line.",
    question: "Is there anything we must never claim or say?",
    why: "Protects your reputation and keeps you compliant.",
    aiGuide: "Leave empty unless the sources state restrictions or disclaimers.",
  },
  {
    key: "voice.compliance",
    section: "voice",
    label: "Compliance notes",
    type: "longtext",
    question: "Any legal or compliance rules we should follow?",
    why: "For example licensing statements, or rules about calling hours.",
    aiGuide: "Licenses, certifications or regulatory statements the sources mention.",
  },

  // Conversion
  {
    key: "conversion.cta",
    section: "conversion",
    label: "The ask",
    type: "text",
    required: true,
    placeholder: "e.g. A free 20-minute roof inspection",
    question: "What do you ask a lead to do?",
    why: "Every sequence ends with this ask.",
    aiGuide: "The offer or call to action the company uses (free inspection, demo, consultation, quote).",
  },
  {
    key: "conversion.qualified",
    section: "conversion",
    label: "What makes a lead qualified",
    type: "list",
    required: true,
    hint: "The checks a lead must pass before a meeting counts. One per line.",
    question: "What makes a lead qualified enough to book?",
    why: "So booked meetings are real opportunities, not wasted trips.",
    aiGuide: "Qualification criteria, only if the sources state them; otherwise infer from the offer and mark inferred.",
  },
  {
    key: "conversion.meeting",
    section: "conversion",
    label: "Meeting type and length",
    type: "text",
    placeholder: "e.g. On-site inspection, 30 minutes",
    question: "What kind of meeting gets booked, and how long is it?",
    why: "Callers set the right expectation on the phone.",
    aiGuide: "The meeting format and length if stated.",
  },
  {
    key: "conversion.owner",
    section: "conversion",
    label: "Who takes the meeting",
    type: "text",
    question: "Who takes the meeting?",
    why: "So callers can say who will show up.",
    aiGuide: "Leave empty unless the sources say who meets prospects.",
  },
  {
    key: "conversion.bookingLink",
    section: "conversion",
    label: "Booking link",
    type: "text",
    placeholder: "https://",
    question: "Do you have a booking link?",
    why: "Lets the reply assistant send a time straight away.",
    aiGuide: "A booking or scheduling URL if one appears in the sources.",
  },

  // Do-not-contact
  {
    key: "dnc.policy",
    section: "dnc",
    label: "Who must never be contacted",
    type: "longtext",
    required: true,
    placeholder: "e.g. Current customers, open deals, competitors, and our two referral partners.",
    question: "Who must we never contact?",
    why: "Contacting an existing customer or partner by mistake is costly.",
    aiGuide: "Leave empty. A person must answer this one.",
  },
  {
    key: "dnc.companies",
    section: "dnc",
    label: "Specific companies or domains",
    type: "list",
    hint: "One per line. Customer lists can be imported from your CRM later.",
    question: "Any specific companies or domains to exclude?",
    why: "These are removed before any lead reaches a caller.",
    aiGuide: "Leave empty.",
  },
];

export const FIELD_BY_KEY = new Map(FIELDS.map((f) => [f.key, f]));
export const FIELD_KEYS = FIELDS.map((f) => f.key) as [string, ...string[]];

export function fieldsOf(section: SectionKey) {
  return FIELDS.filter((f) => f.section === section);
}

export function sectionOf(key: string): SectionDef | undefined {
  return SECTIONS.find((s) => s.key === key);
}

export function isSectionKey(value: string): value is SectionKey {
  return SECTIONS.some((s) => s.key === value);
}
