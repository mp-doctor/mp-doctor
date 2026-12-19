import type { PlatformAdapter } from '@mp-doctor/types'

export const demo: PlatformAdapter = {
  name: 'demo',
  defaultOutDir: 'mp',
  target: 'demoBaseLibrary',
  extensions: { scripts: ['.demo'], templates: ['.tpl'] },
  host: {
    global: 'demo',
    versions: { ping: '2.1' },
    rule: 'demo/api',
  },
  rules: {
    'demo/api': {
      meta: {
        name: 'api',
        description: 'Demo API',
        category: 'compatibility',
        suggestion: 'Check the base library version.',
      },
    },
    'demo/template': {
      meta: {
        name: 'template',
        description: 'Template marker',
        category: 'quality',
        suggestion: 'Remove the template marker.',
      },
    },
  },
  presets: {
    'demo/recommended': {
      autoDowngrade: true,
      rules: { 'demo/api': 'warn', 'demo/template': 'error' },
    },
  },
  setup() {
    return {
      owner: () => 'feature',
      inspect(file, emit) {
        const offset = file.code.indexOf('!')

        if (file.kind === 'template' && offset >= 0) {
          emit('demo/template', offset)
        }
      },
    }
  },
}
