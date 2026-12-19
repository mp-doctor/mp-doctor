import { dirname } from 'node:path'
import process from 'node:process'
import { PLUGIN_NAME } from '@mp-doctor/core'
import type { MpDoctorPluginOptions, PlatformRegistry } from '@mp-doctor/types'
import type { UnpluginContextMeta, UnpluginOptions } from 'unplugin'
import { createUnplugin } from 'unplugin'
import type { MpDoctorPlugin } from './adapters'
import { createBuildCheck, mergeProfile } from './rebuild'

/**
 * Read the configuration of bundlers that use afterEmit.
 * @param meta - Build context from unplugin.
 * @returns Known compiler settings. Other bundlers provide it through their own write hooks.
 */
function compilerOptions(meta: UnpluginContextMeta) {
  if (meta.framework === 'webpack') {
    return meta.webpack.compiler.options
  }

  if (meta.framework === 'rspack') {
    return meta.rspack.compiler.options
  }

  return undefined
}

/**
 * Bind the entry point's platform list for all bundlers to share.
 * @param platforms - Platform list with the default platform first.
 * @returns Bundler adapters and the raw plugin factory.
 * @example
 * ```typescript
 * import { createMpDoctor } from '@mp-doctor/unplugin'
 * const doctor = createMpDoctor([{ name: 'demo', defaultOutDir: 'build' }])
 * const plugin = doctor.vite({ reports: ['json'] })
 * ```
 */
export function createMpDoctor(platforms: PlatformRegistry): MpDoctorPlugin {
  return createUnplugin<MpDoctorPluginOptions | undefined, false>(
    (options, meta) => createPlugin(platforms, options ?? {}, meta),
  )
}

/**
 * After each bundler writes to disk, use the root directory and scan options specific to that build.
 * @param platforms - Platforms registered by the entry point.
 * @param options - User-supplied configuration.
 * @param meta - Bundler context.
 * @returns Plugin hooks for the current build.
 */
function createPlugin(
  platforms: PlatformRegistry,
  options: MpDoctorPluginOptions,
  meta: UnpluginContextMeta,
): UnpluginOptions {
  const check = createCheck(platforms, options)
  const compiler = compilerOptions(meta)
  let bundlerMode: string | undefined = compiler?.mode
  let root: string | undefined

  // Wait for earlier asynchronous write hooks to finish so the scan includes static files added by other plugins.
  const writeBundle = {
    order: 'post' as const,
    sequential: true,
    handler(output: { dir?: string | undefined; file?: string | undefined }) {
      return check(bundlerMode, root, output.dir, output.file)
    },
  }

  return {
    name: PLUGIN_NAME,
    enforce: 'post',
    vite: {
      apply: 'build',
      configResolved(config) {
        root = config.root
        bundlerMode = config.mode
      },
      writeBundle,
    },
    rollup: { writeBundle },
    rolldown: { writeBundle },
    // Native Bun and esbuild callbacks distinguish failed builds from in-memory output.
    writeBundle:
      meta.framework === 'bun' || meta.framework === 'esbuild'
        ? undefined
        : () => check(bundlerMode, root, compiler?.output.path),
    bun: {
      setup(build) {
        build.onEnd(async result => {
          const { outdir } = build.config

          if (result.success && outdir !== undefined && outdir !== '') {
            await check(bundlerMode, root, outdir)
          }
        })
      },
    },
    esbuild: {
      setup(build) {
        const config = build.initialOptions

        root = config.absWorkingDir
        build.onEnd(result => {
          if (!result.errors.length && config.write !== false) {
            return check(bundlerMode, root, config.outdir, config.outfile)
          }

          return undefined
        })
      },
    },
  }
}

/**
 * Resolve explicit overrides before falling back to paths from the bundler.
 * @param platforms - Registered adapters.
 * @param options - Shared settings and build profiles.
 * @returns A check bound to the plugin instance's cache.
 */
function createCheck(
  platforms: PlatformRegistry,
  options: MpDoctorPluginOptions,
) {
  const { mode, development, production, quietRebuilds, onScan, ...base } =
    options
  const profiles = { development, production }
  const run = createBuildCheck(platforms, onScan, quietRebuilds)

  return (bundlerMode?: string, root?: string, dir?: string, file?: string) => {
    const profile =
      (mode ?? bundlerMode ?? process.env['NODE_ENV']) === 'development'
        ? 'development'
        : 'production'
    const settings = mergeProfile(base, profiles[profile])
    const outDir =
      settings.outDir ?? dir ?? (file !== undefined ? dirname(file) : undefined)

    return run(
      {
        ...settings,
        ...(root !== undefined && settings.root === undefined ? { root } : {}),
        ...(outDir !== undefined ? { outDir } : {}),
      },
      profile,
    )
  }
}
