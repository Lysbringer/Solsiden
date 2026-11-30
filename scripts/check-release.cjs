// Fails early when the version and tag do not line up.
// Usable from the release workflow and locally before tagging.
// Release notes are generated from commits (scripts/release-notes.cjs);
// releases/vX.Y.Z.md is an optional introduction.

function checkRelease(env = process.env) {
 const version = require('../package.json').version;
 const tag = `v${version}`;
 if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`package.json version ${version} is not a stable x.y.z version.`);
 const ref = env.GITHUB_REF;
 if (ref && ref !== 'refs/heads/main' && ref !== `refs/tags/${tag}`) {
  throw new Error(`Run from main, or from tag ${tag} matching package.json (got ${ref}).`);
 }
 return { version, tag };
}

module.exports = { checkRelease };
if (require.main === module) {
 const { tag } = checkRelease();
 console.log(`Release ${tag} is consistent with package.json.`);
}
