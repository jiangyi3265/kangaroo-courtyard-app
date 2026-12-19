import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { nameListEvents } from './wechat-build.mjs'

// 和编译时用同一套解析器；单独跑时用 HBuilderX 自带的
const cli = process.env.UNI_CLI_CONTEXT || 'D:/HBuilderX.5.07.2026041006/HBuilderX/plugins/uniapp-cli-vite'
const { parseSync } = createRequire(join(cli, 'package.json'))('@babel/core')
const parse = (code, options) => {
  const file = parseSync(code, { ...options, babelrc: false, configFile: false })
  return file.program ? file : { program: file }
}

// 编译后的列表模板：封面没坏时有图片的 error 事件，每张卡都有点击事件。编号规则和微信运行时的 vOn 一致
const compiled = `const common_vendor = require("../../common/vendor.js");
module.exports = (jobs, broken, log) => common_vendor.f(jobs, (job) => common_vendor.e(
  broken[job.id] ? {} : { f: common_vendor.o(($event) => log("图片坏了", job.id), job.id) },
  { m: common_vendor.o(($event) => log("打开详情", job.id), job.id), n: common_vendor.o(close, "30") }));`

function run(code) {
  const page = {}, opened = [], broken = {}
  let index = 0
  const vendor = {
    f: (list, fn) => list.map(fn), e: Object.assign,
    o: (fn, key) => { const name = 'e' + index++ + '_' + key; page[name] = fn; return name }
  }
  const module = {}
  new Function('require', 'module', 'close', code)(() => vendor, module, () => {})
  const render = () => { index = 0; return module.exports([{ id: 1 }, { id: 2 }, { id: 3 }], broken, (what, id) => what === '图片坏了' ? broken[id] = true : opened.push(id)) }
  const shown = render()
  // 微信视图层还挂着第一次渲染的名字，三张图接连报失败，每次之后逻辑层都重新渲染
  for (const row of shown) { page[row.f]?.(); render(); page[row.f]?.() }
  return { opened, broken, page, render }
}

test('修之前：封面加载失败会触发卡片点击', () => {
  assert.ok(run(compiled).opened.length > 0)
})

test('修之后：封面加载失败只记失败，不会打开卡片；真的点卡片仍能打开', () => {
  const result = run(nameListEvents(compiled, parse))
  assert.deepEqual(result.opened, [])
  assert.deepEqual(result.broken, { 1: true, 2: true, 3: true })
  for (const row of result.render()) result.page[row.m]()
  assert.deepEqual(result.opened, [1, 2, 3])
})

test('只改列表里的事件编号，固定编号和别的代码逐字不变', () => {
  const next = nameListEvents(compiled, parse)
  assert.equal(next.replace('"0."+(job.id)', 'job.id').replace('"1."+(job.id)', 'job.id'), compiled)
  assert.equal(nameListEvents('const a=require("./common/vendor.js");a.o(go,"1")', parse), null)
  assert.equal(nameListEvents('const b={o(){}};b.o(go,key)', parse), null)
})
