import alipay, { alipay as namedAlipay } from '@mp-doctor/platform-alipay'
import baidu, { baidu as namedBaidu } from '@mp-doctor/platform-baidu'
import douyin, { douyin as namedDouyin } from '@mp-doctor/platform-douyin'
import qq, { qq as namedQq } from '@mp-doctor/platform-qq'
import wechat, { wechat as namedWechat } from '@mp-doctor/platform-wechat'
import xhs, { xhs as namedXhs } from '@mp-doctor/platform-xhs'
import { platforms } from '@mp-doctor/platforms'
import type { PlatformRegistry } from '@mp-doctor/types'

platforms satisfies PlatformRegistry
const adapters = [wechat, douyin, alipay, qq, baidu, xhs] as const
const named = [
  namedWechat,
  namedDouyin,
  namedAlipay,
  namedQq,
  namedBaidu,
  namedXhs,
] as const

adapters satisfies typeof platforms
named satisfies typeof adapters
