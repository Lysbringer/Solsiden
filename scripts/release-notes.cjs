// Builds release notes from the commits since the previous vX.Y.Z tag.
// Each commit's first line becomes a bullet and its body is indented under it.
// chore:/test:/docs:/ci: commits and "Release X.Y.Z" version bumps are left out.
// Optional introduction: releases/vX.Y.Z.md.
//
//   node scripts/release-notes.cjs            preview for the version in package.json
//   node scripts/release-notes.cjs --out FILE write the notes to FILE
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function findGit() {
  if (process.env.GIT) return process.env.GIT;
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return 'git'; } catch {}
  const base = path.join(process.env.LOCALAPPDATA || '', 'GitHubDesktop');
  if (fs.existsSync(base)) {
    const app = fs.readdirSync(base).filter(d => d.startsWith('app-')).sort().pop();
    const exe = app && path.join(base, app, 'resources', 'app', 'git', 'cmd', 'git.exe');
    if (exe && fs.existsSync(exe)) return exe;
  }
  throw new Error('git was not found.');
}
const GIT = findGit();
const git = (...args) => execFileSync(GIT, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const SKIP = /^(chore|test|tests|docs|ci|build)(\(.+\))?!?:|^Release \d+\.\d+\.\d+$/i;

function releaseNotes({ version = require('../package.json').version, head = 'HEAD' } = {}) {
  const tag = `v${version}`;
  // The newest stable tag that is an ancestor of head, excluding the tag being released.
  const tags = git('tag', '--merged', head, '--list', 'v*', '--sort=-v:refname')
    .split('\n').map(t => t.trim()).filter(t => /^v\d+\.\d+\.\d+$/.test(t) && t !== tag);
  const previous = tags[0];
  const range = previous ? `${previous}..${head}` : head;
  const raw = git('log', range, '--no-merges', '--reverse', '--format=%s%x1f%b%x1e');
  const commits = raw.split('\x1e').map(c => c.trim()).filter(Boolean).map(c => {
    const [subject, body = ''] = c.split('\x1f');
    return { subject: subject.trim(), body: body.trim() };
  });
  const changes = commits.filter(c => !SKIP.test(c.subject)).map(c => {
    // Drop trailers such as Co-authored-by from the body.
    const body = c.body.split('\n').filter(l => !/^[\w-]+: .+/.test(l.trim()) || /^\s*-/.test(l)).join('\n').trim();
    return `- ${c.subject}${body ? '\n' + body.split('\n').map(l => `  ${l}`.trimEnd()).join('\n') : ''}`;
  });

  const parts = [`Solside ${version} for Windows x64.`];
  const introFile = path.join(__dirname, '..', 'releases', `${tag}.md`);
  if (fs.existsSync(introFile)) parts.push(fs.readFileSync(introFile, 'utf8').trim());
  parts.push(`## Changes\n\n${changes.length ? changes.join('\n') : '- Maintenance and internal improvements.'}`);
  parts.push('## Installing and updating\n\nSolside updates itself: **Innstillinger → Oppdateringer → Se etter oppdateringer**, then **Last ned oppdatering** and **Start på nytt for å oppdatere**. Saved articles, settings and API keys are kept.\n\nFor a new installation, download **Solside-Setup-x64.exe** and run it. The installer is unsigned, so Windows may show a publisher warning. SHA256SUMS.txt contains its checksum.');
  return { tag, previous, commits: commits.length, text: parts.join('\n\n') + '\n' };
}

module.exports = { releaseNotes };
if (require.main === module) {
  const outIndex = process.argv.indexOf('--out');
  const notes = releaseNotes();
  if (outIndex > 0) {
    fs.writeFileSync(process.argv[outIndex + 1], notes.text);
    console.log(`Wrote notes for ${notes.tag} (${notes.commits} commits since ${notes.previous || 'the beginning'}).`);
  } else {
    console.log(`Release notes for ${notes.tag}, from ${notes.commits} commits since ${notes.previous || 'the beginning'}:\n`);
    console.log(notes.text);
  }
}
