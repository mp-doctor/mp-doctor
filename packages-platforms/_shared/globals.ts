/**
 * Browser objects unavailable to native Mini Program logic scripts.
 * See docs/developer/platform.md for each runtime's documented scope.
 */
export const browserGlobals = {
  /**
   * Browser window and its browsing context.
   */
  window: false,
  /**
   * DOM document owned by the view layer.
   */
  document: false,
  /**
   * Browser identity and capabilities, distinct from the navigator component.
   */
  navigator: false,
  /**
   * Origin-scoped Web Storage, distinct from platform storage APIs.
   */
  localStorage: false,
} as const
