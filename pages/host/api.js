// 换工主理人成长体系·第三、四批（12-05 主人）：服务分、内容链接、本周战报、申领周边城市、收益与工资单、活动落地。
// 接口约定见 .dev/host-growth-20261204/方案-第三四批.md。只给 pages/host 分包用，别挪进 common/（主包、员工分包都快满了）。
import { get, post } from '../../common/request.js'
import { yuan } from '../../common/ui.js'

// request.js 返回整个 {code, msg, data}；这里只取 data
const data = (p) => p.then(r => (r ? r.data : null))
// 空值不带上（userId 不传 = 看自己）
const q = (o) => {
  const out = {}
  Object.keys(o || {}).forEach(k => { if (o[k] !== undefined && o[k] !== null && o[k] !== '') out[k] = o[k] })
  return out
}
const P = '/app/staff/host/'

export const apiSummary = () => data(get(P + 'summary'))
export const apiScore = (userId, date) => data(get(P + 'score', q({ userId, date })))
export const apiContent = (week) => data(get(P + 'content', q({ week })))
export const apiAddContent = (body) => data(post(P + 'content', body))
export const apiContentPlays = (id, plays) => data(post(P + 'content/' + id + '/plays', { plays }))
export const apiDeleteContent = (id) => data(post(P + 'content/' + id + '/delete', {}))
export const apiWeekly = (week, userId) => data(get(P + 'weekly', q({ week, userId })))
export const apiGrowth = (userId) => data(get(P + 'growth', q({ userId })))
export const apiApplyPromotion = (body) => data(post(P + 'growth/apply', body))
export const apiWithdrawPromotion = (id) => data(post(P + 'growth/apply/' + id + '/withdraw', {}))
export const apiIncomeAppeal = body => data(post(P + 'income/appeal',body))
export const apiIncome = (month, userId) => data(get(P + 'income', q({ month, userId })))
export const apiLanding = (status) => data(get(P + 'landing', q({ status })))
export const apiAcceptLanding = (id) => data(post(P + 'landing/' + id + '/accept', {}))
export const apiDeclineLanding = (id, reason) => data(post(P + 'landing/' + id + '/decline', { reason }))
export const apiLinkLanding = (id, activityId) => data(post(P + 'landing/' + id + '/link', { activityId }))

/** 钱：分 → 「¥98.5」这种（负数是「-¥98.5」） */
export function money(fen) {
  const n = Math.round(Number(fen) || 0)
  const s = yuan(n)
  return s.charAt(0) === '-' ? '-¥' + s.slice(1) : '¥' + s
}

/** 分数显示：整数不带小数，其余留 1 位 */
export function scoreText(v) {
  const n = Number(v)
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return '—'
  return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1)
}

/** 服务分档 → 颜色（A 绿、B 黄、C/D 红） */
export function tierTone(code) {
  if (code === 'A') return 'good'
  if (code === 'B') return 'warn'
  if (code === 'C' || code === 'D') return 'bad'
  return 'none'
}

/** 等级名（服务端没给 levelName 时兜底） */
export const LEVEL_NAMES = { 1: '城市鼠', 2: '金牌城市鼠', 3: '双城城市鼠', 4: '大区经理' }
export const levelName = (level, name) => name || LEVEL_NAMES[Number(level)] || '城市鼠'

/** 平台（服务端没给 platformLabel 时兜底） */
const PLATFORMS = { douyin: '抖音', xiaohongshu: '小红书', weixin: '视频号', channels: '视频号', other: '其他' }
// 活动状态（后端给英文代号）；认不出的不显示，免得露出英文
const ACTIVITY_STATES = { draft: '草稿', pending: '待审核', open: '报名中', paused: '已暂停', closed: '报名截止', ongoing: '进行中', ended: '已结束', cancelled: '已取消', rejected: '未通过' }
export const activityStateText = (s) => ACTIVITY_STATES[s] || ''
export const platformText = (row) => (row && (row.platformLabel || PLATFORMS[row.platform])) || '其他'

/** 内容一条的状态 → 文字和颜色 */
export function contentChip(row) {
  if (!row) return { text: '', tone: 'none' }
  if (row.status === 'invalid') return { text: '无效', tone: 'bad' }
  if (row.complete) return { text: '已完成', tone: 'good' }
  return { text: '未完成', tone: 'warn' }
}
/** 未完成缺什么（服务端的 missingText 是「话题、@官方」，前面补「缺」） */
export function missingText(row) {
  if (!row) return ''
  if (row.missingText) return /^缺/.test(row.missingText) ? row.missingText : '缺' + row.missingText
  const m = []
  if (!row.hasTopic) m.push('话题')
  if (!row.hasMention) m.push('@官方')
  return m.length ? '缺' + m.join('、') : ''
}

