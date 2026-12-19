import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { buddyPublishQuery,teamShare } from '../pages/jobs/team-page.js'
import { buddyDraft,linkFromQuery,linkPayload } from '../pages/community/post-link.js'
import { BUDDY_CATS } from '../pages/community/community-feed.js'
const read = p => fs.readFileSync(new URL('../'+p,import.meta.url),'utf8')
const job={jobId:15,title:'前台接待',city:'青岛',jobType:'volunteer',storeName:'山海小院',province:'山东省'}
test('换工预填城市及分类，草稿、兼职全职不覆盖',()=>{
  const q=Object.fromEntries(new URLSearchParams(buddyPublishQuery(job)))
  const link=linkFromQuery(q)
  const draft=buddyDraft(q,link)
  assert.match(draft.title,/青岛做换工/)
  assert.match(draft.body,/山东省青岛/)
  assert.ok(BUDDY_CATS.includes(draft.category))
  assert.equal(linkPayload('buddy',link).linkId,15)
  assert.equal(buddyDraft({...q,draftId:'draft'},link),null)
  for(const type of ['parttime','fulltime']){
    const other=Object.fromEntries(new URLSearchParams(buddyPublishQuery({...job,jobType:type})))
    assert.equal(buddyDraft(other,linkFromQuery(other)),null)
  }
  assert.doesNotMatch(buddyDraft({...q,linkProvince:''},{...link,city:''}).body,/undefined|null/)
  assert.equal(linkFromQuery({...q,linkCity:encodeURIComponent('青岛')}).city,'青岛')
})
test('分享插画固定，岗位链接和门店名独立',()=>{
  const one=teamShare(job,'标题','cover')
  const two=teamShare({...job,jobId:16,storeName:'小溪客栈'},'标题','other')
  assert.match(one.title,/山海小院/)
  assert.match(two.title,/小溪客栈/)
  assert.equal(one.imageUrl,two.imageUrl)
  assert.equal(two.path,'/pages/jobs/detail?jobId=16')
  assert.ok(fs.existsSync(new URL('..'+one.imageUrl,import.meta.url)))
  assert.equal(teamShare({...job,jobType:'parttime'},'兼职','photo').imageUrl,'photo')
})
test('找搭子页保留真分享、手动复制入口和海报保存提示，人数不跳名单',()=>{
  const t=read('pages/jobs/team.vue')
  assert.match(t,/manualLink/)
  assert.match(t,/点右上角「···」转发给朋友/)
  assert.doesNotMatch(t,/shareTip|openCompanions/)
  assert.match(t,/uni.openSetting/)
  for(const p of ['progress','interview'])assert.match(read('pages/jobs/'+p+'.vue'),/<city-companions/)
  assert.doesNotMatch(read('pages/jobs/components/city-companions.vue'),/go\(|jobCompanions|members\[/)
})
function poster(env={}){
  const body=read('common/poster.js').replace(/\/\/ #ifdef H5[\s\S]*?\/\/ #endif/,'').replace('export async','async')
  const ctx={measureText:()=>({width:1}),fillText(){},fillRect(){},drawImage(){}}
  const canvas={getContext:()=>ctx,createImage:()=>({set src(url){env.failCover?this.onerror():this.onload()}})}
  const wx={createOffscreenCanvas:()=>canvas,canvasToTempFilePath:o=>env.failExport?o.fail():o.success({tempFilePath:'poster.png'})}
  const uni={saveImageToPhotosAlbum:o=>env.denied?o.fail({errMsg:'auth deny'}):o.success()}
  const box={setTimeout,clearTimeout,wx,uni}
  vm.createContext(box)
  vm.runInContext(body,box)
  return box.savePosterImage({title:'青岛',cover:'a.jpg'})
}
test('海报加载、导出、相册拒绝分别反馈，正常保存成功',async()=>{
  assert.equal(await poster(),true)
  await assert.rejects(poster({failCover:true}),/封面读取失败/)
  await assert.rejects(poster({failExport:true}),/海报导出失败/)
  await assert.rejects(poster({denied:true}),e=>e.code==='ALBUM_DENIED')
})
test('意见反馈支持免登录文字和附件，失败不清空内容，后台带鉴权查看',()=>{
  const page=read('pages/notice/feedback.vue')
  assert.match(page,/uni.chooseVideo/)
  assert.match(page,/uni.chooseImage/)
  assert.match(page,/uni.previewImage/)
  assert.match(page,/files.value.splice/)
  assert.match(page,/\/app\/care\/question\/media/)
  assert.ok(page.indexOf('sent.value=true')>page.indexOf('await post('))
  const admin=read('../RuoYi-Vue3/src/views/kangaroo/ext/ticket/MiniCare.vue')
  assert.match(admin,/\/kgusersvc\/feedback/)
  const gallery=read('../RuoYi-Vue3/src/views/kangaroo/ext/feedback/FeedbackGallery.vue')
  assert.match(gallery,/responseType:\s*'blob'/)
  assert.match(gallery,/URL.revokeObjectURL/)
  assert.match(admin,/agents\/alias/)
})
