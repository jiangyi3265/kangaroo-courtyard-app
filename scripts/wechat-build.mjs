import { createRequire } from 'node:module'
import { join, extname, relative } from 'node:path'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'

// 微信工具还会降级一次 async。先按标准把块级绑定降为函数级绑定，
// 再让压缩器分配短名字，避免微信把内层短名提升到外层 import 上。
export function wechatBlockScopes() {
  const require = createRequire(process.env.UNI_CLI_CONTEXT
    ? join(process.env.UNI_CLI_CONTEXT, 'package.json') : import.meta.url)
  const { transformSync } = require('@babel/core')
  const blockScoping = require('@babel/plugin-transform-block-scoping')
  return {
    name: 'kangaroo:wechat-block-scopes',
    renderChunk: {
      order: 'pre',
      handler(code, chunk) {
        if (!/\basync\b/.test(code) || !/\b(?:let|const)\b/.test(code)) return null
        const result = transformSync(code, {
          filename: chunk.fileName, babelrc: false, configFile: false, sourceType: 'unambiguous',
          plugins: [blockScoping], compact: true, comments: false, sourceMaps: false
        })
        return { code: result.code, map: null }
      }
    }
  }
}

// uni 给列表里的事件起名用「第几个事件 + 这一行的 key」。图片加载失败后图片不再渲染，后面事件的序号整体往前挪，
// 微信里还挂着旧名字的图片再报一次失败，就会触发到卡片的点击（首页因此自己打开过岗位详情）。
// 给每处写法加一个固定编号，不同的事件永远不会重名。
export function nameListEvents(code, parse) {
  if (!/\.o\(/.test(code)) return null
  const sites = []
  const vendor = new Set()
  function visit(node) {
    if (!node || typeof node.type !== 'string') return
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init?.type === 'CallExpression' &&
      node.init.callee.name === 'require' && /(?:^|\/)common\/vendor\.js$|^\.\/vendor\.js$/.test(node.init.arguments[0]?.value || '')) vendor.add(node.id.name)
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed &&
      node.callee.property.name === 'o' && vendor.has(node.callee.object.name) && node.arguments.length === 2 &&
      node.arguments[1].type !== 'StringLiteral') sites.push(node.arguments[1])
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'extra' || key.endsWith('Comments')) continue
      const value = node[key]
      if (Array.isArray(value)) for (const child of value) visit(child)
      else if (value && typeof value === 'object') visit(value)
    }
  }
  visit(parse(code, { sourceType: 'unambiguous' }).program)
  if (!sites.length) return null
  sites.sort((a, b) => a.start - b.start)
  let out = '', from = 0
  sites.forEach((arg, i) => {
    // 一处事件里套着另一处时（编号参数互相嵌套）不该出现，出现就停下
    if (arg.start < from) throw new Error('List event keys overlap')
    out += code.slice(from, arg.start) + '"' + i.toString(36) + '."+(' + code.slice(arg.start, arg.end) + ')'
    from = arg.end
  })
  return out + code.slice(from)
}

export function wechatListEvents() {
  const require = createRequire(process.env.UNI_CLI_CONTEXT
    ? join(process.env.UNI_CLI_CONTEXT, 'package.json') : import.meta.url)
  const { parseSync } = require('@babel/core')
  const parse = (code, options) => {
    const file = parseSync(code, { ...options, babelrc: false, configFile: false })
    return file.program ? file : { program: file }
  }
  return {
    name: 'kangaroo:wechat-list-events',
    renderChunk: {
      order: 'pre',
      handler(code) {
        const named = nameListEvents(code, parse)
        return named === null ? null : { code: named, map: null }
      }
    }
  }
}

// 同一组件的脚本、模板和样式必须共用一个标识。全包统一映射，保留所有选择器和测试标识。
export function shortenScopeIds(directory) {
  const files = []
  function visit(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, item.name)
      if (item.isDirectory()) visit(file)
      else if (['.wxml', '.wxss', '.js'].includes(extname(file))) files.push(file)
    }
  }
  visit(directory)
  const pattern = /(?<![\w-])data-v-[a-zA-Z0-9]+(?![\w-])/g
  const used = new Set()
  const count = new Map()
  for (const file of files) {
    for (const id of readFileSync(file, 'utf8').match(pattern) || []) {
      used.add(id)
      if (/^data-v-[0-9a-f]{8}$/.test(id)) count.set(id, (count.get(id) || 0) + 1)
    }
  }
  const ids = [...count.keys()].sort((a,b) => count.get(b)-count.get(a) || a.localeCompare(b))
  const mapping = new Map()
  let next = 0
  for (const id of ids) {
    let short
    do { short = 'data-v-' + (next++).toString(36) } while (used.has(short))
    mapping.set(id, short)
  }
  for (const file of files) {
    const before = readFileSync(file, 'utf8')
    const after = before.replace(pattern, id => mapping.get(id) || id)
    if (after !== before) writeFileSync(file, after)
  }
  const styles = compactStaffStyles(files)
  compactStaffTheme(directory, files)
  return styles
}

