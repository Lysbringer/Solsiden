// Run only in the release workflow. Uses its short-lived repository token.
// Publishes the versioned NSIS installer, its blockmap and latest.yml (read by the
// in-app updater) as one release: uploaded to a draft, verified, then made public.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { checkRelease } = require('./check-release.cjs');

function gh(...args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
const api = route => JSON.parse(gh('api', route));
const hash = (file, algorithm, encoding) => crypto.createHash(algorithm).update(fs.readFileSync(file)).digest(encoding);
const repo = process.env.GH_REPO;
// GitHub repository names are case-insensitive (the owner is now spelled Lysbringer).
if (process.env.GITHUB_ACTIONS !== 'true' || String(repo).toLowerCase() !== 'lysbringer/solsiden') {
  throw new Error('Publishing is only supported in the Solsiden release workflow.');
}
const { version, tag } = checkRelease();
// Notes come from every commit since the previous tag (plus optional releases/vX.Y.Z.md intro).
const { releaseNotes } = require('./release-notes.cjs');
const notes = 'release/RELEASE_NOTES.md';
const generated = releaseNotes({ version });
fs.mkdirSync('release', { recursive: true });
fs.writeFileSync(notes, generated.text);
console.log(`Release notes from ${generated.commits} commits since ${generated.previous || 'the beginning'}:\n${generated.text}`);

// Read the fields electron-updater relies on from the generated latest.yml.
function readLatest(file) {
  const text = fs.readFileSync(file, 'utf8');
  const field = name => (text.match(new RegExp(`^${name}:\\s*'?([^'\\r\\n]+)'?\\s*$`, 'm')) || [])[1];
  return { version: field('version'), path: field('path'), sha512: field('sha512') };
}

const setupName = `Solside-Setup-${version}-x64.exe`;
const setup = `release/${setupName}`;
const blockmap = `${setup}.blockmap`;
const latestYml = 'release/latest.yml';
for (const file of [setup, blockmap, latestYml]) if (!fs.existsSync(file)) throw new Error(`Missing build output: ${file}`);
if (fs.statSync(setup).size < 1024 * 1024) throw new Error('Installer is unexpectedly small.');
const latest = readLatest(latestYml);
const setupSha512 = hash(setup, 'sha512', 'base64');
if (latest.version !== version) throw new Error(`latest.yml version ${latest.version} does not match ${version}.`);
if (latest.path !== setupName) throw new Error(`latest.yml points to ${latest.path}, expected ${setupName}.`);
if (latest.sha512 !== setupSha512) throw new Error('latest.yml sha512 does not match the installer.');

// Paginate before any mutation; an API error must never look like an empty list.
const releases = JSON.parse(gh('api', '--paginate', '--slurp', `repos/${repo}/releases?per_page=100`)).flat();
const compare = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
if (releases.some(r => !r.draft && /^v\d+\.\d+\.\d+$/.test(r.tag_name) && compare(r.tag_name.slice(1), version) > 0)) {
  throw new Error('A newer release already exists; refusing to replace it.');
}
const existing = releases.find(r => r.tag_name === tag);
if (existing && !existing.draft) throw new Error('This version is already published. Choose a new version.');

// A fixed-name copy keeps the stable /releases/latest/download/Solside-Setup-x64.exe link for new users.
const stable = 'release/Solside-Setup-x64.exe';
fs.copyFileSync(setup, stable);
const setupSha256 = hash(setup, 'sha256', 'hex');
fs.writeFileSync('release/SHA256SUMS.txt', `${setupSha256}  ${setupName}\n${setupSha256}  ${path.basename(stable)}\n`);

if (!existing) {
  gh('release', 'create', tag, '--draft', '--target', process.env.GITHUB_SHA,
    '--title', `Solside ${tag}`, '--notes-file', notes);
}
gh('release', 'upload', tag, setup, blockmap, latestYml, stable, 'release/SHA256SUMS.txt', '--clobber');

// Verify what was actually uploaded before making the release visible to installed apps.
const verifyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solsiden-verify-'));
gh('release', 'download', tag, '--pattern', setupName, '--pattern', 'latest.yml', '--dir', verifyDir);
if (hash(path.join(verifyDir, setupName), 'sha512', 'base64') !== setupSha512) throw new Error('Uploaded installer checksum mismatch.');
const uploadedLatest = readLatest(path.join(verifyDir, 'latest.yml'));
if (uploadedLatest.sha512 !== setupSha512 || uploadedLatest.path !== setupName) throw new Error('Uploaded latest.yml does not match the installer.');
// The by-tag endpoint does not return drafts; find the draft in the release list.
const draft = JSON.parse(gh('api', '--paginate', '--slurp', `repos/${repo}/releases?per_page=100`)).flat().find(r => r.tag_name === tag);
if (!draft) throw new Error(`Draft release ${tag} not found after upload.`);
const stableAsset = draft.assets.find(a => a.name === path.basename(stable));
if (!stableAsset || stableAsset.size !== fs.statSync(setup).size) throw new Error('Uploaded stable installer copy is incomplete.');

gh('release', 'edit', tag, '--draft=false', '--latest', '--notes-file', notes);
const published = api(`repos/${repo}/releases/latest`);
const required = [setupName, `${setupName}.blockmap`, 'latest.yml', path.basename(stable)];
if (published.tag_name !== tag || !required.every(name => published.assets.some(a => a.name === name && a.state === 'uploaded'))) {
  throw new Error('New release is not available as latest; old assets have been retained.');
}
// Keep historical tags, notes and small blockmaps (used for differential downloads),
// but remove older installers and metadata so only the newest release is installable.
for (const release of releases) {
  if (release.tag_name === tag || release.draft || release.prerelease ||
      !/^v\d+\.\d+\.\d+$/.test(release.tag_name) || compare(release.tag_name.slice(1), version) >= 0) continue;
  for (const asset of release.assets) {
    if (/^Solside-Setup-.*\.exe$/.test(asset.name) || ['SHA256SUMS.txt', 'latest.yml'].includes(asset.name)) {
      gh('release', 'delete-asset', release.tag_name, asset.name, '--yes');
    }
  }
}
console.log(`Published ${tag}: https://github.com/${repo}/releases/latest`);
