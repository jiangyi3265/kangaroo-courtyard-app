// node --test 袋鼠旅游2/scripts/pet-yard-hop.test.mjs
// 大院子（PetHabitat，小农场那一屏）的袋鼠起跳、落地、蓄力换图那一下不能出两只（12-14 主人：「掉下来都有重影」）。
// 本地只挂载 PetHabitat 的小农场（12-14 家里那屏已换成小窝 PetLoft，大院子的逐帧跳只剩农场里点空草地走过去），用真鼠标点草地。图片读本地 static，不连服务器、不用账号。
// 12-16 夜：站姿和跳跃图之间多了过渡图（.turn-frames），所以查的是三张里任何一刻正好露一张；过渡图好了、没下载好两种情况都查。
// 点的位置也改了：原来点 22%/78%、58% 高，那里是菜地（PetField 的 12 块地盖住 53%～84% 高），点菜地是看菜、不走路，
//   原来量到的其实是开场自动那一跳（证据：站定以后点 45 个位置，只有 55% 高的两边和 86% 以下会走，见 .dev/pet-smooth-20261216/turn/yard.mjs）。现在点 86% 高的空草地，是真的走过去。
// 换图的那几个瞬间把全部动画定住，拨到各个时刻量站姿和跳跃图层实际露出多少（含父层的透明度和 visibility）：任何一刻不能两张都露着。
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const vue = createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const entry = `
  import {createApp,h,reactive} from 'vue'
  import Habitat from '/pages/pet/PetHabitat.vue'
  import {look} from '/pages/pet/catalog.js'
  window.uni = {
    vibrateShort(){}, getStorageSync(){ return '' },
    onWindowResize: fn => addEventListener('resize',fn), offWindowResize: fn => removeEventListener('resize',fn),
    createSelectorQuery() { return {
      in() { return this }, select(css) { this.el = document.querySelector(css); return this },
      boundingClientRect(fn) { this.next = fn; return this },
      exec(fn) { const r=this.el?.getBoundingClientRect(); this.next?.(r); fn?.([r]) }
    }}
  }
  const state = reactive({ scene:'farm', pet:{ name:'栗栗', looks:{} }, taps:3, fullness:70, mood:80, stage:2, motion:'', pose:'idle', active:true })
  window.setAge = n => { look.value = n; state.stage = n }
  const app = createApp({ render(){ return h(Habitat,{...state}) } })
  app.component('k-icon',{render:()=>null})
  app.mount('#app')
`

