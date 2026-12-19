// 挂载活动页和地图。微信定位、地图原生层及网络用替身，检查传给地图的坐标和实际点击。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import {chromium} from 'playwright'
const root=fileURLToPath(new URL('../',import.meta.url))
const require=createRequire(import.meta.url)
const vue=createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const modules={
  'activity-view': `
    import {createApp,h} from 'vue'
    import Page from '/pages/community/activity.vue'
    import '/styles/theme.scss'
    window.requests=[];window.positions=[];window.saved=[];window.lookups=[]
    window.uni={getStorageSync:()=>'',getLocation:o=>positions.push(o)}
    const app=createApp(Page)
    app.config.globalProperties.$userSurface='user-surface'
    app.component('k-topbar',{render(){return h('header',[this.$slots.left(),this.$slots.default()])}})
    app.component('TestMap',{props:['includePoints','latitude','longitude','markers','showLocation'],
      render(){window.frame={lat:this.latitude,lng:this.longitude,points:this.includePoints,markers:this.markers,near:this.showLocation};return h('div')}})
    for(const n of ['k-icon','k-tabbar','k-button'])app.component(n,{render:()=>null})
    app.mount('#app')
  `,
  '@dcloudio/uni-app':'export const onShow=f=>window.show=f,onHide=f=>window.hide=f,onUnload=f=>window.unload=f,onShareTimeline=()=>{},onShareAppMessage=()=>{}',
  '@/common/screen.js':"import {ref,onMounted} from 'vue';export const useScreen=(n,o)=>{onMounted(()=>o.onLoad({}));return ref(1)},go=()=>{},back=()=>{},toast=()=>{}",
  '@/common/city-picker.js':"export const selectCity=async()=>'青岛'",
  '@/common/experience.js':"export const experience={account:{id:3},cities:['平潭']},ensureSession=async()=>{}",
  '@/common/features.js':"import {ref} from 'vue'; export const communityEnabled=ref(true),groupChatEnabled=ref(false)",
  '@/common/community.js':'export const saveCommunityCity=c=>saved.push(c),gated=f=>f(),fail=e=>{throw e}',
  '@/common/request.js':"export const post=async(url,q)=>{requests.push({url,q});return {data:[]}}",
  '@/common/api.js':`
    export const apiLocateCity=(...args)=>new Promise(done=>lookups.push({args,done}))
    export const apiActivities=async({city})=>{
      const items=[{activityId:70,city:'大理市',phase:'open',title:'古城寻宝',meetLat:25.695469,meetLng:100.165504},
        {activityId:71,city:'大理',phase:'open',title:'北岸读书',meetLat:25.94,meetLng:100.12},
        {activityId:72,city:'大理白族自治州',phase:'open',title:'纸上故事'}]
      if(window.added)items.push({activityId:73,city:'大理',phase:'open',title:'刚发布的活动',meetLat:25.696,meetLng:100.17})
      return {data:{scope:'city',groups:city==='大理'?[{date:'周六',items}]:[],cityBounds:city==='大理'?[99.979,25.421,100.439,26.075]:undefined}}
    }
    export const apiActivity=()=>{},apiActivityFavorite=()=>{},apiActivitySubscribe=()=>{},apiActivityRecommend=()=>{},
      apiSignup=()=>{},apiActivitySignup=()=>{},apiSignupCancel=()=>{},apiSignupRemind=()=>{},apiMemberWallet=()=>{},apiChatOpen=()=>{},apiActivityCheckinPin=()=>{}
  `,
  '@/common/upload.js':'export const absUrl=x=>x',
  '@/common/config.js':"export const API_BASE=''",
  '@/common/camp-history.js':'export const rememberDestination=()=>{}',
  '@/common/public-share.js':'export const publicShare=()=>{},shareWithCover=()=>{},timelineShare=()=>{},showPublicShareMenu=()=>{}',
  '@/common/ui.js':'export const sheet=()=>{},prompt=()=>{},confirm=()=>{},alert=()=>{},copy=()=>{}',
  '@/common/pay-flow.js':'export const payFlow=()=>{}',
  '@/common/poster.js':'export const savePosterImage=()=>{}',
  '@/common/activity-share.js':'export const activitySharePayload=()=>{}',
  '@/common/activity-code.js':'export const activityLanding=()=>{},activityLoginQuery=()=>{},parseActivityScene=()=>{}',
  '@/common/activity-form.js':'export const feeNoteOf=()=>{}',
  '@/common/routes.js':'export default {}'
}
test('活动页首次定位、全市范围、拒绝或中途切城、发布后返回刷新',{timeout:20000},async t=>{
  const {output}=await build({root,configFile:false,publicDir:false,envFile:false,logLevel:'error',
    css:{postcss:{plugins:[]},preprocessorOptions:{scss:{silenceDeprecations:['import','legacy-js-api']}}},
    plugins:[{
      name:'local-activity-map',enforce:'pre',
      resolveId(id){if(Object.hasOwn(modules,id))return '\0'+id;if(id.startsWith('@/'))return root+id.slice(2)},
      load(id){if(id.startsWith('\0'))return modules[id.slice(1)]},
      transform(code,id){if(id.endsWith('.vue'))return code.replace(/<map\b/g,'<TestMap').replace(/<image\b/g,'<img')}
    },vue({template:{transformAssetUrls:false,compilerOptions:{isCustomElement:t=>['view','text'].includes(t)}}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'activity-view',output:{format:'iife'}}}
  })
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:800},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(3500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.abort())
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><page id="app"></page>')
  await page.addStyleTag({content:'body,button{margin:0}page,view,img{display:block}button{border:0}'+output.find(o=>o.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:output.find(o=>o.type==='chunk').code})
  assert.deepEqual(errors,[])
  const fix=()=>page.evaluate(()=>{positions.at(-1).success({latitude:25.695371,longitude:100.165299,accuracy:30})})
  const confirmCity=()=>page.evaluate(()=>lookups.at(-1).done({data:{source:'administrative_boundary',found:true,name:'大理'}}))
  const button=page.locator('.locate')
  await page.waitForFunction(()=>positions.length===1)
  assert.equal(await button.innerText(),'看我城市')
  await page.evaluate(()=>positions[0].fail({errMsg:'denied'}))
  assert.match(await page.locator('.note').innerText(),/未能定位/)
  assert.equal(await button.innerText(),'看我附近')
  await button.tap()
  await fix();await confirmCity()
  await page.waitForSelector('.activity-item')
  assert.equal(await page.locator('.city-select').innerText(),'大理')
  assert.equal(await page.locator('.activity-item').count(),3)
  assert.deepEqual(await page.evaluate(()=>saved),[])
  assert.deepEqual(await page.evaluate(()=>lookups[0].args),[25.7,100.17,830,'gcj02'])
  assert.deepEqual(await page.evaluate(()=>requests[0].q),{lat:25.7,lng:100.17,source:''})
  assert.deepEqual(await page.evaluate(()=>[frame.near,frame.markers.length]),[true,1])
  await page.evaluate(()=>{window.added=true;hide();show()})
  await page.waitForFunction(()=>requests.length===2&&frame.markers.length===2)
  assert.equal(await page.locator('.activity-item').count(),4)
  await button.tap()
  await page.waitForFunction(()=>!frame.near&&frame.markers.length===3)
  assert.deepEqual(await page.evaluate(()=>frame.points.slice(0,2)),[{longitude:99.979,latitude:25.421},{longitude:100.439,latitude:26.075}])
  assert.equal(await page.locator('.activity-item').count(),4)
  await button.tap();await fix()
  await page.locator('.city-select').tap()
  await confirmCity()
  assert.equal(await page.locator('.city-select').innerText(),'青岛')
  assert.equal(await button.innerText(),'看我附近')
  assert.deepEqual(await page.evaluate(()=>saved),['青岛'])
  assert.deepEqual(errors,[])
})
