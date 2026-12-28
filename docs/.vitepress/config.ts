import { defineConfig } from 'vitepress'
import chinese from '../zh/locale.json' with { type: 'json' }

/**
 * Share page paths across locales and use the Chinese labels only under /zh/.
 * @param zh - Whether to build navigation for the Chinese documentation.
 * @returns Localized navigation, sidebar, footer, and edit link.
 */
function navigation(zh: boolean) {
  const base = zh ? '/zh' : ''
  const pages = [
    ['Guide', '/guide/getting-started'],
    ['CLI', '/guide/cli'],
    ['Bundlers', '/guide/unplugin'],
    ['Reports', '/guide/reports'],
    ['Baseline and CI', '/guide/baseline'],
    ['Configuration', '/config/'],
    ['Presets and rules', '/config/rules'],
    ['Rule reference', '/rules/'],
    ['WeChat', '/platforms/wechat'],
    ['Douyin', '/platforms/douyin'],
    ['Alipay', '/platforms/alipay'],
    ['QQ', '/platforms/qq'],
    ['Baidu', '/platforms/baidu'],
    ['Xiaohongshu', '/platforms/xhs'],
    ['Node.js API', '/api/'],
    ['Write a rule', '/developer/create-rule'],
    ['Platform adapters', '/developer/platform'],
    ['Device sampling', '/developer/runtime-probe'],
    ['API and type migration', '/api/migration'],
    ['First release', '/developer/release'],
  ] as const
  const items = pages.map(([en, path]) => ({
    text: zh ? chinese.pages[path] : en,
    link: base + path,
  }))

  return {
    docFooter: zh
      ? chinese.docFooter
      : { prev: 'Previous page', next: 'Next page' },
    editLink: {
      pattern: 'https://github.com/mp-doctor/mp-doctor/edit/main/docs/:path',
      text: zh ? chinese.editLink : 'Edit this page on GitHub',
    },
    nav: items.filter((_, i) => [0, 5, 7, 14, 15].includes(i)),
    sidebar: [
      {
        text: 'MP Doctor',
        items,
      },
    ],
  }
}

export default defineConfig({
  title: 'MP Doctor',
  cleanUrls: true,
  head: [
    [
      'link',
      {
        rel: 'icon',
        type: 'image/svg+xml',
        href: '/logo.svg',
      },
    ],
  ],
  sitemap: { hostname: 'https://mp-doctor.ntnyq.dev' },
  locales: {
    root: {
      label: 'English',
      lang: 'en',
      description: 'Static analysis for mini program build artifacts.',
      themeConfig: navigation(false),
    },
    zh: {
      label: chinese.label,
      lang: 'zh-CN',
      description: chinese.description,
      themeConfig: {
        ...navigation(true),
        ...chinese.theme,
      },
    },
  },
  themeConfig: {
    i18nRouting: true,
    logo: '/logo.svg',
    socialLinks: [
      {
        icon: 'github',
        link: 'https://github.com/mp-doctor/mp-doctor',
      },
    ],
    search: {
      provider: 'local',
      options: {
        locales: {
          zh: {
            translations: chinese.search,
          },
        },
      },
    },
  },
})
