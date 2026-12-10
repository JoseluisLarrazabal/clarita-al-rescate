// Falla `tsc` si un enum de zod y el de Postgres (database.types.ts) difieren en algún miembro.
import type { z } from "zod";
import type { Database } from "./database.types";
import type * as e from "./enums";

type PgEnums = Database["public"]["Enums"];
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

export type EnumsInSync = [
  Assert<Same<z.infer<typeof e.reportKind>, PgEnums["report_kind"]>>,
  Assert<Same<z.infer<typeof e.reportStatus>, PgEnums["report_status"]>>,
  Assert<Same<z.infer<typeof e.processStatus>, PgEnums["process_status"]>>,
  Assert<Same<z.infer<typeof e.matchStatus>, PgEnums["match_status"]>>,
  Assert<Same<z.infer<typeof e.contactRequestStatus>, PgEnums["contact_request_status"]>>,
  Assert<Same<z.infer<typeof e.dogSize>, PgEnums["dog_size"]>>,
  Assert<Same<z.infer<typeof e.dogSex>, PgEnums["dog_sex"]>>,
  Assert<Same<z.infer<typeof e.dogColor>, PgEnums["dog_color"]>>,
  Assert<Same<z.infer<typeof e.devicePlatform>, PgEnums["device_platform"]>>,
  Assert<Same<z.infer<typeof e.flagTarget>, PgEnums["flag_target"]>>,
];
