import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { parse, compileScript, compileStyle } from '@vue/compiler-sfc'
import { userIconSvg } from '../common/user-icons/art.js'

const require = createRequire(import.meta.url)
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8')
const chat = read('pages/notice/care-chat.vue')
const filename = 'components/k-reply-reminder/k-reply-reminder.vue'
const {descriptor} = parse(read(filename),{filename})
const code = compileScript(descriptor,{id:'data-v-reminder',inlineTemplate:true}).content
  .replace(/import \{([^}]+)\} from ['"]vue['"]/g, (_, names) => 'const {' + names.replaceAll(' as ', ':') + '}=Vue')
  .replace(/^import .+$/gm,'').replace('export default','const Reminder=')
const css = compileStyle({id:'data-v-reminder',source:descriptor.styles[0].content,filename,scoped:true})
const core = read('common/subscription-core.js').replace(/^export /gm,'')
const toolbar = chat.match(/<k-reply-reminder v-else[\s\S]*?<\/k-reply-reminder>/)[0].replace(' v-else','')
const icons = Object.fromEntries(['wechat','chevron-down','chevron-up','bell'].map(name=>{
  const wechat=name==='wechat'
  const svg=userIconSvg(name,{tone:wechat?'green':'muted',color:wechat?'#4A6E3A':'#6F6A65',size:wechat?19:13})
  return [name,'data:image/svg+xml,'+encodeURIComponent(svg)]
}))
let browser
before(async () => { browser=await chromium.launch() })
after(async () => { await browser?.close() })

// 挂载真实组件和客服页里的微信按钮，模拟手机尺寸与微信回调，不请求线上授权。
async function mount(t, template=toolbar) {
  const page = await browser.newPage({viewport:{width:320,height:568},deviceScaleFactor:2})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
  assert.deepEqual(css.errors,[])
  await page.setContent('<style>body,button{margin:0;border:none}view{display:block}</style><div id="app"></div>')
  await page.addStyleTag({content:parse(chat).descriptor.styles[0].content + '\n' + css.code})
  await page.addScriptTag({path:require.resolve('vue/dist/vue.global.prod.js')})
  await page.addScriptTag({content:`
    ${core}
    ${code}
    Reminder.__scopeId='data-v-reminder'
    const experience={account:{id:42}},getSessionRevision=()=>0,noteReplyTarget=()=>{}
    const refillState=Vue.ref({remembered:{},enabled:true}),refill={record(){},pause(){},refresh(){}}
    let remaining=0
    window.requests=[]
    window.settings=[]
    const wx={openSetting:o=>settings.push(o)}
    const uni={requestSubscribeMessage:o=>requests.push(o),showModal:o=>o.success({confirm:true})}
    async function post(url,body){
      const accepted=+(body?.results?.chat==='accept')
      if(url.endsWith('/accept') && window.saveError)throw new Error('offline')
      if(url.endsWith('/accept'))remaining+=accepted
      if(url.endsWith('/stop'))remaining=0
      return {data:{enabled:true,firstMessage:window.empty,ticket:'ticket',accepted,expiresIn:600,rows:[{templateId:'chat',bizKey:'care_reply',quota:remaining}]}}
    }
    const app=Vue.createApp({
      template:${JSON.stringify(template)},
      data:()=>({rows:[{}],ready:true,login:false,contactFrom:'42|support-fab'})
    })
    app.component('k-reply-reminder',Reminder)
    const icons=${JSON.stringify(icons)}
    app.component('k-icon',{props:['name','size'],render(){return Vue.h('img',{src:icons[this.name],width:this.size,height:this.size})}})
    window.chat=app.mount('#app')
  `})
  await page.locator('.reminder-action').waitFor({timeout:3000})
  return page
}

async function checkCompact(page, name){
  for(const width of [320,350,360,390,428]){
    await page.setViewportSize({width,height:640})
    const row=page.locator('.reply-reminder')
    assert.ok((await row.boundingBox()).height<=48,name+' '+width)
    const clipped=await row.locator('button').evaluateAll(items=>items.filter(el=>el.scrollWidth>el.clientWidth+1 || el.getBoundingClientRect().right>innerWidth).map(el=>el.innerText))
    assert.deepEqual(clipped,[],name+' '+width)
    if(process.env.CARE_HEADER_SHOTS && (width===320||width===390))await row.screenshot({path:process.env.CARE_HEADER_SHOTS+'/435-'+name+'-'+width+'.png'})
  }
}

test('普通咨询在小屏保持一行，微信入口、剩余次数和订阅都可见', async t=>{
  const page=await mount(t)
  assert.equal(await page.locator('.wechat').getAttribute('open-type'),'contact')
  assert.equal(await page.locator('.wechat').getAttribute('session-from'),'42|support-fab')
  for(const width of [320,350,360,390,428]){
    await page.setViewportSize({width,height:640})
    const row=await page.locator('.reply-reminder').boundingBox()
    assert.ok(row.height<=52)
    const controls=await page.locator('.reminder-main button').evaluateAll(bs=>bs.map(b=>b.getBoundingClientRect().toJSON()))
    assert.equal(controls.length,3)
    controls.forEach(({x,right,height},i)=>{
      assert.ok(height>=36 && x>=(controls[i-1]?.right||0) && right<=width)
    })
  }
  assert.equal(await page.locator('.quota').innerText(),'剩0次')
  await checkCompact(page,'normal')
  await page.locator('.reminder-toggle').click()
  if(process.env.CARE_HEADER_SHOTS)await page.locator('.reply-reminder').screenshot({path:process.env.CARE_HEADER_SHOTS+'/435-open.png'})
  assert.match(await page.locator('.reminder-info').innerText(),/不参加袋鼠内评分[\s\S]*总是保持以上选择/)
  await page.locator('.reminder-toggle').click()
  assert.equal(await page.locator('.reminder-info').count(),0)
  assert.equal(await page.evaluate(()=>requests.length),0)
})

test('订阅、取消和拒绝后查看设置无需展开说明',async t=>{
  const page=await mount(t)
  const action=page.locator('.reminder-action')
  await action.click()
  await page.evaluate(()=>requests[0].success({chat:'accept'}))
  assert.equal(await action.innerText(),'取消提醒')
  assert.equal(await page.locator('.quota').innerText(),'剩1次')
  await checkCompact(page,'active')
  await action.click()
  assert.equal(await page.locator('.quota').innerText(),'剩0次')
  await action.click()
  await page.evaluate(()=>requests[1].success({chat:'reject'}))
  assert.ok(await page.locator('.reminder-settings').isVisible())
  assert.equal(await page.locator('.reminder-info').count(),0)
  await checkCompact(page,'declined')
})

test('微信开关关闭、授权中、保存失败都只占一行，设置和重试保持可用',async t=>{
  const page=await mount(t)
  const action=page.locator('.reminder-action')
  await action.click()
  assert.equal(await action.innerText(),'授权中')
  await checkCompact(page,'asking')
  await page.evaluate(()=>requests[0].fail({errCode:20004}))
  await checkCompact(page,'off')
  await page.locator('.reminder-toggle').click()
  assert.match(await page.locator('.reminder-info').innerText(),/微信设置中开启订阅消息/)
  await page.locator('.reminder-toggle').click()
  await page.locator('.reminder-settings').click()
  assert.equal(await page.evaluate(()=>settings[0].withSubscriptions),true)
  await page.evaluate(()=>{settings[0].success();window.saveError=true})
  assert.equal(await page.evaluate(()=>requests.length),1)
  await action.click()
  await page.evaluate(()=>requests[1].success({chat:'accept'}))
  await checkCompact(page,'retry')
  assert.equal(await action.innerText(),'重试保存')
  await page.evaluate(()=>{window.saveError=false})
  await action.click()
  assert.equal(await page.locator('.quota').innerText(),'剩1次')
  assert.equal(await page.evaluate(()=>requests.length),2)
})

test('未咨询时保留微信客服，可提前选择发送时订阅，不会在进页面时请求授权',async t=>{
  const page=await mount(t)
  await page.evaluate(async()=>{window.empty=true;chat.ready=false;chat.rows=[];await Vue.nextTick();chat.ready=true})
  assert.equal(await page.locator('.reminder-action').innerText(),'发送时订阅')
  await checkCompact(page,'first')
  await page.locator('.reminder-action').click()
  assert.equal(await page.evaluate(()=>requests.length),0)
  assert.match(await page.locator('.reminder-info').innerText(),/总是保持以上选择/)
  assert.ok(await page.locator('.wechat').isVisible())
  const booking=await mount(t,'<k-reply-reminder active target="booking-16" />')
  assert.equal(await booking.locator('.reminder-toggle').count(),0)
  assert.match(await booking.locator('.reminder-note').innerText(),/总是保持以上选择/)
})