/** 分享文字里有没有链接（提交前先在手机上查一下，省一次来回） */
export const hasLink = (text) => /https?:\/\/\S+/i.test(String(text || ''))
/** 分享文字最多 1000 字（和服务端一样） */
export const CONTENT_TEXT_MAX = 1000
/** 周边城市申领说明最多 500 字 */
export const PLAN_MAX = 500

/** 播放量输入 → 非负整数；空串表示不填（null）；不合法返回 NaN */
export function parsePlays(v) {
  const s = String(v == null ? '' : v).trim().replace(/[,，\s]/g, '')
  if (!s) return null
  if (!/^\d{1,10}$/.test(s)) return NaN
  return Number(s)
}

/** 'yyyy-MM-dd' → 'M月d日'（周、日期标题用） */
export function md(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''))
  return m ? Number(m[2]) + '月' + Number(m[3]) + '日' : ''
}
/** 'yyyy-MM' → 'yyyy 年 M 月' */
export function monthText(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym || ''))
  return m ? m[1] + ' 年 ' + Number(m[2]) + ' 月' : ''
}

/** 落地申请状态 → 颜色 */
export function landingTone(row) {
  if (!row) return 'none'
  if (row.status === 'open') return 'warn'
  if (row.status === 'accepted') return 'good'
  return 'none'
}

/** 工资单状态 → 颜色 */
export function slipTone(status) {
  if (status === 'confirmed') return 'good'
  if (status === 'draft' || status === 'estimate') return 'warn'
  return 'none'
}

/** 403（不是换工主理人）给一句好懂的话 */
export function denyText(e, dft) {
  if (e && e.code === 403) return '这里是城市鼠的成长中心，你当前的身份看不到'
  return (e && e.message) || dft
}

// ── 第五批（12-06 主人）：新兵向导 / 回炉培训、48 小时申诉、三级处罚。接口约定见 .dev/host-growth-20261204/方案-第五批.md
export const apiTrain = (course) => data(get(P + 'train', q({ course })))
export const apiTrainProgress = (videoId, body) => data(post(P + 'train/video/' + videoId + '/progress', body))
export const apiQuizStart = (course) => data(post(P + 'train/quiz/start', { course }))
export const apiQuizSubmit = (attemptId, answers) => data(post(P + 'train/quiz/' + attemptId + '/submit', { answers }))
export const apiAppeal = (scope) => data(get(P + 'appeal', q({ scope })))
export const apiAddAppeal = (body) => data(post(P + 'appeal', body))
export const apiWithdrawAppeal = (id) => data(post(P + 'appeal/' + id + '/withdraw', {}))

export const COURSE_NAMES = { recruit: '通关秘籍（规则与话术）', retrain: '回炉培训' }
export const courseKey = (c) => (c === 'retrain' ? 'retrain' : 'recruit')
/** 申诉理由最多 500 字、图最多 3 张（和服务端一样） */
export const APPEAL_MAX = 500
export const APPEAL_IMAGES = 3

/** 接单被拦时服务端 409 的 data 里带 needTrain（'recruit' / 'retrain'） */
export const needTrainOf = (e) => {
  const v = e && e.data && e.data.data && e.data.data.needTrain
  return v === 'recruit' || v === 'retrain' ? v : ''
}
/** 接单被新兵向导 / 回炉拦下（409 + needTrain）：说一句为什么，点「去完成」进向导。拦下了返回 true */
export function askTrain(e) {
  const course = needTrainOf(e)
  if (!course) return false
  uni.showModal({
    title: COURSE_NAMES[course],
    content: (e && e.message) || '看完视频、测验及格才能接单',
    confirmText: '去完成',
    success: (m) => { if (m && m.confirm) uni.navigateTo({ url: '/pages/host/guide?course=' + course }) }
  })
  return true
}

