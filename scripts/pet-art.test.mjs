import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

// 直接运行产品图片读取逻辑，只模拟微信文件系统。使用项目原图，不替换后端。
const code = readFileSync(new URL('../common/pet-art.js', import.meta.url), 'utf8')
const source = code.replace('export function localArtwork', 'function localArtwork') + '\nlocalArtwork'
function setup() {
  const files = new Map()
  const stats = { writes: 0, full: false }
  const fs = {
    accessSync(path) { if (!files.has(path)) throw Error('ENOENT') },
    readFileSync(path, format) { this.accessSync(path); return files.get(path).toString(format) },
    writeFileSync(path, data, format) {
      if (stats.full) throw Error('ENOSPC')
      assert.equal(format, 'base64')
      files.set(path, Buffer.from(data, format))
      stats.writes++
    }
  }
  const resolve = runInNewContext(source, {
    wx: { env: { USER_DATA_PATH: 'wxfile://usr' }, getFileSystemManager: () => fs }, console
  })
  const name = 'pet-peek.webp'
  const original = readFileSync(new URL('../pages/pet/static/' + name, import.meta.url))
  const id = createHash('sha256').update(original).digest('hex').slice(0, 20)
  const path = 'wxfile://usr/roo-art-' + id + '.webp'
  const visit = () => resolve('/pages/pet/static/', { [name]: [id, original.toString('base64')] })
  return { files, stats, original, path, name, visit }
}
test('a removed picture is restored on the next visit within the same WeChat session', () => {
  const { files, stats, original, path, name, visit } = setup()
  const show = visit()
  assert.equal(show(name), path)
  assert.deepEqual(files.get(path), original)
  files.delete(path)
  assert.equal(show(name), path)
  assert.ok(files.get(path)?.equals(original), 'missing file must be restored from the package')
  assert.equal(stats.writes, 2)
})
test('a truncated file from a failed write is repaired after restart', () => {
  const { files, stats, original, path, name, visit } = setup()
  files.set(path, original.subarray(0, 12))
  assert.equal(visit()(name), path)
  assert.ok(files.get(path)?.equals(original), 'the file must match the full original')
  assert.equal(stats.writes, 1)
})
test('a damaged image of the correct length is never returned as valid artwork', () => {
  const { files, original, path, name, visit } = setup()
  const show = visit()
  assert.equal(show(name), path)
  const broken = Buffer.from(original)
  broken[0] ^= 255
  files.set(path, broken)
  assert.equal(show(name), path)
  assert.ok(files.get(path)?.equals(original), 'the content must match even when the byte count is unchanged')
})
test('intact cache survives page changes without rewriting or changing the original', () => {
  const { files, stats, path, original, name, visit } = setup()
  const show = visit()
  for (const read of [show, show, visit()]) {
    assert.equal(read(name), path)
    assert.deepEqual(files.get(path), original)
    assert.equal(read('wood-house.jpg'), '/pages/pet/static/wood-house.jpg')
  }
  assert.equal(stats.writes, 1)
})
test('storage full plus a corrupt cache uses the embedded original', () => {
  const { files, stats, original, path, name, visit } = setup()
  files.set(path, Buffer.alloc(0))
  stats.full = true
  const show = visit()
  assert.ok(show(name) === 'data:image/webp;base64,' + original.toString('base64'))
  assert.equal(stats.writes, 0)
})
