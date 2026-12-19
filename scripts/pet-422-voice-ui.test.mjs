// 本地挂载完整的小窝、袋鼠和对话，模拟读入账号和小程序页面显示，换页后只保留同机存储。
import assert from 'node:assert/strict'
import path from 'node:path'
import {mkdirSync} from 'node:fs'
import {test} from 'node:test'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import {chromium} from 'playwright'

const root = fileURLToPath(new URL('../',import.meta.url))
const require = createRequire(import.meta.url)
const vue = createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const modules = {
  'voice-test': `
    import {createApp} from 'vue'
    import Home from '/pages/pet/index.vue'
    window.owner=1050
    window.calls=[]
    window.petData={}
    const box = new Map()
    window.wx = {vibrateShort(){}, onAccelerometerChange(){}, startAccelerometer(){}, offAccelerometerChange(){}, stopAccelerometer(){}}
    window.uni = {
      showToast(){},onWindowResize(f){window.addEventListener('resize',f)},offWindowResize(f){window.removeEventListener('resize',f)},
      setStorageSync(k,v) {box.set(k,JSON.stringify(v))},
      getStorageSync(k) {return JSON.parse(box.get(k)||'null')},
      createSelectorQuery() { const rects=[];return {
        in(){return this},select(css){this.css=css;return this},
        boundingClientRect(fn){const r=document.querySelector(this.css)?.getBoundingClientRect();rects.push(r);fn?.(r);return this},
        exec(fn){fn?.(rects)}
      }}
    }
    let app
    window.enter = uid => {
      app?.unmount()
      window.owner=uid
      app=createApp(Home)
      app.component('k-icon',{render:()=>null})
      app.mount('#root')
    }
  `,
  '@dcloudio/uni-app':"export {onMounted as onShow,onBeforeUnmount as onUnload} from 'vue'; export const onHide=()=>{}, onBackPress=()=>{}",
  '@/common/request.js':`
    export const getToken=()=>String(window.owner)
    export const get=async()=>({data:{userId:window.owner,serverTime:Date.now(),name:'点点',fullness:80,bond:0,moodValue:95,looks:{},hour:17,...window.petData}})
    export const post=async(url,body)=>{
      const action=url.split('/').at(-1),p=window.petData
      window.calls.push(action)
      if(action==='visitor')delete p.visitor
      else if(action==='greetGuest'){delete p.table;p.lastGuest={line:'谢谢招待！',gift:'grass',n:3}}
      else if(action==='title')p.title=body.value
      else throw Error('Unexpected write')
      p.revision++
      return get()
    }
  `,
  '@/common/config.js':"export const API_BASE=''",
  '@/common/experience.js':'export const experience={}',
  '@/common/upload.js':'export const absUrl=x=>x',
  './sound.js':'export const play=()=>{},startMusic=play,stopMusic=play,isMuted=()=>true,toggleMuted=play,destroyAll=play,preload=play',
  './poster.js':'export const makePoster=()=>{},savePoster=()=>{}'
}

async function startHome(t){
  const {output}=await build({
    root,configFile:false,envFile:false,publicDir:false,logLevel:'error',
    css:{postcss:{plugins:[]}},
    plugins:[{
      name:'local-room', enforce:'pre',
      resolveId(id){
        if (Object.hasOwn(modules,id)) return '\0'+id
        if (/^\.\/Pet(?!Loft|Whisper|Hearts|Drawer)\w+\.vue$/.test(id)) return '\0unused-panel'
        if (id.startsWith('@/')) return root+id.slice(2)
      },
      load(id){if(id==='\0unused-panel')return 'export default {render:()=>null}';if(id.startsWith('\0'))return modules[id.slice(1)]},
      transform(code,id){
        if(!id.endsWith('.vue')) return
        return code.replace(/<(\/?)(view|text|image)\b/g,(_,end,tag)=>'<'+end+({view:'div',text:'span',image:'img'}[tag])).replace(/\.machine image/g,'.machine img').replace(/\/\* #ifndef MP-WEIXIN \*\/[\s\S]*?\/\* #endif \*\//g,'')
      }
    },vue({template:{transformAssetUrls:false}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'voice-test',output:{format:'iife'}}}
  })
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:800},hasTouch:true,isMobile:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin!=='https://loft.invalid'||!/^\/pages\/pet\/static\/[\w./-]+\.(webp|jpg)$/.test(pathname))return route.abort()
    return route.fulfill({path:path.join(root,pathname)})
  })
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><base href="https://loft.invalid/"><div id="root"></div>')
  await page.addStyleTag({content:'body{margin:0;--status-bar-height:28px;font-family:sans-serif}button{border:0;padding:0;font-family:inherit}img{object-fit:contain}.architecture{object-fit:fill}scroll-view{display:block;overflow:auto}'+output.find(o=>o.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:output.find(o=>o.type==='chunk').code})
  page.setDefaultTimeout(3000)
  const talk = page.locator('.pet-whisper .reply')
  const line = page.locator('.pet-whisper .speech-line')
  const speech = () => line.getAttribute('aria-label')
  const enter = async uid => {
    await page.evaluate(id=>window.enter(id),uid)
    await talk.waitFor()
    return speech()
  }
  t.after(()=>assert.deepEqual(errors,[]))
  return {page,enter,talk,speech,errors}
}