let browser, js, css
before(async () => {
  const {output} = await build({
    root, configFile:false, envFile:false, publicDir:false, logLevel:'error',
    resolve:{alias:{'@':root}}, css:{postcss:{plugins:[]}},
    plugins:[{
      name:'pet-h5', enforce:'pre',
      resolveId(id){ if(id==='yard-test') return '\0yard-test' },
      load(id){ if(id==='\0yard-test') return entry },
      transform(code,id){
        // 图片地址按网页版编译：catalog.js 里只有微信才给图片加服务器前缀
        if(id.replace(/\\/g,'/').endsWith('/pages/pet/catalog.js'))return code.replace(/\/\/ #ifdef MP-WEIXIN\r?\n[\s\S]*?\/\/ #endif/g,'')
        if(!id.endsWith('.vue'))return
        return code.replace(/<(\/?)(view|text|image)\b/g,(_,end,tag)=>'<'+end+({view:'div',text:'span',image:'img'}[tag]))
      }
    },vue({template:{transformAssetUrls:false}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'yard-test',output:{format:'iife'}}}
  })
  js=output.find(o=>o.type==='chunk').code
  css=output.find(o=>o.fileName.endsWith('.css')).source
  browser=await chromium.launch()
})
after(async()=>{ if(browser) await browser.close() })

// turnFails：只让过渡图下载失败（只拦截图片）
async function yard(t,deviceScaleFactor=1,turnFails=false){
  const page=await browser.newPage({viewport:{width:390,height:760},deviceScaleFactor})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  t.after(async()=>{ await page.close(); assert.deepEqual(errors,[]) })
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    assert.equal(origin,'https://yard.invalid')
    // 只给组件自己的图片和音效（本地 static），别的请求一律不该出现
    assert.match(pathname,/^\/pages\/pet\/static\/[\w./-]+\.(jpg|png|webp|mp3)$/)
    const type={jpg:'image/jpeg',png:'image/png',webp:'image/webp',mp3:'audio/mpeg'}[pathname.split('.').pop()]
    if(turnFails && pathname.endsWith('/hop60/turn.webp'))return route.fulfill({status:404,body:''})
    return route.fulfill({body:readFileSync(path.join(root,pathname)),contentType:type})
  })
  await page.setContent('<base href="https://yard.invalid"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}img{display:block}.whole{object-fit:contain}</style><div id="app" style="position:relative;width:390px;height:760px"></div>')
  await page.addStyleTag({content:css})
  // 计时器能和动画一起停住：停住的那段时间不算数，放开后按剩下的时间接着走，先后顺序和真走路一样
  await page.addScriptTag({content:`{const st=setTimeout,dead=new Set(),waiting=[];let lost=0,since=0
    const now=()=>(since||performance.now())-lost
    window.gate={stop(){since=performance.now()},go(){lost+=performance.now()-since;since=0;waiting.splice(0).forEach(f=>f())}}
    window.setTimeout=(f,d,...a)=>{let id;const due=now()+(d||0)
      const run=()=>{if(dead.has(id)){dead.delete(id);return}if(since){waiting.push(run);return}const left=due-now();left>1?st(run,left):f(...a)}
      id=st(run,d);return id}
    window.clearTimeout=id=>{if(id)dead.add(id)}}`})
  await page.addScriptTag({content:js})
  // 换图那几个瞬间：定住全部动画，按时刻量两层各露出多少
  await page.evaluate(()=>{
    const shown=el=>{ let o=1; for(let e=el;e && !e.classList.contains('body-window');e=e.parentElement){ const s=getComputedStyle(e); if(s.visibility==='hidden'||s.display==='none')return 0; o*=Number(s.opacity) } return Math.round(o*100)/100 }
    const seen=()=>({pose:shown(document.querySelector('.pose.on')),frames:shown(document.querySelector('.hop-frames')),turn:shown(document.querySelector('.turn-frames'))})
    const at=(time,fn)=>{
      const anims=document.getAnimations(),was=anims.map(a=>a.currentTime??0)
      anims.forEach(a=>{ a.currentTime=time }); const v=fn()
      anims.forEach((a,i)=>{ a.currentTime=was[i] })
      return v
    }
    const layer=document.querySelector('.hop-layer')
    let prev=new Set(layer.classList)
    window.cuts=[]
    new MutationObserver(()=>{
      const now=new Set(layer.classList),added=[...now].filter(c=>!prev.has(c));prev=now
      for(const kind of ['run','settle','charge','unch'])if(added.includes(kind) && now.has('ready'))
        cuts.push({kind,cls:[...now].join(' '),seen:[0,1,10,20,30,40,50,60,65,69,70,72,80,100,120,150,200].map(time=>({time,...at(time,seen)}))})
    }).observe(layer,{attributes:true,attributeFilter:['class']})
  })
  return page
}
const idle=page=>page.waitForFunction(()=>{ const l=document.querySelector('.hop-layer'); return l.classList.contains('ready') && !/\b(run|settle|charge|unch)\b/.test(l.className) },null,{timeout:8000})

