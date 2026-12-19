// #373 运行技能标签页的 Vue 渲染与交互，数据查询另由 KgLocalTalentTest 在 H2 中验证。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'

const load = createRequire(import.meta.url)
const vue = load('vue')
const compiler = load('@vue/compiler-sfc')
const { groupStaffIdentities } = load('../common/staff-identities.js')
const source = readFileSync(new URL('../pages/staff/talents.vue', import.meta.url), 'utf8')
const page = compiler.parse(source).descriptor
const template = page.template.content.split('<k-feature-gate feature="recruitment">')[1].split('</k-feature-gate>')[0]
const render = vue.compile(template, { isCustomElement: () => true })
const script = page.scriptSetup.content
const setup = compiler.babelParse(script, { sourceType:'module' }).program.body
  .filter(n=>n.type!=='ImportDeclaration').map(n=>script.slice(n.start,n.end)).join('\n')
const city = { roleCode:'manager', active:true, cityId:1, city:'丽江市', storeId:null }
const [pending] = groupStaffIdentities([city])
const [active] = groupStaffIdentities([city,{ ...city,storeId:10 },{ ...city,storeId:11 }])
const [legacy] = groupStaffIdentities([{ ...city, cityId:null, storeId:21 }])

function view(grant) {
  const currentStaffStore = vue.ref(grant)
  let clean
  const context = vm.createContext({
    currentStaffStore, currentStaffStoreId:()=>currentStaffStore.value?.storeId,
    experience:vue.reactive({account:{id:1},mode:'staff'}), useScreen:()=>vue.ref(1),
    ref:vue.ref, computed:vue.computed, watch:vue.watch, onBeforeUnmount:fn=>{clean=fn},
    clearTimeout,setTimeout,staffCan:()=>true
  })
  const run = code=>vm.runInContext(code,context)
  run(setup)
  const names = Object.keys(compiler.compileScript(page,{id:'talents'}).bindings)
    .filter(key => run('typeof '+key)!=='undefined')
  const state = run('({'+names.join(',')+'})')
  const draw = () => render(vue.proxyRefs(state), [])
  return {state,draw,run,context,clean}
}
const nodes = node => [node, ...(Array.isArray(node.children) ? node.children.flatMap(nodes) : [])]
const byClass = (root, cls) => nodes(root).filter(n => String(n.props?.class || '').split(' ').includes(cls))
const words = n => typeof n === 'string' ? n : n.type===vue.Comment ? '' : Array.isArray(n.children) ? n.children.map(words).join('') : n.children || ''
const local = v => byClass(v.draw(),'local-workers')[0]
const tags = ['茶艺','摄影','做饭'].map(name=>({name,count:2,icon:'check',size:2}))

test('市级有店、无店和原单店城市鼠都显示当地人数，临时跨店和其他角色不显示',()=>{
  for (const grant of [active,pending,legacy]) {
    const v=view(grant)
    assert.match(words(local(v)),/目前正在当地的小伙伴.*在岗记录.*只报名未到岗、已离岗的都不计入.*0 人/)
    local(v).props.onClick()
    assert.equal(v.run('filters().localOnly'),true)
    assert.match(words(byClass(v.draw(),'cloud-bottom')[0]),/筛选人才（0 人）/)
    v.clean()
  }
  for (const grant of [{...active,roleCode:'merchant'},{...active,sharedRecruitment:true},null])
    assert.equal(local(view(grant)),undefined)
})

test('当地筛选不占用三枚标签，清空、条件移除和重置均可取消，零人可进入结果页',async()=>{
  const v=view(active)
  v.state.cloud.value={total:30,localCount:2,tags}
  assert.match(words(local(v)),/2 人/)
  local(v).props.onClick()
  for(const tag of byClass(v.draw(),'skill-pill')) tag.props.onClick()
  assert.equal(v.run('filters().localOnly'),true)
  assert.deepEqual(Array.from(v.run('filters().tags')),tags.map(t=>t.name))
  nodes(v.draw()).find(n=>words(n)==='清空' && n.props?.onClick).props.onClick()
  assert.equal(v.run('filters().localOnly'),false)
  assert.equal(v.state.selTags.value.length,0)
  const z=view(pending)
  local(z).props.onClick()
  nodes(z.draw()).find(n=>n.type==='button' && words(n).includes('筛选人才')).props.onClick()
  assert.equal(z.state.s.value,2)
  nodes(z.draw()).find(n=>n.props?.onClick && words(n).startsWith('仅当地在岗')).props.onClick()
  assert.equal(z.run('filters().localOnly'),false)
  z.run('toggleLocal();reset()')
  assert.equal(z.run('filters().localOnly'),false)
  z.run('toggleLocal()')
  nodes(z.draw()).find(n=>n.type==='button' && words(n)==='查看结果').props.onClick()
  assert.match(words(z.draw()),/没有符合条件的人才/)
  await vue.nextTick()
  v.clean()
  z.clean()
})

test('切换到无门店城市后，旧筛选、人数、人才和延迟返回的列表一并清除',async()=>{
  const v=view(active)
  v.state.cloud.value={total:30,localCount:2,tags}
  v.run('signedIn=true;toggleLocal();toggleTag("茶艺");s.value=3')
  let complete
  v.context.apiTalentSearch = (params,countOnly,sid)=>{
    assert.equal(sid,10)
    assert.equal(params.localOnly,true)
    assert.equal(countOnly,false)
    return new Promise(resolve=>{complete=resolve})
  }
  const request=v.run('search()')
  v.state.currentStaffStore.value=pending
  await vue.nextTick()
  complete({data:{total:1,rows:[{userId:99}]}})
  await request
  assert.equal(v.state.s.value,1)
  assert.equal(v.state.selTags.value.length,0)
  assert.equal(v.state.localOnly.value,false)
  assert.equal(v.state.res.value.rows.length,0)
  assert.match(words(local(v)),/0 人/)
  v.clean()
})
