"use server";

import { prisma, withAudit } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import {
  CANCELLABLE_STATUSES,
  CLEARANCE_TYPES,
  PERMIT_APPLICATION_TYPES,
  PERMIT_TYPES,
  evaluateClearances,
  nextSeriesNumber,
  permitExpiryFor,
  type PermitStatus,
} from "@/lib/permit/rules";
import type {
  CreatePermitInput,
  DriverOption,
  OperatorOption,
  PermitItem,
  SaveClearanceInput,
} from "./types";

type ActionResult<T = object> = ({ success: true } & T) | { success: false; error: string };

/**
 * Resolve the signed-in user. Every write in this module needs one, both for the
 * audit trail and to record who verified, issued or revoked.
 */
async function getActor() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new Error("You must be signed in to do this.");
  }
  return {
    userId: session.user.id,
    name: session.user.name || session.user.email,
    db: withAudit(session.user.id),
  };
}

function safeRevalidate() {
  try {
    revalidatePath("/mayorspermit");
  } catch {
    // Outside request context
  }
}

function toDate(value?: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

const permitInclude = {
  clearances: { orderBy: { clearanceType: "asc" as const } },
  driver: {
    select: {
      id: true,
      driverId: true,
      firstName: true,
      middleName: true,
      lastName: true,
      newFranchise: {
        select: { franchiseBodyNumber: true, mtopVehicle: { select: { plateNumber: true } } },
      },
    },
  },
  operator: { select: { id: true, operatorId: true, name: true } },
  newFranchise: {
    select: { franchiseBodyNumber: true, mtopVehicle: { select: { plateNumber: true } } },
  },
  tricycle: { select: { bodyNumber: true, plateNo: true, franchise: { select: { ownerName: true } } } },
};

function driverName(d: { firstName: string; middleName: string | null; lastName: string }) {
  return [d.firstName, d.middleName, d.lastName].filter(Boolean).join(" ");
}

/** Count UNPAID violation tickets per driver, for the payment gate. */
async function unpaidViolationsByDriver(driverIds: string[]) {
  if (driverIds.length === 0) return new Map<string, number>();
  const rows = await prisma.violation.groupBy({
    by: ["driverId"],
    where: { driverId: { in: driverIds }, status: "UNPAID" },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.driverId as string, r._count._all]));
}

/**
 * List every Mayor's permit and application. ACTIVE permits past their expiry
 * date are flipped to EXPIRED first, so the list and the counts agree.
 */
export async function getPermits(): Promise<ActionResult<{ permits: PermitItem[] }>> {
  try {
    await prisma.permit.updateMany({
      where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED" },
    });

    const rows = await prisma.permit.findMany({
      orderBy: { createdAt: "desc" },
      include: permitInclude,
    });

    const violations = await unpaidViolationsByDriver(
      rows.map((r) => r.driverId).filter((id): id is string => Boolean(id))
    );

    const permits: PermitItem[] = rows.map((p) => {
      const franchise = p.newFranchise ?? p.driver?.newFranchise ?? null;
      let permitteeName = "Unlinked permit";
      let permitteeCode: string | null = null;
      if (p.driver) {
        permitteeName = driverName(p.driver);
        permitteeCode = p.driver.driverId;
      } else if (p.operator) {
        permitteeName = p.operator.name;
        permitteeCode = p.operator.operatorId;
      } else if (p.tricycle) {
        permitteeName = p.tricycle.franchise?.ownerName ?? "Legacy tricycle permit";
        permitteeCode = `Body #${p.tricycle.bodyNumber}`;
      }

      return {
        id: p.id,
        applicationNo: p.applicationNo,
        permitNo: p.permitNo,
        permitType: p.permitType,
        applicationType: p.applicationType,
        permitYear: p.permitYear,
        status: p.status,
        issuedAt: p.issuedAt,
        expiresAt: p.expiresAt,
        feeAmount: p.feeAmount,
        orNumber: p.orNumber,
        paidAt: p.paidAt,
        issuedBy: p.issuedBy,
        revokedAt: p.revokedAt,
        revokedBy: p.revokedBy,
        revokedReason: p.revokedReason,
        remarks: p.remarks,
        createdAt: p.createdAt,
        permitteeName,
        permitteeCode,
        franchiseBodyNumber: franchise?.franchiseBodyNumber ?? null,
        plateNumber: franchise?.mtopVehicle?.plateNumber ?? p.tricycle?.plateNo ?? null,
        driverId: p.driverId,
        operatorId: p.operatorId,
        newFranchiseId: p.newFranchiseId,
        unpaidViolations: p.driverId ? violations.get(p.driverId) ?? 0 : 0,
        clearances: p.clearances,
      };
    });

    return { success: true, permits };
  } catch (error) {
    console.error("Error fetching permits:", error);
    return { success: false, error: errorMessage(error, "Failed to load permits") };
  }
}