for(const turnFails of [false,true])test('大院子（小农场）起跳、落地换图那一下不出两只：站姿、过渡图、跳跃图任何一刻正好露一张（过渡图'+(turnFails?'没下载好':'下载好了')+'）',async t=>{
  const page=await yard(t,1,turnFails)
  for(const age of [2,1,0]){
    await page.evaluate(n=>{ setAge(n); cuts.length=0 },age)
    await page.waitForFunction(()=>document.querySelector('.hop-layer.ready') && document.querySelector('.pose.on'),null,{timeout:15000})
    await idle(page)
    // 小农场里袋鼠身上不接手指（.farm-pass，点击穿到地里），用法是点空草地，它一跳一跳走过去（起跳 run、走到了落地 settle）
    const f=await page.locator('.field').boundingBox(),b=await page.locator('.pet-body').boundingBox()
    const goLeft=b.x+b.width/2>f.x+f.width/2
    await page.evaluate(()=>{ cuts.length=0 })   // 只看点了以后这一趟
    await page.mouse.click(f.x+f.width*(goLeft?.22:.78),f.y+f.height*.86)
    await page.waitForFunction(()=>cuts.some(c=>c.kind==='settle'),null,{timeout:8000})
    await idle(page)
    const cuts=await page.evaluate(()=>cuts)
    const dump=JSON.stringify(cuts)
    for(const kind of ['run','settle'])assert.ok(cuts.some(c=>c.kind===kind),'年龄 '+age+' 没测到 '+kind+'：'+dump)
    for(const c of cuts)for(const row of c.seen){
      const open=[row.pose,row.turn,row.frames],on=open.filter(v=>v>.98).length,off=open.filter(v=>v<.02).length
      assert.ok(on===1 && off===2,'年龄 '+age+' '+c.kind+'（'+c.cls+'）'+row.time+'ms 不是正好露一张（站姿 '+row.pose+' / 过渡图 '+row.turn+' / 跳跃图 '+row.frames+'）：'+dump)
      if(turnFails)assert.ok(row.turn<.02,'过渡图没下载好却露出来了')
    }
  }
})

