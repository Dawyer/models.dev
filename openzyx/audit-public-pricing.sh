#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
catalog="${1:?Supply the exported catalog.json path}"
output="${2:?Supply a new report directory}"
mkdir "$output"
curl_args=(--fail --silent --show-error --location --max-time 30 --proto '=https' --proto-redir '=https')
curl "${curl_args[@]}" https://api-docs.deepseek.com/quick_start/pricing.md -o "$output/deepseek.md"
curl "${curl_args[@]}" -H 'Accept: text/markdown' https://platform.claude.com/docs/en/about-claude/pricing -o "$output/anthropic.md"
curl "${curl_args[@]}" https://developers.openai.com/api/docs/pricing.md -o "$output/openai.md"
curl "${curl_args[@]}" https://aistudio.google.com/docs/pricing.md -o "$output/google.md"
(cd "$output" && sha256sum -- *.md > SHA256SUMS)
date -u +%FT%TZ > "$output/fetched-at.txt"
node openzyx/audit-official-prices.mjs "$catalog" "$output/openai.md" "$output/google.md" > "$output/openai-google.json"
bun openzyx/audit-deepseek-anthropic.ts "$catalog" "$output/deepseek.md" "$output/anthropic.md" > "$output/deepseek-anthropic.json"
node -e 'const r=require(require("path").resolve(process.argv[1])); if(r.results.some(p=>p.comparisons.some(m=>m.result==="difference"))) {console.error("Official price differences require review");process.exitCode=1;}' "$output/openai-google.json"
