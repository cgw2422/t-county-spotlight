import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { normalizeOutsideSettings, type OutsideSection, type OutsideSettings } from "./outside-county";

/** Which sections accept "Outside of T County" listings (Setting `outsideCounty`; Lights on by default). */
export const OUTSIDE_SETTINGS_KEY = "outsideCounty";

export async function getOutsideSettings(): Promise<OutsideSettings> {
  try {
    const row = await db.setting.findUnique({ where: { key: OUTSIDE_SETTINGS_KEY } });
    return normalizeOutsideSettings(row?.value);
  } catch {
    return normalizeOutsideSettings(null);
  }
}

export async function outsideAllowed(section: OutsideSection) {
  return (await getOutsideSettings())[section];
}

export async function saveOutsideSettings(next: Partial<OutsideSettings>) {
  const value = normalizeOutsideSettings({ ...(await getOutsideSettings()), ...next }) as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: OUTSIDE_SETTINGS_KEY }, create: { key: OUTSIDE_SETTINGS_KEY, value }, update: { value } });
}
