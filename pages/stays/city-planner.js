import { starterPlaces, islandDestinations } from './guide-starters.js'

// 展示时统一行政区名称，查询时仍用后台字典的原始省市组合。
const trim = value => String(value || '').trim()
const provinceLabel = p => p === '广西' ? '广西壮族自治区' : p === '西藏' ? '西藏自治区' : p
export function guideDirectory(data) {
  const seen = new Set(), groups = new Map()
  const rows = [...(data?.all || [])]
  if (rows.some(r => r.province === '台湾省' && r.name === '台湾省' && ['city','destination'].includes(r.level))) {
    for (const [name,fullName,pinyin] of islandDestinations) {
      rows.push({name,fullName,pinyin,province:'台湾省',level:'destination'})
    }
  }
  for (const row of rows) {
    const rawProvince = trim(row.province), name = trim(row.name)
    const province = provinceLabel(rawProvince)
    if (!name || !province || !['city','destination'].includes(row.level)) continue
    const key = province + '/' + name
    if (seen.has(key)) continue
    seen.add(key)
    const label = name.split('·')[0]
    const item = { key, name, label, rawProvince, province, fullName: trim(row.fullName) || name,
      search: [province,name,row.fullName,row.pinyin,row.searchAliases].filter(Boolean).join(' ').toLowerCase() }
    if (!groups.has(province)) groups.set(province, [])
    groups.get(province).push(item)
  }
  const provinces = Array.from(groups.keys()).sort((a,b) => a.localeCompare(b,'zh-CN'))
  const cities = Array.from(groups.values()).flat()
  const hot = (data?.hot || []).map(name => cities.find(c => c.name === name)).filter(Boolean)
  return { provinces, cities, hot: Array.from(new Set(hot)).slice(0,6) }
}

export function guideIdeas(data, city) {
  if (data?.source !== 'ai' || data.city !== city.name || data.province !== (city.rawProvince || city.province)) return []
  return ['highlights','foods'].flatMap(type => {
    const seen = new Set()
    if (!Array.isArray(data[type])) return []
    return data[type].filter(item => {
      const name = trim(item?.name)
      if (!name || !trim(item?.tip) || seen.has(name)) return false
      seen.add(name)
      return true
    }).map(item => ({ key: type + '/' + trim(item.name), type, name: trim(item.name), tip: trim(item.tip) }))
  })
}

export function starterIdeas(city) {
  const entry = city && starterPlaces[city.name]
  if (!Array.isArray(entry) || provinceLabel(entry[0]) !== city.province) return []
  return entry.slice(1).map((name,index) => {
    const type = index === 2 ? 'foods' : 'highlights'
    return { key:type + '/' + name, type, name, tip:'', starter:true }
  })
}

// 列表接口会因运营规则返回推荐内容。只有带当前城市、仍可见的真实内容能加入计划。
export function localReferences(rows, city, type) {
  const posts = type === 'post'
  const result = [], seen = new Set()
  for (const row of rows || []) {
    if (!row?.city || ![city.name,city.label,city.fullName].includes(trim(row.city))) continue
    if (posts && (row.kind !== 'daily' || row.status !== 'online')) continue
    const id = trim(posts ? row.postId : row.stayId)
    const name = trim(posts ? row.title || row.content : row.stayName)
    if (!/^[1-9]\d*$/.test(id) || seen.has(id) || !name) continue
    seen.add(id)
    const tip = posts ? row.dateText : row.district || row.areaDesc
    result.push({ key:type + '/' + id, id, type, name:name.slice(0,60), tip:trim(tip).slice(0,40),
      image:trim(posts ? row.images?.[0] : row.cover) })
  }
  return result
}

const walks = ['去早市逛一圈，找家街坊常去的小店吃早饭','选一条老街，顺着小巷看沿途的招牌','到附近的公园散步，看看本地人的早晨','挑一间当地展馆，出门前先查开放时间','去街边的小店看看当地手艺','找家独立书店，翻翻当地的故事','重访最喜欢的街区，带一份伴手礼']
const breaks = ['沿街慢走，给喜欢的风景拍张照','找个安静的茶馆歇歇脚','顺路逛一逛街坊常去的市集','挑一处开阔的地方看晚霞','找一条没走过的街，随心逛逛','寄一张当地明信片','收拾行李，给返程留足时间']
export function dailyPlan(days, nights, ideas, references, pins, byCruise = false) {
  const all = [...ideas, ...references]
  const chosen = new Set(pins.map(p => p.key))
  const pool = type => ideas.filter(i => i.type === type && !chosen.has(i.key))
  const stops = pool('highlights'), food = pool('foods')
  const itinerary = Array.from({ length: days }, (_, i) => ({ day: i+1, slots:[], extras:[], overnight:i < nights }))
  for (const pin of pins) {
    const item = all.find(x => x.key === pin.key)
    if (item && itinerary[pin.day-1]) itinerary[pin.day-1].extras.push(item)
  }
  const slots = itinerary.map(day => ({
    am: day.extras.find(i => i.type === 'highlights'),
    meal: day.extras.find(i => i.type === 'foods'),
    pm: day.extras.find(i => i.type === 'post')
  }))
  // 先给每一天留一个目的地，再把相邻的备选点按原顺序排进下午，不重复消耗同一地点。
  let spare = Math.max(0, stops.length - slots.filter(slot => !slot.am).length)
  for (const [i, day] of itinerary.entries()) {
    const s = slots[i]
    const add = (time, item, fallback) => {
      if (item || fallback) day.slots.push({ time, item, text: item?.name || fallback, pinned: !!item && chosen.has(item.key) })
    }
    add('上午', s.am || stops.shift(), byCruise ? '按航次安排活动' : walks[i])
    add('尝鲜', s.meal || food.shift(), byCruise ? '以当日餐食安排为准' : '在附近尝一份当地小吃')
    const afternoon = s.pm || (spare > 0 ? stops.shift() : null)
    if (!s.pm && afternoon) spare--
    add('下午', afternoon, byCruise ? '以当天航程和领队通知为准' : i === days-1 && !day.overnight ? breaks[6] : breaks[i%6])
    const used = new Set(day.slots.map(row => row.item?.key))
    for (const extra of day.extras) {
      if (!used.has(extra.key)) add(extra.type === 'stay' ? '住宿' : extra.type === 'post' ? '旅居' : extra.type === 'foods' ? '尝鲜' : '加游', extra)
    }
    if (day.overnight && !day.extras.some(x => x.type === 'stay')) add('夜间', null, '回住处休息，整理今天的照片')
    delete day.extras
  }
  return itinerary
}
