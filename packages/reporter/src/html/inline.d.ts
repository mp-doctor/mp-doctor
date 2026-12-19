declare module '*?inline' {
  /**
   * Browser bundle embedded in each standalone report.
   */
  const code: string

  export default code
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  /**
   * Vue component compiled by the report build.
   */
  const component: DefineComponent

  export default component
}
