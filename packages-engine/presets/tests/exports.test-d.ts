import { createPresets } from '@mp-doctor/presets'
import type { Preset, RuleDefinition } from '@mp-doctor/types'

declare const rules: Record<string, RuleDefinition>
createPresets(rules).recommended satisfies Preset
