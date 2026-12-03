import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { buildOpenzyxSnapshot } from "../src/openzyx.js";
import type { ProviderV2 } from "../src/schema-v2.js";

const config = { schemaVersion: 1, providers: ["example"], modelTypes: ["chat"] };
const source = { commit: "test-commit", workingTreeDirty: true };
const model = {
  id: "chat-model", type: "chat", name: "Example",
  modalities: { input: ["text"], output: ["text"] },
  cost: {
    text: { input: { price: 1, unit: "token", overrides: [{ when: { context: { gt: 200_000 } }, price: 2 }] },
      output: { price: 4, unit: "token" } },
    multipliers: [{ when: { utc_hours: { gte: "06:00" } }, factor: 2 }],
  },
};
function fixture() {
  return { example: { id: "example", name: "Example", doc: "https://example.com",
    env: ["EXAMPLE_KEY"], models: { "chat-model": structuredClone(model),
      image: { ...model, id: "image", type: "image", modalities: { input: ["text"], output: ["image"] } },
      unknown: { ...model, id: "unknown", cost: undefined } } } } as unknown as Record<string, ProviderV2>;
}

test("preserves price tiers and multipliers, excludes non-chat, does not invent unknown prices", () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const { body, manifest } = buildOpenzyxSnapshot(input, config, source);
  const data = JSON.parse(body);
  expect(data.providers.example.models["chat-model"].cost).toEqual(model.cost);
  expect(data.providers.example.models.image).toBeUndefined();
  expect(data.providers.example.models.unknown.cost).toBeUndefined();
  expect(JSON.stringify(input)).toBe(before);
  expect(manifest.verification.status).toBe("unverified");
  expect(manifest.verification.verifiedAt).toBeNull();
  expect(manifest.source.workingTreeDirty).toBeTrue();
  expect(manifest.sha256).toBe(createHash("sha256").update(body).digest("hex"));
  expect(manifest.bytes).toBe(Buffer.byteLength(body));
});

test("rejects missing providers and empty chat catalogs instead of publishing partial snapshots", () => {
  expect(() => buildOpenzyxSnapshot({}, config, source)).toThrow("not found");
  const input = fixture();
  input.example!.models = {};
  expect(() => buildOpenzyxSnapshot(input, config, source)).toThrow("No text chat models");
});

test("rejects duplicate providers and unsupported scope", () => {
  expect(() => buildOpenzyxSnapshot(fixture(), { ...config, providers: ["example", "example"] }, source)).toThrow();
  expect(() => buildOpenzyxSnapshot(fixture(), { ...config, modelTypes: ["image"] }, source)).toThrow();
});

test("catalog checksum remains stable across generation timestamps and model insertion order", () => {
  const input = fixture();
  const a = buildOpenzyxSnapshot(input, config, source, "2026-01-01T00:00:00Z");
  input.example!.models = Object.fromEntries(Object.entries(input.example!.models).reverse());
  const b = buildOpenzyxSnapshot(input, config, source, "2026-01-02T00:00:00Z");
  expect(a.body).toBe(b.body);
  expect(a.manifest.sha256).toBe(b.manifest.sha256);
  expect(a.manifest.generatedAt).not.toBe(b.manifest.generatedAt);
});
