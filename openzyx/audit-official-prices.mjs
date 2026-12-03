// Read official Markdown and compare only unambiguous Standard text prices.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const urls = {
  openai: 'https://developers.openai.com/api/docs/pricing.md',
  google: 'https://aistudio.google.com/docs/pricing.md',
};

function usd(value) {
  const match = /^\$([0-9]+(?:\.[0-9]+)?)$/.exec(value?.trim());
  return match ? Number(match[1]) : null;
}

function openaiRows(markdown) {
  const section = markdown.split(/^### Standard pricing data$/m)[1]?.split(/^#{1,3} /m)[0];
  if (!section) throw new Error('Missing OpenAI Standard pricing section');
  const rows = new Map();
  for (const line of section.split('\n')) {
    if (!line.startsWith('|')) continue;
    const [label, input, output, cache, ...conditions] = line.slice(1, -1).split('|').map(cell => cell.trim());
    if (!/^[a-z][a-z0-9.-]*(?: \([^)]*\))?$/.test(label) || usd(input) === null || usd(output) === null) continue;
    const id = label.split(' ')[0];
    if (rows.has(id)) throw new Error(`Duplicate OpenAI row: ${id}`);
    rows.set(id, { input: usd(input), output: usd(output), cache: usd(cache), label, additionalCells: conditions });
  }
  const groupedHeader = '| Category | Model | Input | Output | Cached input | 30m write | 12h write |';
  const groups = markdown.split(groupedHeader).slice(1);
  const standardGroup = groups.filter(group => group.trimStart().split(/\n\s*\n/)[0].includes('| ChatGPT | chat-latest |'));
  if (standardGroup.length !== 1) throw new Error('Missing or ambiguous OpenAI grouped Standard table');
  const longContext = new Map();
  for (const line of standardGroup[0].trim().split('\n')) {
    if (!line.startsWith('|')) break;
    const [, label, input, output, cache, write30m, write12h] = line.slice(1, -1).split('|').map(cell => cell.trim());
    if (usd(input) === null || usd(output) === null) continue;
    const id = label.replace(/ \(short context\)| \(long context\)/, '');
    const entry = { input: usd(input), output: usd(output), cache: usd(cache), write30m: usd(write30m), write12h: usd(write12h), label };
    const table = label.endsWith('(long context)') ? longContext : rows;
    if (table.has(id)) throw new Error(`Duplicate OpenAI row: ${id}`);
    table.set(id, entry);
  }
  for (const [id, rate] of longContext) {
    if (!rows.has(id)) throw new Error(`OpenAI long-context row has no base: ${id}`);
    rows.get(id).longContext = rate;
  }
  for (const line of markdown.split('\n')) {
    const audio = /^\| (gpt-audio-[\w.-]+) \| (Text|Audio) \| ([^|]+) \| ([^|]+) \| - \|$/.exec(line);
    if (audio) {
      const [, id, modality, input, output] = audio;
      const row = rows.get(id) ?? {};
      const rates = { input: usd(input), output: usd(output) };
      if (rates.input == null || rates.output == null) throw new Error(`Invalid OpenAI audio rates: ${id}`);
      if (modality === 'Text') {
        if (row.input != null || row.output != null) throw new Error(`Duplicate OpenAI text rates: ${id}`);
        Object.assign(row, rates);
      } else {
        if (row.audio) throw new Error(`Duplicate OpenAI audio rates: ${id}`);
        row.audio = rates;
      }
      rows.set(id, row);
    }
    if (/^\| Moderation \| omni-moderation-latest \| Free \| - \| - \| - \| - \|$/.test(line)) {
      rows.set('omni-moderation-latest', {input: 0, output: 0, billing: 'free-moderation'});
    }
  }
  return rows;
}

