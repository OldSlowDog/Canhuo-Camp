#!/usr/bin/env node
/* Build the single-file game: bundle src/main.js (ES modules) with
   esbuild, then inline styles + vendor Three.js + game bundle into
   index.template.html -> index.html. The output is fully
   self-contained (phone-openable, Space-syncable).
   esbuild is a build-time-only devDependency; if node_modules is
   absent we fall back to `npx -y esbuild@0.28.2`. */
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(mkdtempSync(join(tmpdir(), 'canhuo-build-')), 'game.js');

const args = ['src/main.js', '--bundle', '--format=iife', '--minify=false',
  '--log-level=warning', `--outfile=${out}`];
const localEsbuild = join(root, 'node_modules', '.bin', 'esbuild');
if (existsSync(localEsbuild)) {
  execFileSync(localEsbuild, args, { cwd: root, stdio: 'inherit' });
} else {
  execFileSync('npx', ['-y', 'esbuild@0.28.2', ...args], { cwd: root, stdio: 'inherit' });
}

const game = readFileSync(out, 'utf8');
const vendor = readFileSync(join(root, 'vendor/three.r186.global.js'), 'utf8');
const styles = readFileSync(join(root, 'src/styles.css'), 'utf8');
let html = readFileSync(join(root, 'index.template.html'), 'utf8');
for (const [marker, content] of [['/*__STYLES__*/', styles],
                                 ['/*__VENDOR__*/', vendor],
                                 ['/*__GAME__*/', game]]) {
  if (!html.includes(marker)) throw new Error(`template marker missing: ${marker}`);
  html = html.replace(marker, () => content);
}
writeFileSync(join(root, 'index.html'), html);
console.log(`built index.html (${(html.length / 1024).toFixed(0)} KiB, game bundle ${(game.length / 1024).toFixed(0)} KiB)`);
