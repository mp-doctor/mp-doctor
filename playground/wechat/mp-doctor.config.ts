import { defineConfig } from 'mp-doctor'

export default defineConfig({
  extends: ['recommended'],
  platform: 'mp-weixin',
  targets: { wechatBaseLibrary: '2.9.0' },
})
