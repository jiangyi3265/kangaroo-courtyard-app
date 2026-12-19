// 仅用于公开活动展示。不能用这个简称判断员工授权或门店归属。
export function activityCityName(value) {
  const name = String(value || '').split('·')[0].trim()
  if (name === '全部城市') return ''
  return name.replace(/(?:(?:朝鲜|土家|苗|藏|羌|彝|布依|侗|哈尼|壮|傣|白|景颇|傈僳|回|蒙古)族|蒙古|柯尔克孜|哈萨克)+自治州$|市$/, '')
}

export function sameActivityCity(a, b) {
  const name = activityCityName(a)
  if (!name || name !== activityCityName(b)) return false
  const region = value => String(value).split('·')[1]?.trim()
  return !region(a) || !region(b) || region(a) === region(b)
}

// 兼容旧接口中城市取自门店、集合地点恰好完整写了所选市名的卡片。不会搜索标题或地址片段。
function localCard(item, selected) {
  const city = activityCityName(selected)
  const place = String(item.place || '').trim()
  if (city && !String(selected).includes('·') && (place === city || place === city + '市')) {
    return { ...item, city }
  }
  return item
}

const cnDate = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10)
// 后台的无时区时间按北京时间解析，不能由设备所在时区决定是否跨天。
function timeMs(value) {
  if (typeof value === 'number') return value
  if (!/^\d{4}-\d\d-\d\d/.test(value)) return NaN
  const time = value.replace(' ', 'T')
  return Date.parse(time.length === 10 ? time + 'T00:00:00+08:00' : /Z|[+-]\d\d:\d\d$/.test(time) ? time : time + '+08:00')
}

export function isRecentActivity(item, nowMs = Date.now()) {
  const phase = item.phase || item.status
  if (phase && !['open', 'paused', 'closed', 'ongoing'].includes(phase)) return false
  const end = timeMs(item.endTime)
  return !Number.isFinite(end) || end > nowMs
}

// 列表有服务端按开始日生成的「今天  1月1日 周五」，首页推荐的 dateText 只有月日。
// 没有年份或明确的今天分组时不推断“今天”，尤其是跨年或长期预告。
const monthDay = text => {
  const m = /(\d{1,2})月(\d{1,2})日/.exec(text)
  return m ? Number(m[1]) * 100 + Number(m[2]) : 0
}
const dayNumber = ms => Number(cnDate(ms).slice(5).replace('-', ''))

export function isTodayActivity(item, nowMs = Date.now()) {
  const start = timeMs(item.startTime)
  if (Number.isFinite(start)) return cnDate(start) === cnDate(nowMs)
  return /^今天/.test(item.date) && (!monthDay(item.date) || monthDay(item.date) === dayNumber(nowMs))
}

// 按市查询能覆盖全国前 100 条以外的记录。全国查询只用于补回别名，不能把其他城市混进本市。
export function mergeActivityGroups(city, cityGroups, allGroups = [], nowMs = Date.now()) {
  const local = activityCityName(city)
  const seen = new Set(), groups = new Map()
  function add(rows, scoped) {
    for (const group of rows || []) {
      for (const row of group.items || []) {
        const item = localCard(row, city)
        if (local && !(scoped && !item.city) && !sameActivityCity(item.city, city)) continue
        const id = String(item.activityId)
        if (seen.has(id) || !isRecentActivity(item, nowMs)) continue
        seen.add(id)
        if (!groups.has(group.date)) groups.set(group.date, { date: group.date, items: [] })
        groups.get(group.date).items.push(item)
      }
    }
  }
  add(cityGroups, true)
  add(allGroups, false)
  const today = dayNumber(nowMs)
  const order = group => {
    if (isTodayActivity(group, nowMs)) return -2
    if (group.items.some(a => a.phase === 'ongoing')) return -1
    const day = monthDay(group.date)
    return day >= today ? day : day + 1300
  }
  return [...groups.values()].sort((a, b) => order(a) - order(b))
}

// 先找齐本市活动再取两场。本市只有一场时不跨城补位，推荐和分组重复时取分组的现场状态。
export function selectHomeActivities(selected, feed, cityGroups = [], allGroups = [], nowMs = Date.now(), province = '') {
  const city = activityCityName(selected)
  const recommended = (feed.activities || []).filter(item => isRecentActivity(item, nowMs)).map(a => localCard(a, selected))
  const groups = city ? mergeActivityGroups(selected, province ? [] : cityGroups, allGroups, nowMs) : []
  const inCity = recommended.filter(a => sameActivityCity(a.city, selected))
  const local = groups.length > 0 || inCity.length > 0
  // 同省结果只在点进活动列表后展示。即使省内有活动，首页也要留出周边入口。
  const candidates = !city ? recommended.concat(mergeActivityGroups('', allGroups, [], nowMs).flatMap(g => g.items))
    : groups.flatMap(g => g.items).concat(inCity)
  const todayGroup = new Set(groups.filter(g => isTodayActivity(g, nowMs)).flatMap(g => g.items))
  const today = [], rest = [], seen = new Set()
  for (const item of candidates) {
    const id = String(item.activityId)
    if (seen.has(id)) continue
    seen.add(id)
    const startsToday = isTodayActivity(item, nowMs) || (!item.startTime && todayGroup.has(item))
    if (local && startsToday) today.push(item)
    else rest.push(item)
  }
  // 同城当天优先。同档内尊重后台排序，同时保留列表中的实时状态。
  const priorities = new Map(recommended.filter(a => a.homePicked).map((a, i) => [String(a.activityId), i]))
  const rank = a => priorities.get(String(a.activityId)) ?? priorities.size
  const ordered = rows => rows.sort((a, b) => rank(a) - rank(b))
  const items = ordered(today).concat(ordered(rest)).slice(0, 2)
  return {
    items, city: city ? selected : '全部城市',
    title: local ? city + (today.length >= items.length ? '今天有约' : '的近期活动') : '近期活动'
  }
}
