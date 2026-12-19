import { resolveConfig } from 'mp-doctor'
import type {
  ConfigSnapshot,
  CustomRule,
  CustomRuleContext,
  MpDoctorOptions,
  ReportFormat,
  ResolvedConfig,
} from 'mp-doctor'

const result: ResolvedConfig = resolveConfig()
const snapshot: ConfigSnapshot = result.config

snapshot satisfies MpDoctorOptions
snapshot.reports satisfies ReportFormat[]
type Registrations = Extract<
  keyof ConfigSnapshot,
  'plugins' | 'platforms' | 'customRules'
>
declare const omitted: Registrations
omitted satisfies never

declare const context: CustomRuleContext
context satisfies Parameters<CustomRule['check']>[0]
