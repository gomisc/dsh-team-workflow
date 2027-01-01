# Publishing dsh-team-workflow

Short guide for maintainers. The package lives on npm as [`dsh-team-workflow`](https://www.npmjs.com/package/dsh-team-workflow); the source repository is [github.com/gomisc/dsh-team-workflow](https://github.com/gomisc/dsh-team-workflow).

## Release process

1. Make sure everything is green: `npm test`, `node scripts/validate.mjs`.
2. Update `version` in `package.json` (semver) and commit.
3. Tag and push:

   ```sh
   git tag v2.0.0
   git push origin main --tags
   ```

4. The `publish.yml` workflow (triggered by `v*` tags) runs `npm ci`, `npm test`, and `npm stage publish`. This creates a **staged** release on npm — the package version is NOT live yet. No npm token is used; authentication is via GitHub OIDC (trusted publishing).
5. Approve the staged version: on npmjs.com open the package → **Staged Packages** → **Approve** (2FA is required). Or from a CLI with npm rights: `npm stage approve <stage-id>`.
6. After approval the version is published to the public registry. Verify: `npm view dsh-team-workflow version`.

## Trusted publisher setup (one-time)

On npmjs.com → package `dsh-team-workflow` → **Settings** → **Trusted Publisher** → **GitHub Actions**:

- Organization or user: `gomisc`
- Repository: `dsh-team-workflow`
- Workflow: `publish.yml`
- Allowed actions: only the staged-publish step (`npm stage publish`); a plain `npm publish` from this workflow must not be possible.

After the first successful trusted publish, additionally enable **"Require 2FA and disallow tokens"** on the package settings so manual token-based publishes are impossible.

## Notes

- npm 12 install-time defaults: newer npm versions default some install-time behaviors (e.g. stricter resolution / provenance expectations). Keep `package-lock.json` committed so CI installs are reproducible (`npm ci`); the lock file is committed to git but excluded from the npm tarball (not listed in `package.json` `files`).
- `npm stage publish` is used instead of `npm publish`: staged publishing lets a human review and approve each release on npmjs.com with 2FA before it goes live. The workflow never receives an npm token (`permissions: id-token: write` only grants OIDC).
- Do not commit `.npmrc` (it may contain tokens); it is gitignored.
- Local sanity check before tagging: `npm pack` to inspect the tarball file list; `npm pack --dry-run` shows what would be packed.