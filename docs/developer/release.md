# First release checklist

1. Check the npm names, ownership, public access and available version for all [16 packages](../api/migration). Configure npm Trusted Publishing for each package with repository `mp-doctor/mp-doctor` and workflow `release.yml`.
2. From a clean checkout of `main`, use the Node.js and pnpm versions specified in the root manifest. Run `pnpm install --frozen-lockfile`, `pnpm run release:check` and `pnpm run test:browser`. Install Chromium with `pnpm --filter @mp-doctor/reporter exec playwright install --only-shell chromium` when needed.
3. Confirm the source and distribution type checks, tests and documentation build pass. The final `pack:check` checks archive contents and installs the tarballs in a temporary project. It loads every public entry and exercises the CLI, Node.js API, a custom rule and an esbuild build. The install needs cached or downloadable external dependencies.
4. Review bilingual documentation, the [migration table](../api/migration), [report compatibility](../guide/reports#schema) and English release notes. Choose one version for the root and all public packages. Check the version diff and tag before pushing. A `v*` tag triggers publication.
5. Monitor the release workflow and check all published versions and provenance. Install the published version in a clean project and verify the CLI and JSON output.

## Candidate verification

- Check the CI matrix on Linux, Windows and macOS with Node.js 22, 24 and 26. Review changes to `packages/mp-doctor/tests/exports.json` against the migration table. Both npm and pnpm install the packed files in separate temporary projects.
- Run `npm whoami` and `npm trust list mp-doctor`. Repeat the trust check for every scoped name in the package manifests. Confirm the GitHub owner, repository, workflow filename and publish permission against [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/). Resolve missing packages or permissions before tagging.
- For a local rehearsal, run `npm publish <archive.tgz> --dry-run --access public --tag next --ignore-scripts` for each candidate archive. Use an unused version. A dry run checks package metadata. The hosted publish job exercises OIDC.
- The workflow requires a tag matching the root version, rejects `v0.0.0` and sends prereleases to `next` and stable releases to `latest`. Only the publish job receives the OIDC permission. It publishes the tested tarballs, with `mp-doctor` last. If a run stops partway, inspect the registry for every package before retrying.
