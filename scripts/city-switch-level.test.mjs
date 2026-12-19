// 只读本地全国字典，直接执行切换城市页的脚本和 Vue 模板。无需启动服务、访问网络或修改数据库。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse, babelParse } from '@vue/compiler-sfc'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const sql = read('../../RuoYi-Vue/sql/kangaroo/V25__national_cities.sql')
const all = [...sql.matchAll(/^insert into kg_city \(([^)]+)\) values \((.+?)\) on duplicate key update/gm)].map(([, columns, tuple]) => {
  const fields = columns.split(',').map(name => name.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()))
  const values = tuple.match(/'(?:''|[^'])*'|[^,]+/g)
  assert.equal(values.length, fields.length)
  return Object.fromEntries(fields.map((key, i) => [key, values[i].replace(/^'|'$/g, '')]))
})
assert.equal(all.length, JSON.parse(read('../../RuoYi-Vue/ruoyi-kangaroo/src/main/resources/geo/source.json')).catalog_entries)
const { descriptor, errors } = parse(read('../pages/home/city.vue'))
assert.deepEqual(errors, [])
const source = descriptor.scriptSetup.content
const nodes = babelParse(source, { sourceType: 'module' }).program.body
const script = nodes.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
const imports = {}
for (const node of nodes.filter(n => n.type === 'ImportDeclaration' && n.source.value.startsWith('@/common/city-'))) {
  Object.assign(imports, await import(new URL('..' + node.source.value.slice(1), import.meta.url)))
}
const template = descriptor.template.content.split('<template v-else-if="s === 2">')[1].split('<template v-else>')[0]
const render = vue.compile(template.slice(0, template.lastIndexOf('</template>')), { isCustomElement: name => name !== 'template' })
const bindings = nodes.flatMap(n => n.type === 'VariableDeclaration' ? n.declarations.map(d => d.id.name) : n.type === 'FunctionDeclaration' ? [n.id.name] : [])
const preferences = read('../common/experience.js')
const save = babelParse(preferences, { sourceType: 'module' }).program.body
  .map(n => n.declaration).filter(n => ['savePreferences', 'saveAllCities'].includes(n?.id?.name))
  .map(n => preferences.slice(n.start, n.end)).join('\n')

function screen(rows = all) {
  const storage = new Map(), scrolls = []
  const sandbox = vm.createContext({
    ...vue, ...imports, useScreen: () => vue.ref(2), onPageScroll() {}, onReachBottom() {}, onShow() {}, onUnmounted() {},
    experience: vue.reactive({ cities: ['哈尔滨市', '丽江'], allCities: false }),
    key: v => v, confirm: async () => true, back() {},
    uni: { getStorageSync: k => storage.get(k), setStorageSync: (k, v) => storage.set(k, [...(Array.isArray(v) ? v : [v])]),
      removeStorageSync: k => storage.delete(k), pageScrollTo: o => scrolls.push(o) }
  })
  const run = code => vm.runInContext(code, sandbox)
  run(save + '\n' + script)
  const state = vue.proxyRefs(run('({' + bindings.join(',') + '})'))
  state.dict = { all: rows, groups: [], hot: ['厦门'] }
  state.fromHome = true
  const html = () => renderToString(vue.createSSRApp({ setup: () => state, render }))
  const matches = keyword => { state.keyword = keyword; return Array.from(state.matchedCities, row => row.fullName) }
  return { state, html, matches, storage, scrolls }
}

test('切换城市仅列城市和州，哈尔滨全称、简称、拼音不带出阿城区', () => {
  const { matches, state } = screen()
  for (const word of ['哈尔滨', '哈尔滨市', ' haerbin ', 'HEB']) assert.deepEqual(matches(word), ['哈尔滨市'], word)
  assert.deepEqual(matches('大理'), ['大理白族自治州'])
  assert.deepEqual(matches('伊宁'), ['伊犁哈萨克自治州'])
  for (const word of ['', '福建', '哈尔', 'a', '新疆']) {
    const rows = matches(word)
    assert.ok(rows.length > 0)
    assert.equal(new Set(rows).size, rows.length)
    assert.ok(state.matchedCities.every(row => row.level === 'city' && !/县$|林区$/.test(row.fullName)))
  }
  assert.deepEqual(matches('不存在的城市xyz'), [])
})

