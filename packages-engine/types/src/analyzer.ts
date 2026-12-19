import type { ReferenceKind } from './analysis'
import type {
  PlatformContext,
  PlatformHooks,
  PlatformAdapter,
} from './platform'
import type {
  RuleId,
  FileKind,
  RuleFile,
  SyncHookResult,
  RuleReport,
} from './rule'

/**
 * Initialize once per scan for rules sharing the same analyzer or a platform reference analyzer.
 * Return a synchronous visitor for parsed files. Ordinary plugin rules use create and RuleHooks.
 */
export type AnalyzerFactory = (
  project: PlatformContext,
  adapter: PlatformAdapter,
  hooks: PlatformHooks,
) => FileAnalyzer

/**
 * Analyze one parsed artifact synchronously within the current scan.
 */
export interface FileAnalyzer {
  /**
   * Emit feature matches and dependency paths relative to the current artifact.
   */
  (file: RuleFile, emit: MatchEmitter, link: DependencyHandler): SyncHookResult
  /**
   * Artifact types to visit. If omitted, visit every successfully parsed file.
   */
  kinds?: readonly FileKind[]
  /**
   * Allow identical scripts to share a syntax tree within this scan. The analyzer
   * must preserve the tree and resolve paths separately for every file.
   * @default false
   */
  reuseScriptAst?: boolean
}

/**
 * @deprecated Use AnalyzerFactory for the initializer and FileAnalyzer for its result.
 */
export type SharedAnalyzer = AnalyzerFactory

/**
 * Analyzers report features using UTF-16 offsets.
 */
export type MatchEmitter = (
  rule: RuleId,
  offset: number,
  details?: Omit<RuleReport, 'offset'>,
) => void

/**
 * @deprecated Use MatchEmitter for analyzer events.
 */
export type Emit = MatchEmitter

/**
 * Static dependency and its offset in the file.
 */
export type DependencyHandler = (
  specifier: string,
  offset: number,
  kind?: ReferenceKind,
) => void

/**
 * @deprecated Use DependencyHandler for static references.
 */
export type Link = DependencyHandler
