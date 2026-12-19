// node --test 袋鼠旅游2/scripts/pet-loft-jump.test.mjs
// 本地挂载小窝，点击、手势、动画和尺寸均由浏览器测量。无服务端请求或测试账号。
// 12-16 夜：跳跃图换到 hop60 文件夹（hop39 留给旧版小程序），站姿和跳跃图之间多了一层过渡图（.turn-frames）。查的要求没变，只是认识新文件夹、新图层；过渡图好了以后的样子在 pet-hop-turn.test.mjs 查。
// 12-13 主人选了「统一成侧身那套」：站姿、动作、跳跃同一套侧身图，图层常驻只切显示；能站的地方按原画量过，不再站进栏杆和滑梯。
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = path.resolve(root, '../tests/.build/pet-loft-20261213')
// 高清图地址后面的 ?v= 必须就是这张图文件自己的指纹（换了图忘了改号，手机会一直用旧缓存）；按文件现算，不写死
const gridUrl = file => {
  const v = createHash('sha256').update(readFileSync(path.join(root, 'pages/pet/static/h5/toon', file + '.webp'))).digest('hex').slice(0, 12)
  return new RegExp('/toon/' + file + '\\.webp\\?v=' + v + '$')
}
const require = createRequire(import.meta.url)
const vue = createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const entry = `
  import {createApp,h,reactive} from 'vue'
  import Loft from '/pages/pet/PetLoft.vue'
  import '/pages/pet/room.css'
  window.events = []
  window.wx = { vibrateShort: opt => events.push('vibrate-' + opt.type) }
  window.uni = {
    showToast: opt => events.push(opt.title),
    onWindowResize: fn => addEventListener('resize',fn),
    offWindowResize: fn => removeEventListener('resize',fn),
    createSelectorQuery() { return {
      in() { return this }, select(css) { this.el = document.querySelector(css); return this },
      boundingClientRect(fn) { this.next = fn; return this },
      exec(fn) { const rect=this.el.getBoundingClientRect(); this.next?.(rect); fn?.([rect]); window.measuredWidth=rect.width }
    }}
  }
  const state = window.petState = reactive({
    active:true, phase:5, pose:'', poseKey:0, asleep:false, away:false,
    speech:'我的主人，今天有没有好好吃饭呀？', pet:{ name:'栗栗', looks:{} }
  })
  const app=createApp({ render(){return h(Loft,{
    ...state, onTouch(){ events.push('touch');state.pose='nuzzle';state.poseKey++ },
    onTickle(){events.push('tickle')}, onSlide(){events.push('slide');state.pose='hop';state.poseKey++},
    onTalk(){events.push('talk')}, onWake(){events.push('wake');state.asleep=false},
    onGacha(){events.push('gacha')},onGuest(){events.push('guest')},onFind(){events.push('find')},onSeek(){events.push('seek')}
  })} })
  app.component('k-icon',{render:()=>null})
  app.mount('#app')
`

let browser, js, css
before(async () => {
  mkdirSync(out, {recursive:true})
  const {output} = await build({
    root, configFile:false, envFile:false, publicDir:false, logLevel:'error',
    resolve:{alias:{'@':root}},css:{postcss:{plugins:[]}},
    plugins:[{
      name:'pet-h5',enforce:'pre',
      resolveId(id){ if(id==='loft-test') return '\0loft-test' },
      load(id){ if(id==='\0loft-test')return entry },
      transform(code,id){
        // 图片地址按网页版编译：catalog.js 里只有微信才给图片加服务器前缀（// #ifdef MP-WEIXIN），网页版用同站的本地图
        if(id.replace(/\\/g,'/').endsWith('/pages/pet/catalog.js'))return code.replace(/\/\/ #ifdef MP-WEIXIN\r?\n[\s\S]*?\/\/ #endif/g,'')
        if(!id.endsWith('.vue'))return
        return code.replace(/<(\/?)(view|text|image)\b/g,(_,end,tag)=>'<'+end+({view:'div',text:'span',image:'img'}[tag]))
          .replace(/\.machine image/g,'.machine img')
      }
    },vue({template:{transformAssetUrls:false}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'loft-test',output:{format:'iife'}}}
  })
  js=output.find(o=>o.type==='chunk').code
  css=output.find(o=>o.fileName.endsWith('.css')).source
  browser=await chromium.launch()
})
after(async()=>{if(browser) await browser.close()})

// hdFails：模拟服务器上的高清跳跃图下载失败；turnFails：只有过渡图下载失败（只拦截图片，不涉及自家接口）。
async function room(t,width=390,height=844,{hdFails=false,turnFails=false}={}){
  const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
  // 仅提供组件原画，禁止网络请求。
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    assert.equal(origin,'https://loft.invalid')
    assert.match(pathname,/^\/pages\/pet\/static\/[\w./-]+\.(jpg|webp)$/)
    if(hdFails && pathname.includes('/hop60/') || turnFails && pathname.endsWith('/hop60/turn.webp'))return route.fulfill({status:404,body:''})
    return route.fulfill({body:readFileSync(path.join(root,pathname)),contentType:pathname.endsWith('jpg')?'image/jpeg':'image/webp'})
  })
  await page.setContent('<base href="https://loft.invalid"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}img{display:block} .portrait{object-fit:contain}</style><div id="app" class="pet-screen in-loft"></div>')
  await page.addStyleTag({content:css})
  await page.addScriptTag({content:js})
  await page.waitForFunction(()=>{const i=document.querySelector('.portrait.on');return i?.complete && i.naturalWidth>0 && !document.querySelector('.actor.air')})
  return page
}
async function position(page){
  return page.evaluate(()=>{
    const a=document.querySelector('.actor').getBoundingClientRect(), r=document.querySelector('.loft').getBoundingClientRect()
    return {x:(a.x+a.width/2-r.x)/r.width,y:(a.bottom-r.y)/r.height,h:a.height/r.height,w:a.width/r.width,min:Math.min(a.width,a.height)}
  })
}
async function floor(page,x,y){
  const r=await page.locator('.loft').boundingBox()
  await page.touchscreen.tap(r.x+x*r.width,r.y+y*r.height)
}
// 跳跃中 .actor 带 air（连跳之间也不摘），滑滑梯带 sliding。
async function settled(page){
  await page.waitForFunction(()=>!document.querySelector('.actor.air,.actor.sliding'))
}
const hopStarted = page => page.locator('.actor.air').waitFor({state:'attached',timeout:1600})
// 脚底能站的地方（画面百分比），与 loft-motion.js 的 UPSTAIRS / DOWNSTAIRS / 滑梯旁规则对应，数值按 wood-house.jpg 量出。
function standable({x,y}){
  if(y<50) return x>=65.4 && x<=88.1 && y>=40.5 && y<=42.3
  if(!(x>=9.9 && x<=70.1 && y>=81.9 && y<=94.1)) return false
  return y>=90.4 || x>=31.9
}

