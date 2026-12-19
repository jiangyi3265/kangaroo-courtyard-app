import { writeFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { reportMpPackage, retainPetAssets } from './scripts/mp-package.mjs'
import { wechatPetArt } from './scripts/wechat-pet-art.mjs'
import { wechatCareArt } from './scripts/wechat-care-art.mjs'
import { devApiConfig } from './scripts/dev-api.mjs'
import { wechatBlockScopes, wechatListEvents, shortenScopeIds } from './scripts/wechat-build.mjs'

export default defineConfig(({ command, mode }) => ({
  ...devApiConfig(command, process.env.UNI_PLATFORM, loadEnv(mode, process.cwd(), 'VITE_')),
  // HBuilderX ships a different development runtime from the CLI. Minify both
  // so a preview build does not exceed the main-package limit either.
  build: process.env.UNI_PLATFORM === 'mp-weixin'
    ? { minify: 'terser', sourcemap: false }
    : {},
  plugins: [
    process.env.UNI_PLATFORM === 'mp-weixin' && wechatPetArt(),
    process.env.UNI_PLATFORM === 'mp-weixin' && wechatCareArt(),
    uni(),
    process.env.UNI_PLATFORM === 'mp-weixin' && wechatListEvents(),
    process.env.UNI_PLATFORM === 'mp-weixin' && wechatBlockScopes(),
    {
      name: 'kangaroo:mp-package-check',
      apply: 'build',
      closeBundle() {
        if (process.env.UNI_PLATFORM === 'mp-weixin') {
          const styles = shortenScopeIds(process.env.UNI_OUTPUT_DIR)
          // 只有自动化测试会设这个变量：留一份「原样式名 → 缩短后」的对照表，放在包外面
          if (process.env.KG_STYLE_MAP) writeFileSync(process.env.KG_STYLE_MAP, JSON.stringify(styles))
          retainPetAssets(process.env.UNI_OUTPUT_DIR)
          reportMpPackage(process.env.UNI_OUTPUT_DIR)
        }
      }
    }
  ]
}))