/** 剩余秒数 → 「还剩 1 天 3 小时」「还剩 25 分钟」 */
export function leftText(sec) {
  const s = Math.floor(Number(sec))
  if (!Number.isFinite(s)) return ''
  if (s <= 0) return '已到期'
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.max(1, Math.floor((s % 3600) / 60))
  if (d) return '还剩 ' + d + ' 天' + (h ? ' ' + h + ' 小时' : '')
  if (h) return '还剩 ' + h + ' 小时' + (s % 3600 >= 60 ? ' ' + Math.floor((s % 3600) / 60) + ' 分钟' : '')
  return '还剩 ' + m + ' 分钟'
}

/** 申诉状态 → 颜色 */
export function appealTone(status) {
  if (status === 'accepted' || status === 'auto') return 'good'
  if (status === 'pending') return 'warn'
  if (status === 'rejected') return 'bad'
  return 'none'
}
const APPEAL_STATES = { pending: '处理中', accepted: '申诉成功', auto: '超时，按申诉成功', rejected: '申诉未通过', withdrawn: '已撤回' }
export const appealStateText = (r) => (r && (r.statusLabel || APPEAL_STATES[r.status])) || ''
const APPEAL_TYPES = { violation: '扣分', relation: '店家关系分', activity: '活动被驳回', venue: '特殊场地被驳回' }
export const appealTypeText = (r) => (r && (r.typeLabel || APPEAL_TYPES[r.type])) || '申诉'

/** 处罚级别 → 名字和颜色（服务端没给 levelName 时兜底） */
const PENALTY_NAMES = { 1: '一级警告 · 回炉重造', 2: '二级警戒 · 冻结提现', 3: '三级清除' }
export const penaltyName = (p) => (p && (p.levelName || PENALTY_NAMES[Number(p.level)])) || '处罚'

// ── 第六批（12-06 主人）：大区经理四项权限——总部随机抽查、终裁客诉、提开城方案、排区域活动。接口约定见 .dev/host-growth-20261204/方案-第六批.md
export const apiRegion = () => data(get(P + 'region'))
export const apiRegionStores = (o) => data(get(P + 'region/stores', q(o)))
export const apiInspect = (scope, status) => data(get(P + 'inspect', q({ scope, status })))
export const apiAddInspect = (body) => data(post(P + 'inspect', body))
export const apiInspectFix = (id, body) => data(post(P + 'inspect/' + id + '/fix', body))
export const apiInspectRecheck = (id, body) => data(post(P + 'inspect/' + id + '/recheck', body))
export const apiRegionComplaints = (status, city) => data(get(P + 'region/complaints', q({ status, city })))
export const apiRule = (id, body) => data(post(P + 'region/complaints/' + id + '/rule', body))
export const apiRegionActivities = (o) => data(get(P + 'region/activities', q(o)))
export const apiAuditActivity = (id, pass, reason) => data(post(P + 'region/activities/' + id + '/audit', { pass, reason }))
export const apiRplan = (scope) => data(get(P + 'rplan', q({ scope })))
export const apiAddRplan = (body) => data(post(P + 'rplan', body))
export const apiRplanAct = (id, action, body) => data(post(P + 'rplan/' + id + '/' + action, body || {}))
export const apiCityPlan = () => data(get(P + 'cityplan'))
export const apiSaveCityPlan = (body) => data(post(P + 'cityplan', body))
export const apiWithdrawCityPlan = (id) => data(post(P + 'cityplan/' + id + '/withdraw', {}))

/** 总部随机抽查检查项（服务端没给 items 时兜底，key 和服务端一样） */
export const INSPECT_ITEMS = [
  { key: 'open', label: '门店正常营业，和小程序资料一致' },
  { key: 'room', label: '换工住宿和描述一致（干净、安全）' },
  { key: 'work', label: '换工工作内容、时长和岗位说明一致' },
  { key: 'treat', label: '吃住等待遇按约定兑现' },
  { key: 'safety', label: '消防和人身安全（灭火器、逃生通道、用电）' },
  { key: 'hygiene', label: '卫生' },
  { key: 'host', label: '城市鼠有到店维护（问店家）' }
]
/** 大区能登记的扣分（不含红线；服务端没给 kinds 时兜底） */
export const RM_KINDS = [
  { kind: 'proxy_sign', label: '代签', points: 3 },
  { kind: 'blocked', label: '被店家拉黑', points: 2 },
  { kind: 'late_report', label: '超时未报问题', points: 1 }
]
export const INSPECT_PHOTOS = 9
export const FINDING_MAX = 500
const INSPECT_RESULTS = { pass: '合格', fix: '需整改', serious: '严重问题' }
export const inspectResultText = (r) => (r && (r.resultLabel || INSPECT_RESULTS[r.result])) || ''
export const inspectResultTone = (result) => (result === 'pass' ? 'good' : result === 'fix' ? 'warn' : result === 'serious' ? 'bad' : 'none')
const INSPECT_STATES = { closed: '已结束', fixing: '待整改', submitted: '已交整改，待复查', fixed: '整改通过', failed: '整改不合格' }
export const inspectStateText = (r) => (r && (r.statusLabel || INSPECT_STATES[r.status])) || ''
export const inspectStateTone = (s) => (s === 'fixed' || s === 'closed' ? 'good' : s === 'fixing' || s === 'submitted' ? 'warn' : s === 'failed' ? 'bad' : 'none')

