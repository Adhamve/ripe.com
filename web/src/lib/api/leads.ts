import "server-only";
import { person } from "@/db/schema";
import { iso } from "./http";

export const leadColumns = {
  id: person.id,
  kind: person.kind,
  firstName: person.firstName,
  lastName: person.lastName,
  title: person.title,
  email: person.email,
  phone: person.phone,
  street: person.street,
  city: person.city,
  status: person.status,
  fitScore: person.fitScore,
  whyNow: person.whyNow,
  nextStep: person.nextStep,
  source: person.source,
  emailStatus: person.emailStatus,
  researchStatus: person.researchStatus,
  fitReason: person.fitReason,
  createdAt: person.createdAt,
};

export function serializeLead<T extends { createdAt: Date }>(row: T) {
  return { ...row, createdAt: iso(row.createdAt) };
}