test('成体、少年和幼年按单层屋高缩放，短屏仍能点中',async t=>{
  const p=await room(t)
  await p.screenshot({path:path.join(out,'size.png')})
  for(const [width,height] of [[390,844],[320,568],[430,932]]){
    await p.setViewportSize({width,height})
    await p.waitForFunction(w=>document.querySelector('.loft').offsetWidth===w && window.measuredWidth===w,width)
    let last=0
    for(let phase=0;phase<=5;phase++){
      await p.evaluate(n=>{petState.phase=n},phase)
      await p.waitForFunction(n=>document.querySelector('.actor').classList.contains('phase-'+n),phase)
      const m=await position(p)
      assert.ok(m.min>=44 && m.w<=.18 && m.h<=.13,JSON.stringify(m))
      // 量布局大小（offsetHeight）：蛋平时会自己晃（旋转），外接框会被撑大
      const size=await p.locator('.portrait.on').evaluate(el=>el.offsetHeight)
      assert.ok(size>last)
      last=size
    }
  }
})
test('站姿、动作、跳跃同一套侧身图并按年龄换；还是蛋时蛋自己蹦，不变成小袋鼠',async t=>{
  const p=await room(t)
  const ages=[
    [0,/\/toon\/egg\.webp$/,null],
    [1,/\/toon\/baby\/idle\.webp$/,gridUrl('baby/hop60/home-grid')],
    [2,/\/toon\/baby\/idle\.webp$/,gridUrl('baby/hop60/home-grid')],
    [3,/\/toon\/teen-blue\/idle\.webp$/,gridUrl('teen-blue/hop60/home-grid')],
    [4,/\/toon\/idle\.webp$/,gridUrl('hop60/home-grid')],
    [5,/\/toon\/idle\.webp$/,gridUrl('hop60/home-grid')]
  ]
  for(const [phase,stand,sheet] of ages){
    await p.evaluate(n=>{petState.phase=n},phase)
    await p.waitForFunction(n=>document.querySelector('.actor').classList.contains('phase-'+n),phase)
    assert.match(await p.locator('.portrait.on').getAttribute('src'),stand)
    if(sheet){
      assert.match(await p.locator('.original-hop__sheet.hd').getAttribute('src'),sheet)
      await p.locator('.original-hop__sheet.hd.ready').waitFor({state:'attached'})
    }else{
      assert.equal(await p.locator('.hop-frames').count(),0)
    }
  }
  // 蛋：点它就自己蹲一下蹦起来，没有小袋鼠的跳跃图
  await p.evaluate(()=>{petState.phase=0})
  await p.locator('.actor').tap()
  await p.locator('.actor.hopping').waitFor({state:'attached'})
  assert.match(await p.locator('.stand').evaluate(el=>getComputedStyle(el).animationName),/^egg-hop/)
  assert.match(await p.locator('.portrait.on').getAttribute('src'),/\/toon\/egg\.webp$/)
  await settled(p)
  // 成年：问候动作、睡觉都换成对应的侧身图
  await p.evaluate(()=>{petState.phase=5})
  for(const [pose,art] of [['wave','wave'],['rub','hungry'],['curl','sulky'],['nuzzle','happy'],['listen','idle']]){
    await p.evaluate(v=>{petState.pose=v;petState.poseKey++},pose)
    await p.waitForFunction(a=>document.querySelector('.portrait.on')?.src.endsWith('/toon/'+a+'.webp'),art)
  }
  await p.evaluate(()=>{petState.asleep=true})
  await p.waitForFunction(()=>document.querySelector('.portrait.on')?.src.endsWith('/toon/sleepy.webp'))
  await p.evaluate(()=>{petState.asleep=false})
  // 所有侧身图都要真的读得到
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.portrait')].filter(i=>!(i.complete&&i.naturalWidth>0)).map(i=>i.src)),[])
})
test('跳跃框和图集格子同比例，起跳落地不重建图片、站姿和跳跃图之间不空帧',async t=>{
  const p=await room(t)
  await p.locator('.original-hop__sheet.hd.ready').waitFor({state:'attached'})
  for(const [phase,clip] of [[5,[-8.611111,-10.138889,90.416667,110.555556]],[3,[-12.82,-21.056778,99.458334,121.611112]],[1,[-15.24,-46.167922,120.254167,147.038889]]]){
    await p.evaluate(n=>{petState.phase=n},phase)
    await p.waitForFunction(n=>document.querySelector('.actor').classList.contains('phase-'+n),phase)
    const m=await p.evaluate(()=>{
      const f=document.querySelector('.figure').getBoundingClientRect(),c=document.querySelector('.original-hop')
      const b={left:c.offsetLeft,top:c.offsetTop,width:c.offsetWidth,height:c.offsetHeight}
      return {size:f.width,...b}
    })
    // 一格 328×399：框的宽高比要和格子一样，位置和大院子的裁切窗口一样
    assert.ok(Math.abs(m.width/m.height-328/399)<.02,JSON.stringify(m))
    for(const [k,i] of [['left',0],['top',1],['width',2],['height',3]])assert.ok(Math.abs(m[k]-m.size*clip[i]/100)<=1.5,k+' '+JSON.stringify(m))
  }
  await p.evaluate(()=>{petState.phase=5})
  await p.waitForFunction(()=>document.querySelector('.actor').classList.contains('phase-5'))
  // 记下图层节点，连跳三下（走过去）后必须还是同一批节点；每一帧站姿、过渡图、跳跃图正好有一个看得见
  await p.evaluate(()=>{
    const nodes=window.loftNodes=[...document.querySelectorAll('.figure,.portrait,.original-hop__sheet.hd')]
    window.loftStarts=0
    document.querySelector('.original-hop__sheet.hd').addEventListener('animationstart',()=>window.loftStarts++)
    window.loftBlank=[];window.loftWatch=true
    const tick=()=>{
      if(!window.loftWatch)return
      const op=el=>el?Number(getComputedStyle(el).opacity):0
      const stand=op(document.querySelector('.stand'))*op(document.querySelector('.portrait.on'))
      const frames=op(document.querySelector('.hop-frames'))*op(document.querySelector('.original-hop__sheet.hd'))
      const turn=op(document.querySelector('.turn-frames'))
      if([stand,frames,turn].filter(v=>v>.5).length!==1)window.loftBlank.push({stand,frames,turn,cls:document.querySelector('.actor').className})
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return nodes.length
  })
  await floor(p,.33,.92)
  await hopStarted(p)
  await settled(p)
  await floor(p,.69,.92)
  await hopStarted(p)
  await settled(p)
  const r=await p.evaluate(()=>{
    window.loftWatch=false
    const now=[...document.querySelectorAll('.figure,.portrait,.original-hop__sheet.hd')]
    return {same:now.length===loftNodes.length && now.every((n,i)=>n===loftNodes[i]),starts:loftStarts,blank:loftBlank.slice(0,5)}
  })
  assert.ok(r.same,'跳的时候图层被重建了')
  assert.deepEqual(r.blank,[])
  // 53→33 一跳，33→69 两跳：每一跳都从第一帧重新播
  assert.equal(r.starts,3)
})
// 起跳、落地那一下站姿图和跳跃图交替（0.07～0.15 秒）：两张要叠得上，否则少年、宝宝会闪出一个左右错开的重影。
// 按页面上真实的图层位置，把站姿图和第 0 帧（蹲）、第 38 帧（普通跳落地）、第 53 帧（大跳落地）画到画布上，
// 找左右挪多少两者重合最多；挪动量要在方框宽的 3% 以内。
test('起跳落地换图时站姿和跳跃图叠得上：三个年龄都不左右错开',async t=>{
  const p=await room(t)
  await p.locator('.original-hop__sheet.hd.ready').waitFor({state:'attached'})
  const local=src=>'data:image/webp;base64,'+readFileSync(path.join(root,new URL(src).pathname)).toString('base64')
  for(const phase of [5,3,1]){
    await p.evaluate(n=>{petState.phase=n},phase)
    await p.waitForFunction(n=>document.querySelector('.actor').classList.contains('phase-'+n) && document.querySelector('.original-hop__sheet.hd.ready') && document.querySelector('.portrait.on').complete,phase)
    const g=await p.evaluate(()=>{
      // 用 offset 量（不受动作里的小晃动影响），单位是方框边长
      const f=document.querySelector('.figure'),hf=document.querySelector('.hop-frames'),c=document.querySelector('.original-hop'),s=document.querySelector('.original-hop__sheet.hd')
      const n=f.offsetWidth
      return {stand:document.querySelector('.portrait.on').src,sheet:s.src,
        clip:[(hf.offsetLeft+c.offsetLeft)/n,(hf.offsetTop+c.offsetTop)/n,c.offsetWidth/n,c.offsetHeight/n],
        sheetBox:[s.offsetLeft/n,s.offsetTop/n,s.offsetWidth/n,s.offsetHeight/n]}
    })
    const r=await p.evaluate(async({stand,sheet,clip,sheetBox})=>{
      const load=src=>new Promise((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=bad;i.src=src})
      const [si,hi]=await Promise.all([load(stand),load(sheet)])
      const N=240,W=3*N
      const mask=draw=>{
        const cv=document.createElement('canvas');cv.width=W;cv.height=N
        const x=cv.getContext('2d');draw(x)
        const d=x.getImageData(0,0,W,N).data,m=new Uint8Array(W*N)
        for(let i=0;i<m.length;i++)m[i]=d[i*4+3]>40
        return m
      }
      const a=mask(x=>x.drawImage(si,N,0,N,N))
      const out={}
      for(const cell of [0,38,53]){
        const col=cell%9,row=Math.floor(cell/9)
        const b=mask(x=>{
          x.beginPath();x.rect(N+clip[0]*N,clip[1]*N,clip[2]*N,clip[3]*N);x.clip()
          x.drawImage(hi,N+(clip[0]+sheetBox[0]-col*sheetBox[2]/9)*N,(clip[1]+sheetBox[1]-row*sheetBox[3]/6)*N,sheetBox[2]*N,sheetBox[3]*N)
        })
        let best={iou:-1,shift:0}
        for(let s=-N/3;s<=N/3;s++){
          let both=0,any=0
          for(let y=0;y<N;y++)for(let x=N/2;x<W-N/2;x++){const p=a[y*W+x],q=b[y*W+x-s];both+=p&q;any+=p|q}
          const iou=both/any
          if(iou>best.iou)best={iou,shift:s}
        }
        out[cell]={shift:Math.round(best.shift/N*1000)/10,iou:Math.round(best.iou*100)/100}
      }
      return out
    },{stand:local(g.stand),sheet:local(g.sheet),clip:g.clip,sheetBox:g.sheetBox})
    for(const cell of [0,38,53])assert.ok(Math.abs(r[cell].shift)<=3,'第 '+phase+' 阶段 第 '+cell+' 帧和站姿左右差 '+r[cell].shift+'%（'+JSON.stringify(r)+'）')
  }
})
// 起跳（第 70 毫秒）、落地那一下从站姿换成跳跃图（或换回来）：12-13 的做法是两张半透明交叉淡入淡出 0.07～0.15 秒，
// 可站姿是直立的、跳跃图是蹲着侧身的，两张叠在一起就看见两个脑袋并排（12-14 主人说「掉下来都有重影」，慢放见 .dev/pet-ghost-20261214/before/fall5-zoom.jpg）。
// 现在要求：①任何一刻站姿和跳跃图不能同时露出（一刀切换，不出两只）；②切换前后两眼中点对得上（站姿先绕脚底歪一下、压扁或拉长，让眼睛落到跳跃图眼睛的位置），
// 差不超过方框边长的 3.5%。在起跳、落地的瞬间把画面定住，拨到各个时刻量透明度；眼睛按页面上真实的变形把图层画到画布上找（青绿眼珠 + 黑瞳孔）。
// 12-16 夜：这条查的是「过渡图没下载好」时的老办法，所以让过渡图下载失败（下载好了就没有第 70 毫秒那一刀了，改由 pet-hop-turn.test.mjs 逐格查）；顺带查过渡图那层这时不能露出来。
test('起跳落地换图那一下不出两只：站姿和跳跃图不同时露出，换图前后眼睛对得上',async t=>{
  const p=await room(t,390,844,{turnFails:true})
  await p.locator('.original-hop__sheet.hd.ready').waitFor({state:'attached'})
  const local=src=>'data:image/webp;base64,'+readFileSync(path.join(root,new URL(src).pathname)).toString('base64')
  const result={}
  let side=0
  for(const phase of [5,3,1]){
    await p.evaluate(n=>{petState.phase=n},phase)
    await p.waitForFunction(n=>document.querySelector('.actor').classList.contains('phase-'+n) && document.querySelector('.original-hop__sheet.hd.ready') && document.querySelector('.portrait.on').complete,phase)
    const src=await p.evaluate(()=>({stand:document.querySelector('.portrait.on').src,sheet:document.querySelector('.original-hop__sheet.hd').src}))
    await p.evaluate(async({stand,sheet})=>{
      const load=src=>new Promise((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=bad;i.src=src})
      const [si,hi]=await Promise.all([load(stand),load(sheet)])
      const layer=(ctx,el)=>{
        ctx.translate(el.offsetLeft,el.offsetTop)
        const cs=getComputedStyle(el)
        if(cs.transform==='none')return
        const [ox,oy]=cs.transformOrigin.split(' ').map(parseFloat),m=new DOMMatrix(cs.transform)
        ctx.translate(ox,oy);ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);ctx.translate(-ox,-oy)
      }
      // 画一层，找两只眼睛（方框放大到 400 像素；只看方框上半截，避开围巾、小肚兜上的绿色），返回两眼中点（方框百分比）
      const eyes=which=>{
        const f=document.querySelector('.figure'),n=f.offsetWidth,k=400/n,W=Math.round(3*n*k),H=Math.round(2*n*k)
        const cv=document.createElement('canvas');cv.width=W;cv.height=H
        const x=cv.getContext('2d');x.scale(k,k);x.translate(n,n*.8)
        const st=document.querySelector('.stand'),hf=document.querySelector('.hop-frames'),c=document.querySelector('.original-hop'),s=document.querySelector('.original-hop__sheet.hd')
        if(which==='stand'){layer(x,st);x.drawImage(si,0,0,n,n)}
        else{layer(x,hf);layer(x,c);x.beginPath();x.rect(0,0,c.offsetWidth,c.offsetHeight);x.clip();layer(x,s);x.drawImage(hi,0,0,s.offsetWidth,s.offsetHeight)}
        const d=x.getImageData(0,0,W,H).data,top=Math.round(1.3*n*k),m=new Uint8Array(W*H)
        for(let i=0;i<W*top;i++){
          const r=d[i*4]/255,g=d[i*4+1]/255,b=d[i*4+2]/255,mx=Math.max(r,g,b),dd=mx-Math.min(r,g,b)+1e-6
          if(d[i*4+3]<=200)continue
          let h=mx===r?((g-b)/dd)%6:mx===g?(b-r)/dd+2:(r-g)/dd+4;h=(h<0?h+6:h)*60
          m[i]=(h>100&&h<170&&dd/(mx+1e-6)>.4&&mx>.15&&mx<.75)||mx<.2?1:0
        }
        const comps=[]
        for(let i=0;i<W*top;i++){
          if(m[i]!==1)continue
          let n0=0,sx=0,sy=0;const stack=[i];m[i]=2
          while(stack.length){const j=stack.pop(),jx=j%W,jy=(j-jx)/W;n0++;sx+=jx;sy+=jy
            for(const q of [j-1,j+1,j-W,j+W])if(q>=0&&q<W*top&&m[q]===1&&Math.abs(q%W-jx)<=1){m[q]=2;stack.push(q)}}
          if(n0>30&&n0<4000)comps.push({n0,x:sx/n0,y:sy/n0})
        }
        const two=comps.sort((a,b)=>b.n0-a.n0).slice(0,2)
        if(two.length<2)return null
        const mx=(two[0].x+two[1].x)/2,my=(two[0].y+two[1].y)/2
        return [Math.round((mx/k-n)/n*1000)/10,Math.round((my/k-.8*n)/n*1000)/10]
      }
      const op=sel=>Number(getComputedStyle(document.querySelector(sel)).opacity)
      const seen=()=>({stand:Math.round(op('.stand')*op('.portrait.on')*100)/100,frames:Math.round(op('.hop-frames')*op('.original-hop__sheet.hd')*100)/100,turn:Math.round(op('.turn-frames')*100)/100})
      // 定住全部动画，拨到某一刻量一下，量完放回原处
      const at=(time,fn)=>{
        const anims=document.getAnimations(),was=anims.map(a=>a.currentTime??0)
        anims.forEach(a=>{a.currentTime=time});const v=fn()
        anims.forEach((a,i)=>{a.currentTime=was[i]})
        return v
      }
      const actor=document.querySelector('.actor')
      window.cut={}
      const watch=new MutationObserver(()=>{
        if(!cut.takeoff && actor.classList.contains('air')){
          const end=parseFloat(getComputedStyle(document.querySelector('.original-hop__sheet.hd')).animationDuration)*1000
          cut.takeoff={seen:[0,10,20,30,40,50,60,65,69,70,72,80,120].map(time=>({time,...at(time,seen)})),
            before:at(69.5,()=>eyes('stand')),after:at(70.5,()=>eyes('frames')),lastFrame:at(end-.5,()=>eyes('frames'))}
        }else if(cut.takeoff && !cut.landing && actor.classList.contains('landed')){
          cut.landing={seen:[0,1,10,20,40,60,80,100,120,150,200].map(time=>({time,...at(time,seen)})),after:at(0,()=>eyes('stand'))}
          cut.landing.before=cut.takeoff.lastFrame
        }
      })
      watch.observe(actor,{attributes:true,attributeFilter:['class']})
      window.cutStop=()=>watch.disconnect()
    },{stand:local(src.stand),sheet:local(src.sheet)})
    await floor(p,side++%2?.42:.64,.9)
    await p.waitForFunction(()=>window.cut.landing,null,{timeout:5000})
    result[phase]=await p.evaluate(()=>{cutStop();return cut})
    await settled(p)
  }
  const dump=JSON.stringify(result)
  for(const [phase,r] of Object.entries(result))for(const when of ['takeoff','landing']){
    for(const row of r[when].seen){
      assert.ok(Math.min(row.stand,row.frames)<.02,'第 '+phase+' 阶段 '+when+' '+row.time+'ms 站姿和跳跃图同时露出（'+row.stand+' / '+row.frames+'）：'+dump)
      assert.ok(Math.max(row.stand,row.frames)>.98,'第 '+phase+' 阶段 '+when+' '+row.time+'ms 两张都没露全：'+dump)
      assert.ok(row.turn<.02,'第 '+phase+' 阶段 '+when+' '+row.time+'ms 露出了没下载好的过渡图层：'+dump)
    }
    const {before:a,after:b}=r[when]
    assert.ok(a && b,'第 '+phase+' 阶段 '+when+' 没找到眼睛：'+dump)
    const gap=Math.hypot(a[0]-b[0],a[1]-b[1])
    t.diagnostic('第 '+phase+' 阶段 '+when+' 眼睛差 ['+[b[0]-a[0],b[1]-a[1]].map(v=>v.toFixed(1))+']')
    assert.ok(gap<=3.5,'第 '+phase+' 阶段 '+when+' 换图前后眼睛差 '+gap.toFixed(1)+'%（前 '+a+'，后 '+b+'）：'+dump)
  }
})
// 上下楼那一跳：12-13 时和平常的大跳一样 0.9 秒，横竖位置还先慢后快，快落地那几帧一帧就挪半个身子，看着像一闪而过、拖出重影（12-14 主人说「掉下来都有重影」）。
// 定住动画按 2 毫秒一格拨过整个跳跃，量袋鼠在屏幕上每一帧（16.7 毫秒）挪多远：上楼、下楼都不能超过身子宽的 0.3；同一层里的小跳也一样。
test('上下楼那一跳不一闪而过：每一帧挪动不超过身子的 0.3',async t=>{
  const p=await room(t)
  await p.locator('.original-hop__sheet.hd.ready').waitFor({state:'attached'})
  const track=async(x,y)=>{
    await floor(p,x,y)
    await p.locator('.actor.hopping').waitFor({state:'attached'})
    const r=await p.evaluate(()=>{
      const anims=document.getAnimations();anims.forEach(a=>a.pause())
      const fig=document.querySelector('.figure'),rows=[]
      const end=parseFloat(getComputedStyle(document.querySelector('.original-hop__sheet.hd')).animationDuration)*1000
      for(let time=0;time<=end;time+=2){anims.forEach(a=>{a.currentTime=time});const b=fig.getBoundingClientRect();rows.push([time,b.left+b.width/2,b.bottom,b.width])}
      anims.forEach(a=>a.play())
      let worst=0,at=0
      for(let i=0;i<rows.length;i++){const j=rows.findIndex(q=>q[0]>=rows[i][0]+16.7);if(j<0)break
        const d=Math.hypot(rows[j][1]-rows[i][1],rows[j][2]-rows[i][2]);if(d>worst){worst=d;at=rows[i][0]}}
      return {perFrame:Math.round(worst/rows[0][3]*100)/100,at,end}
    })
    await settled(p)
    return r
  }
  const seen={}
  for(const phase of [5,3,1]){
    await p.evaluate(n=>{petState.phase=n},phase)
    await p.waitForFunction(n=>document.querySelector('.actor').classList.contains('phase-'+n) && document.querySelector('.original-hop__sheet.hd.ready'),phase)
    seen[phase]={up:await track(.75,.41),same:await track(.82,.42),down:await track(.55,.88)}
  }
  for(const [phase,r] of Object.entries(seen))for(const [way,v] of Object.entries(r))
    assert.ok(v.perFrame<=.3,'第 '+phase+' 阶段 '+way+' 一帧挪了 '+v.perFrame+' 个身子（'+JSON.stringify(seen)+'）')
})
// 高清跳跃图还没下载好（刚进小窝的第一跳）或下载失败：12-13 用分包里的旧小图（room-items/hop）顶上，可那份是给探头袋鼠、周末邀请卡画的老 39 帧，
// 取景和高清图不一样（袋鼠偏上、偏小、很糊），也没有大跳用的第 39～53 帧（大跳时一闪一闪没了），见 .dev/pet-ghost-20261214/fallback-vs-hd.png、fallback-before/hop5.jpg。
// 现在：高清图没好之前不露跳跃图，站着的那张自己蹲一下、蹦起来、落地压一下；整跳每一刻都看得见站姿，看不见跳跃图层。
// 跳跃高清图集（小窝、大院子共用，背包版大院子出门用）是插帧插出来的：有的帧脚底、尾巴后面拖着半透明的残影，耳朵上方飘着半透明的影子耳朵；
// 第 18、41 格干脆是两帧硬混在一起，前耳朵叠出两只（12-14 主人说「重影」，见 .dev/pet-ghost-20261214/ghost-zoom.png、double-ears.jpg）。
// 要求：①每一格里离开实心身子（不透明度 ≥ 250）超过 2 像素的半透明像素不超过 30 个；②第 18、41 格不再叠两只耳朵（12-16 起由下面的面积上限查）。
// 12-16 补：12-14 擦残影时把少年、宝宝十几格的脚、尾巴、耳朵也擦掉了一块，原来只看"有没有残影"没拦住，于是加了"身子和最初的原画每格一样大（少不过 2%），不然就得和另一格一模一样"。
// 12-16 晚改基准（改的是基准，不是放宽）：那条要求等于"有重影的格只能拿旁边的图顶"，正是它让少年、宝宝跳起来一顿一顿、来回抖（见 pet-hop-smooth.test.mjs，修之前 4 条全不过）；
// 而且"最初的原画"本身就有毛病：升空、团身、最高点三张左右脚画反，成年背包那套耳朵叠折、三条腿（见 .dev/pet-smooth-20261216/look/live-*.jpg）。现在空中的姿势全部重画、重插，每格对应的姿势变了，旧的每格面积不再适用。
// 新基准 scripts/pet-hop-area.json：每一格是从哪张手画姿势过渡到哪张，就记那两张手画（合成之前）的实心像素数 [小, 大]（.dev/pet-smooth-20261216/areas.py 算的，不看成品图）。
// 每一格的身子：比小的那张少不过 2%（缺脚、缺尾巴、缺耳朵），比大的那张多不过 2%（两帧叠在一起会多出耳朵、腿）。比原来多查了"多出来"，也不再允许"和另一格一样就算过"。
test('跳跃高清图每一帧没有拖出来的半透明残影，身子不缺块，也不叠出多余的耳朵和腿',async t=>{
  const p=await browser.newPage()
  t.after(()=>p.close())
  const grids=['h5/toon/hop60/home-grid','h5/toon/hop60/pack-grid','h5/toon/teen-blue/hop60/home-grid','h5/toon/teen-blue/hop60/pack-grid','h5/toon/baby/hop60/home-grid']
  const areas=JSON.parse(readFileSync(path.join(root,'scripts/pet-hop-area.json'),'utf8'))
  const bad=[]
  for(const g of grids){
    const name=(g.includes('teen')?'teen':g.includes('baby')?'baby':'adult')+'-'+(g.includes('pack')?'pack':'home')
    const r=await p.evaluate(async({src,ref})=>{
      const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src})
      const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height
      const x=cv.getContext('2d');x.drawImage(img,0,0)
      const d=x.getImageData(0,0,img.width,img.height).data,W=img.width
      const alpha=(k,cx,cy)=>d[(((k/9|0)*399+cy)*W+(k%9)*328+cx)*4+3]
      const residue=[]
      for(let k=0;k<54;k++){
        let n=0
        for(let cy=0;cy<399;cy++)for(let cx=0;cx<328;cx++){
          const a=alpha(k,cx,cy);if(a<=15||a>=250)continue
          let near=false
          for(let dy=-2;dy<=2&&!near;dy++)for(let dx=-2;dx<=2;dx++){const yy=cy+dy,xx=cx+dx;if(yy>=0&&yy<399&&xx>=0&&xx<328&&alpha(k,xx,yy)>=250){near=true;break}}
          if(!near)n++
        }
        residue.push(n)
      }
      const area=[...Array(54).keys()].map(k=>{let n=0;for(let cy=0;cy<399;cy++)for(let cx=0;cx<328;cx++)if(alpha(k,cx,cy)>=128)n++;return n})
      const pct=v=>Math.round(1000*(v-1))/10+'%'
      const missing=area.flatMap((n,k)=>n<ref[k][0]*.98?[[k,pct(n/ref[k][0])]]:[])
      const extra=area.flatMap((n,k)=>n>ref[k][1]*1.02?[[k,'+'+pct(n/ref[k][1])]]:[])
      return {residue,missing,extra}
    },{src:'data:image/webp;base64,'+readFileSync(path.join(root,'pages/pet/static',g+'.webp')).toString('base64'),ref:areas[name]})
    const worst=r.residue.map((n,k)=>[k,n]).filter(([,n])=>n>30)
    if(worst.length)bad.push(g+' 残影超过 30 像素的格：'+JSON.stringify(worst))
    if(r.missing.length)bad.push(g+' 身子缺块的格 [格, 比手画姿势]：'+JSON.stringify(r.missing))
    if(r.extra.length)bad.push(g+' 叠出多余部分的格 [格, 比手画姿势]：'+JSON.stringify(r.extra))
  }
  assert.deepEqual(bad,[])
})
test('高清图还没好或下载失败时，不拿对不齐的旧小图顶替：站着的那张自己蹦，一直看得见',async t=>{
  const p=await room(t,390,844,{hdFails:true})
  assert.equal(await p.locator('.original-hop__sheet:not(.hd)').count(),0,'还在用分包里的旧小图')
  const watch=async(x,y)=>{
    await floor(p,x,y)
    await p.locator('.actor.hopping').waitFor({state:'attached'})
    const r=await p.evaluate(()=>{
      const anims=document.getAnimations();anims.forEach(a=>a.pause())
      const op=sel=>{const el=document.querySelector(sel);return el?Number(getComputedStyle(el).opacity):0}
      const end=parseFloat(getComputedStyle(document.querySelector('.figure')).animationDuration)*1000,rows=[]
      for(let time=0;time<=end;time+=10){anims.forEach(a=>{a.currentTime=time})
        rows.push({time,stand:Math.round(op('.stand')*op('.portrait.on')*100)/100,frames:Math.round(op('.hop-frames')*100)/100,lift:new DOMMatrix(getComputedStyle(document.querySelector('.figure')).transform).f,squash:getComputedStyle(document.querySelector('.stand')).animationName})}
      anims.forEach(a=>a.play())
      return {end,rows}
    })
    await settled(p)
    return r
  }
  for(const [x,y] of [[.4,.92],[.75,.41],[.55,.88]]){
    const r=await watch(x,y),dump=JSON.stringify(r.rows.filter((_,i)=>i%6===0))
    for(const row of r.rows){
      assert.ok(row.stand>.98,row.time+'ms 看不见站着的袋鼠：'+dump)
      assert.ok(row.frames<.02,row.time+'ms 露出了没下载好的跳跃图层：'+dump)
    }
    assert.ok(Math.min(...r.rows.map(row=>row.lift))<-10,'没有蹦起来：'+dump)
    assert.ok(r.rows.some(row=>/stand-hop/.test(row.squash)),'站姿没有蹲一下、落地压一下：'+dump)
  }
})
test('点哪里都只落在能站的地方：楼上只站卧室，楼下绕开滑梯，中途每一跳也一样',async t=>{
  const p=await room(t)
  await p.evaluate(()=>{
    window.landings=[]
    // 每次起跳时记下这一跳的落点（行内 left/top 就是落点）
    let last=''
    new MutationObserver(()=>{
      const a=document.querySelector('.actor')
      if(!a)return
      const key=a.style.left+','+a.style.top
      if(a.classList.contains('hopping') && key!==last){last=key;window.landings.push({x:parseFloat(a.style.left),y:parseFloat(a.style.top)})}
    }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style']})
  })
  // 避开滑梯按钮（点滑梯会去玩滑梯）和扭蛋机，其余整屋都点一遍
  const taps=[[.15,.41],[.3,.36],[.5,.41],[.6,.42],[.97,.3],[.72,.41],[.27,.84],[.24,.88],[.28,.86],[.2,.93],[.05,.97],[.6,.80],[.68,.93],[.45,.62]]
  for(const [x,y] of taps){
    await floor(p,x,y)
    await p.waitForTimeout(60)
    await settled(p)
    const at=await p.evaluate(()=>({x:parseFloat(document.querySelector('.actor').style.left),y:parseFloat(document.querySelector('.actor').style.top)}))
    assert.ok(standable(at),'点 '+x+','+y+' 落在 '+JSON.stringify(at))
  }
  const bad=(await p.evaluate(()=>window.landings)).filter(l=>!standable(l))
  assert.deepEqual(bad,[])
  assert.ok((await p.evaluate(()=>window.landings.length))>=12)
})
test('玩滑梯：先跳到楼上滑梯口，顺着滑道滑到楼下出口，再一跳一跳回客厅',async t=>{
  const p=await room(t)
  await p.evaluate(()=>{
    window.slideLog=[]
    const t0=performance.now()
    const tick=()=>{
      // 脚底位置取正在播的 left/top（含滑梯动画和跳跃时的过渡），不受旋转影响
      const a=document.querySelector('.actor'),r=document.querySelector('.loft').getBoundingClientRect(),cs=getComputedStyle(a)
      window.slideLog.push({t:performance.now()-t0,cls:a.className,left:a.style.left,top:a.style.top,
        x:parseFloat(cs.left)/r.width*100,y:parseFloat(cs.top)/r.height*100})
      if(window.slideLog.length<2000)requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await p.locator('.slide-label').tap()
  await p.locator('.actor.riding').waitFor({state:'attached',timeout:2500})
  await p.waitForFunction(()=>!document.querySelector('.actor.riding'),null,{timeout:4000})
  await settled(p)
  const log=await p.evaluate(()=>window.slideLog)
  const ride=log.filter(f=>f.cls.split(' ').includes('riding'))
  const before=log.slice(0,log.indexOf(ride[0]))
  const after=log.slice(log.indexOf(ride.at(-1))+1)
  // 滑之前：一大跳到滑梯口
  assert.ok(before.some(f=>/\bhopping\b/.test(f.cls) && /\bhigh\b/.test(f.cls) && f.left==='37%' && f.top==='41.4%'),'没有先跳到滑梯口')
  // 滑的时候：从滑梯口开始，到楼下出口结束，一路往左下
  assert.ok(Math.abs(ride[0].x-37)<2.5 && Math.abs(ride[0].y-41.4)<2.5,JSON.stringify(ride[0]))
  assert.ok(Math.abs(ride.at(-1).x-11.5)<2.5 && Math.abs(ride.at(-1).y-89.2)<2.5,JSON.stringify(ride.at(-1)))
  for(let i=1;i<ride.length;i++)assert.ok(ride[i].y>=ride[i-1].y-.3 && ride[i].x<=ride[i-1].x+.3,'滑道上往回走了 '+JSON.stringify([ride[i-1],ride[i]]))
  const ms=ride.at(-1).t-ride[0].t
  assert.ok(ms>1200 && ms<1700,'滑了 '+ms+'ms')
  // 滑完：位置只在跳的时候变（不能平移着飘回客厅），最后回到客厅中间
  for(let i=1;i<after.length;i++){
    const moved=Math.hypot(after[i].x-after[i-1].x,after[i].y-after[i-1].y)>.2
    if(moved)assert.match(after[i].cls+' '+after[i-1].cls,/\bhopping\b/,'滑完平移了 '+JSON.stringify([after[i-1],after[i]]))
  }
  assert.ok(after.some(f=>/\bhopping\b/.test(f.cls)))
  const home=await position(p)
  assert.ok(Math.abs(home.x-.53)<.02 && Math.abs(home.y-.85)<.02,JSON.stringify(home))
})
test('小窝从嘴边分句说话，楼上楼下和靠墙不挡头部，点按能重读和回应',async t=>{
  const p=await room(t,390,844)
  const speech='我的主人，你来得刚好，我正剥橘子呢。先伸手接一瓣。上次见面到今天，中间的事想从哪儿讲都行。'
  await p.evaluate(text=>{petState.speech=text},speech)
  await p.waitForTimeout(300)
  const all=await p.locator('.speech-line').getAttribute('aria-label')
  assert.equal(all,speech)
  let read=''
  const count=await p.locator('.beat').count()
  assert.ok(count>1)
  for(let i=0;i<count;i++){
    read+=await p.locator('.whisper-text').textContent()
    await p.locator('.speech-line').tap()
  }
  assert.equal(read,speech)
  await p.waitForTimeout(350)
  await p.screenshot({path:path.join(out,'mouth.png')})
  for(const [x,y] of [[.66,.41],[.88,.41],[.10,.92],[.7,.93]]){
    await floor(p,x,y)
    await hopStarted(p)
    await settled(p)
    for (const [width,height] of [[320,568],[375,667],[375,812]]) {
      await p.setViewportSize({width,height})
      await p.waitForFunction(w=>window.measuredWidth===w,width)
      await p.waitForTimeout(235)
      const bubble=await p.locator('.pet-whisper').boundingBox()
      const pet=await p.locator('.figure').boundingBox()
      const roomBox=await p.locator('.loft').boundingBox()
      const tip=await p.locator('.pet-whisper').evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue('--tail')))
      assert.ok(Math.abs(bubble.x+tip-pet.x-pet.width/2)<pet.width*.4,JSON.stringify({tip,pet,bubble}))
      assert.ok(bubble.y>=roomBox.y && bubble.x>=0 && bubble.x+bubble.width<=width+1,JSON.stringify({roomBox,bubble}))
      assert.ok(bubble.y+bubble.height<=pet.y && pet.y-bubble.y-bubble.height<14,JSON.stringify({width,bubble,pet}))
      assert.ok(await p.locator('.reply').evaluate(el=>el.getBoundingClientRect().height>=44))
      if(x===.88)await p.screenshot({path:path.join(out,'upstairs-'+width+'-'+height+'.png')})
    }
  }
  const pet=await p.locator('.figure').boundingBox()
  await p.touchscreen.tap(pet.x+pet.width/2,pet.y+5)
  await p.waitForFunction(()=>events.includes('touch'),null,{timeout:1200})
  await settled(p)
  await p.locator('.reply').tap()
  assert.ok(await p.evaluate(()=>events.includes('talk')))
  await p.evaluate(()=>petState.talkOpen=true)
  assert.equal(await p.locator('.choice').count(),5)
})

test('点地板高清图集离地，接收跳跃中的新落点，能上下楼',async t=>{
  const p=await room(t)
  await p.locator('.original-hop__sheet.hd.ready').waitFor({state:'attached'})
  await floor(p,.28,.91)
  await hopStarted(p)
  const sheet=p.locator('.original-hop__sheet.hd')
  assert.match(await sheet.getAttribute('src'),gridUrl('hop60/home-grid'))
  await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.hop-frames')).opacity)>.9)
  await p.waitForFunction(()=>document.querySelector('.figure').getBoundingClientRect().bottom<document.querySelector('.actor').getBoundingClientRect().bottom-8)
  await floor(p,.66,.92)
  await settled(p)
  const a=await position(p)
  assert.ok(Math.abs(a.x-.66)<.02 && Math.abs(a.y-.92)<.02,JSON.stringify(a))
  await floor(p,.69,.39)
  await hopStarted(p)
  await settled(p)
  assert.ok((await position(p)).y<.44)
  await floor(p,.54,.87)
  await hopStarted(p)
  await settled(p)
  assert.ok((await position(p)).y>.8)
})
test('拖动追随、触摸安抚、长按摸头松手跳、滑梯和扭蛋互不抢点击',async t=>{
  const p=await room(t)
  const r=await p.locator('.loft').boundingBox()
  const touch=await p.context().newCDPSession(p)
  const event=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x:Math.round(r.width*x),y:Math.round(r.y+r.height*.94)}]:[]})
  await event('touchStart',.4)
  await event('touchMove',.33)
  await event('touchMove',.25)
  await event('touchEnd')
  await hopStarted(p)
  await settled(p)
  assert.ok(Math.abs((await position(p)).x-.25)<.025)
  await p.locator('.actor').tap()
  await hopStarted(p)
  await settled(p)
  const a=await p.locator('.actor').boundingBox()
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x+a.width/2,y:a.y+a.height/2}]})
  await p.waitForFunction(()=>document.querySelector('.pet-hearts') && events.filter(e=>e==='vibrate-light').length>=2)
  await event('touchEnd')
  await hopStarted(p)
  await settled(p)
  await p.locator('.reply').tap()
  await p.locator('.slide-label').tap()
  await p.locator('.actor.sliding').waitFor({state:'visible'})
  await settled(p)
  await p.locator('.machine').tap()
  assert.deepEqual(await p.evaluate(()=>events.filter(e=>!e.startsWith('vibrate'))),['touch','tickle','talk','slide','gacha'])
})
test('睡眠、捉迷藏、访客和幸运草仍可互动，离开或切到后台立即收起跳跃',async t=>{
  const p=await room(t)
  await p.evaluate(()=>{petState.asleep=true;petState.pet.visitor=true;petState.pet.findSpot='books'})
  await floor(p,.32,.89)
  assert.equal(await p.locator('.actor.air').count(),0)
  await p.locator('.actor').tap()
  await p.locator('.guest').tap()
  await p.locator('.spark').tap()
  await p.evaluate(()=>{petState.fun='hide'})
  const hidden=await position(p)
  assert.ok(Math.abs(hidden.x-.78)<.015 && Math.abs(hidden.y-.43)<.015, JSON.stringify(hidden))
  await p.locator('.actor').tap()
  assert.deepEqual(await p.evaluate(()=>events),['wake','guest','find','seek'])
  await p.evaluate(()=>{petState.fun=''})
  await floor(p,.24,.92)
  await hopStarted(p)
  await p.evaluate(()=>{petState.active=false})
  await settled(p)
  await floor(p,.7,.87)
  assert.equal(await p.locator('.actor.air').count(),0)
  await p.evaluate(()=>{petState.active=true;petState.away=true})
  assert.equal(await p.locator('.actor').count(),0)
  await p.locator('.slide-label').tap()
  assert.deepEqual(await p.evaluate(()=>events.slice(-1)),['等它旅行回来，一起玩滑梯'])
})
test('小窝的跳跃帧动画与大院子一字不差',()=>{
  const habitat=readFileSync(path.join(root,'pages/pet/PetHabitat.vue'),'utf8').replace(/\r\n/g,'\n')
  const loft=readFileSync(path.join(root,'pages/pet/loft-hop.css'),'utf8').replace(/\r\n/g,'\n')
  const block=(src,name)=>{
    const i=src.indexOf('@keyframes '+name+'{');assert.ok(i>=0,name)
    let d=0,j=i;for(;;j++){if(src[j]==='{')d++;else if(src[j]==='}'&&--d===0)break}
    return src.slice(i,j+1)
  }
  for(const name of ['cells-normal','eyes-normal','cells-high','eyes-high'])assert.equal(block(loft,name),block(habitat,name),name)
})