/** Drivers and operators that can apply for a permit. */
export async function getPermitteeOptions(): Promise<
  ActionResult<{ drivers: DriverOption[]; operators: OperatorOption[] }>
> {
  try {
    const [drivers, operators] = await Promise.all([
      prisma.driver.findMany({
        where: { status: "ACTIVE" },
        orderBy: { lastName: "asc" },
        select: {
          id: true,
          driverId: true,
          firstName: true,
          middleName: true,
          lastName: true,
          licenseNo: true,
          newFranchise: { select: { franchiseBodyNumber: true } },
        },
      }),
      prisma.operator.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          operatorId: true,
          name: true,
          newFranchise: { select: { id: true, franchiseBodyNumber: true } },
        },
      }),
    ]);

    return {
      success: true,
      drivers: drivers.map((d) => ({
        id: d.id,
        driverId: d.driverId,
        name: driverName(d),
        licenseNo: d.licenseNo,
        franchiseBodyNumber: d.newFranchise?.franchiseBodyNumber ?? null,
      })),
      operators: operators.map((o) => ({
        id: o.id,
        operatorId: o.operatorId,
        name: o.name,
        franchiseBodyNumber: o.newFranchise?.franchiseBodyNumber ?? null,
        newFranchiseId: o.newFranchise?.id ?? null,
      })),
    };
  } catch (error) {
    console.error("Error fetching permittee options:", error);
    return { success: false, error: errorMessage(error, "Failed to load drivers and operators") };
  }
}

/**
 * File a new Mayor's permit application. Creates the permit in CLEARANCES_PENDING
 * with one PENDING row for each clearance type.
 */
export async function createPermitApplication(
  input: CreatePermitInput
): Promise<ActionResult<{ permitId: string }>> {
  try {
    const { db } = await getActor();

    if (!PERMIT_TYPES.includes(input.permitType)) throw new Error("Invalid permit type.");
    if (!PERMIT_APPLICATION_TYPES.includes(input.applicationType)) {
      throw new Error("Invalid application type.");
    }
    if (!Number.isInteger(input.permitYear) || input.permitYear < 2000 || input.permitYear > 2100) {
      throw new Error("Invalid permit year.");
    }

    let driverId: string | null = null;
    let operatorId: string | null = null;
    let newFranchiseId: string | null = null;

    if (input.permitType === "DRIVER") {
      if (!input.driverId) throw new Error("Select a driver.");
      const driver = await prisma.driver.findUnique({
        where: { id: input.driverId },
        select: { id: true, status: true, newFranchiseId: true },
      });
      if (!driver) throw new Error("Driver not found.");
      if (driver.status !== "ACTIVE") throw new Error(`Driver is ${driver.status.toLowerCase()}.`);
      driverId = driver.id;
      newFranchiseId = driver.newFranchiseId;
    } else {
      if (!input.operatorId) throw new Error("Select an operator.");
      const operator = await prisma.operator.findUnique({
        where: { id: input.operatorId },
        select: { id: true, newFranchise: { select: { id: true } } },
      });
      if (!operator) throw new Error("Operator not found.");
      operatorId = operator.id;
      newFranchiseId = operator.newFranchise?.id ?? null;
    }

    const duplicate = await prisma.permit.findFirst({
      where: {
        permitYear: input.permitYear,
        permitType: input.permitType,
        status: { notIn: ["CANCELLED", "REVOKED"] },
        ...(driverId ? { driverId } : { operatorId }),
      },
      select: { applicationNo: true, permitNo: true },
    });
    if (duplicate) {
      throw new Error(
        `There is already a ${input.permitYear} permit on file (${duplicate.permitNo ?? duplicate.applicationNo}).`
      );
    }

    const latest = await prisma.permit.findFirst({
      where: { applicationNo: { startsWith: `MPA-${input.permitYear}-` } },
      orderBy: { applicationNo: "desc" },
      select: { applicationNo: true },
    });
    const applicationNo = nextSeriesNumber("MPA", input.permitYear, latest?.applicationNo);

    const permit = await db.permit.create({
      data: {
        applicationNo,
        permitType: input.permitType,
        applicationType: input.applicationType,
        permitYear: input.permitYear,
        status: "CLEARANCES_PENDING",
        issuedAt: null,
        expiresAt: null,
        remarks: input.remarks?.trim() || null,
        driverId,
        operatorId,
        newFranchiseId,
        clearances: {
          create: CLEARANCE_TYPES.map((clearanceType) => ({ clearanceType })),
        },
      },
    });

    safeRevalidate();
    return { success: true, permitId: permit.id };
  } catch (error) {
    console.error("Error creating permit application:", error);
    return { success: false, error: errorMessage(error, "Failed to file the application") };
  }
}

