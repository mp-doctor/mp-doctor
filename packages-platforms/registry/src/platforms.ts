import { alipay } from '@mp-doctor/platform-alipay'
import { baidu } from '@mp-doctor/platform-baidu'
import { douyin } from '@mp-doctor/platform-douyin'
import { qq } from '@mp-doctor/platform-qq'
import { wechat } from '@mp-doctor/platform-wechat'
import { xhs } from '@mp-doctor/platform-xhs'
import type { PlatformRegistry } from '@mp-doctor/types'

/**
 * The CLI, Node.js API, and build plugins share the built-in platforms. The first platform is the default.
 */
export const platforms = Object.freeze([
  wechat,
  douyin,
  alipay,
  qq,
  baidu,
  xhs,
] as const satisfies PlatformRegistry)
