import type { FieldPack, FieldPackId } from "../../shared/departments.ts";
import { CLINIC_PACK } from "./clinic.ts";
import { MARKETING_AGENCY_PACK } from "./marketing-agency.ts";
import { RESTAURANT_PACK } from "./restaurant.ts";
import { SAAS_PACK } from "./saas.ts";
import { SCHOOL_PACK } from "./school.ts";
import { SERVICES_PACK } from "./services.ts";
import { SHOP_PACK } from "./shop.ts";

export const FIELD_PACKS: readonly FieldPack[] = [
  MARKETING_AGENCY_PACK,
  SAAS_PACK,
  SHOP_PACK,
  CLINIC_PACK,
  RESTAURANT_PACK,
  SCHOOL_PACK,
  SERVICES_PACK,
];

export const FIELD_PACK_IDS: readonly FieldPackId[] = FIELD_PACKS.map((pack) => pack.id);

export const fieldPack = (id: string): FieldPack | null =>
  FIELD_PACKS.find((pack) => pack.id === id) ?? null;

export const isFieldPackId = (id: unknown): id is FieldPackId =>
  typeof id === "string" && FIELD_PACKS.some((pack) => pack.id === id);
