#!/usr/bin/env node
// Snapshots the live DB (latest version of every component) into git and pushes.
// Repo components → components/<Name>/, site-made ones → site-components/<Name>/ (backup, not built).
// Site-deleted components keep their backup, marked "archived_on_site". Usage: npm run sync-db [-- --no-push]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BRANCH = 'blitz-hosted';
const root = new URL('..', import.meta.url).pathname;
const push = !process.argv.includes('--no-push');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30, ...opts });
const git = (...args) => run('git', args).trim();

const REMOTE_DUMP = `
import pg from 'pg';
const p = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { rows } = await p.query('SELECT DISTINCT ON (component) component, tsx, css, preview, meta FROM component_versions ORDER BY component, id DESC');
process.stdout.write('@@' + Buffer.from(JSON.stringify(rows)).toString('base64') + '@@');
await p.end();`;

function dumpLatestVersions() {
  const script = Buffer.from(REMOTE_DUMP).toString('base64');
  const out = run('railway', ['ssh', '--', 'sh', '-c', `"echo ${script} | base64 -d > ./sync.tmp.mjs && node sync.tmp.mjs; rm -f sync.tmp.mjs"`]);
  const payload = out.replace(/\s/g, '').match(/@@(.*)@@/)?.[1];
  if (!payload) throw new Error(`Unexpected railway ssh output:\n${out.slice(0, 500)}`);
  return JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
}

const withNewline = (s) => (s.endsWith('\n') ? s : `${s}\n`);
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

function writeSnapshot(rows) {
  const repoNames = new Set(readdirSync(join(root, 'components')));
  for (const { component: name, tsx, css, preview, meta } of rows) {
    const dir = join(root, repoNames.has(name) ? 'components' : 'site-components', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'Component.tsx'), withNewline(tsx));
    writeFileSync(join(dir, 'Component.module.css'), withNewline(css));
    if (preview) writeFileSync(join(dir, 'preview.tsx'), withNewline(preview));
    const { archived_on_site: _, ...base } = readJson(join(dir, 'meta.json'));
    writeJson(join(dir, 'meta.json'), { ...base, ...meta });
  }
  return markArchived(new Set(rows.map((r) => r.component)));
}

function markArchived(liveNames) {
  const today = new Date().toISOString().slice(0, 10);
  const siteDir = join(root, 'site-components');
  const archived = [];
  for (const name of readdirSync(siteDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const metaPath = join(siteDir, name, 'meta.json');
    const meta = readJson(metaPath);
    if (liveNames.has(name) || meta.archived_on_site) continue;
    writeJson(metaPath, { ...meta, archived_on_site: today });
    archived.push(name);
  }
  return archived;
}

function installMissingFonts() {
  const pkg = readJson(join(root, 'package.json'));
  const installed = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }));
  const used = new Set();
  for (const name of readdirSync(join(root, 'components'))) {
    for (const file of ['preview.tsx', 'Component.tsx']) {
      const path = join(root, 'components', name, file);
      if (existsSync(path)) for (const [, family] of readFileSync(path, 'utf8').matchAll(/@fontsource\/([a-z0-9-]+)/g)) used.add(`@fontsource/${family}`);
    }
  }
  const missing = [...used].filter((p) => !installed.has(p));
  if (missing.length) run('npm', ['i', '-D', ...missing.map((p) => `${p}@^5.3.0`)], { stdio: 'inherit' });
  return missing;
}

if (git('branch', '--show-current') !== BRANCH) throw new Error(`Run on ${BRANCH}`);
if (git('status', '--porcelain')) throw new Error('Working tree not clean; commit or set changes aside first');
git('pull', '--ff-only', '-q', 'origin', BRANCH);

const rows = dumpLatestVersions();
const archived = writeSnapshot(rows);
const fonts = installMissingFonts();
run('npm', ['run', '-s', 'build'], { stdio: 'inherit' });

git('add', 'components', 'site-components', 'package.json', 'package-lock.json');
const changed = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
if (!changed.length) {
  console.log(`No changes: repo matches the DB (${rows.length} components).`);
  process.exit(0);
}
const touched = [...new Set(changed.map((p) => p.split('/')[1]).filter((n) => n && !n.endsWith('.json') && !n.endsWith('.md')))];
const lines = [`Sync ${touched.length} component(s) from the live DB`, '', `Updated: ${touched.join(', ')}`];
if (archived.length) lines.push(`Archived on site: ${archived.join(', ')}`);
if (fonts.length) lines.push(`Font packages added: ${fonts.join(', ')}`);
git('commit', '-q', '-m', lines.join('\n'));
if (push) git('push', '-q', 'origin', BRANCH);
console.log(`${lines.join('\n')}\n${push ? 'Pushed' : 'Committed (not pushed)'}: ${git('log', '-1', '--format=%h')}`);
