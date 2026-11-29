// Fails early when the version, tag and release notes do not line up.
// Usable from the release workflow and locally before tagging.
const fs = require('node:fs');
const path = require('node:path');

function checkRelease(env = process.env) {
 const version = require('../package.json').version;
 const tag = `v${version}`;
 if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`package.json version ${version} is not a stable x.y.z version.`);
 const ref = env.GITHUB_REF;
 if (ref && ref !== 'refs/heads/main' && ref !== `refs/tags/${tag}`) {
  throw new Error(`Run from main, or from tag ${tag} matching package.json (got ${ref}).`);
 }
 const notes = path.join(__dirname, '..', 'releases', `${tag}.md`);
 if (!fs.existsSync(notes)) throw new Error(`Missing release notes: releases/${tag}.md`);
 return { version, tag, notes: `releases/${tag}.md` };
}

module.exports = { checkRelease };
if (require.main === module) {
 const { tag, notes } = checkRelease();
 console.log(`Release ${tag} is consistent (${notes}).`);
}
