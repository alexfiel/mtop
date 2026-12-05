"use server";

import { prisma, withAudit } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import {
  SETTLED_VIOLATION_STATUSES,
  SettledViolationStatus,
  findUnsettledViolationsForFranchise,
  isUnsettledViolationStatus,
} from "@/lib/violations";

type ActionResult = { success: true } | { success: false; error: string };

async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new Error("You must be signed in to do this.");
  }
  return session.user;
}

function prismaCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function revalidateViolationViews() {
  revalidatePath("/violations");
  revalidatePath("/");
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getViolations() {
  return prisma.violation.findMany({
    include: {
      type: true,
      driver: {
        select: {
          id: true,
          driverId: true,
          firstName: true,
          lastName: true,
          licenseNo: true,
          operator: { select: { name: true } },
        },
      },
      tricycle: { select: { id: true, plateNo: true, bodyNumber: true } },
    },
    orderBy: { issuedAt: "desc" },
  });
}

export async function getViolationTypes() {
  return prisma.violationType.findMany({
    include: { _count: { select: { violations: true } } },
    orderBy: { code: "asc" },
  });
}

export async function getViolationOffenders() {
  const [drivers, tricycles] = await Promise.all([
    prisma.driver.findMany({
      select: { id: true, driverId: true, firstName: true, lastName: true, licenseNo: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.tricycle.findMany({
      select: { id: true, plateNo: true, bodyNumber: true },
      orderBy: { plateNo: "asc" },
    }),
  ]);
  return { drivers, tricycles };
}

/** Unsettled violations for a franchise, used by the City Traffic clearance step. */
export async function getUnsettledViolationsForFranchiseAction(newFranchiseId: string) {
  try {
    const violations = await findUnsettledViolationsForFranchise(newFranchiseId);
    return {
      success: true as const,
      violations: violations.map((v) => ({
        id: v.id,
        ticketNo: v.ticketNo,
        status: v.status,
        issuedAt: v.issuedAt.toISOString(),
        code: v.type.code,
        description: v.type.description,
        fineAmount: v.type.fineAmount,
        offender: v.driver
          ? `${v.driver.firstName} ${v.driver.lastName}`
          : v.tricycle
          ? `Plate ${v.tricycle.plateNo}`
          : "Unknown",
      })),
    };
  } catch (error) {
    console.error("Error checking franchise violations:", error);
    return { success: false as const, error: "Could not check the violation registry." };
  }
}

// ---------------------------------------------------------------------------
// Violation types
// ---------------------------------------------------------------------------

export async function saveViolationType(input: {
  id?: string;
  code: string;
  description: string;
  fineAmount: number;
}): Promise<ActionResult> {
  try {
    const user = await requireSession();
    const code = input.code.trim().toUpperCase();
    const description = input.description.trim();

    if (!code || !description) {
      return { success: false, error: "Code and description are required." };
    }
    if (!Number.isFinite(input.fineAmount) || input.fineAmount < 0) {
      return { success: false, error: "Fine amount must be zero or more." };
    }

    const db = withAudit(user.id);
    const data = { code, description, fineAmount: input.fineAmount };
    if (input.id) {
      await db.violationType.update({ where: { id: input.id }, data });
    } else {
      await db.violationType.create({ data });
    }
    revalidateViolationViews();
    return { success: true };
  } catch (error: unknown) {
    if (prismaCode(error) === "P2002") {
      return { success: false, error: "A violation type with this code already exists." };
    }
    return { success: false, error: errorMessage(error, "Failed to save violation type.") };
  }
}

export async function deleteViolationType(id: string): Promise<ActionResult> {
  try {
    const user = await requireSession();
    const used = await prisma.violation.count({ where: { violationTypeId: id } });
    if (used > 0) {
      return {
        success: false,
        error: `This type is used by ${used} ticket(s) and can't be deleted.`,
      };
    }
    await withAudit(user.id).violationType.delete({ where: { id } });
    revalidateViolationViews();
    return { success: true };
  } catch (error: unknown) {
    return { success: false, error: errorMessage(error, "Failed to delete violation type.") };
  }
}

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

async function nextTicketNo() {
  const year = new Date().getFullYear();
  const prefix = `TV-${year}-`;
  const last = await prisma.violation.findFirst({
    where: { ticketNo: { startsWith: prefix } },
    orderBy: { ticketNo: "desc" },
    select: { ticketNo: true },
  });
  const lastSeq = last ? parseInt(last.ticketNo.slice(prefix.length), 10) : 0;
  const seq = Number.isFinite(lastSeq) ? lastSeq + 1 : 1;
  return `${prefix}${String(seq).padStart(5, "0")}`;
}

export async function recordViolation(input: {
  ticketNo?: string;
  violationTypeId: string;
  driverId?: string | null;
  tricycleId?: string | null;
  issuedAt?: string;
  remarks?: string;
}): Promise<ActionResult & { ticketNo?: string }> {
  try {
    const user = await requireSession();

    if (!input.violationTypeId) {
      return { success: false, error: "Choose a violation type." };
    }
    if (!input.driverId && !input.tricycleId) {
      return { success: false, error: "Choose the driver or the tricycle being cited." };
    }

    const issuedAt = input.issuedAt ? new Date(input.issuedAt) : new Date();
    if (Number.isNaN(issuedAt.getTime())) {
      return { success: false, error: "The date of the violation is not valid." };
    }
    if (issuedAt.getTime() > Date.now() + 60_000) {
      return { success: false, error: "The date of the violation can't be in the future." };
    }

    const ticketNo = input.ticketNo?.trim() || (await nextTicketNo());

    await withAudit(user.id).violation.create({
      data: {
        ticketNo,
        violationTypeId: input.violationTypeId,
        driverId: input.driverId || null,
        tricycleId: input.tricycleId || null,
        issuedAt,
        remarks: input.remarks?.trim() || null,
        status: "UNPAID",
      },
    });

    revalidateViolationViews();
    return { success: true, ticketNo };
  } catch (error: unknown) {
    if (prismaCode(error) === "P2002") {
      return { success: false, error: "That ticket number is already on record." };
    }
    return { success: false, error: errorMessage(error, "Failed to record violation.") };
  }
}

export async function settleViolation(input: {
  id: string;
  status: SettledViolationStatus;
  reference: string;
  note?: string;
}): Promise<ActionResult> {
  try {
    const user = await requireSession();

    if (!(SETTLED_VIOLATION_STATUSES as readonly string[]).includes(input.status)) {
      return { success: false, error: "Unknown settlement status." };
    }
    const reference = input.reference.trim();
    if (!reference) {
      return {
        success: false,
        error:
          input.status === "PAID"
            ? "Enter the Official Receipt (OR) number."
            : "Enter the reference for the settlement (e.g. order or memo number).",
      };
    }

    const violation = await prisma.violation.findUnique({ where: { id: input.id } });
    if (!violation) {
      return { success: false, error: "Violation not found." };
    }
    if (!isUnsettledViolationStatus(violation.status)) {
      return { success: false, error: `Ticket ${violation.ticketNo} is already ${violation.status}.` };
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const label = input.status === "PAID" ? `Paid, OR ${reference}` : `Settled, ref ${reference}`;
    const line = `[${stamp}] ${label} by ${user.name || "officer"}${
      input.note?.trim() ? `: ${input.note.trim()}` : ""
    }`;

    await withAudit(user.id).violation.update({
      where: { id: input.id },
      data: {
        status: input.status,
        remarks: violation.remarks ? `${violation.remarks}\n${line}` : line,
      },
    });

    revalidateViolationViews();
    return { success: true };
  } catch (error: unknown) {
    return { success: false, error: errorMessage(error, "Failed to settle violation.") };
  }
}
