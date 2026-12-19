// 直接挂载岗位详情和实际按钮、图标、底栏。不请求远端数据，使用固定的线上任务样本。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../',import.meta.url))
const require = createRequire(import.meta.url)
const vue = createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const modules = {
  'job-test': `
    import {createApp,h} from 'vue'
    import '/styles/theme.scss'
    import Job from '/pages/jobs/detail.vue'
    import Button from '/components/k-button/k-button.vue'
    import Bottom from '/components/k-bottom/k-bottom.vue'
    import Chip from '/components/k-chip/k-chip.vue'
    import Icon from '/components/k-icon/k-icon.vue'
    import Urgency from '/components/k-job-urgency/k-job-urgency.vue'
    import routes from '/common/routes.js'
    window.routes=routes
    window.uni={}
    window.events=[]
    let app
    window.mount=job=>{
      app?.unmount()
      window.job=job
      app=createApp(Job)
      app.config.globalProperties.$userSurface='user-surface'
      app.component('k-feature-gate',{render(){return this.$slots.default()}})
      app.component('k-topbar',{props:['title'],render(){return h('header',this.title)}})
      for(const [name,component] of Object.entries({button:Button,bottom:Bottom,chip:Chip,icon:Icon,'job-urgency':Urgency}))app.component('k-'+name,component)
      app.mount('#root')
    }
  `,
  '@dcloudio/uni-app':'export const onShow=()=>{},onHide=()=>{},onShareAppMessage=()=>{},onShareTimeline=()=>{}',
  '@/common/api.js':`
    export const apiJobDetail=async()=>({data:window.job}),apiJobTrainingBanner=async()=>({}),
      apiToggleFavorite=async(id,favorite)=>({data:{favorite}}),apiFollowStore=async(id,following)=>({data:{following}})
  `,
  '@/common/screen.js':`
    import {ref,onMounted} from 'vue'
    export const useScreen=(n,opts)=>{onMounted(()=>opts.onLoad({jobId:window.job.jobId}));return ref(1)},
      go=url=>window.events.push(url),back=()=>{},toast=()=>{}
  `,
  '@/common/experience.js':'export const getSessionRevision=()=>1,ensureSession=async()=>{},experience={account:{id:1}}',
  '@/common/camp-history.js':'export const rememberDestination=()=>{}',
  '@/common/features.js':'export const privateChatEnabled=true',
  '@/common/public-share.js':'export const publicShare=()=>{},shareWithCover=()=>{},timelineShare=()=>{},showPublicShareMenu=()=>{}',
  '@/common/job-favorite-events.js':'export const onJobFavoriteChange=()=>()=>{},publishJobFavoriteChange=()=>{}',
  '@/common/share.js':'export const noteShareVisit=()=>{}',
  '@/common/request.js':'export const get=async()=>({})',
  '@/common/upload.js':'export const absUrl=url=>url',
  '@/common/ui.js':'export const modal=()=>{}',
  '@/common/user-icons/scope.js':'export const useUserIcons=()=>({value:true})'
}

const job = {
  jobId:8,status:'published',jobType:'online',title:'小红书图文分享',content:'小红书链接，浏览量截图',requirement:'粉丝100粉以上',
  compensationText:'¥10 / 合格条，每人最多 1 条；按实际验收合格条数结算',deliverDesc:'12月20日 18:00 前',
  headcount:50,remainingHeadcount:50,safeCert:'0',store:{storeId:5,storeName:'平潭海风小院',rating:4.7,city:'平潭'}
}

