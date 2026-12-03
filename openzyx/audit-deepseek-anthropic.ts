import { isDeepStrictEqual } from 'node:util';
import { parseDeepSeekPricing } from '../packages/core/src/sync/providers/deepseek.ts';
import { parseAnthropicPricing } from '../packages/core/src/sync/providers/anthropic.ts';
import type { CostV2, ProviderV2 } from '../packages/core/src/schema-v2.ts';

const [catalog, deepseek, anthropic] = process.argv.slice(2);
if (!catalog || !deepseek || !anthropic) throw new Error('Supply catalog.json, DeepSeek Markdown, and Anthropic Markdown');
const { providers } = await Bun.file(catalog).json() as { providers: Record<string, ProviderV2> };
const ds = parseDeepSeekPricing(await Bun.file(deepseek).text());
const claudeMarkdown = await Bun.file(anthropic).text();
const claude = parseAnthropicPricing(claudeMarkdown);
const modelTable = claudeMarkdown.split(/^## Model pricing\s*$/m)[1]?.split(/^## /m)[0] ?? '';
const hourWrites = new Map<string, number>();
for (const line of modelTable.split('\n')) {
  const [, label, , , hour] = line.split('|').map(cell => cell.trim());
  const price = hour?.match(/^\$([\d.]+) \/ MTok$/)?.[1];
  if (label && price) hourWrites.set(label.toLowerCase(), Number(price));
}
const residency = { when: { region: { equals: 'us' } }, factor: { text: 1.1 } };
const batch = { when: { batch: { equals: true } }, factor: { text: 0.5 } };
const peak = {
  when: {
    utc_days: { in: ['mon', 'tue', 'wed', 'thu', 'fri'] },
    any: [['01:00', '04:00'], ['06:00', '10:00']].map(([gte, lt]) => ({
      all: [{ utc_hours: { gte } }, { utc_hours: { lt } }],
    })),
    not: { holiday: { equals: 'CN' } },
  },
  factor: 2,
};

const results = [];
for (const [id, model] of Object.entries(providers.deepseek!.models)) {
  const row = ds.prices.get(ds.aliases.get(id) ?? id);
  const cost = model.cost;
  const matches = row && row.input === cost?.text?.input?.price &&
    row.output === cost?.text?.output?.price && row.cacheRead === cost?.text?.input?.cache?.read &&
    cost?.multipliers?.some(rule => isDeepStrictEqual(rule, peak));
  results.push({ provider: 'deepseek', id, scope: 'base text rates and documented peak multiplier', matches: !!matches });
}
for (const [id, model] of Object.entries(providers.anthropic!.models)) {
  const name = model.name.replace(/ \(latest\)$/i, '').toLowerCase();
  const row = claude.get(name);
  const text = model.cost?.text;
  const same = (input: NonNullable<CostV2["text"]>["input"], output: NonNullable<CostV2["text"]>["output"], price: NonNullable<typeof row>) =>
    input?.price === price.input && output?.price === price.output &&
    input?.cache?.read === price.cacheRead && input?.cache?.write?.['5m'] === price.cacheWrite;
  const bandMatches = (row?.tiers ?? []).every(tier => {
    const when = { context: { gt: tier.size } };
    return same(text?.input?.overrides?.find(rule => isDeepStrictEqual(rule.when, when)),
      text?.output?.overrides?.find(rule => isDeepStrictEqual(rule.when, when)), tier);
  });
  const baseLabel = hourWrites.has(name) ? name : [...hourWrites.keys()]
    .find(label => label.startsWith(name + ' (for prompts up to '));
  const hourMatches = baseLabel !== undefined &&
    text?.input?.cache?.write?.['1h'] === hourWrites.get(baseLabel) &&
    (row?.tiers ?? []).every(tier => {
      const label = name + ' (for prompts over ' + tier.size.toLocaleString('en-US') + ' tokens)';
      return hourWrites.has(label) && text?.input?.overrides?.find(rule =>
        isDeepStrictEqual(rule.when, { context: { gt: tier.size } }))?.cache?.write?.['1h'] === hourWrites.get(label);
    });
  const expectResidency = !name.endsWith('4.5');
  const residencyMatches = !!model.cost?.multipliers?.some(rule => isDeepStrictEqual(rule, residency)) === expectResidency;
  const batchMatches = !!model.cost?.multipliers?.some(rule => isDeepStrictEqual(rule, batch));
  results.push({ provider: 'anthropic', id, scope: 'base text rates, 5m/1h writes, published context bands, US residency and Batch multipliers',
    matches: !!row && same(text?.input, text?.output, row) && bandMatches && hourMatches && residencyMatches && batchMatches, aliasByDisplayName: / \(latest\)$/i.test(model.name) });
}
console.log(JSON.stringify(results, null, 2));
if (!results.length || results.some(result => !result.matches)) process.exitCode = 1;
