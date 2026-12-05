import type { ClearanceType, PermitApplicationType, PermitType } from "@/lib/permit/rules";

export interface PermitClearanceItem {
  id: string;
  permitId: string;
  clearanceType: string;
  referenceNo: string | null;
  issuingOffice: string | null;
  issuedDate: Date | string | null;
  validUntil: Date | string | null;
  documentUrl: string | null;
  status: string; // PENDING, VERIFIED, REJECTED
  verifiedBy: string | null;
  verifiedAt: Date | string | null;
  remarks: string | null;
}

export interface PermitItem {
  id: string;
  applicationNo: string | null;
  permitNo: string | null;
  permitType: string;
  applicationType: string;
  permitYear: number | null;
  status: string;
  issuedAt: Date | string | null;
  expiresAt: Date | string | null;
  feeAmount: number;
  orNumber: string | null;
  paidAt: Date | string | null;
  issuedBy: string | null;
  revokedAt: Date | string | null;
  revokedBy: string | null;
  revokedReason: string | null;
  remarks: string | null;
  createdAt: Date | string;
  /** Display name of the permittee (driver or operator). */
  permitteeName: string;
  /** Driver ID / Operator ID shown under the name. */
  permitteeCode: string | null;
  franchiseBodyNumber: number | null;
  plateNumber: string | null;
  driverId: string | null;
  operatorId: string | null;
  newFranchiseId: string | null;
  unpaidViolations: number;
  clearances: PermitClearanceItem[];
}

export interface DriverOption {
  id: string;
  driverId: string | null;
  name: string;
  licenseNo: string;
  franchiseBodyNumber: number | null;
}

export interface OperatorOption {
  id: string;
  operatorId: string;
  name: string;
  franchiseBodyNumber: number | null;
  newFranchiseId: string | null;
}

export interface CreatePermitInput {
  permitType: PermitType;
  applicationType: PermitApplicationType;
  permitYear: number;
  driverId?: string;
  operatorId?: string;
  remarks?: string;
}

export interface SaveClearanceInput {
  clearanceId: string;
  referenceNo?: string;
  issuingOffice?: string;
  issuedDate?: string; // yyyy-mm-dd
  validUntil?: string; // yyyy-mm-dd
  documentUrl?: string;
}

export type { ClearanceType };
