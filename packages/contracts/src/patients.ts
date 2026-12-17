import { z } from "zod";

const name = z
  .string()
  .trim()
  .min(1, "Required")
  .max(100, "At most 100 characters");

/** Latest calendar date anywhere on Earth (UTC+14), so a birth "today" is valid in every time zone. */
function latestDateOnEarth(now = Date.now()): string {
  return new Date(now + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const PatientInput = z.strictObject({
  firstName: name,
  lastName: name,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "At most 254 characters")
    .pipe(z.email("Enter a valid email")),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{1,14}$/, "Use international format, e.g. +14155550123"),
  // z.iso.date() checks the calendar (Feb 29 only in leap years); the bounds compare ISO strings.
  dob: z.iso
    .date({ error: "Use the format YYYY-MM-DD", abort: true })
    .refine((d) => d >= "1900-01-01", "Must be on or after 1900-01-01")
    .refine((d) => d <= latestDateOnEarth(), "Cannot be in the future"),
});
export type PatientInput = z.infer<typeof PatientInput>;

export const Patient = z.object({
  id: z.guid(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phoneNumber: z.string(),
  dob: z.iso.date(),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Patient = z.infer<typeof Patient>;

export const SORTABLE = ["lastName", "firstName", "dob", "createdAt"] as const;
export type SortField = (typeof SORTABLE)[number];

export const ListPatientsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z
    .string()
    .trim()
    .max(100, "At most 100 characters")
    .refine(
      (s) => s.split(/\s+/).filter(Boolean).length <= 5,
      "At most 5 search terms",
    )
    .transform((s) => (s === "" ? undefined : s))
    .optional(),
  sortBy: z.enum(SORTABLE).default("lastName"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export type ListPatientsQuery = z.infer<typeof ListPatientsQuery>;

export const ListPatientsResponse = z.object({
  data: z.array(Patient),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
});
export type ListPatientsResponse = z.infer<typeof ListPatientsResponse>;

export const PatientId = z.guid();
