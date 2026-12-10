import { z } from "zod";

// Valores de docs/architecture.md (Modelo de datos v1).
export const reportKind = z.enum(["lost", "sighted", "sheltered", "community"]);
export const reportStatus = z.enum(["active", "reunited", "closed", "hidden"]);
export const processStatus = z.enum(["pending", "done", "failed", "rejected"]);
export const matchStatus = z.enum(["suggested", "confirmed", "rejected"]);
export const contactRequestStatus = z.enum(["pending", "accepted", "declined"]);

export type ReportKind = z.infer<typeof reportKind>;
export type ReportStatus = z.infer<typeof reportStatus>;
export type ProcessStatus = z.infer<typeof processStatus>;
export type MatchStatus = z.infer<typeof matchStatus>;
export type ContactRequestStatus = z.infer<typeof contactRequestStatus>;
