import type { MatchEmitter, PlatformContext } from '@mp-doctor/types'
import { jsonLocator } from './json'
import type { createReferenceChecks } from './references'

/**
 * Inputs for checking the artifacts behind a local usingComponents entry.
 */
export interface ComponentIndex {
  /**
   * Platform prefix for component errors.
   */
  namespace: string
  /**
   * Required template suffix including the dot.
   */
  extension: string
  /**
   * All build paths, including excluded dependencies.
   */
  files: ReadonlySet<string>
  /**
   * Read a mismatched component manifest to point to its flag.
   */
  read: (file: string) => string
  /**
   * Use the same root and relative path semantics as the reference graph.
   */
  resolve: ReturnType<typeof createReferenceChecks>['resolveLink']
  /**
   * Let the missing-reference rule own missing scripts when both checks run.
   */
  reportsMissing: (file: string) => boolean
}

/**
 * Resolve competing missing-reference diagnostics at the declaring manifest.
 * @param context - Per-file rule settings or standalone event subscriptions.
 * @param namespace - Adapter namespace shared by both rules.
 * @returns Whether the reference checker covers a missing implementation.
 */
export function reportsMissing(context: PlatformContext, namespace: string) {
  const rule = `${namespace}/missing-reference` as const

  return (file: string) =>
    context.isRuleEnabled?.(rule, file) ?? context.events?.has(rule) ?? true
}

/**
 * Verify the script, component flag and template at the declaration site.
 * @param context - Declaring manifest, cached JSON reader and reference settings.
 * @param script - Component path with its script extension.
 * @param offset - JSON string token in the declaring manifest.
 * @param emit - Diagnostic events for this manifest.
 */
export function checkComponent(
  {
    index,
    load,
    file,
  }: {
    index: ComponentIndex
    load: (path: string) => {
      config?: { component?: boolean | undefined } | undefined
      error?: { offset: number } | undefined
    }
    file: string
  },
  script: string,
  offset: number,
  emit: MatchEmitter,
) {
  const { target, resolved } = index.resolve(file, script)
  const base = target.replace(/\.js$/, '')
  const config = `${base}.json`
  const template = `${base}${index.extension}`
  const rule = `${index.namespace}/invalid-component` as const

  if (!index.files.has(target)) {
    if (!index.reportsMissing(file) || resolved !== undefined) {
      emit(rule, offset, { feature: `Missing component script ${target}` })
    }

    return
  }

  if (!index.files.has(config)) {
    emit(rule, offset, { feature: `Missing component configuration ${config}` })

    return
  }

  const manifest = load(config)

  if (manifest.config?.component !== true) {
    const flag =
      manifest.error?.offset ?? jsonLocator(index.read(config))(['component'])

    emit(rule, offset, {
      feature: `Expected component: true in ${config}`,
      relatedLocations: [
        { file: config, offset: flag, message: 'Component configuration' },
      ],
    })

    return
  }

  if (!index.files.has(template)) {
    emit(rule, offset, { feature: `Missing component template ${template}` })
  }
}