test('小窝实际点开对话、切换心情、关掉后重进、换账号',async t=>{
  const {page,enter,talk,speech,errors}=await startHome(t)
  const entries = new Set()
  for(let i=0;i<16;i++)entries.add(await enter(1050))
  assert.equal(entries.size,16)
  const prompts = new Set(), answers = new Set()
  for(const option of ['tired','hurt','tired','glad','hungry','quiet']){
    await talk.tap()
    prompts.add(await speech())
    const choices=page.locator('.pet-whisper .feeling-choices button')
    assert.equal(await choices.count(),6)
    assert.equal(await choices.locator('.face').count(),6)
    await page.locator('.pet-whisper .choice.'+option).tap()
    await talk.waitFor()
    answers.add(await speech())
  }
  assert.equal(prompts.size,6)
  assert.equal(answers.size,6)
  await talk.tap()
  await page.locator('.pet-whisper .later').tap()
  assert.equal(await enter(2050),[...entries][0])
  assert.match(await enter(1050),/静静|坐着/)
  assert.deepEqual(errors,[])
})

test('旅行途中说话避开来客、称号、闪光和行程便签',async t=>{
  const {page}=await startHome(t)
  await page.evaluate(()=>{
    window.petData={growth:{phase:3},trip:{city:'香格里拉',due:Date.now()+3600000},
      visitor:{from:'兔子邻居',at:10},findSpot:'bed'}
    window.enter(50)
  })
  await page.locator('.travel-note').waitFor()
  await page.locator('.pet-whisper.away').waitFor()
  for(const [width,height] of [[320,568],[360,800],[430,932]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(320)
    const bubble=await page.locator('.pet-whisper').boundingBox()
    for(const selector of ['.travel-note','.guest','.plaque','.spark','.slide-label','.machine']){
      const rect=await page.locator(selector).boundingBox()
      assert.ok(rect && (rect.y>=bubble.y+bubble.height || rect.x+rect.width<=bubble.x),selector+' '+JSON.stringify({bubble,rect}))
    }
  }
})

test('上方称号可更换，两位客人打开后留在小窝，明确接待才收礼',async t=>{
  const {page,enter,talk}=await startHome(t)
  const evidence=async name=>{
    if(!process.env.PET_EVIDENCE)return
    mkdirSync(process.env.PET_EVIDENCE,{recursive:true})
    await page.screenshot({path:path.join(process.env.PET_EVIDENCE,name+'.png')})
  }
  await page.evaluate(()=>{window.petData={
    titles:['图鉴收藏家'],revision:2,findSpot:'rug',growth:{phase:3},
    visitor:{from:'兔子邻居',at:12,line:'送你两包种子！',gift:'seeds',n:2},
    table:{guest:'duck',name:'小鸭子',arriveAt:3}
  }})
  await enter(50)
  const calls=()=>page.evaluate(()=>window.calls)
  const meet=page.locator('.visitor-note')
  for(const [width,height] of [[320,568],[360,800],[430,932]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(440)
    const overlaps=await page.evaluate(()=>{
      const rect=q=>document.querySelector(q).getBoundingClientRect()
      const bubble=rect('.pet-whisper')
      return ['.guest','.table-guest','.machine','.slide-label','.spark','.plaque'].filter(q=>{
        const r=rect(q)
        return !(r.x>=bubble.right||r.right<=bubble.x||r.y>=bubble.bottom||r.bottom<=bubble.y)
      })
    })
    assert.deepEqual(overlaps,[])
    await evidence('home-'+width)
    await talk.tap()
    await page.waitForTimeout(300)
    await evidence('talk-'+width)
    await page.locator('.t-pet-loft-neighbor').tap()
    await meet.waitFor()
    assert.match(await meet.innerText(),/送你两包种子/)
    assert.equal(await page.locator('.expanded').count(),0)
    assert.deepEqual(await calls(),[])
    await page.locator('.visitor-later').tap()
    assert.equal(await page.locator('.guest').count(),2)
  }
  await page.locator('.plaque').tap()
  await page.locator('.title-group button:enabled').first().tap()
  await page.locator('.drawer-head button').tap()
  assert.match(await page.locator('.plaque').textContent(),/图鉴收藏家/)
  await page.locator('.t-pet-loft-neighbor').tap()
  await page.waitForTimeout(3800)
  await evidence('door')
  assert.deepEqual(await calls(),['title'])
  await page.locator('.visitor-yes').tap()
  await page.locator('.visitor-gift').waitFor()
  await page.locator('.visitor-yes').tap()
  assert.equal(await page.locator('.t-pet-loft-neighbor').count(),0)
  await page.locator('.table-guest').tap()
  await page.locator('.visitor-yes').tap()
  assert.match(await meet.innerText(),/谢谢招待/)
  assert.deepEqual(await calls(),['title','visitor','greetGuest'])
  await page.locator('.visitor-yes').tap()
  assert.equal(await page.locator('.guest').count(),0)
})
