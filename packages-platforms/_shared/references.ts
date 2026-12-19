import { posix } from 'node:path'
import type { MatchEmitter, PlatformContext } from '@mp-doctor/types'
import type { PageManifest } from './pages'

/**
 * Resolve static references and enforce ordinary and independent subpackage boundaries.
 * @param context - File index and resolution candidates tracked for incremental scans.
 * @param app - Validated subpackage declarations.
 * @param namespace - Prefix of the platform's reference events.
 * @returns Package owner, path resolver and reference checker.
 */
export function createReferenceChecks(
  { files, dependOn }: PlatformContext,
  app: PageManifest,
  namespace: string,
) {
  const { owner, canReferencePackage } = packagePolicy(app)

  function resolveLink(file: string, specifier: string) {
    const target = posix.normalize(
      specifier.startsWith('/')
        ? specifier.slice(1)
        : posix.join(posix.dirname(file), specifier),
    )
    const resolved = [
      target,
      `${target}.js`,
      `${target}/index.js`,
      `${target}.json`,
    ].find(path => {
      // A new higher-priority file can change the result even when the old target still exists.
      dependOn?.(path)

      return files.has(path)
    })

    return {
      target,
      resolved,
    }
  }

  function check(
    file: string,
    emit: MatchEmitter,
    specifier: string,
    offset: number,
  ) {
    const { target, resolved } = resolveLink(file, specifier)

    if (resolved === undefined) {
      emit(`${namespace}/missing-reference`, offset, { feature: target })

      return
    }

    if (!canReferencePackage(owner(file), owner(resolved))) {
      emit(`${namespace}/cross-package`, offset, { feature: resolved })
    }
  }

  return {
    packageHooks: {
      owner,
      canReferencePackage,
      resolve(file: string, specifier: string) {
        return resolveLink(file, specifier).resolved
      },
    },
    resolveLink,
    check,
  }
}

/**
 * Resolve nested package roots before their parents and isolate independent packages.
 * @param app - Validated application manifest.
 * @returns Ownership and sharing policy for diagnostics and size projections.
 */
function packagePolicy(app: PageManifest) {
  const packages = app.subPackages ?? app.subpackages ?? []
  const roots = packages
    .map(item => item.root.replace(/\/$/, ''))
    .toSorted((a, b) => b.length - a.length)
  const independent = new Set(
    packages
      .filter(item => item.independent === true)
      .map(item => item.root.replace(/\/$/, '')),
  )

  function owner(file: string) {
    return roots.find(root => file.startsWith(`${root}/`)) ?? ''
  }

  function canReferencePackage(from: string, to: string) {
    return from === to || (to === '' && !independent.has(from))
  }

  return {
    owner,
    canReferencePackage,
  }
}
