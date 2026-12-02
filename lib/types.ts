// Shared contracts (Phase 0). All agents import from here; no agent edits this file.

export type Role = "user" | "assistant";

export interface Message {
  role: Role;
  content: string;
}

// Schools with a section in the policy library (content/corpus/<id>.md). To add one: write
// its corpus file, add it here, then rebuild the search index (npm run rag:build).
export type School =
  | "stanford"
  // University of California (all follow the systemwide UC SVSH policy: uc-systemwide.md)
  | "berkeley"
  | "ucla"
  | "ucsd"
  | "ucdavis"
  | "uci"
  | "ucsb"
  | "ucsc"
  | "ucr"
  | "ucmerced"
  // Ivy League
  | "brown"
  | "columbia"
  | "cornell"
  | "dartmouth"
  | "harvard"
  | "penn"
  | "princeton"
  | "yale";

export type SchoolGroup = "uc" | "ivy" | "other";

export interface SchoolInfo {
  id: School;
  name: string;
  group: SchoolGroup;
  /** The school's Title IX office, linked from its policy page. */
  office: { label: string; url: string };
}

export const SCHOOL_GROUPS: { id: SchoolGroup; name: string }[] = [
  { id: "uc", name: "University of California" },
  { id: "ivy", name: "Ivy League" },
  { id: "other", name: "Other schools" },
];

export const SCHOOLS: SchoolInfo[] = [
  {
    id: "stanford",
    name: "Stanford University",
    group: "other",
    office: { label: "Stanford's SHARE Title IX Office", url: "https://titleix.stanford.edu/" },
  },
  {
    id: "berkeley",
    name: "UC Berkeley",
    group: "uc",
    office: {
      label: "UC Berkeley's Office for the Prevention of Harassment & Discrimination (OPHD)",
      url: "https://ophd.berkeley.edu/",
    },
  },
  { id: "ucla", name: "UCLA", group: "uc", office: { label: "UCLA's Title IX / Civil Rights Office", url: "https://sexualharassment.ucla.edu/" } },
  { id: "ucsd", name: "UC San Diego", group: "uc", office: { label: "UC San Diego's Office for the Prevention of Harassment & Discrimination (OPHD)", url: "https://ophd.ucsd.edu/" } },
  { id: "ucdavis", name: "UC Davis", group: "uc", office: { label: "UC Davis's Harassment & Discrimination Assistance and Prevention Program (HDAPP)", url: "https://hdapp.ucdavis.edu/" } },
  { id: "uci", name: "UC Irvine", group: "uc", office: { label: "UC Irvine's Office of Equal Opportunity and Diversity (OEOD)", url: "https://www.oeod.uci.edu" } },
  { id: "ucsb", name: "UC Santa Barbara", group: "uc", office: { label: "UC Santa Barbara's Title IX Compliance & Discrimination and Harassment Prevention Office", url: "https://titleix-dhp.ucsb.edu/" } },
  { id: "ucsc", name: "UC Santa Cruz", group: "uc", office: { label: "UC Santa Cruz's Title IX Office", url: "https://titleix.ucsc.edu/" } },
  { id: "ucr", name: "UC Riverside", group: "uc", office: { label: "UC Riverside's Office of Civil Rights (Title IX)", url: "https://titleix.ucr.edu/contact-us" } },
  { id: "ucmerced", name: "UC Merced", group: "uc", office: { label: "UC Merced's Office for the Prevention of Harassment & Discrimination (OPHD)", url: "https://ophd.ucmerced.edu/" } },
  { id: "brown", name: "Brown University", group: "ivy", office: { label: "Brown's Title IX and Gender Equity Office", url: "https://campus-life.brown.edu/equity-compliance-reporting/title-ix" } },
  { id: "columbia", name: "Columbia University", group: "ivy", office: { label: "Columbia's Office of Institutional Equity", url: "https://institutionalequity.columbia.edu/" } },
  {
    id: "cornell",
    name: "Cornell University",
    group: "ivy",
    office: { label: "Cornell's Title IX office", url: "https://titleix.cornell.edu/" },
  },
  { id: "dartmouth", name: "Dartmouth College", group: "ivy", office: { label: "Dartmouth's Office of Equal Opportunity, Accessibility, and Title IX", url: "https://eoatix.dartmouth.edu/support-services/sexual-respect-and-title-ix/get-help-now" } },
  { id: "harvard", name: "Harvard University", group: "ivy", office: { label: "Harvard's University Title IX policies (CSNDR)", url: "https://csndr.harvard.edu/university-title-ix-policies" } },
  { id: "penn", name: "University of Pennsylvania", group: "ivy", office: { label: "Penn's Center for Civil Rights (Title IX)", url: "https://centerforcivilrights.upenn.edu/" } },
  { id: "princeton", name: "Princeton University", group: "ivy", office: { label: "Princeton's Sexual Misconduct & Title IX site", url: "https://sexualmisconduct.princeton.edu/" } },
  { id: "yale", name: "Yale University", group: "ivy", office: { label: "Yale's Title IX Office", url: "https://titleix.yale.edu/" } },
];

/** Request body for POST /api/chat (client -> server). */
export interface ChatRequest {
  messages: Message[];
  school?: School;
}

/** Response body from POST /api/chat (server -> client). */
export interface ChatResponse {
  reply: string;
}

// ----- Data shapes consumed by Agents B & C (static data files) -----

export interface Hotline {
  name: string;
  /** How to reach them — drives the tel:/sms: anchor rendering. */
  kind: "call" | "text";
  /** E.164-ish phone for `tel:` or the short code for `sms:`. */
  contact: string;
  /** For text lines: the keyword to send (e.g. "HOME"). */
  smsBody?: string;
  description: string;
  available?: string; // e.g. "24/7"
}

export interface LegalAidOrg {
  name: string;
  url: string;
  description: string;
  phone?: string;
}

export interface ConsultationPrompt {
  category: string;
  questions: string[];
}