async function getEditablePermitForClearance(clearanceId: string) {
  const clearance = await prisma.permitClearance.findUnique({
    where: { id: clearanceId },
    include: { permit: { select: { status: true } } },
  });
  if (!clearance) throw new Error("Clearance not found.");
  if (clearance.permit.status !== "CLEARANCES_PENDING") {
    throw new Error("Clearances can only be changed while the application is pending clearances.");
  }
  return clearance;
}

/** Record the details of a clearance the applicant submitted. Editing resets it to PENDING. */
export async function saveClearance(input: SaveClearanceInput): Promise<ActionResult> {
  try {
    const { db } = await getActor();
    await getEditablePermitForClearance(input.clearanceId);

    const issuedDate = toDate(input.issuedDate);
    const validUntil = toDate(input.validUntil);
    if (issuedDate && validUntil && validUntil < issuedDate) {
      throw new Error("Valid-until date is before the issue date.");
    }

    await db.permitClearance.update({
      where: { id: input.clearanceId },
      data: {
        referenceNo: input.referenceNo?.trim() || null,
        issuingOffice: input.issuingOffice?.trim() || null,
        issuedDate,
        validUntil,
        documentUrl: input.documentUrl || null,
        status: "PENDING",
        verifiedBy: null,
        verifiedAt: null,
      },
    });

    safeRevalidate();
    return { success: true };
  } catch (error) {
    console.error("Error saving clearance:", error);
    return { success: false, error: errorMessage(error, "Failed to save the clearance") };
  }
}

/** Verify or reject a recorded clearance. */
export async function reviewClearance(
  clearanceId: string,
  decision: "VERIFIED" | "REJECTED",
  remarks?: string
): Promise<ActionResult> {
  try {
    const { db, name } = await getActor();
    const clearance = await getEditablePermitForClearance(clearanceId);

    if (decision === "VERIFIED") {
      if (!clearance.referenceNo || !clearance.issuedDate) {
        throw new Error("Record the reference no. and issue date before verifying.");
      }
      if (clearance.validUntil && clearance.validUntil < new Date()) {
        throw new Error("This clearance has already expired.");
      }
    } else if (!remarks?.trim()) {
      throw new Error("Give a reason for rejecting the clearance.");
    }

    await db.permitClearance.update({
      where: { id: clearanceId },
      data: {
        status: decision,
        verifiedBy: name,
        verifiedAt: new Date(),
        remarks: remarks?.trim() || null,
      },
    });

    safeRevalidate();
    return { success: true };
  } catch (error) {
    console.error("Error reviewing clearance:", error);
    return { success: false, error: errorMessage(error, "Failed to review the clearance") };
  }
}

/** Mayor's permit fee for an application type, from the active fee rules. */
export async function getMayorsPermitFee(applicationType: string): Promise<number> {
  const rules = await prisma.feeRule.findMany({
    where: {
      isActive: true,
      applicationType,
      description: { contains: "Mayor", mode: "insensitive" },
    },
    select: { amount: true },
  });
  return rules.reduce((sum, r) => sum + r.amount, 0);
}

async function requireStatus(permitId: string, expected: PermitStatus) {
  const permit = await prisma.permit.findUnique({
    where: { id: permitId },
    include: { clearances: true },
  });
  if (!permit) throw new Error("Permit not found.");
  if (permit.status !== expected) {
    throw new Error(`This step needs the permit to be ${expected.replace(/_/g, " ").toLowerCase()}.`);
  }
  return permit;
}

/**
 * Move an application to FOR_PAYMENT. Requires a valid Barangay clearance plus a
 * valid Police or NBI clearance, and, for drivers, no UNPAID violation tickets.
 */
