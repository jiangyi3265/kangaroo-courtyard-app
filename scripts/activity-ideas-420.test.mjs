// #420 挂载实际发布页、灵感和图标。路由与请求由测试提供，不读取现场数据或提交活动。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {mkdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {build} from 'vite'
import {chromium} from 'playwright'
import {ideaGroups,recommendedRows} from '../pages/community/activity-ideas.js'
import {activitySchedule,checkActivitySchedule} from '../pages/community/activity-schedule.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const require=createRequire(import.meta.url)
const vue=createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')

test('每月、跨年、沿海和内陆都能翻完十组三十种玩法，没有重复标题和简介',()=>{
  for(const city of ['成都','青岛市','','平潭']){
    for(let month=0;month<12;month++){
      const now=Date.UTC(2026,month+1,0,15,59)
      const groups=ideaGroups(now,['手作课程','小型聚会'],city)
      assert.equal(groups.length,10)
      const rows=groups.flat()
      assert.equal(new Set(rows.map(x=>x.title)).size,30)
      assert.equal(new Set(rows.map(x=>x.intro)).size,30)
      for(const group of groups){
        assert.equal(group.length,3)
        for(const row of group){
          assert.ok(row.title.length<=30&&row.intro.length>18)
          assert.equal(checkActivitySchedule(activitySchedule(row),{},now).error,undefined)
        }
      }
    }
  }
})

test('同组或跨组重名、重复介绍、不完整及高风险推荐均不覆盖原定玩法',()=>{
  const groups=ideaGroups()
  const sample=groups[0]
  for(const candidate of [null,[],[null,null,null],groups[9],sample.map(x=>({...x,intro:sample[1].intro})),
    sample.map(x=>({...x,title:groups[3][1].title+'！'})),sample.map(x=>({...x,title:'夜爬探险小队'}))]){
    assert.equal(recommendedRows(groups,0,candidate),null)
  }
  const valid=recommendedRows(groups,0,sample.map(x=>({...x,startTime:'2000-01-01 12:00'})))
  assert.equal(valid[0].startTime,sample[0].startTime)
})

const modules={
  'idea-test':`
    import {createApp,h} from 'vue'
    import '/styles/theme.scss'
    import Mine from '/pages/community/activity-mine.vue'
    import Icon from '/components/k-icon/k-icon.vue'
    import Button from '/components/k-button/k-button.vue'
    window.uni={}
    window.calls=[]
    window.pending=[]
    const app=createApp(Mine)
    app.config.globalProperties.$userSurface='user-surface'
    app.component('k-community-gate',{render(){return this.$slots.default()}})
    app.component('k-topbar',{props:['title'],render(){return h('header',this.title)}})
    app.component('k-icon',Icon)
    app.component('k-button',Button)
    for(const name of ['k-tabbar','k-date-picker'])app.component(name,{render:()=>null})
    app.mount('#root')
  `,
  './components/pet-cheer-card.vue':'export default {render:()=>null}',
  '@dcloudio/uni-app':'export const onShareAppMessage=()=>{},onShow=()=>{},onHide=()=>{},onUnload=()=>{}',
  '@/common/screen.js':`
    import {onMounted,ref} from 'vue'
    export const useScreen=(n,o)=>{onMounted(()=>o.onLoad({view:'create',ideas:'1'}));return ref(1)},
      back=()=>{},go=()=>{},toast=()=>{}
  `,
  '@/common/features.js':"import {ref} from 'vue';export const groupChatEnabled=false,privateChatEnabled=false,communityEnabled=ref(true)",
  '@/common/experience.js':'export const ensureSession=async()=>{},experience={account:{id:5}}',
  '@/common/community.js':"export const readCommunityConsent=()=>{},gated=()=>{},fail=()=>{},currentCity=()=>'',communityCity=()=>'成都',shareTip=()=>{}",
  '@/common/api.js':`
    const unexpected=()=>{throw Error('意外调用')}
    export const apiMyActivities=unexpected,apiCreateActivity=unexpected,apiActivitySyncCommunity=unexpected,apiEditActivity=unexpected,
      apiManageActivity=unexpected,apiManageAction=unexpected,apiManagePhone=unexpected,apiChatOpen=unexpected,
      apiCommunityConsent=unexpected,apiCommunityStatus=unexpected,apiActivityFavorite=unexpected,apiSignupHide=unexpected,apiLocateCity=unexpected
  `,
  '@/common/request.js':`
    export const get=()=>{},post=(url,body)=>{
      window.calls.push({url,body})
      const rows=['章鱼打工日记','蚂蚁超市开张','云朵招聘大会'].map((title,i)=>({title,intro:'在公共活动室抽取角色图卡，分别表演第'+(i+1)+'幕，再由大家一起给角色取名字。'}))
      if(window.mode==='model')return Promise.resolve({data:{source:'model',rows}})
      if(window.mode==='delay')return new Promise(resolve=>window.pending.push(()=>resolve({data:{source:'model',rows}})))
      return Promise.reject(Error('模拟断网'))
    }
  `,
  '@/common/city-directory.js':'export const confirmedLocation=()=>{}',
  '@/common/city-picker.js':'export const selectCity=()=>{}',
  '@/common/upload.js':'export const uploadTo=()=>{},chooseImage=()=>{},absUrl=s=>s',
  '@/common/ui.js':`
    import {cnMinute} from '/pages/community/buddy-schedule.js'
    export const sheet=()=>{},prompt=()=>{},confirm=()=>{},alert=()=>{},todayCn=()=>cnMinute(Date.now()).slice(0,10),
      shiftDate=(d,n)=>cnMinute(Date.parse(d)+86400000*n).slice(0,10)
  `,
  '@/common/user-icons/scope.js':'export const useUserIcons=()=>({value:true})'
}

