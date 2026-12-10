import { z } from "zod";

// Valores de docs/architecture.md (Modelo de datos v1).
export const reportKind = z.enum(["lost", "sighted", "sheltered", "community"]);
export const reportStatus = z.enum(["active", "reunited", "closed"]);
export const processStatus = z.enum(["pending", "done", "failed", "rejected"]);
export const matchStatus = z.enum(["suggested", "confirmed", "rejected"]);
export const contactRequestStatus = z.enum(["pending", "accepted", "declined"]);
export const dogSize = z.enum(["small", "medium", "large"]);
export const dogSex = z.enum(["male", "female", "unknown"]);
export const dogColor = z.enum(["black", "white", "brown", "tan", "gray", "cream", "reddish", "brindle"]);
export const devicePlatform = z.enum(["ios", "android"]);
export const flagTarget = z.enum(["report", "contact_request"]);

export type ReportKind = z.infer<typeof reportKind>;
export type ReportStatus = z.infer<typeof reportStatus>;
export type ProcessStatus = z.infer<typeof processStatus>;
export type MatchStatus = z.infer<typeof matchStatus>;
export type ContactRequestStatus = z.infer<typeof contactRequestStatus>;
export type DogSize = z.infer<typeof dogSize>;
export type DogSex = z.infer<typeof dogSex>;
export type DogColor = z.infer<typeof dogColor>;
export type DevicePlatform = z.infer<typeof devicePlatform>;
export type FlagTarget = z.infer<typeof flagTarget>;
