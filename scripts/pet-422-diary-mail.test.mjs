import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { parse, compileScript, compileStyle } from '@vue/compiler-sfc'

const require = createRequire(import.meta.url)
let browser
before(async () => { browser = await chromium.launch() })
after(async () => { await browser?.close() })

// 在移动尺寸下跑实际 Vue 模板、脚本、样式。替换微信外围能力，不发网络请求。
async function mount(t, name, props, width = 320) {
  const filename = name + '.vue'
  const src = readFileSync(new URL('../pages/pet/' + filename, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(src, {filename})
  assert.deepEqual(errors, [])
  const id = 'data-v-pet'
  const code = compileScript(descriptor, {id, inlineTemplate:true}).content
    .replace(/import \{([^}]+)\} from ['"]vue['"]/g, (_, names) => 'const {' + names.replaceAll(' as ', ':') + '}=Vue')
    .replace(/^import .+$/gm, '').replace('export default', 'const Component=')
  const css = compileStyle({source:descriptor.styles[0].content, scoped:true, filename, id})
  assert.deepEqual(css.errors, [])
  const page = await browser.newPage({viewport:{width, height:568}})
  const issues = []
  page.on('pageerror', e => issues.push(e.message))
  t.after(async () => {await page.close();assert.deepEqual(issues, [])})
  await page.clock.install({time:0})
  await page.clock.pauseAt(10000)
  await page.setContent('<style>view,scroll-view{display:block}scroll-view{overflow:auto}button{border:none}</style><div id="app"></div>')
  await page.addStyleTag({content:css.code})
  await page.addScriptTag({path:require.resolve('vue/dist/vue.global.prod.js')})
  await page.addScriptTag({content:`
    const play=()=>{},asset=()=>'',postcardPic=()=>'',giftLabel=()=>'幸运草',titleGroups=[]
    const deskNote=()=>'我的主人，欢迎回家。',uni={showToast(){}}
    ${code}
    Component.__scopeId='${id}'
    window.data=Vue.reactive(${JSON.stringify(props)})
    window.events=[]
    Vue.createApp({render:()=>Vue.h(Component,{...window.data,
      onOpen:m=>events.push(m.id),onClose:()=>events.push('close'),
      onPanel:key=>events.push(key),onDiary:older=>events.push(older)})}).mount('#app')
  `})
  return page
}

for (const kind of ['letter', 'postcard', 'parcel']) {
  test('拆件全程保持原位，收好不会上跳 · ' + kind, async t => {
    const page = await mount(t, 'PetMail', {mail:[{id:9,kind,from:'邻居',city:'青岛',text:'今天有海风。',gift:'grass'}]})
    await page.locator('.env').evaluate(el=>{el.click();el.click()})
    const stage = page.locator('.' + kind.replace('postcard','card') + '-stage')
    const box = await stage.boundingBox()
    assert.equal(box.x + box.width / 2, 160)
    const entrance = await stage.evaluate(el => el.getAnimations({subtree:true}).flatMap(a => a.effect.getKeyframes()))
    assert.ok(!entrance.some(k => /translate/.test(k.transform)))
    // 模拟服务端已将这封信移出列表，当前正在读的内容仍应保留。
    await page.evaluate(()=>{data.mail=[]})
    for(const ms of [700,600,450,800]){
      await page.clock.runFor(ms)
      assert.deepEqual(await stage.boundingBox(), box)
    }
    if(kind==='postcard')assert.match(await page.locator('.card-hint').textContent(), /收到 幸运草/)
    await page.locator('.keep').dispatchEvent('click')
    assert.deepEqual(await page.evaluate(()=>events), [9,'close'])
  })
}

test('拆信失败回到列表，旧动画不会打断下一封', async t => {
  const page = await mount(t,'PetMail',{mail:[{id:4,kind:'letter'}],failed:0})
  await page.locator('.env').dispatchEvent('click')
  await page.evaluate(()=>{data.failed++})
  await page.clock.runFor(3000)
  assert.equal(await page.locator('.env').count(),1)
  assert.equal(await page.locator('.keep').count(),0)
})

const pet = {name:'乖乖',userId:7,serverTime:Date.parse('2026-12-16T16:10:00Z'),growth:{stage:0}}
test('日记正文不变，按北京日期标记，加载更多和失败重读都能点', async t => {
  const diaryEntries = ['橘子剥好了。','想歇会儿。','我去煮面条。'].map((body,i)=>({body,entryDay:'2026-12-'+(17-i)}))
  const page = await mount(t,'PetDrawer',{panel:'diary',pet,diaryEntries,diaryMore:true})
  assert.deepEqual(await page.locator('.diary-day').allTextContents(),['今天','昨天','周二'])
  assert.deepEqual(await page.locator('.diary-body').allTextContents(),diaryEntries.map(d=>d.body))
  assert.equal(await page.locator('.diary-body').first().evaluate(el=>getComputedStyle(el).fontSize),'14px')
  assert.equal(new Set(await page.locator('.diary-sticker').allTextContents()).size,3)
  await page.locator('.t-pet-diary-more').dispatchEvent('click')
  await page.evaluate(()=>{data.diaryEntries=[];data.diaryError='无法加载'})
  assert.equal(await page.locator('.desk-note .diary-date').textContent(),'桌上便笺')
  await page.locator('.t-pet-diary-retry').dispatchEvent('click')
  assert.deepEqual(await page.evaluate(()=>events), [true,false])
})

test('出发提示不受成长阶段影响，旅行仍按年龄开放', async t => {
  const page = await mount(t,'PetDrawer',{panel:'go',pet})
  const trip = page.locator('.place-trip')
  assert.match(await page.locator('.travel-note').textContent(), /出发去旅行.*旅伴/)
  await trip.dispatchEvent('click')
  assert.deepEqual(await page.evaluate(()=>events), [])
  await page.evaluate(()=>{data.pet.growth.stage=1})
  await trip.dispatchEvent('click')
  assert.deepEqual(await page.evaluate(()=>events), ['pack'])
})
