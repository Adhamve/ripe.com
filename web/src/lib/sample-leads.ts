import "server-only";
import type { LeadStatus } from "./lead-status";

// Made-up homeowners for trying the call board. Inserted with source "sample" and labelled in the UI.
export const SAMPLE_LEADS: {
  firstName: string;
  lastName: string;
  street: string;
  city: string;
  phone: string;
  status: LeadStatus;
  fitScore: number;
  whyNow: string;
  nextStep: string;
  facts: { statement: string; sourceLabel: string }[];
}[] = [
  {
    firstName: "Maria",
    lastName: "Lopez",
    street: "1420 Oak St",
    city: "Plano",
    phone: "(214) 555-0142",
    status: "call_today",
    fitScore: 92,
    whyNow: "Hail 1.5″ on Nov 21, and the roof is 19 years old",
    nextStep: "Call today",
    facts: [
      { statement: "1.5″ hail reported on her street on Nov 21", sourceLabel: "NOAA storm report" },
      { statement: "Roof installed in 2007", sourceLabel: "Plano roofing permit" },
    ],
  },
  {
    firstName: "James",
    lastName: "Carter",
    street: "88 Ridge Rd",
    city: "Allen",
    phone: "(214) 555-0188",
    status: "call_today",
    fitScore: 88,
    whyNow: "New owner since October, roof is 22 years old",
    nextStep: "Call today",
    facts: [
      { statement: "Home sold in October", sourceLabel: "County deed record" },
      { statement: "Roof installed in 2004", sourceLabel: "Allen roofing permit" },
    ],
  },
  {
    firstName: "Dana",
    lastName: "Brooks",
    street: "611 Maple Dr",
    city: "Frisco",
    phone: "(214) 555-0611",
    status: "new",
    fitScore: 79,
    whyNow: "Hail 1.25″, and 2 neighbors already booked",
    nextStep: "Research finishing",
    facts: [{ statement: "1.25″ hail reported nearby on Nov 21", sourceLabel: "NOAA storm report" }],
  },
  {
    firstName: "Priya",
    lastName: "Shah",
    street: "3011 Elm Ct",
    city: "Frisco",
    phone: "(214) 555-3011",
    status: "no_answer",
    fitScore: 81,
    whyNow: "A neighbor re-roofed last week",
    nextStep: "Try again tomorrow, 10:00",
    facts: [{ statement: "Roofing permit issued next door on Nov 24", sourceLabel: "Frisco permit portal" }],
  },
  {
    firstName: "Tom",
    lastName: "Becker",
    street: "57 Cedar Ln",
    city: "Plano",
    phone: "(214) 555-0057",
    status: "call_back",
    fitScore: 77,
    whyNow: "Asked for an evening call",
    nextStep: "Thu, 5:30 pm",
    facts: [{ statement: "Asked to be called after 5 pm", sourceLabel: "Call notes" }],
  },
  {
    firstName: "Linda",
    lastName: "Moore",
    street: "902 Birch Ave",
    city: "McKinney",
    phone: "(214) 555-0902",
    status: "booked",
    fitScore: 90,
    whyNow: "Roof is 24 years old, storm season",
    nextStep: "Inspection Fri, 9:00",
    facts: [{ statement: "Roof installed in 2002", sourceLabel: "McKinney roofing permit" }],
  },
  {
    firstName: "Carlos",
    lastName: "Diaz",
    street: "14 Pine St",
    city: "Allen",
    phone: "(214) 555-0014",
    status: "not_interested",
    fitScore: 64,
    whyNow: "Hail 1.0″ on Nov 21",
    nextStep: "Stopped for good",
    facts: [{ statement: "1.0″ hail reported nearby on Nov 21", sourceLabel: "NOAA storm report" }],
  },
];
