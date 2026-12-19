import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { shortenScopeIds } from './wechat-build.mjs'

test('员工分包同步压缩模板、样式和作用域，保留动态类、公共类、选择器及事件', t => {
  const root = mkdtempSync(join(tmpdir(), 'wechat-styles-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const base = join(root, 'pages', 'staff', 'jobs')
  mkdirSync(join(root, 'pages', 'staff'), { recursive: true })
  writeFileSync(join(root, 'app.wxss'), '.Q0,.shared-label{display:flex}')
  writeFileSync(base + '.js', 'obj=[["__scopeId","data-v-1"]];select(".draft-state")')
  writeFileSync(base + '.wxss', '.heading__title.data-v-1{color:red}.draft-state.data-v-1,.shared-label.data-v-1{color:blue}')
  writeFileSync(base + '.wxml', '<view class="heading__title data-v-1" bindtap="send"><text class="{{[\'heading__title\', \'data-v-1\', local]}}" virtualHostClass="data-v-1"/><view class="shared-label draft-state"/></view>')
  const snapshot = () => ['.js', '.wxss', '.wxml'].map(ext => readFileSync(base + ext, 'utf8'))
  shortenScopeIds(root)
  const [js, css, tpl] = snapshot()
  const [, id] = js.match(/"__scopeId","(\w+)"/)
  const [, label] = tpl.match(/class="(\w+) /)
  assert.equal(new Set([id, label, 'Q0']).size, 3)
  assert.ok(js.endsWith('select(".draft-state")'))
  assert.equal(css, '.' + label + '.' + id + '{color:red}.draft-state.' + id + ',.shared-label.' + id + '{color:blue}')
  assert.ok(tpl.includes('class="' + label + ' ' + id + '" bindtap="send"'))
  assert.ok(tpl.includes("['" + label + "', '" + id + "', local]"))
  assert.ok(tpl.includes('virtualHostClass="' + id + '"'))
  assert.ok(tpl.includes('class="shared-label draft-state"'))
  shortenScopeIds(root)
  assert.deepEqual(snapshot(), [js, css, tpl])
})

test('员工主题短名保留全局和组件级覆盖，不替换局部变量、动态变量或其他页面', t => {
  const root = mkdtempSync(join(tmpdir(), 'wechat-staff-theme-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (file, source) => writeFileSync(join(root, file), source)
  const read = file => readFileSync(join(root, file), 'utf8')
  for (const dir of ['pages/staff', 'pages/other', 'components']) mkdirSync(join(root, dir), { recursive: true })
  const app = 'page{--a:red;--k-paper:#fff;--k-ink:#333;--k-live:blue}.staff-surface{--k-paper:#fafafa}'
  const component = '.dialog{--k-paper:#eee;color:var(--k-paper)}'
  const css = '.local{--k-ink:#666}' + '.row{background:var(--k-paper);color:var(--k-ink);border-color:var(--k-live)}'.repeat(30)
  const js = 'setStyle("--k-live:red")'
  write('app.wxss', app)
  write('components/dialog.wxss', component)
  write('pages/other/room.wxss', css)
  write('pages/staff/jobs.wxss', css)
  write('pages/staff/jobs.js', js)
  shortenScopeIds(root)
  for (const [file, source] of [['app.wxss', app], ['components/dialog.wxss', component]]) {
    assert.equal(read(file), source.replaceAll('--k-paper:', '--b:var(--k-paper);--k-paper:'))
  }
  assert.equal(read('pages/staff/jobs.wxss'), css.replaceAll('var(--k-paper)', 'var(--b)'))
  assert.equal(read('pages/staff/jobs.js'), js)
  assert.equal(read('pages/other/room.wxss'), css)
  const before = [read('app.wxss'), read('pages/staff/jobs.wxss')]
  shortenScopeIds(root)
  assert.deepEqual([read('app.wxss'), read('pages/staff/jobs.wxss')], before)
})
