/**
 * Permits & documents archive (FR-9.2, FR-13.1–13.5). Pure rules — no I/O.
 */
import type { ISODate } from "./types";

export type DocCategory = "drawing" | "permit" | "contract" | "certificate" | "license" | "insurance" | "other";
export const DOC_CATEGORIES: DocCategory[] = ["drawing", "permit", "contract", "certificate", "license", "insurance", "other"];
export const DOC_CATEGORY_LABELS: Record<DocCategory, string> = {
  drawing: "Drawing",
  permit: "Permit / approval",
  contract: "Contract",
  certificate: "Compliance certificate",
  license: "Licence",
  insurance: "Insurance",
  other: "Other",
};

export type PermitStatus = "applied" | "approved" | "rejected" | "expired";
export const PERMIT_STATUSES: PermitStatus[] = ["applied", "approved", "rejected", "expired"];
export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  applied: "Applied",
  approved: "Approved",
  rejected: "Rejected",
  expired: "Expired",
};

/** Common permits for an Indian building project — suggestions only (FR-13.2). */
export const PERMIT_SUGGESTIONS = [
  "Building permission / sanctioned plan",
  "Commencement certificate",
  "Structural stability certificate",
  "Fire NOC",
  "Environmental clearance",
  "Airport height NOC",
  "Labour licence (BOCW registration)",
  "Water & sewerage connection",
  "Electricity connection",
  "Lift licence",
  "Occupancy certificate",
];

export interface DocVersion {
  id: string;
  documentId: string;
  version: number;
  storagePath: string;
  fileName: string;
  mimeType: string | null;
  sizeBytes: number | null;
  notes: string;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  vendorId: string | null;
  category: DocCategory;
  title: string;
  description: string;
  tags: string[];
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  versions: DocVersion[]; // newest first
}

export interface Permit {
  id: string;
  projectId: string;
  documentId: string | null;
  permitType: string;
  issuingAuthority: string;
  referenceNumber: string;
  appliedOn: ISODate | null;
  approvedOn: ISODate | null;
  validUntil: ISODate | null;
  status: PermitStatus;
  /** Days before expiry to start reminding; null = project default. */
  reminderDays: number | null;
  notes: string;
}

const dayDiff = (a: ISODate, b: ISODate) =>
  Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

export type ExpiryState =
  | { kind: "none" } // not approved yet / no validity date / rejected
  | { kind: "valid"; daysLeft: number }
  | { kind: "expiring"; daysLeft: number } // within the reminder lead time
  | { kind: "expired"; daysAgo: number };

/** FR-13.3: where a permit stands against its validity date and reminder lead time. */
export function permitExpiry(p: Pick<Permit, "status" | "validUntil" | "reminderDays">, today: ISODate, defaultLeadDays: number): ExpiryState {
  if (!p.validUntil || p.status === "rejected" || p.status === "applied") return { kind: "none" };
  const left = dayDiff(p.validUntil, today);
  if (left < 0) return { kind: "expired", daysAgo: -left };
  if (left <= (p.reminderDays ?? defaultLeadDays)) return { kind: "expiring", daysLeft: left };
  return { kind: "valid", daysLeft: left };
}

/** The status to show: an approved permit past its validity reads "Expired" even before the nightly job. */
export function effectiveStatus(p: Pick<Permit, "status" | "validUntil">, today: ISODate): PermitStatus {
  return p.status === "approved" && p.validUntil && p.validUntil < today ? "expired" : p.status;
}

export interface PermitInput {
  permitType: string;
  issuingAuthority: string;
  referenceNumber: string;
  appliedOn: string;
  approvedOn: string;
  validUntil: string;
  status: PermitStatus;
  reminderDays: string;
  notes: string;
}

export function validatePermit(i: PermitInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!i.permitType.trim()) e.permitType = "What permit is this? (e.g. Fire NOC)";
  if (!i.issuingAuthority.trim()) e.issuingAuthority = "Who issues it? (e.g. Fire Department)";
  if (i.approvedOn && i.appliedOn && i.approvedOn < i.appliedOn) e.approvedOn = "Approval can't be before the application.";
  if (i.validUntil && i.approvedOn && i.validUntil < i.approvedOn) e.validUntil = "Validity can't end before approval.";
  if (i.status === "approved" && !i.approvedOn) e.approvedOn = "Enter the approval date.";
  if (i.reminderDays.trim() !== "") {
    const n = Number(i.reminderDays);
    if (!Number.isInteger(n) || n < 0 || n > 365) e.reminderDays = "0 to 365 days.";
  }
  return e;
}

export interface DocumentInput {
  title: string;
  category: DocCategory;
  vendorId: string;
  description: string;
  tags: string;
}

export function validateDocument(i: DocumentInput, opts: { needsFile: boolean; hasFile: boolean }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!i.title.trim()) e.title = "Give the document a name.";
  if (opts.needsFile && !opts.hasFile) e.file = "Choose the file to upload.";
  return e;
}

/** "fire, noc ,  Fire" → ["fire", "noc"] */
export function parseTags(s: string): string[] {
  const out: string[] = [];
  for (const t of s.split(",")) {
    const v = t.trim().toLowerCase();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** FR-13.4: search title, description, tags, category, vendor and file names (all words must match). */
export function searchDocuments(
  docs: ProjectDocument[],
  query: string,
  vendorName: (id: string | null) => string,
): ProjectDocument[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return docs;
  return docs.filter((d) => {
    const hay = [
      d.title,
      d.description,
      d.tags.join(" "),
      DOC_CATEGORY_LABELS[d.category],
      vendorName(d.vendorId),
      ...d.versions.map((v) => `${v.fileName} ${v.notes}`),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function formatBytes(n: number | null): string {
  if (n === null || n === undefined) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Storage key for a document file: <project>/documents/<document>/<version-stamp>-<safe name>. */
export function documentPath(projectId: string, documentId: string, fileName: string, stamp: string): string {
  const safe = fileName.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
  return `${projectId}/documents/${documentId}/${stamp}-${safe}`;
}

export const MAX_DOC_BYTES = 50 * 1024 * 1024;
