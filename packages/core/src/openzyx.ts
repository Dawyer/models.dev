import { createHash } from "node:crypto";
import { z } from "zod";
import type { ProviderV2 } from "./schema-v2.js";

export const OpenzyxConfig = z.object({
  schemaVersion: z.literal(1),
  providers: z.array(z.string().min(1)).nonempty(),
  modelTypes: z.tuple([z.literal("chat")]),
}).strict().superRefine((config, ctx) => {
  if (new Set(config.providers).size !== config.providers.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate provider IDs are not allowed" });
  }
});

// Keep the v2 model intact: flattening to input/output loses price conditions.
export function buildOpenzyxSnapshot(
  catalog: Record<string, ProviderV2>,
  rawConfig: unknown,
  source: { commit: string; workingTreeDirty: boolean },
  generatedAt = new Date().toISOString(),
) {
  const config = OpenzyxConfig.parse(rawConfig);
  const providers: Record<string, ProviderV2> = {};
  for (const id of [...config.providers].sort()) {
    const provider = catalog[id];
    if (!provider) throw new Error(`Configured provider not found: ${id}`);
    const models = Object.fromEntries(Object.entries(provider.models)
      .filter(([, model]) => model.type === "chat"
        && model.modalities.input.includes("text")
        && model.modalities.output.includes("text"))
      .sort(([a], [b]) => a.localeCompare(b)));
    if (Object.keys(models).length === 0) throw new Error(`No text chat models for ${id}`);
    providers[id] = { ...provider, models };
  }
  const body = JSON.stringify({ schemaVersion: 1, catalogFormat: "models.dev/v2", providers }, null, 2) + "\n";
  const manifest = {
    schemaVersion: 1,
    generatedAt,
    source,
    file: "catalog.json",
    sha256: createHash("sha256").update(body).digest("hex"),
    bytes: Buffer.byteLength(body),
    providerCounts: Object.fromEntries(Object.entries(providers)
      .map(([id, provider]) => [id, Object.keys(provider.models).length])),
    priceConvention: "USD per 1M tokens/characters; other units are per unit. Preserve each v2 cost unit and condition.",
    verification: {
      status: "unverified",
      verifiedAt: null,
      reason: "Inherited catalog; export and sync execution are not official price verification.",
    },
    websiteCompatibility: "Data handoff only; not a drop-in replacement for OpenZYX pricing.json.",
  };
  return { body, manifest };
}
