#!/usr/bin/env bun
import path from "node:path";
import { mkdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { generateV2 } from "../src/generate-v2.js";
import { buildOpenzyxSnapshot } from "../src/openzyx.js";

// All input comes from this checkout; no models.dev or other aggregator requests.
const root = path.resolve(import.meta.dir, "../../..");
const commit = (await Bun.$`git -C ${root} rev-parse HEAD`.text()).trim();
const dirty = (await Bun.$`git -C ${root} status --porcelain`.text()).trim().length > 0;
const config = await Bun.file(path.join(root, "openzyx/config.json")).json();
const catalog = await generateV2(path.join(root, "providers"));
const { body, manifest } = buildOpenzyxSnapshot(catalog, config, { commit, workingTreeDirty: dirty });

const parent = path.join(root, "artifacts");
const target = path.join(parent, "openzyx");
const staging = path.join(parent, `.openzyx-${randomUUID()}`);
await mkdir(staging, { recursive: true });
try {
  await Bun.write(path.join(staging, "catalog.json"), body);
  await Bun.write(path.join(staging, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  await rm(target, { recursive: true, force: true });
  await rename(staging, target);
} finally {
  await rm(staging, { recursive: true, force: true });
}
console.log(JSON.stringify({ directory: target, ...manifest }, null, 2));
