import type { z } from "zod";
import { SETTINGS, type SettingKey } from "@hybris/shared";
import { prisma } from "../../lib/db.js";
import { logger } from "../../lib/logger.js";

export type SettingValue<K extends SettingKey> = z.output<(typeof SETTINGS)[K]["schema"]>;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const def = SETTINGS[key];
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return def.default as SettingValue<K>;
  const parsed = def.schema.safeParse(row.value);
  if (!parsed.success) {
    logger.warn({ key }, "invalid_setting_value_using_default");
    return def.default as SettingValue<K>;
  }
  return parsed.data as SettingValue<K>;
}