export async function assessPermit(permitId: string, feeAmount?: number): Promise<ActionResult> {
  try {
    const { db } = await getActor();
    const permit = await requireStatus(permitId, "CLEARANCES_PENDING");

    const evaluation = evaluateClearances(permit.clearances);
    if (!evaluation.complete) {
      throw new Error(`Still missing: ${evaluation.missing.join(", ")}.`);
    }

    if (permit.driverId) {
      const unpaid = await prisma.violation.count({
        where: { driverId: permit.driverId, status: "UNPAID" },
      });
      if (unpaid > 0) {
        throw new Error(`Driver has ${unpaid} unpaid violation ticket(s). Settle them first.`);
      }
    }

    const fee = feeAmount ?? (await getMayorsPermitFee(permit.applicationType));
    if (!Number.isFinite(fee) || fee < 0) throw new Error("Invalid fee amount.");

    await db.permit.update({
      where: { id: permitId },
      data: { status: "FOR_PAYMENT", feeAmount: fee },
    });

    safeRevalidate();
    return { success: true };
  } catch (error) {
    console.error("Error assessing permit:", error);
    return { success: false, error: errorMessage(error, "Failed to assess the permit") };
  }
}

/** Record the Treasury official receipt. */
export async function recordPermitPayment(
  permitId: string,
  orNumber: string,
  paidAt?: string
): Promise<ActionResult> {
  try {
    const { db } = await getActor();
    await requireStatus(permitId, "FOR_PAYMENT");
    if (!orNumber.trim()) throw new Error("Enter the OR number.");

    await db.permit.update({
      where: { id: permitId },
      data: { status: "PAID", orNumber: orNumber.trim(), paidAt: toDate(paidAt) ?? new Date() },
    });

    safeRevalidate();
    return { success: true };
  } catch (error) {
    console.error("Error recording payment:", error);
    return { success: false, error: errorMessage(error, "Failed to record the payment") };
  }
}

/** Issue the permit: assign MP-YYYY-XXXX and set it to expire Dec 31 of the permit year. */
export async function issuePermit(permitId: string): Promise<ActionResult<{ permitNo: string }>> {
  try {
    const { db, name } = await getActor();
    const permit = await requireStatus(permitId, "PAID");
    const year = permit.permitYear ?? new Date().getFullYear();

    const latest = await prisma.permit.findFirst({
      where: { permitNo: { startsWith: `MP-${year}-` } },
      orderBy: { permitNo: "desc" },
      select: { permitNo: true },
    });
    const permitNo = nextSeriesNumber("MP", year, latest?.permitNo);

    await db.permit.update({
      where: { id: permitId },
      data: {
        status: "ACTIVE",
        permitNo,
        issuedAt: new Date(),
        issuedBy: name,
        expiresAt: permitExpiryFor(year),
      },
    });

    safeRevalidate();
    return { success: true, permitNo };
  } catch (error) {
    console.error("Error issuing permit:", error);
    return { success: false, error: errorMessage(error, "Failed to issue the permit") };
  }
}

/** Revoke an active permit. */
export async function revokePermit(permitId: string, reason: string): Promise<ActionResult> {
  try {
    const { db, name } = await getActor();
    await requireStatus(permitId, "ACTIVE");
    if (!reason.trim()) throw new Error("Give a reason for revoking the permit.");

    await db.permit.update({
      where: { id: permitId },
      data: { status: "REVOKED", revokedAt: new Date(), revokedBy: name, revokedReason: reason.trim() },
    });

    safeRevalidate();
    return { success: true };
  } catch (error) {
    console.error("Error revoking permit:", error);
    return { success: false, error: errorMessage(error, "Failed to revoke the permit") };
  }
}

/** Cancel an application that has not been issued yet. */
export async function cancelPermitApplication(permitId: string, reason: string): Promise<ActionResult> {
  try {
    const { db } = await getActor();
    const permit = await prisma.permit.findUnique({
      where: { id: permitId },
      select: { status: true, remarks: true },
    });
    if (!permit) throw new Error("Permit not found.");
    if (!CANCELLABLE_STATUSES.includes(permit.status as PermitStatus)) {
      throw new Error("Only applications that have not been issued can be cancelled.");
    }
    if (!reason.trim()) throw new Error("Give a reason for cancelling.");

    await db.permit.update({
      where: { id: permitId },
      data: {
        status: "CANCELLED",
        remarks: [permit.remarks, `Cancelled: ${reason.trim()}`].filter(Boolean).join("\n"),
      },
    });

    safeRevalidate();
    return { success: true };
  } catch (error) {
    console.error("Error cancelling application:", error);
    return { success: false, error: errorMessage(error, "Failed to cancel the application") };
  }
}
