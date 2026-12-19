# Repository Guidelines

Run type-check scripts and TypeScript compiler commands directly. Preserve their original output and exit status.

## Project Structure

MP Doctor analyzes compiled mini program artifacts in a pnpm workspace. The repository root, `docs` and `playground/*` are private.

- `packages/mp-doctor` is the public facade and CLI executable. `packages/cli` and `packages/unplugin` handle the command line and bundlers.
- `packages-engine/core` owns configuration, scanning, diagnostics and baselines. Pass platform behavior through `PlatformAdapter`. Keep WeChat-specific checks and compatibility data in `packages-platforms/wechat`.
- `packages-engine/types` owns public contracts. Use `packages-engine/rule-sdk` for rule authoring and testing, `packages-engine/rules` for common checks, `packages-engine/presets` for official presets and `packages/reporter` for output.
- Keep platform adapters in `packages-platforms/<platform>`, the built-in registry in `packages-platforms/registry` and internal platform helpers in `packages-platforms/_shared`. Read npm names from package manifests.
- Use each package’s `src/index.ts` only for re-exports. Keep implementations and type declarations in sibling modules such as `core.ts`.
- `scripts/` updates platform compatibility tables. Run `pnpm run update:wechat` after upgrading `miniprogram-api-typings` or `pnpm run update:wxml` to refresh component data. Review the JSON diff and run the tests.
- Declare shared development tools such as `typescript`, `vitest`, and `tsdown` only in the root `package.json` under `devDependencies`.
- In each package’s `dependencies`, list only what its runtime code and public type declarations require. Declare specialized development and test tools in the `devDependencies` of each package that uses them. For example, `packages/reporter` declares `playwright` and `csv-parse`.
- Use `workspace:*` for internal dependencies and `catalog:` for external versions. Release all public packages together. Configure npm Trusted Publishing for each package using `mp-doctor/mp-doctor` and `release.yml`.

## Language

- Use English for all code comments, including JSDoc, inline comments, and comments in tests, scripts, playgrounds, and the VitePress source. Write test descriptions, benchmark names, package descriptions, and release notes in English.
- Write all built-in runtime messages, diagnostics, rule metadata, report labels, and test fixtures in English. Preserve user-provided text and source snippets verbatim. Keep Chinese rule translations in `docs/zh/rules/translations.json`.
- Reserve Simplified Chinese for Chinese documentation and the `简体中文` language switcher. Always label language links in their own language. English READMEs use `English | [简体中文](./README.zh-CN.md)`.
- Maintain English and Simplified Chinese versions of the root and package READMEs and VitePress pages. English is the default. Use `README.zh-CN.md` for Chinese READMEs and mirror English page paths under `docs/zh/`.

## Build, Test, and Development

Use Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` and the pnpm version pinned in `package.json`.

- `pnpm install --frozen-lockfile` installs the locked dependencies.
- `pnpm run build` uses tsdown to generate ES modules and declarations in each package’s `dist/`. Use `pnpm run dev` to rebuild on changes.
- `node packages/mp-doctor/dist/cli.mjs --help` lists CLI options. Replace `--help` with a Mini Program build directory to scan it.
- `pnpm run format:check`, `pnpm run lint`, and `pnpm run typecheck` check formatting, lint rules, and TypeScript types.
- `pnpm run test` builds all packages and runs Vitest once. Run `pnpm run test:browser` after installing Chromium with `pnpm --filter @mp-doctor/reporter exec playwright install --only-shell chromium`.
- `pnpm docs:dev`, `pnpm docs:build` and `pnpm docs:preview` manage VitePress. Vercel builds from `docs` on `main` with workspace access and serves `mp-doctor.ntnyq.dev`.
- `pnpm run pack:check` packs the built packages into `.artifacts/`.

## Coding Style and Naming

Use strict TypeScript, ES modules, and `import type` for type-only imports. Use camelCase for functions and PascalCase for types.

Indent with two spaces, use single quotes and trailing commas, and omit semicolons. Run `pnpm run format` to apply Oxfmt and `pnpm run lint` to check Oxlint rules.

## Testing Guidelines

- Keep tests and fixtures in the owning package’s `tests/` directory. Do not create a repository-level `tests/` directory.
- Name suites `<feature>.test.ts`, browser suites `<feature>.browser.test.ts` and type tests `<feature>.test-d.ts`.
- Use `createProject()` from `#testing` (`internal/testing.ts`) to write temporary build files. For each diagnostic, test a triggering example and a similar case that should pass. Assert the rule ID and source location.
- Run a focused suite with `pnpm run test packages-engine/rules/tests/javascript.test.ts`. Vitest has no configured coverage threshold.

## Commits and Pull Requests

The initial commit uses `chore: init commit`. Follow the same short English `type: summary` pattern, for example `fix: skip shadowed WeChat globals`.

Target `main`. Describe the behavior change, link related issues, and list the checks you ran. For report changes, include sample output or a screenshot of the HTML report.

## Rules

When adding or modifying source code or dotenv files, follow the [comment guidelines](.agents/rules/comments.md) and use the global `$add-comments` skill.
