// 换工主理人成长体系·第一批（12-04 主人）员工端接口。接口约定见 .dev/host-growth-20261204/方案.md。
// 只放在 staff 分包里用，别挪进 common/（主包只剩约 30KB）。
import { get, post } from '../../common/request.js'
import { pickVideo, uploadVideoParts, uploadThumb, extOf, VIDEO_EXTS } from './stay-video.js'

// request.js 返回整个 {code, msg, data}；这里的接口都只取 data
const data = (p) => p.then(r => (r ? r.data : null))

// ① 义工采访
export const apiInterviewStores = () => data(get('/app/staff/store-interviews'))
export const apiSubmitInterview = (body) => data(post('/app/staff/store-interviews', body))
export const apiWithdrawInterview = (subId) => data(post('/app/staff/store-interviews/' + subId + '/withdraw', {}))

// ② 店铺投诉（负责人处理）
export const apiStaffComplaints = (status) => data(get('/app/staff/complaints', { status }))
export const apiComplaintProgress = (id, body) => data(post('/app/staff/complaints/' + id + '/progress', body))

// ④ 活动场地
export const apiActivityVenues = () => data(get('/app/staff/activity-venues'))

/** 采访视频上限（服务端 kind=interview：5 分钟、300MB） */
export const INTERVIEW_MAX_SECONDS = 300
export const INTERVIEW_MAX_MB = 300

/** 选好的采访视频能不能传：能传返回 ''，不能传返回原因 */
export function interviewVideoProblem(v) {
  if (!v || !v.path) return '没有选到视频'
  if (!VIDEO_EXTS.includes(extOf(v.name || v.path))) return '只能上传 mp4 / mov 视频'
  if (!(Number(v.size) > 0)) return '视频是空的，请重新选择'
  if (Number(v.size) > INTERVIEW_MAX_MB * 1024 * 1024) return `视频不能超过 ${INTERVIEW_MAX_MB}MB，可以用手机压缩后再传`
  // 时长读不到（0、空）服务端登记会拒（要 0–300 秒）；先在这里说清楚
  const sec = Number(v.duration)
  if (!(Number.isFinite(sec) && sec > 0)) return '没读到视频时长，请换一个视频，或用手机相机重新录'
  if (sec > INTERVIEW_MAX_SECONDS) return '采访视频不能超过 5 分钟，请剪短后再传'
  return ''
}

/** 选 + 检查 + 分段上传采访视频：返回 {url, cover, seconds}；取消返回 null；不能传 / 传失败抛出带原因的 Error */
export async function chooseAndUploadInterview(onProgress, deps = {}) {
  const v = await (deps.pick || pickVideo)()
  if (!v) return null
  v.kind = 'interview'
  const why = interviewVideoProblem(v)
  if (why) throw new Error(why)
  const saved = await (deps.upload || uploadVideoParts)(v, onProgress)
  const cover = await (deps.thumb || uploadThumb)(v.thumb)
  // 秒数向上取整（和服务端一样）：0.4 秒不能变成 0 被拒
  return { url: saved && saved.url, cover, seconds: Math.ceil(Number(v.duration)) }
}

/** 采访状态 → 胶囊文字和颜色 */
export function interviewChip(store) {
  const s = store && store.latest && store.latest.status
  if (s === 'pending') return { text: '审核中', tone: 'pending' }
  if (s === 'rejected') return { text: '被驳回', tone: 'rejected' }
  if (store && store.hasInterview) return { text: '已展示', tone: 'approved' }
  return { text: '未上传', tone: 'none' }
}

/** 投诉状态 → 文字和颜色 */
export const COMPLAINT_STATUS = {
  new: { text: '待处理', tone: 'pending' },
  handling: { text: '处理中', tone: 'pending' },
  resolved: { text: '已解决', tone: 'approved' },
  closed: { text: '已关闭', tone: 'none' }
}

// ───── 第二批（12-05）：门店维护状态、新店入驻跟进。接口约定见 .dev/host-growth-20261204/方案-第二批.md ─────