function googleRows(markdown) {
  const rows = new Map();
  for (const section of markdown.split(/^## /m).slice(1)) {
    const ids = [...section.split('{% /left-column %}')[0].matchAll(/\[`(gemini-[a-z0-9.-]+)`\]\(\/docs\/models\//g)].map(match => match[1]);
    const standard = section.match(/{% tab title="Standard" %}([\s\S]*?){% \/tab %}/)?.[1];
    if (!ids.length || !standard || !standard.includes('Paid Tier, per 1M tokens in USD')) continue;
    const paid = label => {
      const block = standard.split(/^\s*---\s*$/m).find(part => part.split('\n').some(line => line.trim().startsWith('* ' + label)));
      return block?.trim().split(/\n\s*\* /).at(-1)?.trim();
    };
    const inputText = paid('Input price');
    const outputText = paid('Output price');
    const cacheText = paid('Context caching price');
    for (const id of new Set(ids)) {
      if (rows.has(id)) throw new Error(`Duplicate Gemini row: ${id}`);
      rows.set(id, { input: usd(inputText), output: usd(outputText), cache: usd(cacheText), inputText, outputText, cacheText });
    }
  }
  return rows;
}

function compareGoogleConditions(model, official) {
  if (!official) return null;
  const input = model.cost?.text?.input;
  const output = model.cost?.text?.output;
  const rows = [official.inputText, official.outputText, official.cacheText];
  if (rows.some(row => !row)) return null;
  const numbers = row => [...row.matchAll(/\$([0-9]+(?:\.[0-9]+)?)/g)].map(match => Number(match[1]));
  const actual = [input?.price, output?.price, input?.cache?.read, input?.cache?.storage];
  let expected;
  if (rows.every(row => /prompts <= 200k/.test(row) && /prompts > 200k/.test(row))) {
    const inBand = input?.overrides?.find(rule => rule.when?.context?.gt === 200000);
    const outBand = output?.overrides?.find(rule => rule.when?.context?.gt === 200000);
    const [a,b,c] = rows.map(numbers);
    expected = [a[0], b[0], c[0], c[2], a[1], b[1], c[1]];
    actual.push(inBand?.price, outBand?.price, inBand?.cache?.read);
  } else if (rows.every(row => /through December 31, 2026/.test(row) && /starting January 1, 2027/.test(row))) {
    const [a,b,c] = rows.map(numbers);
    const factor = model.cost?.multipliers?.find(rule => rule.when?.date?.gte === '2027-01-01')?.factor?.text;
    expected = [a[0], b[0], c[0], c[2], a[1], b[1], c[1], c[3]];
    actual.push(...actual.map(value => typeof factor === 'number' && Number.isFinite(value) ? value * factor : null));
  } else {
    return null;
  }
  return { expected, actual, result: expected.every((value, i) => Number.isFinite(value) && value === actual[i])
    ? 'matches-parsed-conditions' : 'difference' };
}

const [catalogPath, openaiPath, googlePath] = process.argv.slice(2);
if (!catalogPath || Boolean(openaiPath) !== Boolean(googlePath)) {
  throw new Error('Usage: node openzyx/audit-official-prices.mjs <catalog.json> [openai.md google.md]');
}
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const results = await Promise.all([
  ['openai', openaiRows, openaiPath], ['google', googleRows, googlePath],
].map(async ([provider, parse, file]) => {
  const raw = file ? await readFile(file) : Buffer.from(await (async () => {
    const response = await fetch(urls[provider], {signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error(`${provider} returned HTTP ${response.status}`);
    return response.arrayBuffer();
  })());
  const rows = parse(raw.toString());
  if (!rows.size || !Object.keys(catalog.providers?.[provider]?.models ?? {}).length) {
    throw new Error(`Empty official or catalog data for ${provider}`);
  }
  const comparisons = Object.values(catalog.providers[provider].models)
    .filter(model => model.type === 'chat' && model.status !== 'deprecated')
    .map(model => {
      const official = rows.get(model.id);
      const text = model.cost?.text;
      const textRates = (input, output) => ({
        input: input?.price ?? null, output: output?.price ?? null, cache: input?.cache?.read ?? null,
        write30m: input?.cache?.write?.['30m'] ?? null, write12h: input?.cache?.write?.['12h'] ?? null,
      });
      const current = textRates(text?.input, text?.output);
      const long = official?.longContext;
      const actualLong = long ? textRates(
        text?.input?.overrides?.find(rule => rule.when?.context?.gt === 272000),
        text?.output?.overrides?.find(rule => rule.when?.context?.gt === 272000)) : null;
      const matchingAudio = !official?.audio ||
        (model.cost?.audio?.input?.price === official.audio.input &&
         model.cost?.audio?.output?.price === official.audio.output);
      const matchingLong = !long || Object.keys(actualLong).every(field => long[field] == null || long[field] === actualLong[field]);
      const comparable = Object.keys(current).filter(field => official?.[field] != null);
      const conditions = provider === 'google' ? compareGoogleConditions(model, official) : null;
      if (conditions) return {id: model.id, current, official, conditions, result: conditions.result};
      return {id: model.id, current, official, comparable, actualLong,
        result: !comparable.length ? 'manual-review' : matchingAudio && matchingLong && comparable.every(field => current[field] === official[field]) ? 'matches-parsed-fields' : 'difference'};
    });
  return {provider, source: urls[provider], sha256: createHash('sha256').update(raw).digest('hex'), officialRows: rows.size, comparisons};
}));
console.log(JSON.stringify({ scope: 'Standard published fields only; review conditions separately', results }, null, 2));