async function fixture(t){
  const {output}=await build({
    root,configFile:false,publicDir:false,envFile:false,logLevel:'error',
    css:{postcss:{plugins:[]},preprocessorOptions:{scss:{silenceDeprecations:['import','legacy-js-api']}}},
    plugins:[{
      name:'local-ideas',enforce:'pre',
      resolveId(id){
        if(Object.hasOwn(modules,id))return '\0'+id
        if(id.startsWith('@/'))return root+id.slice(2)
      },
      load(id){if(id.startsWith('\0'))return modules[id.slice(1)]},
      transform(code,id){if(id.endsWith('.vue'))return code.replace(/<(\/?)image\b/g,'<$1img')}
    },vue({template:{transformAssetUrls:false,compilerOptions:{isCustomElement:tag=>['view','text','scroll-view'].includes(tag)}}})],
    build:{write:false,cssCodeSplit:false,rollupOptions:{input:'idea-test',output:{format:'iife'}}}
  })
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  return async (mode,width=360)=>{
    const page=await browser.newPage({viewport:{width,height:800},hasTouch:true,isMobile:true})
    const errors=[]
    page.setDefaultTimeout(2100)
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>route.abort())
    await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><page id="root"></page>')
    await page.addStyleTag({content:'body{margin:0}page,view,img{display:block}input,textarea,button{border:0;background:transparent;resize:none}header{font-size:18px;line-height:48px;text-align:center}'+output.find(o=>o.fileName.endsWith('.css')).source})
    await page.evaluate(m=>{window.mode=m},mode)
    await page.addScriptTag({content:output.find(o=>o.type==='chunk').code})
    await page.waitForTimeout(30)
    assert.deepEqual(errors,[])
    await page.waitForSelector('.preview')
    t.after(()=>assert.deepEqual(errors,[]))
    return page
  }
}
const titles=page=>page.locator('.topic').allTextContents()
const fields=page=>page.locator('.headline-input textarea,.activity-copy,.clock-input').evaluateAll(nodes=>nodes.map(n=>n.value))
async function shot(page,label){
  if(!process.env.XC420_SHOTS)return
  const dir=fileURLToPath(new URL('../../tmp/xc427/',import.meta.url))
  mkdirSync(dir,{recursive:true})
  await page.screenshot({path:dir+'420-'+label+'.png'})
}
test('真实创办活动页，点时间、标题和正文只展开，填入和撤销还原表单，翻页不受断网或迟到的回答影响',async t=>{
  const open=await fixture(t)
  for(const mode of ['offline','model','delay']){
    const page=await open(mode,mode==='delay'?320:360)
    await page.fill('.headline-input textarea','我的原始标题')
    await page.fill('.activity-copy','我的原始活动内容')
    const initial=await fields(page)
    const first=await titles(page)
    if(mode==='model')assert.equal(first[0],'章鱼打工日记')
    assert.match(await page.textContent('.ideas .title'),/30/)
    if(mode==='offline')await shot(page,'list')
    const item=page.locator('.item').first()
    const body=await item.locator('.intro').textContent()
    await item.locator('.when').tap()
    if(mode==='delay')await page.evaluate(()=>window.pending[0]())
    assert.deepEqual(await titles(page),first)
    assert.ok((await item.locator('.body').textContent()).includes(body))
    const dates=await item.locator('.date').allTextContents()
    assert.match(dates[0],/活动时间\d{4}-\d{2}-\d{2} 19:00 – 20:30/)
    assert.match(dates[1],/报名截止\d{4}-\d{2}-\d{2} 18:00/)
    assert.deepEqual(await fields(page),initial)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true)
    if(mode!=='model')await shot(page,mode==='delay'?'small':'preview')
    await item.locator('.topic').tap()
    assert.equal(await page.locator('.details').count(),0)
    await item.locator('.intro').tap()
    await page.locator('.topic').nth(2).tap()
    assert.equal(await page.locator('.details').count(),1)
    assert.deepEqual(await fields(page),initial)
    const all=[]
    for(let i=0;i<10;i++){
      assert.equal(await page.textContent('.ideas .count'),(i+1)+'/10 组')
      all.push(...await titles(page))
      await page.click('.again')
      assert.equal(await page.locator('.details').count(),0)
    }
    if(mode==='delay')await page.evaluate(()=>window.pending.forEach(done=>done()))
    assert.deepEqual(await titles(page),first)
    assert.equal(new Set(all).size,30)
    await page.click('.prev')
    assert.deepEqual(await titles(page),all.slice(-3))
    assert.deepEqual(await fields(page),initial)
    assert.deepEqual(await page.evaluate(()=>window.calls.map(x=>x.body.batch)),[0,1,2])
    if(mode==='offline')await shot(page,'last')
    await page.click('.again')
    await item.locator('.topic').tap()
    await item.locator('.use').tap()
    assert.equal(await page.locator('.details').count(),0)
    assert.deepEqual(await fields(page),[first[0],body,'19:00','20:30','18:00'])
    if(mode==='offline')await shot(page,'filled')
    await page.click('.draft-status [role="button"]')
    assert.deepEqual(await fields(page),initial)
    await page.close()
  }
})
