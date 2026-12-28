import logoUrl from '../../../../docs/public/logo.svg'
import { escapeHtml } from './escape'

/**
 * SVG data URLs can contain literal quotes inside the markup.
 */
const logo = escapeHtml(logoUrl)

/**
 * Embed the icon so saved reports can be opened without a web server.
 */
export const REPORT_FAVICON = `<link rel="icon" type="image/svg+xml" href="${logo}">`

/**
 * The adjacent product name provides the accessible label.
 */
export const REPORT_LOGO = `<img src="${logo}" width="34" height="34" alt="">`
