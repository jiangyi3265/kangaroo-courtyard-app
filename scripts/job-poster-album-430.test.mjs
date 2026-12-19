import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {computed, ref, watch, nextTick} from 'vue'
import * as teamPage from '../pages/jobs/team-page.js'

// 执行真实的海报页脚本，替代微信设置页、画布保存和网络。
const page = readFileSync(new URL('../pages/jobs/team.vue',import.meta.url),'utf8')
const script = page.split('<script setup>')[1].split('</script>')[0].replace(/^import .+$/gm,'')
const auth = value => ({authSetting:{'scope.writePhotosAlbum':value}})
async function fixture() {
  const job = {jobId:7, title:'测试小院', city:'长沙', jobType:'volunteer'}
  const calls = {reads:[], settings:[], saves:[], messages:[], modals:[], retries:[], errors:[]}
  const ctx = {
    ...teamPage, ref, computed, watch, useScreen:()=>ref(1), onShow:f=>{calls.show=f},
    apiJobTeam:async()=>({data:{job}}), onShareAppMessage(){}, onReachBottom(){},
    displayWording:v=>v, absUrl:v=>v, drawBuddyPoster(){}, toast:v=>calls.messages.push(v),
    modal:async(...args)=>{calls.modals.push(args);return {confirm:true}},
    setTimeout:fn=>calls.retries.push(fn),
    savePosterImage:async options=>{
      calls.saves.push(options)
      if (calls.errors.length) throw calls.errors.shift()
    },
    uni:{
      getSetting:o=>calls.reads.push(o),
      openSetting:o=>calls.settings.push(o)
    }
  }
  const view = vm.runInNewContext(script+'\n;jobId.value=7;({loadTeam,tapWay,s,savePoster,saveLabel,savingPoster})',ctx)
  await view.loadTeam()
  assert.equal(calls.reads.length,0)
  view.tapWay('moments')
  await nextTick()
  assert.equal(calls.reads.length,1)
  assert.equal(calls.saves.length+calls.settings.length,0)
  return {...view,...calls}
}

test('首次及已允许都直接保存一次，退出重进按最新选择显示',async()=>{
  for(const scope of [undefined,true]){
    const h=await fixture()
    h.reads[0].success(auth(scope))
    assert.equal(h.saveLabel.value,'保存图片')
    await Promise.all([h.savePoster(),h.savePoster()])
    assert.equal(h.saves.length,1)
    assert.equal(h.settings.length+h.modals.length,0)
    assert.match(h.messages[0],/已保存/)
    h.show()
    h.reads[1].success(auth(false))
    assert.match(h.saveLabel.value,/开启相册权限/)
  }
})

test('拒绝不弹第二个框，迟到的旧查询不覆盖，按钮直接打开设置，通过后只续存一次',async()=>{
  const h=await fixture()
  h.errors.push({code:'ALBUM_DENIED'})
  await h.savePoster()
  h.reads[0].success(auth(true))
  assert.equal(h.settings.length+h.modals.length+h.messages.length,0)
  assert.match(h.saveLabel.value,/开启相册权限/)
  const pending=h.savePoster()
  await h.savePoster()
  h.show()
  assert.equal(h.settings.length,1)
  assert.equal(h.reads.length,1)
  h.settings[0].success(auth(true))
  await pending
  assert.equal(h.saves.length,2)
  assert.equal(h.messages.length,1)
  assert.equal(h.saveLabel.value,'保存图片')
})

test('已拒绝时不先生成图片，未开权限、设置失败、离开海报页都不自动保存或循环弹窗',async()=>{
  for(const status of ['refused','failed','back']){
    const h=await fixture()
    h.reads[0].success(auth(false))
    const pending=h.savePoster()
    if (status==='back') h.s.value=1
    if (status==='failed') h.settings[0].fail()
    else h.settings[0].success(auth(status==='back'))
    await pending
    assert.equal(h.savingPoster.value,false)
    assert.equal(h.settings.length,1)
    assert.equal(h.saves.length+h.modals.length+h.retries.length,0)
  }
})

test('查询失败仍可保存，主动取消静默结束，真正的导出错误可以重试',async()=>{
  const h=await fixture()
  h.reads[0].fail()
  h.errors.push({code:'ALBUM_CANCELLED'},new Error('海报导出失败'))
  await h.savePoster()
  assert.equal(h.modals.length+h.retries.length+h.messages.length,0)
  await h.savePoster()
  assert.equal(h.modals[0][1],'海报导出失败')
  assert.equal(h.settings.length,0)
  await h.retries[0]()
  assert.equal(h.saves.length,3)
  assert.match(h.messages[0],/已保存/)
})