const RULINGS = { upheld: '投诉成立', partial: '部分成立', rejected: '投诉不成立' }
export const RULING_OPTIONS = [{ v: 'upheld', t: '投诉成立' }, { v: 'partial', t: '部分成立' }, { v: 'rejected', t: '投诉不成立' }]
export const DUTY_OPTIONS = [{ v: 'store', t: '店家的责任' }, { v: 'host', t: '城市鼠的责任' }, { v: 'none', t: '没有人有责任' }]
export const MEASURE_OPTIONS = [{ v: '', t: '不另外处理' }, { v: 'warn', t: '给店家发警告' }, { v: 'delist', t: '建议总部摘牌' }]
export const rulingText = (r) => (r && (RULINGS[r.ruling] || r.rulingLabel)) || ''
export const rulingTone = (v) => (v === 'rejected' ? 'none' : v ? 'bad' : 'none')
const COMPLAINT_STATES = { new: '待处理', handling: '处理中', resolved: '已解决', closed: '已关闭' }
export const complaintStateText = (r) => (r && (r.ruling ? '已终裁' : (r.statusLabel || COMPLAINT_STATES[r.status]))) || ''
export const complaintStateTone = (r) => (!r ? 'none' : r.ruling ? 'good' : r.status === 'new' || r.overdue ? 'bad' : r.status === 'handling' ? 'warn' : 'none')

const RPLAN_STATES = { open: '待接', accepted: '已接，还没发活动', linked: '已发布活动', declined: '被婉拒', cancelled: '已取消' }
export const rplanStateText = (r) => (r && (r.statusLabel || RPLAN_STATES[r.status])) || ''
export const rplanTone = (r) => (!r ? 'none' : r.status === 'linked' ? 'good' : r.expired && (r.status === 'open' || r.status === 'accepted') ? 'bad' : r.status === 'open' || r.status === 'accepted' ? 'warn' : 'none')
export const RPLAN_TITLE_MAX = 40

const CITYPLAN_STATES = { pending: '待总部审批', revise: '总部退回修改', approved: '已通过', rejected: '已驳回', withdrawn: '已撤回' }
export const cityPlanStateText = (r) => (r && (r.statusLabel || CITYPLAN_STATES[r.status])) || ''
export const cityPlanTone = (s) => (s === 'approved' ? 'good' : s === 'pending' ? 'warn' : s === 'revise' || s === 'rejected' ? 'bad' : 'none')
export const CITYPLAN_IMAGES = 6

/** 非大区经理进了大区的页：给一句好懂的话 */
export function rmDenyText(e, dft) {
  if (e && e.code === 403) return (e.message && e.message !== 'Forbidden') ? e.message : '这里是大区经理的工作台，你当前的身份看不到'
  return (e && e.message) || dft
}
/** 今天（上海时间）'yyyy-MM-dd' */
export function todayYmd() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}
/** 'yyyy-MM-dd' 加减天数 */
export function addDays(ymd, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''))
  if (!m) return ''
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n))
  return d.toISOString().slice(0, 10)
}
/** 'yyyy-MM-dd HH:mm:ss' / ISO → 'M月d日 HH:mm' */
export function mdTime(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(v || ''))
  return m ? Number(m[2]) + '月' + Number(m[3]) + '日 ' + m[4] + ':' + m[5] : md(v)
}
/** 从消息点进来：滚到那一条（卡片上要有 id="hf-<编号>"；顶栏是自定义的，留出它的高度） */
export function scrollToCard(id) {
  setTimeout(() => uni.pageScrollTo({ selector: '#hf-' + id, offsetTop: -96, duration: 220, fail: () => {} }), 60)
}
/** 把数组 / null 统一成数组 */
export const arr = (v) => (Array.isArray(v) ? v : [])
