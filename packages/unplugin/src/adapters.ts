import type { MpDoctorPluginOptions } from '@mp-doctor/types'

/**
 * Expose only the build interfaces used by the adapters to avoid loading declarations for every optional bundler supported by unplugin.
 *
 * @template Plugin - Plugin object accepted by the corresponding bundler.
 */
type Adapter<Plugin> = (options?: MpDoctorPluginOptions) => Plugin

/**
 * Vite, Rollup, and Rolldown identify plugins by name.
 */
type NamedPlugin = { name: string }

/**
 * webpack and Rspack read the output directory in the afterEmit hook.
 */
type Compiler = {
  options: { mode?: string | undefined; output: { path?: string | undefined } }
  hooks: {
    afterEmit: {
      tapPromise(name: string, handler: () => Promise<void>): void
    }
  }
}

/**
 * esbuild output settings and build completion callback.
 */
type Build = {
  initialOptions: {
    absWorkingDir?: string | undefined
    outdir?: string | undefined
    outfile?: string | undefined
    write?: boolean | undefined
  }
  onEnd(callback: (result: { errors: readonly unknown[] }) => void): void
}

/**
 * Bun writes artifacts to disk only when an output directory is configured.
 */
type BunBuild = {
  config: { outdir?: string | undefined }
  onEnd(callback: (result: { success: boolean }) => Promise<void>): void
}

/**
 * The raw factory also receives bundler names from other unplugin adapters.
 */
type Framework = keyof Adapters | 'farm' | 'unloader' | 'rsbuild'

/**
 * Build context read by the raw plugin factory.
 */
type Context = {
  versions: Partial<Record<Framework | 'unplugin', string>>
} & (
  | { framework: Exclude<Framework, 'webpack' | 'rspack'> }
  | { framework: 'webpack'; webpack: { compiler: Compiler } }
  | { framework: 'rspack'; rspack: { compiler: Compiler } }
)

/**
 * All build entry points share the same scan options.
 */
type Adapters = Record<'vite' | 'rollup' | 'rolldown', Adapter<NamedPlugin>> &
  Record<'webpack' | 'rspack', Adapter<{ apply(compiler: Compiler): void }>> & {
    bun: Adapter<NamedPlugin & { setup(build: BunBuild): void | Promise<void> }>
    esbuild: Adapter<
      NamedPlugin & { setup(build: Build): void | Promise<void> }
    >
  }

/**
 * MP Doctor build adapters and raw plugin factory.
 */
export type MpDoctorPlugin = Adapters & {
  /**
   * Create the raw plugin using the context supplied by the bundler.
   *
   * @param options - Scan options. Pass undefined to use the defaults.
   * @param meta - Bundler name, version, and compiler context.
   * @returns Plugin configuration passed to the adapter.
   * @example
   * ```typescript
   * import { MpDoctor } from 'mp-doctor'
   * const plugin = MpDoctor.raw(undefined, { framework: 'rollup', versions: {} })
   * ```
   */
  raw(
    options: MpDoctorPluginOptions | undefined,
    meta: Context,
  ): NamedPlugin & {
    enforce?: 'pre' | 'post' | undefined
    writeBundle?: (() => void | Promise<void>) | undefined
  }
}