// 门店维护：换工主理人看名下的店，城市负责人看全城（hostUserId 筛某个主理人，0 = 没设负责人）
export const apiStoreCare = (hostUserId) => data(get('/app/staff/store-care', hostUserId == null || hostUserId === '' ? {} : { hostUserId }))
export const apiCareFollow = (storeId, body) => data(post('/app/staff/store-care/' + storeId + '/follow', body))
// 新店入驻跟进
export const apiStoreOnboard = (status) => data(get('/app/staff/store-onboard', { status }))
export const apiOnboardClaim = (applyId, userId) => data(post('/app/staff/store-onboard/' + applyId + '/claim', userId ? { userId } : {}))
export const apiOnboardGroup = (applyId, joined) => data(post('/app/staff/store-onboard/' + applyId + '/group', { joined: !!joined }))
export const apiOnboardPrice = (applyId, localPrice) => data(post('/app/staff/store-onboard/' + applyId + '/price', { localPrice }))
export const apiOnboardReview = (applyId, decision, reason = '', edits) => data(post('/app/staff/store-onboard/' + applyId + '/review', { decision, reason, ...edits }))
// 第三四批（12-05）：工作台「我的成长」一行的数字；其余接口在 pages/host/api.js
export const apiHostSummary = () => data(get('/app/staff/host/summary'))
export const apiMouseScore = () => data(get('/app/staff/host/score'))

/** 维护状态 → 文字和颜色（顺序 = 顶上计数格的顺序；pending 待签、delisted 摘牌只有城市负责人看得到） */
export const CARE_STATES = [
  { key: 'pending', text: '待签', tone: 'none', cityOnly: true },
  { key: 'signed', text: '新签', tone: 'approved' },
  { key: 'active', text: '活跃', tone: 'approved' },
  { key: 'warning', text: '预警', tone: 'pending' },
  { key: 'lost', text: '失联', tone: 'alert' },
  { key: 'silent', text: '沉默', tone: 'alert' },
  { key: 'delisted', text: '摘牌', tone: 'none', cityOnly: true }
]
export function careChip(state, label) {
  const s = CARE_STATES.find(x => x.key === state)
  return s ? { text: s.text, tone: s.tone } : { text: label || '未计算', tone: 'none' }
}
/** 分润这批只显示（第四批才按这个发）：服务端给了 payoutLabel 就用，没给按状态推 */
const PAYOUT = { signed: '全发', active: '全发', warning: '发半', lost: '暂停', silent: '转走' }
export const payoutText = (row) => (row && (row.payoutLabel || PAYOUT[row.state])) || ''
/** 「多少天没招募」那一行 */
export function idleText(row) {
  if (!row || row.state === 'delisted') return '已摘牌'
  const n = Number(row.idleDays)
  const last = row.lastRecruitTime ? String(row.lastRecruitTime).slice(0, 10) : ''
  if (row.state === 'signed') return last ? `新签约，${last} 签约以来还没招募` : '新签约，还没招募'
  if (!Number.isFinite(n) || n <= 0) return '今天有招募'
  // 从没招过的店，起算日是签约或建店那天，不能叫「上次招募」
  return `${n} 天没招募` + (last ? ` · 从 ${last} 起算` : '')
}

/** 跟进进度沿用原有枚举，入驻申请的审核结果单独展示。 */
export const ONBOARD_STEPS = [
  { key: 'claim', text: '认领' },
  { key: 'group', text: '拉群' },
  { key: 'takeover', text: '客服接管' },
  { key: 'review', text: '入驻审核' },
  { key: 'done', text: '已入驻' }
]
/** 进度条走到第几格（0 起）；rejected 返回 -1 */
export function onboardStepIndex(row) {
  if (!row || row.step === 'rejected' || row.applyStatus === 'rejected') return -1
  const i = ONBOARD_STEPS.findIndex(s => s.key === row.step)
  if (i >= 0) return i
  // 服务端没给 step（不该发生）：按记录推
  if (row.applyStatus === 'settled' && row.storeId) return 4
  if (!row.claimUserId) return 0
  if (!row.groupTime) return 1
  if (!row.takeoverTime) return 2
  return 3
}
/** 当地低价最多 200 字（和服务端一样） */
export const LOCAL_PRICE_MAX = 200
