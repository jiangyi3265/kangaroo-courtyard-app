import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {build} from 'vite'
import {chromium} from 'playwright'

const root=fileURLToPath(new URL('../',import.meta.url))
const require=createRequire(import.meta.url)
const vue=createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const modules={
  'team-test':`
    import {createApp,h} from 'vue'
    import Team from '/pages/jobs/team.vue'
    import '/styles/theme.scss'
    window.messages=[];window.saved=[];window.written=[]
    window.uni={
      getSystemInfoSync:()=>({statusBarHeight:22}),
      getSetting:o=>o.success({authSetting:{'scope.writePhotosAlbum':true}}),
      saveImageToPhotosAlbum:o=>{if(window.denial)return o.fail({errMsg:window.denial});saved.push(o.filePath);o.success()}
    }
    window.wx={
      createSelectorQuery:()=>({
        select(id){this.canvas=document.querySelector(id);return this},
        fields(){return this},
        exec(f){
          const board=this.canvas
          board.createImage=()=>new Image()
          const ctx=board.getContext('2d')
          if(!ctx.tracked){
            const text=ctx.fillText.bind(ctx)
            ctx.fillText=(s,x,y)=>{written.push({s,x,y,width:ctx.measureText(s).width});text(s,x,y)}
            ctx.tracked=true
          }
          f([{node:board}])
        }
      }),
      canvasToTempFilePath:o=>o.success({tempFilePath:o.canvas.toDataURL('image/png')})
    }
    const app=createApp(Team)
    app.config.globalProperties.$userSurface='user-surface'
    app.component('k-feature-gate',{render(){return this.$slots.default()}})
    app.component('k-button',{props:['label'],render(){return h('button',this.label)}})
    for(const tag of ['page-meta','k-topbar','k-icon','k-tabbar','k-ai-sheet','k-chip'])app.component(tag,{render:()=>null})
    app.mount('#app')
  `,
  '@dcloudio/uni-app':'export const onShow=()=>{},onShareAppMessage=()=>{},onReachBottom=()=>{}',
  '@/common/screen.js':"import {ref,onMounted} from 'vue';export const useScreen=(n,o)=>{onMounted(()=>o.onLoad({jobId:17}));return ref(1)},go=()=>{},back=()=>{},toast=s=>messages.push(s)",
  '@/common/experience.js':'export const ensureSession=async()=>{}',
  '@/common/features.js':'export const communityEnabled=true',
  '@/common/ui.js':'export const errText=String,sheet=()=>{},modal=async(t,m)=>{messages.push(m);return {confirm:false}},copy=()=>{}',
  '@/common/upload.js':'export const absUrl=x=>x',
  '@/common/routes.js':'export default {}',
  '@/common/api.js':`
    export const apiJobTeam=async()=>({data:{job:{jobId:17,city:'长沙',title:'山谷小院民宿直播换工',jobType:'volunteer',boardType:'all',tags:'直播，剪辑,短视频'}}}),
      apiJobDetail=async()=>({data:{images:['/door.jpg']}}),apiStoreReviews=()=>{},apiAddJobSub=()=>{}
  `
}