test('线上任务详情在手机宽度下展示商家原文、名额、交付和报名状态，导航和关注可用', async t=>{
  const {output}=await build({
    root,configFile:false,envFile:false,publicDir:false,logLevel:'error',
    css:{postcss:{plugins:[]},preprocessorOptions:{scss:{silenceDeprecations:['import','legacy-js-api']}}},
    plugins:[{
      name:'local-task',enforce:'pre',
      resolveId(id){
        if(Object.hasOwn(modules,id)) return '\0'+id
        if(id.startsWith('./components/')) return '\0offline'
        if(id.startsWith('@/')) return root+id.slice(2)
      },
      load(id){
        if(id==='\0offline') return 'export default {render:()=>null}'
        if(id.startsWith('\0')) return modules[id.slice(1)]
      },
      transform(code,id){
        if(!id.endsWith('.vue'))return
        return code.replace(/<(\/?)image\b/g,'<$1img').replace(/\/\* #if(?:n?def (?:H5|APP-PLUS)|ndef MP-WEIXIN) \*\/[\s\S]*?\/\* #endif \*\//g,'')
      }
    },vue({template:{transformAssetUrls:false,compilerOptions:{isCustomElement:tag=>['view','text','swiper','swiper-item'].includes(tag)}}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'job-test',output:{format:'iife'}}}
  })
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(2400)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>route.abort())
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><page id="root"></page>')
  await page.addStyleTag({content:'body{margin:0}page,view,swiper,swiper-item,img{display:block}button{border:none}header{font-size:18px;line-height:48px;font-weight:bold;text-align:center}'+output.find(o=>o.fileName.endsWith('.css')).source.replace(/(^|[,} ])image(?=[,{])/g,'$1img')})
  await page.addScriptTag({content:output.find(o=>o.type==='chunk').code})
  const mount=async sample=>{
    await page.evaluate(j=>{window.mount(j);window.scrollTo(0,0)},sample)
    assert.deepEqual(errors,[])
    await page.waitForSelector('.task-rate')
  }
  await mount(job)
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.task-term__value')).getPropertyValue('--k-ink').trim().toLowerCase()),'#3a322b')
  const text=selector=>page.locator(selector).textContent()
  assert.equal(await text('.task-rate__amount'),'¥10')
  assert.equal(await text('.task-rate__limit'),'每人最多 1 条')
  assert.equal(await text('.task-rate__note'),'按实际验收合格条数结算')
  assert.equal(await text('.task-term--deadline .task-term__value'),job.deliverDesc)
  assert.equal(await text('.store-card__name'),job.store.storeName)
  assert.equal(await text('.apply-button'),'报名申请')
  assert.equal(await page.locator('.sp-map,.pt-map,.team-button').count(),0)
  for(const [width,height] of [[320,568],[360,800],[430,900]]){
    await page.setViewportSize({width,height})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.ok(await page.evaluate(()=>document.querySelector('.task-term--deadline').getBoundingClientRect().bottom<document.querySelector('.apply-button').getBoundingClientRect().top))
    if(process.env.XC426_SHOTS) await page.screenshot({path:'../tmp/xc422/task-426-'+width+'.png'})
  }
  await page.click('.favorite')
  assert.equal(await text('.favorite'),'已收藏')
  await page.click('.store-card button')
  assert.equal(await text('.store-card button'),'已关注')
  await page.click('.store-card__main')
  await page.click('.guide-link')
  await page.click('.apply-button button')
  const {events,routes}=await page.evaluate(()=>({events,routes}))
  assert.deepEqual(events,[routes.myFollows+'?storeId=5',routes.notice+'?key=online-guide',routes.jobApply+'?jobId=8&title='+encodeURIComponent(job.title)])
  const pay='每篇 ¥29 至 ¥35，奖励按实际阅读量计算，详见任务说明。'
  await page.setViewportSize({width:320,height:568})
  await mount({...job,title:job.title.repeat(4),status:'paused',compensationText:pay,bonusDesc:'额外奖励',estHours:'1小时',
    content:'• 先阅读须知\n\n- '+('abc'.repeat(50)),requirement:'',store:{...job.store,storeName:job.store.storeName.repeat(4)}})
  assert.equal(await text('.task-rate__pay'),pay)
  assert.equal(await page.locator('.task-copy__line').count(),2)
  assert.match(await text('.task-terms'),/额外奖励/)
  assert.match(await text('.task-terms'),/1小时/)
  assert.equal(await page.isDisabled('.apply-button button'),true)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320)
  assert.deepEqual(errors,[])
})