// 微信会再次转译附带大量异步逻辑的员工分包。只缩短静态样式名，保持原路由、
// 事件、逻辑和跨包样式不变。每个缩写全局唯一，且必须能逐字还原编译产物。
function compactStaffStyles(allFiles) {
  const files = new Map(), externalScopes = new Set()
  const tokens = /[A-Za-z_][A-Za-z0-9_-]*/g
  const scope = /(?<![\w-])data-v-[a-z0-9]+(?![\w-])/g
  const classAttrs = / (?:class|virtualHostClass|hover-class)="[^"]*"/g
  const selector = /(?<=\.)[a-zA-Z_][\w-]*/g
  const reserved = new Set(), used = new Set(), scopes = new Set(), styles = new Set(), labels = new Set()
  const collect = (set, list) => { for (const key of list || []) set.add(key) }
  for (const file of allFiles) {
    const code = readFileSync(file, 'utf8')
    const local = /[\\/]pages[\\/]staff[\\/]/.test(file)
    const ext = extname(file)
    const words = code.match(tokens)
    collect(used, words)
    if (!local || ext === '.js') collect(reserved, words)
    if (!local) collect(externalScopes, code.match(scope))
    if (!local) continue
    files.set(file, code)
    collect(scopes, code.match(scope))
    if (ext === '.wxss') collect(styles, code.match(selector))
    if (ext === '.wxml') {
      for (const attr of code.match(classAttrs) || []) {
        const value = attr.slice(attr.indexOf('"') + 1, -1)
        for (const word of value.split(/\s+/)) if (/^[a-z][\w-]{6,}$/.test(word)) labels.add(word)
      }
    }
  }
  const mapping = new Map(), reverse = new Map()
  // 员工分包已有一千多个类。先用两位且全包未占用的名称，再回退到长名称。
  const pairs = []
  for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_') {
    for (const b of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_') {
      if (!used.has(a + b)) pairs.push(a + b)
    }
  }
  let index = 0
  const add = key => {
    let name
    do { name = pairs[index] || ('Q' + index.toString(36)); index++ } while (used.has(name))
    mapping.set(key, name)
    reverse.set(name, key)
  }
  for (const id of scopes) if (!externalScopes.has(id)) add(id)
  for (const key of labels) {
    if (styles.has(key) && !reserved.has(key) && !/^(?:data-|k-|uni-|is-|wx-|weui-)/.test(key)) add(key)
  }
  const swap = (code, ext, names) => {
    const lookup = word => names.get(word) || word
    if (ext === '.js') return code.replace(/(?<="__scopeId",")[\w-]+(?=")/g, lookup)
    if (ext === '.wxss') return code.replace(/(?:^|[{}])[^{}]+(?=\{)/g, rule => rule.replace(selector, lookup))
    return code.replace(classAttrs, attr => attr.replace(/(?<=["'\s])[\w-]+(?=["'\s])/g, lookup))
  }
  const pending = new Map()
  for (const [file, code] of files) {
    const compact = swap(code, extname(file), mapping)
    if (swap(compact, extname(file), reverse) !== code || (compact.match(scope) || []).some(id => mapping.has(id))) {
      throw new Error('Staff style mapping failed: ' + file)
    }
    if (compact !== code) pending.set(file, compact)
  }
  for (const [file, code] of pending) writeFileSync(file, code)
  return Object.fromEntries(mapping)
}

// 用短别名读取员工页高频主题色。每处原声明上都建立同一层级的别名，保留原名、
// 覆盖顺序和继承关系。动态赋值、在员工页局部重定义的变量一律不动。
function compactStaffTheme(directory, files) {
  const css = new Map(), names = new Set(), skip = new Set(), counts = new Map()
  const path = file => relative(directory, file).replaceAll('\\', '/')
  const isStaff = file => path(file).startsWith('pages/staff/')
  const definitions = /(?<=[{;])(\s*)(--k-[\w-]+)(?=\s*:)/g
  const reference = /var\((--k-[\w-]+)\)/g
  for (const file of files) {
    const code = readFileSync(file, 'utf8')
    for (const name of code.match(/(?<![\w-])--[a-z](?![\w-])/g) || []) names.add(name)
    if (extname(file) !== '.wxss') {
      for (const match of code.matchAll(/(--k-[\w-]+)(?=\s*:|["'])/g)) skip.add(match[1])
      continue
    }
    if (!isStaff(file) && path(file) !== 'app.wxss' && !path(file).startsWith('components/')) continue
    css.set(file, code)
    if (isStaff(file)) {
      for (const [, , key] of code.matchAll(definitions)) skip.add(key)
      for (const [, key] of code.matchAll(reference)) counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  const app = css.get(join(directory, 'app.wxss')) || ''
  const declared = new Set([...app.matchAll(definitions)].map(match => match[2]))
  const free = [...'abcdefghijklmnopqrstuvwxyz'].map(c => '--' + c).filter(name => !names.has(name))
  const aliases = new Map()
  for (const [key, count] of [...counts].sort((a, b) => b[1] - a[1])) {
    if (!free.length || count < 10) break
    if (!skip.has(key) && declared.has(key)) aliases.set(key, free.shift())
  }
  if (!aliases.size) return
  const originals = new Map([...aliases].map(([key, name]) => [name, key]))
  for (const [file, code] of css) {
    const short = isStaff(file) ? code.replace(reference, (term, key) =>
      aliases.has(key) ? 'var(' + aliases.get(key) + ')' : term) : code
    if (short.replace(/var\((--[a-z])\)/g, (term, name) =>
      originals.has(name) ? 'var(' + originals.get(name) + ')' : term) !== code) {
      throw new Error('Staff theme mapping failed: ' + file)
    }
    const after = short.replace(definitions, (term, space, key) =>
      aliases.has(key) ? aliases.get(key) + ':var(' + key + ');' + term : term)
    if (after !== code) writeFileSync(file, after)
  }
}