test('定位和县名检索落至所属市，禁用城市和同名区县不会指错城市', () => {
  const { state, matches } = screen()
  assert.deepEqual(matches('平潭岛'), ['福州市'])
  assert.deepEqual(matches('思明'), ['厦门市'])
  assert.deepEqual(matches('鼓楼区').sort(), ['南京市', '徐州市', '开封市', '福州市'].sort())
  assert.deepEqual(screen(all.filter(row => row.name !== '厦门')).matches('思明'), [])
  for (const [name, adcode, expected] of [['哈尔滨', '230112', '哈尔滨市'], ['阿城区', '230112', '哈尔滨市'], ['平潭', '350128', '福州市'], ['伊宁市', '654002', '伊犁哈萨克自治州']]) {
    state.located = { found: true, source: 'administrative_boundary', name, adcode, label: name + ' · 原始定位' }
    assert.equal(state.locLabel, expected)
  }
  state.located = { found: true, name: '厦门', label: '厦门市', distanceKm: 21 }
  assert.notEqual(state.locLabel, '厦门市')
})

test('定位一行，搜索时结果直接跟在输入框后，不露热门、定位、历史、索引、区县和重试栏', async () => {
  const { state, html, matches, scrolls } = screen()
  state.located = { found: true, source: 'administrative_boundary', name: '哈尔滨', adcode: '230112', label: '阿城区 · 哈尔滨' }
  const before = await html()
  assert.doesNotMatch(before, /热门城市|阿城区|搜索城市、区县/)
  assert.match(before, /class="current-city"[^>]*>.*当前定位.*哈尔滨市.*locate-fixed/s)
  assert.match(before, /全部城市.*最近访问.*按字母查找/s)
  state.locateFailed = true
  matches('哈尔滨')
  await vue.nextTick()
  await vue.nextTick()
  const results = await html()
  assert.equal(scrolls.at(-1)?.scrollTop, 0)
  assert.doesNotMatch(results, /热门城市|当前定位|全部城市|最近访问|按字母查找|重试定位|class="alphabet"|alpha-group__letter|阿城区/)
  assert.match(results, /class="alpha-group__city"[^>]*><text>哈尔滨市<\/text>/)
  assert.equal((results.match(/class="alpha-group__city"/g) || []).length, 1)
  matches('')
  assert.match(await html(), /最近访问.*重试定位/s)
})

test('切换后保存业务简称，保留兴趣城市、历史去重，清空历史和切回全部依旧可用', async () => {
  const { state, storage } = screen()
  state.recentCities = ['阿城区', '哈尔滨', '哈尔滨市', '思明区', '厦门']
  assert.deepEqual([...state.recentShown], ['哈尔滨', '厦门'])
  state.choose('哈尔滨市')
  assert.deepEqual(storage.get('cities'), ['哈尔滨', '丽江'])
  assert.deepEqual(storage.get('kangaroo:recent-cities'), ['哈尔滨', '厦门'])
  state.located = { found: true, name: '平潭', adcode: '350128', source: 'administrative_boundary' }
  state.chooseLocated()
  assert.equal(state.city, '福州')
  state.chooseAll()
  assert.equal(state.city, '全部城市')
  assert.deepEqual(storage.get('cities'), ['福州', '哈尔滨', '丽江'])
  await state.clearRecent()
  assert.equal(storage.has('kangaroo:recent-cities'), false)
  assert.deepEqual([...state.recentShown], [])
})

test('字典加载前不显示无法确认的旧县名，加载后县名和市名仅保留一个城市入口', async () => {
  const { state, html } = screen([])
  state.recentCities = ['阿城区', '阿城区', '哈尔滨市', '鼓楼区']
  assert.doesNotMatch(await html(), /阿城区|鼓楼区/)
  state.dict = { all }
  assert.deepEqual([...state.recentShown], ['哈尔滨'])
  state.recentCities = ['平潭县', '福州', '平潭']
  assert.deepEqual([...state.recentShown], ['哈尔滨', '福州'])
})

test('检索平潭的汉字别名和拼音仍能找到所属市，省份搜索不把已停用城市带回来', () => {
  const { matches } = screen(all.filter(row => row.name !== '厦门'))
  for (const term of ['平潭', '平潭岛', 'pingtan', 'PT', '平潭综合实验区']) {
    const hits = matches(term)
    assert.ok(hits.includes('福州市'), term)
    assert.ok(!hits.includes('平潭县'), term)
  }
  assert.deepEqual(matches('福建').sort(), ['福州市', '泉州市', '莆田市', '漳州市', '宁德市', '龙岩市', '三明市', '南平市'].sort())
})
