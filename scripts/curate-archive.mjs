#!/usr/bin/env node
/**
 * curate-archive.mjs — find candidate public-domain films on the Internet Archive.
 *
 * This script NEVER writes the shipped allowlist. It produces a review file:
 *   research/candidates.json
 *
 * A human (or an agent acting for a human) must then:
 *   1. open each item on archive.org,
 *   2. verify the rights checklist in docs/DATA_SOURCES.md §3.6,
 *   3. copy the verified entry into src/data/public-domain.json.
 *
 * "It was in the search results" is not evidence of anything.
 *
 * Usage:
 *   node scripts/curate-archive.mjs --collection feature_films --year-from 1900 --year-to 1929
 *   node scripts/curate-archive.mjs --query "nosferatu" --rows 10
 *   node scripts/curate-archive.mjs --identifier night_of_the_living_dead
 *
 * Flags:
 *   --collection <name>   Archive collection (default: feature_films)
 *   --query <text>        Extra text query
 *   --year-from <yyyy>    Inclusive lower bound
 *   --year-to <yyyy>      Inclusive upper bound
 *   --rows <n>            Candidates to inspect (default 20, max 100)
 *   --out <path>          Output file (default research/candidates.json)
 *   --identifier <id>     Inspect one item instead of searching
 *   --help
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const UA = 'VelaCuration/0.1 (+https://github.com/; desktop media app research)';
const SEARCH = 'https://archive.org/advancedsearch.php';
const METADATA = 'https://archive.org/metadata/';
const ALLOWED_COLLECTIONS = new Set([
  'feature_films',
  'classic_tv',
  'film_noir',
  'sci-fi_horror',
  'silent_films',
  'animationandcartoons',
  'prelinger',
  'moviesandfilms',
]);

const FORMAT_ORDER = [
  'h.264',
  'h264',
  'mpeg4',
  '512kb mpeg4',
  'webm',
  'ogg video',
];
const VIDEO_EXT = /\.(mp4|m4v|webm|ogv)$/i;
const SUB_EXT = /\.(vtt|srt)$/i;
const JUNK = /(sample|trailer|thumb|preview)/i;

main().catch((err) => {
  console.error('fatal:', err.message);
  process.exit(1);
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return printHelp();

  const outPath = path.resolve(args.out);
  const candidates = [];

  if (args.identifier) {
    candidates.push(await inspect(args.identifier));
  } else {
    const docs = await search(args);
    console.log(`search returned ${docs.length} item(s)`);
    for (const doc of docs) {
      try {
        const item = await inspect(doc.identifier);
        if (item.bestFile || item.subtitles.length) candidates.push(item);
        console.log(
          `  ${item.playable ? 'PLAY' : '----'}  ${item.identifier}  ${item.year || '????'}  ${truncate(item.title, 60)}`,
        );
      } catch (err) {
        console.warn(`  skip ${doc.identifier}: ${err.message}`);
      }
      await sleep(200); // be polite
    }
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    note: 'Candidates only. Every entry needs manual rights verification (docs/DATA_SOURCES.md §3.6) before it may be added to src/data/public-domain.json.',
    query: args,
    count: candidates.length,
    candidates,
  };

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`\nwrote ${candidates.length} candidate(s) to ${outPath}`);
  console.log('Next: verify rights manually, then promote to src/data/public-domain.json.');
}

function parseArgs(argv) {
  const out = {
    collection: 'feature_films',
    query: '',
    yearFrom: 1900,
    yearTo: new Date().getUTCFullYear(),
    rows: 20,
    out: 'research/candidates.json',
    identifier: '',
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    switch (a) {
      case '--collection': out.collection = next(); break;
      case '--query': out.query = next(); break;
      case '--year-from': out.yearFrom = toInt(next(), a); break;
      case '--year-to': out.yearTo = toInt(next(), a); break;
      case '--rows': out.rows = clamp(toInt(next(), a), 1, 100); break;
      case '--out': out.out = next(); break;
      case '--identifier': out.identifier = next().trim(); break;
      case '--help': case '-h': out.help = true; break;
      default: throw new Error(`unknown flag ${a}`);
    }
  }
  if (!ALLOWED_COLLECTIONS.has(out.collection) && !out.identifier && !out.query) {
    throw new Error(`collection must be one of: ${[...ALLOWED_COLLECTIONS].join(', ')}`);
  }
  return out;
}

async function search(args) {
  const clauses = [
    `collection:(${quote(args.collection)})`,
    'mediatype:(movies)',
    `year:[${args.yearFrom} TO ${args.yearTo}]`,
  ];
  if (args.query.trim()) clauses.push(`(${args.query.trim()})`);

  const params = new URLSearchParams();
  params.set('q', clauses.join(' AND '));
  for (const f of ['identifier', 'title', 'year', 'date', 'description', 'downloads', 'licenseurl', 'rights', 'collection', 'creator']) {
    params.append('fl[]', f);
  }
  params.append('sort[]', 'downloads desc');
  params.set('rows', String(args.rows));
  params.set('page', '1');
  params.set('output', 'json');

  const res = await fetchJson(`${SEARCH}?${params}`);
  return res?.response?.docs ?? [];
}

async function inspect(identifier) {
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(identifier)) {
    throw new Error(`invalid identifier: ${identifier}`);
  }
  const res = await fetchJson(METADATA + encodeURIComponent(identifier));
  const meta = res?.metadata ?? {};
  const files = Array.isArray(res?.files) ? res.files : [];

  const videoFiles = files
    .filter((f) => VIDEO_EXT.test(f.name) && !JUNK.test(f.name))
    .map((f) => ({
      name: f.name,
      format: f.format ?? '',
      sizeBytes: toInt(f.size || '0', 'size'),
      height: toInt(f.height || '0', 'height'),
      width: toInt(f.width || '0', 'width'),
      lengthSeconds: Number.parseFloat(f.length || '0') || 0,
      source: f.source ?? '',
    }))
    .sort(compareFiles);

  const subtitles = files
    .filter((f) => SUB_EXT.test(f.name))
    .map((f) => ({
      name: f.name,
      format: f.format ?? '',
      lang: guessLang(f.name),
    }));

  const best = videoFiles[0] ?? null;
  const rawRuntime = Number.parseFloat(meta.runtime || '0') || 0;
  // IA's `runtime` field is inconsistent (sometimes "1"); prefer the file length.
  const runtimeSeconds = rawRuntime >= 60 ? rawRuntime : (best?.lengthSeconds ?? 0);

  return {
    identifier,
    title: clean(meta.title) || identifier,
    year: clean(meta.year) || (clean(meta.date) || '').slice(0, 4),
    creator: clean(meta.creator),
    description: truncate(clean(meta.description), 600),
    collections: Array.isArray(meta.collection) ? meta.collection : meta.collection ? [meta.collection] : [],
    licenseurl: clean(meta.licenseurl),
    rights: clean(meta.rights),
    mediatype: clean(meta.mediatype),
    runtimeSeconds,
    itemUrl: `https://archive.org/details/${identifier}`,
    playable: Boolean(best),
    bestFile: best,
    files: videoFiles.slice(0, 8),
    subtitles,
    review: {
      needsRightsReview: true,
      checklist: [
        'Film is public domain in the target jurisdiction (US: pre-1930, or documented no-renewal/no-notice).',
        'Item is the film itself, not a documentary/remake/compilation.',
        'licenseurl is a PD/CC0/CC-BY deed or independent evidence exists.',
        'metadata.rights does not restrict reuse.',
        'Best file is the feature, not a trailer/sample.',
        'Music/sound rights considered.',
        'Evidence URLs recorded in the final allowlist entry.',
      ],
    },
  };
}

function compareFiles(a, b) {
  const ra = FORMAT_ORDER.indexOf(a.format.toLowerCase());
  const rb = FORMAT_ORDER.indexOf(b.format.toLowerCase());
  const fa = ra === -1 ? 99 : ra;
  const fb = rb === -1 ? 99 : rb;
  if (fa !== fb) return fa - fb;
  const ha = a.height <= 1080 ? a.height : 0;
  const hb = b.height <= 1080 ? b.height : 0;
  if (ha !== hb) return hb - ha;
  return b.sizeBytes - a.sizeBytes;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function guessLang(name) {
  const m = name.match(/\b(en|fr|de|es|it|pt|ru|ja|ko|zh|ar|hi)\b/i);
  return m ? m[1].toLowerCase() : 'en';
}

function quote(v) {
  return `"${String(v).replace(/"/g, '')}"`;
}

function clean(v) {
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
}

function truncate(s, n) {
  if (!s) return '';
  return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + '…';
}

function toInt(v, flag) {
  const n = Number.parseInt(String(v), 10);
  if (!Number.isFinite(n)) throw new Error(`${flag} must be an integer`);
  return n;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function printHelp() {
  console.log(`curate-archive.mjs — find public-domain candidates on the Internet Archive

  --collection <name>   ${[...ALLOWED_COLLECTIONS].join(' | ')}
  --query <text>        optional text filter
  --year-from <yyyy>    default 1900
  --year-to <yyyy>      default current year
  --rows <1-100>        default 20
  --out <path>          default research/candidates.json
  --identifier <id>     inspect a single item

Output is for human review only. Never auto-promote candidates to the shipped allowlist.`);
}
