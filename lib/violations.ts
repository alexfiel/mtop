/**
 * lib/violations.ts
 * Shared traffic violation helpers used by the Violations page and the
 * City Traffic (CTMO) clearance step.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Statuses that still block a traffic clearance. */
export const UNSETTLED_VIOLATION_STATUSES = ["UNPAID", "PENDING"] as const;

/** Statuses that close a violation. PAID = fine paid (OR issued), SETTLED = resolved without payment (e.g. contested, waived). */
export const SETTLED_VIOLATION_STATUSES = ["PAID", "SETTLED"] as const;

export type SettledViolationStatus = (typeof SETTLED_VIOLATION_STATUSES)[number];

export function isUnsettledViolationStatus(status: string) {
  return (UNSETTLED_VIOLATION_STATUSES as readonly string[]).includes(status);
}

/**
 * Finds every unsettled violation tied to a franchise: tickets issued to its
 * operator's drivers, to drivers attached to the franchise, or to a tricycle
 * carrying the franchise vehicle's plate number.
 */
export async function findUnsettledViolationsForFranchise(newFranchiseId: string) {
  const franchise = await prisma.newFranchise.findUnique({
    where: { id: newFranchiseId },
    select: {
      operatorId: true,
      mtopVehicle: { select: { plateNumber: true } },
    },
  });

  if (!franchise) return [];

  const plate = franchise.mtopVehicle?.plateNumber?.trim();

  const matchers: Prisma.ViolationWhereInput[] = [
    { driver: { newFranchiseId } },
  ];
  if (franchise.operatorId) {
    matchers.push({ driver: { operatorId: franchise.operatorId } });
  }
  if (plate) {
    matchers.push({ tricycle: { plateNo: { equals: plate, mode: "insensitive" } } });
  }

  return prisma.violation.findMany({
    where: {
      status: { in: [...UNSETTLED_VIOLATION_STATUSES] },
      OR: matchers,
    },
    include: {
      type: true,
      driver: { select: { id: true, firstName: true, lastName: true, licenseNo: true } },
      tricycle: { select: { id: true, plateNo: true, bodyNumber: true } },
    },
    orderBy: { issuedAt: "desc" },
  });
}

/** Same lookup, starting from a franchise application. */
export async function findUnsettledViolationsForApplication(applicationId: string) {
  const application = await prisma.franchiseApplication.findUnique({
    where: { id: applicationId },
    select: { newFranchiseId: true },
  });
  if (!application?.newFranchiseId) return [];
  return findUnsettledViolationsForFranchise(application.newFranchiseId);
}
