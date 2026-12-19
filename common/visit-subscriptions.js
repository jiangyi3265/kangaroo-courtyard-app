import { shallowRef } from 'vue'
import { apiSubscribeAccept, apiSubscribePrepare } from './api.js'
import { currentStaffStore, experience, getSessionRevision, staffGrantKey } from './experience.js'
import { createRefillPolicy, createVisitSubscriptions } from './subscription-core.js'
import { go } from './screen.js'

export const subscriptionState = shallowRef({ groups: [], remaining: 0 })
export const refillState = shallowRef({ enabled: true, remembered: {}, selected: [], paused: [] })
export const refill = createRefillPolicy({
  account: () => experience.account?.id,
  read: id => uni.getStorageSync('kangaroo:wx-refill:' + id),
  write: (id, value) => uni.setStorageSync('kangaroo:wx-refill:' + id, value),
  settings: () => new Promise(resolve => {
    // #ifdef MP-WEIXIN
    wx.getSetting({ withSubscriptions: true, success: res => resolve(res.subscriptionsSetting), fail: () => resolve(null) })
    // #endif
    // #ifndef MP-WEIXIN
    resolve(null)
    // #endif
  }),
  changed: state => { refillState.value = state }
})
const surface = () => experience.account?.id + ':' + (experience.mode === 'staff' ? currentStaffStore.value?.roleCode || 'staff' : 'user')
export const subscriptionScope = () => {
  if (!experience.account || experience.account.preview) return ''
  const grant = experience.mode === 'staff' && currentStaffStore.value
  return JSON.stringify([surface(), getSessionRevision(), grant ? staffGrantKey(grant) : null])
}

// 只保留当前登录会话最近打开的咨询。订阅页仍须向服务端核对会话归属。
let latestReply
export function noteReplyTarget(target) {
  latestReply = { scope: subscriptionScope(), target }
}
export function currentReplyTarget() {
  return latestReply?.scope === subscriptionScope() ? latestReply.target : ''
}

function forCurrentSurface(response) {
  const data = response.data || {}
  if (experience.mode === 'staff' || !Array.isArray(data.rows)) return data
  return { ...data, rows: data.rows.filter(row => !(row.bizKey?.startsWith('ops_') || row.bizKey === 'work_task')) }
}

export const visitSubscriptions = createVisitSubscriptions({
  scope: subscriptionScope, surface, refill,
  prepare: async () => forCurrentSurface(await apiSubscribePrepare()),
  accept: async body => forCurrentSurface(await apiSubscribeAccept(body)),
  request: options => {
    // #ifdef MP-WEIXIN
    uni.requestSubscribeMessage(options)
    // #endif
    // #ifndef MP-WEIXIN
    options.fail({ message: '请在微信小程序内订阅消息' })
    // #endif
  },
  readCursor(key) {
    try { return uni.getStorageSync('kangaroo:subscription-cursor:' + key) } catch { return '' }
  },
  writeCursor(key, id) {
    try { uni.setStorageSync('kangaroo:subscription-cursor:' + key, id) } catch { /* 当前批次仍已记录 */ }
  },
  changed: state => { subscriptionState.value = state }
})

export function askOnVisit() {
  // #ifdef MP-WEIXIN
  if (experience.account && refillState.value.selected.length) visitSubscriptions.ask()
  // #endif
}

export function goFromWorkbench(url) {
  askOnVisit()
  return go(url)
}
