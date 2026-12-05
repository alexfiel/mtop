/**
 * lib/permit/rules.ts
 * Mayor's permit workflow rules: statuses, clearance requirements and number formats.
 * Pure functions only, so they can be used from server actions and client components.
 */

export const PERMIT_TYPES = ["DRIVER", "OPERATOR"] as const;
export type PermitType = (typeof PERMIT_TYPES)[number];

export const PERMIT_APPLICATION_TYPES = ["NEW", "RENEWAL"] as const;
export type PermitApplicationType = (typeof PERMIT_APPLICATION_TYPES)[number];

export const PERMIT_STATUSES = [
  "CLEARANCES_PENDING",
  "FOR_PAYMENT",
  "PAID",
  "ACTIVE",
  "EXPIRED",
  "REVOKED",
  "CANCELLED",
] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  CLEARANCES_PENDING: "Clearances pending",
  FOR_PAYMENT: "For payment",
  PAID: "Paid, for issuance",
  ACTIVE: "Active",
  EXPIRED: "Expired",
  REVOKED: "Revoked",
  CANCELLED: "Cancelled",
};

export const CLEARANCE_TYPES = ["BARANGAY", "POLICE", "NBI"] as const;
export type ClearanceType = (typeof CLEARANCE_TYPES)[number];

export const CLEARANCE_LABELS: Record<ClearanceType, string> = {
  BARANGAY: "Barangay clearance",
  POLICE: "Police clearance",
  NBI: "NBI clearance",
};

/** Suggested validity, in months, used to prefill "valid until" from the issue date. */
export const CLEARANCE_DEFAULT_VALIDITY_MONTHS: Record<ClearanceType, number> = {
  BARANGAY: 6,
  POLICE: 6,
  NBI: 12,
};

export type ClearanceStatus = "PENDING" | "VERIFIED" | "REJECTED";

export interface ClearanceLike {
  clearanceType: string;
  status: string;
  validUntil: Date | string | null;
}

/** Statuses from which an application can still be cancelled. */
export const CANCELLABLE_STATUSES: PermitStatus[] = ["CLEARANCES_PENDING", "FOR_PAYMENT", "PAID"];

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** A clearance counts only when it is verified and not past its validity date. */
export function isClearanceValid(c: ClearanceLike, asOf: Date = new Date()): boolean {
  if (c.status !== "VERIFIED") return false;
  if (!c.validUntil) return true;
  return new Date(c.validUntil).getTime() >= startOfDay(asOf).getTime();
}

export interface ClearanceEvaluation {
  barangay: boolean;
  policeOrNbi: boolean;
  complete: boolean;
  missing: string[];
}

/** Requirement: a valid Barangay clearance plus a valid Police OR NBI clearance. */
export function evaluateClearances(
  clearances: ClearanceLike[],
  asOf: Date = new Date()
): ClearanceEvaluation {
  const valid = (type: ClearanceType) =>
    clearances.some((c) => c.clearanceType === type && isClearanceValid(c, asOf));

  const barangay = valid("BARANGAY");
  const policeOrNbi = valid("POLICE") || valid("NBI");
  const missing: string[] = [];
  if (!barangay) missing.push("Barangay clearance");
  if (!policeOrNbi) missing.push("Police or NBI clearance");

  return { barangay, policeOrNbi, complete: barangay && policeOrNbi, missing };
}

/** An ACTIVE permit past its expiry date is shown (and stored) as EXPIRED. */
export function effectiveStatus(
  status: string,
  expiresAt: Date | string | null,
  asOf: Date = new Date()
): string {
  if (status === "ACTIVE" && expiresAt && new Date(expiresAt).getTime() < asOf.getTime()) {
    return "EXPIRED";
  }
  return status;
}

/** Mayor's permits run for the calendar year: they expire Dec 31 of the permit year. */
export function permitExpiryFor(year: number): Date {
  return new Date(year, 11, 31, 23, 59, 59, 999);
}

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

/** Next number in a PREFIX-YYYY-0001 series, given the latest number already used. */
export function nextSeriesNumber(prefix: string, year: number, latest: string | null | undefined) {
  const base = `${prefix}-${year}-`;
  if (!latest || !latest.startsWith(base)) return `${base}0001`;
  const seq = parseInt(latest.slice(base.length), 10);
  const next = isNaN(seq) ? 1 : seq + 1;
  return `${base}${String(next).padStart(4, "0")}`;
}