// 12-16：一刀切换之后，换图前后要是对不上，袋鼠会忽高忽低、左右跳一下（原来起跳前把站姿压扁到 0.8，跳跃图那一刻却是站直的；少年、宝宝的跳跃图还整体偏左、偏右）。
// 在真走路的过程里把动画和计时器一起停住，给换图前、换图后各拍一张，在截图上找两只眼睛，量两眼中点在屏幕上差多远。
// 这条查的是过渡图没下载好时的老办法（第 70 毫秒一刀换图）；过渡图好了以后逐格连不连得上在 pet-hop-turn.test.mjs 查。
test('大院子（小农场）起跳、落地换图前后，袋鼠的脸不跳位置：两眼中点相差不超过身子的 4%',async t=>{
  const page=await yard(t,4,true)
  // 12-17 起跳那一刻刚好眨眼就量不到眼睛（随机，约十次一次；让它准点眨眼能复现：.dev/pet-smooth-20261216/r3/yard-blink-proof.mjs）。量位置时不画眼皮，4% 的要求没动。
  await page.addStyleTag({content:'html,body,.habitat,.world{background:#fff!important}.scenery,.field,.ground-shadow,.particle{visibility:hidden!important}.pose .shut{display:none!important}'})
  await page.evaluate(()=>{
    const layer=document.querySelector('.hop-layer')
    let paused=[]
    const freeze=name=>{ gate.stop(); paused=document.getAnimations().filter(a=>a.playState==='running'); paused.forEach(a=>a.pause()); window.frozen=name }
    window.goTo=time=>paused.filter(a=>a.animationName && a.currentTime<60 || a.moved).forEach(a=>{ a.moved=true; a.currentTime=time })
    window.resume=()=>{ window.frozen=''; paused.filter(a=>a.playState==='paused').forEach(a=>a.play()); gate.go() }
    let prev=new Set(layer.classList)
    new MutationObserver(()=>{
      const now=new Set(layer.classList),added=c=>now.has(c) && !prev.has(c)
      const name=added('run')?'takeoff':added('settle')?'landed':'';prev=now
      if(name)freeze(name)
    }).observe(layer,{attributes:true,attributeFilter:['class']})
    // 最后一跳的图放完（产品听的是同一个事件），还没换回站姿：这就是落地前看到的最后一张
    window.addEventListener('animationend',e=>{ if(e.target.classList.contains('atlas-sheet'))freeze('last-frame') },true)
  })
  const stopped=name=>page.waitForFunction(n=>window.frozen===n,name,{timeout:8000})
  // 返回两眼中点在屏幕上的位置（页面像素）和身子方框的宽
  const eyes=async()=>{
    const box=await page.locator('.pet-position').evaluate(el=>{ const r=el.getBoundingClientRect(),n=el.querySelector('.pet-body').offsetWidth; const x=Math.max(0,r.x+r.width/2-n),y=Math.max(0,r.y+r.height-n*1.6);return {x,y,width:Math.min(innerWidth,r.x+r.width/2+n)-x,height:Math.min(innerHeight,r.y+r.height+n*.15)-y,n} })
    const png=(await page.screenshot({clip:box})).toString('base64')
    const found=await page.evaluate(async png=>{
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode()
      const W=img.width,H=img.height,cv=document.createElement('canvas');cv.width=W;cv.height=H
      const x=cv.getContext('2d');x.drawImage(img,0,0)
      const d=x.getImageData(0,0,W,H).data,m=new Uint8Array(W*H)
      let y0=H,y1=0
      for(let i=0;i<W*H;i++)if(Math.min(d[i*4],d[i*4+1],d[i*4+2])<200){ const y=(i/W)|0; if(y<y0)y0=y; if(y>y1)y1=y }
      const end=Math.round(y0+(y1-y0)*.44)*W   // 只看上半截，避开领巾、围兜上的绿色
      for(let i=y0*W;i<end;i++){
        const r=d[i*4]/255,g=d[i*4+1]/255,b=d[i*4+2]/255,mx=Math.max(r,g,b),dd=mx-Math.min(r,g,b)+1e-6
        let h=mx===r?((g-b)/dd)%6:mx===g?(b-r)/dd+2:(r-g)/dd+4;h=(h<0?h+6:h)*60
        m[i]=(h>100&&h<170&&dd/(mx+1e-6)>.4&&mx>.15&&mx<.75)||mx<.2?1:0
      }
      const comps=[]
      for(let i=y0*W;i<end;i++){
        if(m[i]!==1)continue
        let n=0,sx=0,sy=0;const stack=[i];m[i]=2
        while(stack.length){ const j=stack.pop(),jx=j%W;n++;sx+=jx;sy+=(j-jx)/W
          for(const q of [j-1,j+1,j-W,j+W])if(q>=0&&q<end&&m[q]===1&&Math.abs(q%W-jx)<=1){ m[q]=2;stack.push(q) } }
        if(n>60)comps.push({n,x:sx/n,y:sy/n})
      }
      const two=comps.sort((a,b)=>b.n-a.n).slice(0,2)
      return two.length<2?null:{x:(two[0].x+two[1].x)/2/devicePixelRatio,y:(two[0].y+two[1].y)/2/devicePixelRatio}
    },png)
    return {at:found && [box.x+found.x,box.y+found.y],n:box.n,png}
  }
  const result={}
  for(const age of [2,1,0]){
    await page.evaluate(n=>setAge(n),age)
    await page.waitForFunction(()=>document.querySelector('.hop-layer.ready') && document.querySelector('.pose.on'),null,{timeout:15000})
    await idle(page)
    const f=await page.locator('.field').boundingBox(),b=await page.locator('.pet-body').boundingBox()
    await page.mouse.click(f.x+f.width*(b.x+b.width/2>f.x+f.width/2?.22:.78),f.y+f.height*.86)
    const r={}
    await stopped('takeoff')
    await page.evaluate(()=>goTo(69.5));r.hold=await eyes()
    await page.evaluate(()=>goTo(70.5));r.first=await eyes()
    await page.evaluate(()=>{ goTo(0);resume() })
    await stopped('last-frame');r.last=await eyes();await page.evaluate(()=>resume())
    await stopped('landed');await page.evaluate(()=>goTo(0));r.stand=await eyes();await page.evaluate(()=>resume())
    await idle(page)
    if(process.env.YARD_SHOTS)for(const k in r)writeFileSync(path.join(process.env.YARD_SHOTS,age+'-'+k+'.png'),Buffer.from(r[k].png,'base64'))
    result[age]=r
  }
  const rows=[]
  for(const [age,r] of Object.entries(result))for(const [when,a,c] of [['起跳',r.hold,r.first],['落地',r.last,r.stand]]){
    assert.ok(a.at && c.at,'年龄 '+age+' '+when+' 没找到眼睛')
    const dx=100*(c.at[0]-a.at[0])/a.n,dy=100*(c.at[1]-a.at[1])/a.n
    rows.push({age,when,dx:Math.round(dx*10)/10,dy:Math.round(dy*10)/10,gap:Math.round(Math.hypot(dx,dy)*10)/10})
  }
  t.diagnostic(JSON.stringify(rows))
  for(const row of rows)assert.ok(row.gap<=4,'年龄 '+row.age+' '+row.when+' 换图前后眼睛差 '+row.gap+'%：'+JSON.stringify(rows))
})
