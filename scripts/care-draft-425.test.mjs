import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { parse, compileScript, compileStyle, babelParse } from '@vue/compiler-sfc'

const require=createRequire(import.meta.url)
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const catalog=['pet-art','care-stickers'].map(name=>read('common/'+name+'.js').replace(/^import .+$/gm,'').replace(/^export /gm,'')).join('\n')
function component(name){
  const filename='components/'+name+'/'+name+'.vue',id='data-v-'+name
  const {descriptor}=parse(read(filename).replaceAll('<image ','<img '),{filename})
  const code=compileScript(descriptor,{id,inlineTemplate:true}).content
    .replace(/import \{([^}]+)\} from ['"]vue['"]/g,(_,names)=>'const {'+names.replaceAll(' as ',':')+'}=Vue')
    .replace(/^import .+$/gm,'').replace('export default','const Component=')
  const css=compileStyle({id,source:descriptor.styles[0].content.replaceAll('image','img'),filename,scoped:true})
  assert.deepEqual(css.errors,[])
  return {css:css.code,js:`(()=>{${code};Component.__scopeId='${id}';app.component('${name}',Component)})();`}
}
const components=['k-care-stickers','k-care-draft'].map(component)
let browser
before(async()=>{browser=await chromium.launch()})
after(async()=>{await browser?.close()})

// 使用两个页面的实际输入区、表情组件和发送方法。网络回执只在页面内模拟。
async function mount(t,channel){
  const care=channel==='notice'
  const source=read(care?'pages/notice/care-chat.vue':'pages/stays/booking-chat.vue')
  const {descriptor}=parse(source)
  const script=descriptor.scriptSetup.content
  const actions=babelParse(script,{sourceType:'module'}).program.body
    .filter(n=>n.type==='FunctionDeclaration'&&['appendText','addSticker','clearDraft','send'].includes(n.id.name))
    .map(n=>script.slice(n.start,n.end)).join('\n')
  const template=source.match(/<view v-if="ready [^>]*class="composer"[\s\S]*?<k-care-stickers [^>]+\/>/)[0].replaceAll('<image ','<img ')
  const page=await browser.newPage({viewport:{width:320,height:568}})
  page.setDefaultTimeout(3000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    return /^\/static\/h5\/care-stickers\/\d\d\.webp$/.test(path)
      ? route.fulfill({body:readFileSync(new URL('..'+path,import.meta.url)),contentType:'image/webp'})
      : route.abort()
  })
  await page.setContent('<base href="https://care.test/"><style>view,scroll-view{display:block}scroll-view{overflow:auto}body,textarea,button{margin:0;border:0}</style><div id="app"></div>')
  await page.addStyleTag({content:descriptor.styles[0].content.replaceAll('image','img')+components.map(c=>c.css).join('\n')})
  await page.addScriptTag({path:require.resolve('vue/dist/vue.global.prod.js')})
  await page.addScriptTag({content:`
    ${catalog}
    const app=Vue.createApp({template:${JSON.stringify(template)},setup(){
      const {ref}=Vue,ready=ref(true),available=ref(true),login=ref(false),agent=ref(false),faces=ref(false),sending=ref(false),draft=ref('')
      const owner=7,experience={account:{id:7}},visible=true,rows=ref([{msgId:1}]),forwarding=ref(false),error=ref('')
      const guestReminder=ref(null),agentReminder=ref(null),replyReminder=ref(null),valid=()=>true,current=()=>true
      let pending,serial=0,request=0,loading=${care?'ref(false)':'false'},unsent=false
      window.sent=[]
      const path='/care',url=()=>'/booking',post=async(_,body)=>{sent.push(body);if(window.offline)throw Error('离线');return {data:{}}}
      const toast=()=>{},uni={showToast:toast},errText=e=>e.message,fail=()=>{},render=async()=>{},apply=async()=>{}
      ${actions}
      return {ready,available,login,agent,faces,sending,draft,careFace:careStickers('${channel}')[0].image,send,${care?'appendText':'addSticker'}}
    }})
    app.component('k-icon',{template:'<i/>'});
    ${components.map(c=>c.js).join('\n')}
    window.chat=app.mount('#app')
  `})
  assert.deepEqual(errors,[])
  return page
}
for(const channel of ['notice','stays']){
  test(channel+' 贴纸选中后直接预览、混排可编辑，发送失败保留原稿，重试成功清空',async t=>{
    const page=await mount(t,channel)
    const input=page.locator('.draft-input'),preview=page.locator('.preview')
    const submit=page.locator('.composer>.primary,.composer>.send')
    await page.locator('.face').click()
    await page.locator('[aria-label="添加表情你好"]').click()
    assert.ok(await preview.evaluate(async img=>{await img.decode();return img.naturalWidth>0&&img.src.endsWith('/01.webp')}))
    assert.equal(await input.inputValue(),'')
    await input.fill('晚上好')
    await page.locator('.face').click()
    await page.locator('[aria-label="添加表情开心"]').click()
    await page.locator('[aria-label="添加表情谢谢"]').click()
    await input.fill('今天还有房吗')
    assert.equal(await preview.count(),3)
    assert.doesNotMatch(await page.locator('.composer').innerText(),/袋鼠·/)
    assert.equal(await page.evaluate(()=>sent.length),0)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320))
    await page.locator('.part-text').click()
    assert.equal(await input.inputValue(),'晚上好')
    await input.fill('早上好')
    await page.locator('.finish').click()
    assert.equal(await input.inputValue(),'今天还有房吗')
    await page.locator('[aria-label="删除表情开心"]').click()
    assert.equal(await preview.count(),2)
    const expected='[袋鼠·你好]早上好[袋鼠·谢谢]今天还有房吗'
    assert.equal(await page.evaluate(()=>chat.draft),expected)
    await page.evaluate(()=>{window.offline=true})
    await submit.click()
    assert.equal(await page.evaluate(()=>chat.draft),expected)
    assert.equal(await preview.count(),2)
    await page.evaluate(()=>{window.offline=false})
    await submit.click()
    const sent=await page.evaluate(()=>window.sent)
    assert.deepEqual(sent.map(m=>m.text),[expected,expected])
    assert.equal(sent[0].clientId,sent[1].clientId)
    assert.equal(await preview.count(),0)
    assert.equal(await input.inputValue(),'')
    assert.ok(await submit.isDisabled())
  })
  test(channel+' 普通文字和未登记标记原样输入，保留长度上限和发送前删除贴纸',async t=>{
    const page=await mount(t,channel)
    const input=page.locator('.draft-input')
    await input.fill('你好[袋鼠·测试]')
    assert.equal(await page.locator('.preview').count(),0)
    assert.equal(await input.getAttribute('maxlength'),'500')
    await page.locator('.face').click()
    await page.locator('[aria-label="添加表情再见"]').click()
    await page.locator('[aria-label="删除表情再见"]').click()
    assert.equal(await input.inputValue(),'你好[袋鼠·测试]')
    await page.locator('.composer>.primary,.composer>.send').click()
    assert.equal(await page.evaluate(()=>sent[0].text),'你好[袋鼠·测试]')
    await input.fill('字'.repeat(499))
    await page.locator('.face').click()
    await page.locator('[aria-label="添加表情抱抱"]').click()
    assert.equal(await page.evaluate(()=>chat.draft.length),499)
  })
}
