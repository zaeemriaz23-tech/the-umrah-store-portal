#!/usr/bin/env node
'use strict';
/* One command: check -> commit -> push to GitHub main. Hostinger rebuilds from main automatically.
 *   npm run deploy                      (default message)
 *   npm run deploy -- "what changed"
 *   npm run deploy -- --full "msg"      (also runs the whole test suite first)
 * Normal push only (never forced). Live data is in MySQL / DATA_DIR and is never part of git. */
const { execSync, spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..'), REPO = process.env.DEPLOY_REPO || 'https://github.com/zaeemriaz23-tech/the-umrah-store-portal.git';
const args = process.argv.slice(2), full = args.includes('--full'), msg = args.filter(a => !a.startsWith('--')).join(' ') || 'Update ' + require('../package.json').version;
const sh = (c, o = {}) => execSync(c, { cwd: ROOT, stdio: o.quiet ? 'pipe' : 'inherit', encoding: 'utf8' });
const step = t => console.log('\n\u2192 ' + t);
const die = t => { console.error('\n\u2717 ' + t); process.exit(1); };
try { sh('git --version', { quiet: true }); } catch { die('Git is not installed. Install it from https://git-scm.com and run again.'); }

step('Checking code');
const js = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', '.git', 'vendor', 'downloads'].includes(f.name)) continue; const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.js')) js.push(p); } })(ROOT);
const bad = js.filter(f => spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }).status !== 0);
if (bad.length) die('Syntax error in:\n  ' + bad.map(f => path.relative(ROOT, f)).join('\n  ') + '\nNothing was pushed.');
console.log('  ' + js.length + ' files OK');
console.log('  Target: ' + REPO.replace(/\.git$/, '') + '  (branch main)');
if (full) { step('Running full test suite'); try { sh('npm test'); } catch { die('Tests failed. Nothing was pushed.'); } }

step('Preparing git');
if (!fs.existsSync(path.join(ROOT, '.git'))) sh('git init -b main', { quiet: true });
sh('git config core.autocrlf false', { quiet: true });
for (const [k, v] of [['user.name', 'The Umrah Store Deploy'], ['user.email', 'deploy@theumrahstore.local']]) { try { if (!sh('git config ' + k, { quiet: true }).trim()) throw 0; } catch { sh('git config ' + k + ' "' + v + '"', { quiet: true }); } }
try { sh('git remote remove origin', { quiet: true }); } catch {}
sh('git remote add origin ' + REPO, { quiet: true });
try { sh('git fetch origin'); } catch { die('Could not reach GitHub. Nothing was pushed.'); }
const BASE = path.join(ROOT, '.deploy-base'), head = r => sh('git rev-parse ' + r, { quiet: true }).trim();
if (fs.existsSync(BASE) && head('origin/main') !== fs.readFileSync(BASE, 'utf8').trim()) die('GitHub has newer changes than this folder. Nothing was pushed, so they are not overwritten.');
sh('git reset origin/main', { quiet: true });

step('Committing');
sh('git add -A');
const dirty = sh('git status --porcelain', { quiet: true }).trim();
if (dirty) sh('git commit -m ' + JSON.stringify(msg)); else console.log('  nothing new to commit');

step('Pushing to GitHub');
try { sh('git push origin HEAD:main'); } catch { die('Push failed. If asked to sign in, use your GitHub username and a Personal Access Token (Settings > Developer settings > Tokens), or run "gh auth login". Then run this command again.'); }
fs.writeFileSync(BASE, head('HEAD'));
console.log('\n\u2713 Pushed. Hostinger rebuilds from main in about a minute. Then hard-refresh (Ctrl+F5) and check /healthz.');