test('寻伴同行插画、原岗位缩略图、朋友圈预览、实际画布导出和相册错误分类',{timeout:25000},async t=>{
  const {output}=await build({root,configFile:false,envFile:false,publicDir:false,logLevel:'error',
    css:{postcss:{plugins:[]},preprocessorOptions:{scss:{silenceDeprecations:['import','legacy-js-api']}}},
    plugins:[{name:'team-ui',enforce:'pre',
      resolveId(id){if(Object.hasOwn(modules,id))return '\0'+id;if(id.startsWith('@/'))return root+id.slice(2)},
      load(id){if(id.startsWith('\0'))return modules[id.slice(1)]},
      transform(code,id){
        if(id.endsWith('team.vue'))return code.replace(/<image\b/g,'<img').replace(/<!-- #ifndef MP-WEIXIN -->[\s\S]*?<!-- #endif -->/g,'')
        if(id.endsWith('poster.js'))return code.replace(/\/\/ #ifdef H5[\s\S]*?\/\/ #endif/,'')
      }
    },vue({template:{transformAssetUrls:false,compilerOptions:{isCustomElement:t=>['view','text'].includes(t)}}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'team-test',output:{format:'iife'}}}
  })
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:800}})
  page.setDefaultTimeout(4800)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><page id="app"></page>'})
    if(path==='/door.jpg')return route.fulfill({path:join(root,'pages/jobs/static/discovery-coast.jpg')})
    if(/^\/pages\/jobs\/static\/companion-(song|journey)\.jpg$/.test(path))return route.fulfill({path:join(root,path)})
    return route.abort()
  })
  await page.goto('https://local.test/')
  await page.addStyleTag({content:'body,button{margin:0}page,view,img{display:block}img{object-fit:cover}button{border:0}'+output.find(o=>o.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:output.find(o=>o.type==='chunk').code})
  const shot=async name=>{if(process.env.TEAM_SHOTS)await page.screenshot({path:join(process.env.TEAM_SHOTS,name+'.png')})}
  assert.deepEqual(errors,[])
  await page.waitForSelector('.tm-way:enabled')
  const hero=page.locator('.tm-hero__scene')
  assert.match(await hero.getAttribute('src'),/companion-song\.jpg/)
  assert.equal(await page.locator('.tm-job__img').getAttribute('src'),'/door.jpg')
  await hero.evaluate(el=>el.decode())
  assert.equal(await page.locator('.tm-way').count(),4)
  for(const width of [320,414,360]){
    await page.setViewportSize({width,height:800})
    const photo=await hero.boundingBox()
    const copy=await page.locator('.tm-hero__copy').boundingBox()
    assert.ok(copy.y+copy.height<=photo.y+1)
    assert.ok(Math.abs(photo.width/photo.height-2.29)<0.05)
    assert.ok((await page.locator('.tm-job').boundingBox()).y>photo.y+photo.height*0.8)
    await shot('team-'+width)
  }
  await page.locator('.tm-way').filter({hasText:'微信朋友圈'}).tap()
  await page.locator('.buddy-art').evaluate(el=>el.decode())
  assert.match(await page.locator('.buddy-art').getAttribute('src'),/companion-journey\.jpg/)
  await shot('preview')
  const save=page.locator('.poster-actions button')
  await save.tap()
  await page.waitForFunction(()=>saved.length===1)
  const {data,lines,match}=await page.evaluate(()=>{
    const src=document.querySelector('.buddy-art')
    const ref=document.createElement('canvas')
    ref.width=750;ref.height=500
    ref.getContext('2d').drawImage(src,0,0)
    const snap=c=>Array.from(c.getContext('2d').getImageData(100,200,100,10).data)
    return {data:saved[0],lines:written,match:JSON.stringify(snap(ref))===JSON.stringify(snap(document.querySelector('#buddyPoster')))}
  })
  assert.ok(match,'导出图片使用预览的旅行插画')
  const bytes=Buffer.from(data.split(',')[1],'base64')
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[750,1060])
  if(process.env.TEAM_SHOTS)writeFileSync(join(process.env.TEAM_SHOTS,'saved.png'),bytes)
  assert.ok(lines.every(l=>l.x+l.width<=750&&l.y<1060))
  assert.match(lines.map(l=>l.s).join(''),/一起去长沙做换工.*山谷小院民宿直播换工.*包吃包住.*剪辑.*袋鼠全球青年.*岗位编号 17/)
  await page.evaluate(()=>{window.denial='saveImageToPhotosAlbum:fail cancel'})
  await save.tap()
  await page.waitForFunction(()=>document.querySelector('.poster-actions button').textContent==='保存图片')
  assert.equal(await page.evaluate(()=>messages.length),1)
  await page.evaluate(()=>{window.denial='saveImageToPhotosAlbum:fail system permission denied'})
  await save.tap()
  await page.waitForFunction(()=>messages.at(-1).includes('手机系统'))
  await page.evaluate(()=>{window.denial='saveImageToPhotosAlbum:fail auth deny'})
  await save.tap()
  await page.waitForFunction(()=>document.querySelector('.poster-actions button').textContent.includes('开启相册权限'))
  assert.deepEqual(await page.evaluate(()=>[messages.length,saved.length]),[2,1])
  assert.deepEqual(errors,[])
})
