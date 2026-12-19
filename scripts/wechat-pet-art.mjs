import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

// 同一份图只放进使用它的分包。输出为 JS 数据，手机不依赖微信是否保留散装 WebP。
export const petGroups = {
  pet: { roots: ['room-items', 'pet-peek.webp'], consumers: ['PetPeek.js', 'PetLoft.js'] },
  community: { roots: ['pet-faces'], consumers: ['components/weekend-invite.js'] }
}

function files(root, name) {
  if (name.endsWith('.webp')) return [name]
  return readdirSync(join(root, name), { withFileTypes: true }).flatMap(entry => {
    const key = name + '/' + entry.name
    if (entry.isDirectory()) return files(root, key)
    return entry.isFile() && key.endsWith('.webp') ? [key] : []
  })
}

export function wechatPetArt() {
  return {
    name: 'kangaroo:wechat-pet-art',
    enforce: 'pre',
    transform(code, id) {
      const filename = id.split('?')[0].replaceAll('\\', '/')
      const group = filename.match(/\/pages\/(pet|community)\/local-art\.js$/)?.[1]
      if (!group) return null
      const root = resolve(filename, '../static')
      const table = {}
      for (const key of petGroups[group].roots.flatMap(dir => files(root, dir)).sort()) {
        const file = join(root, key)
        this.addWatchFile(file)
        const data = readFileSync(file)
        const digest = createHash('sha256').update(data).digest('hex').slice(0, 20)
        table[key] = [digest, data.toString('base64')]
      }
      const marker = '/* wx-pet-images */{}'
      if (!code.includes(marker)) this.error('Missing pet image table in ' + filename)
      return { code: code.replace(marker, () => JSON.stringify(table)), map: null }
    }
  }
}

export function checkEmbeddedPetArt(output, root) {
  const problems = []
  for (const [group, { roots, consumers }] of Object.entries(petGroups)) {
    const folder = join(output, 'pages', group)
    if (!consumers.some(name => existsSync(join(folder, name)))) continue
    const path = join(folder, 'local-art.js')
    const module = existsSync(path) ? readFileSync(path, 'utf8') : ''
    const source = join(root, 'pages', group, 'static')
    for (const dir of roots) {
      if (!existsSync(join(source, dir))) continue
      for (const key of files(source, dir)) {
        const original = readFileSync(join(source, key))
        if (!original.length || !module.includes(original.toString('base64'))) {
          problems.push('Missing embedded pet image: pages/' + group + '/static/' + key)
        }
      }
    }
  }
  return problems
}
