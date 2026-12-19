const themes = [
  { tag: '咖啡探店', match: /咖啡|慢节奏/, title: '咖啡馆的靠窗小聚', cover: 'coffee', category: '小型聚会', plan: '找个光线好的位置坐坐，一人推荐一杯喜欢的饮品。' },
  { tag: '户外徒步', match: /徒步|户外|骑行/, title: '一起去走一段绿道', cover: 'cycling', category: '户外活动', plan: '在集合点碰头，按大家舒服的速度走一段，累了就停下来。' },
  { tag: '摄影创作', match: /摄影|拍照/, title: '一起去收集街角的光', cover: 'sunrise', category: '生活体验', plan: '沿途挑三个想拍的角落，愿意的话，互相拍一张周末留影。' },
  { tag: '手作体验', match: /手作|陶艺|扎染/, title: '带着小手作见一面', cover: 'pottery', category: '手作课程', plan: '带上手边的材料，和搭子交换一个简单的手作点子。' },
  { tag: '美食探索', match: /美食|吃本地|小吃|市集/, title: '一起逛吃周末小街', cover: 'cover', category: '生活体验', plan: '在附近走走，各自推荐一样想尝的小吃，边逛边聊。' },
  { tag: '城市漫步', match: /漫步|散步|城市/, title: '周末街角散步局', cover: 'sunrise', category: '生活体验', plan: '从集合点慢慢出发，遇见有意思的小店，就一起停一停。' },
  { tag: '微醺小聚', match: /微醺|小酌/, title: '周末晚风里的小聚', cover: 'concert', category: '小型聚会', plan: '晚点坐下来聊聊，喝一杯自己喜欢的饮品，无酒精也很搭。' }
]
export const weekendTags = themes.map(item => item.tag)
export function preferenceTags(plans, favorites) {
  const found = new Set()
  function collect(line) {
    for (const theme of themes) if (theme.match.test(String(line || ''))) found.add(theme.tag)
  }
  for (const plan of plans || []) {
    const activities=Array.isArray(plan.activities)?plan.activities:String(plan.activities || '').split(/[,，、]/)
    for(const tag of activities)collect(tag)
  }
  for (const activity of favorites || []) collect(activity.title)
  return [...found]
}
export function weekendDate(day, now = Date.now(), hour = 15) {
  const local = new Date(now + 8 * 3600000)
  const date = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  let start = date + (day - local.getUTCDay() + 7) % 7 * 86400000 + (hour-8) * 3600000
  if (start < now + 3600000) start += 7 * 86400000
  return new Date(start + 8 * 3600000).toISOString().slice(0, 10)
}
export function makeWeekendPlan({ city, place, day, tags, capacity }, now = Date.now()) {
  const chosen = tags.map(tag => themes.find(item => item.tag === tag)).filter(Boolean)
  const evening = chosen.find(item => item.tag === '微醺小聚')
  const first = chosen.find(item => item !== evening) || (evening ? null : themes[5])
  const second = evening || chosen.find(item => item !== first)
  const date = weekendDate(day, now, first ? 15 : 19)
  const stops = []
  if (first) stops.push({ time: '15:00', title: first.title, text: first.plan })
  if (second) stops.push({ time: evening ? '19:00' : '16:30', title: second.title, text: second.plan })
  const primary = first || evening
  return { title: primary.title, city, place, date, capacity, stops, category: primary.category,
    cover: '/static/media/activity-' + primary.cover + '.jpg', startTime: date + ' ' + stops[0].time,
    endTime: date + (evening ? ' 20:30' : second ? ' 18:00' : ' 16:30'),
    intro: stops.map(stop => stop.time + ' ' + stop.title + '\n' + stop.text).join('\n\n') }
}

const bjOffset = 8 * 3600000
const two = n => String(n).padStart(2,'0')
export const localDay = (now=Date.now()) => new Date(now+bjOffset).toISOString().slice(0,10)

function numberOf(value) {
  if (/^\d+$/.test(value)) return Number(value)
  const digits='零一二三四五六七八九'
  const parts=value.replace(/两/g,'二').replace(/〇/g,'零').split('十')
  if (parts.length===2) return (parts[0]?digits.indexOf(parts[0]):1)*10+(parts[1]?digits.indexOf(parts[1]):0)
  return Number([...parts[0]].map(v=>digits.indexOf(v)).join(''))
}

// 使用用户键盘已经转好的文字，在设备上整理。只提取明确出现的信息，不提交录音或自动发布。
export function parseWeekendSummary(raw, cities=[], now=Date.now()) {
  const output={}
  let line=String(raw||'').trim().replace(/[０-９]/g,v=>String(v.charCodeAt(0)-65296))
    .replace(/[零〇一二两三四五六七八九十]+(?=月|号|日|点|时|分|个?人|位|个?名额)/g,numberOf)
  const today=localDay(now)
  const specific=line.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})[日号]?/)
  const relative=line.match(/今天|明天|后天|(?:下周|这周|周|星期|礼拜)[一二三四五六日天]/)
  if(specific) {
    const md=two(specific[2])+'-'+two(specific[3])
    const year=specific[1]||(+today.slice(0,4)+(md<today.slice(5)?1:0))
    const d=year+'-'+md
    const ms=Date.parse(d+'T00:00:00Z')
    if(Number.isFinite(ms) && new Date(ms).toISOString().startsWith(d)) output.date=d
    line=line.replace(specific[0],'，')
  } else if(relative) {
    const word=relative[0], weekday=new Date(now+bjOffset).getUTCDay()||7
    const target='一二三四五六日'.indexOf(word.slice(-1).replace('天','日'))+1
    let days=['今天','明天','后天'].indexOf(word)
    if(days<0) days=word.startsWith('下周') ? 7+target-weekday : (7+target-weekday)%7
    output.date=localDay(now+days*86400000)
    line=line.replace(word,'，')
  }
  // 连读「上午十点五个人」时，跟着人数单位的数字不能被当作分钟吃掉。
  line=line.replace(/([点时])(?=\d+\s*(?:个?人|位|个?名额))/g,'$1，')
  const clock=line.match(/(凌晨|早上|上午|中午|下午|晚上|傍晚)?\s*(\d{1,2})(?:点|时|:|：)(半|\d{1,2}分?)?/)
  if(clock) {
    let h=Number(clock[2]), m=clock[3]==='半'?30:parseInt(clock[3]||'0',10)
    if(/下午|晚上|傍晚/.test(clock[1]) && h<12 || clock[1]==='中午' && h<6) h+=12
    if(clock[1]==='凌晨' && h===12) h=0
    if(h<=23 && m<=59) output.time=two(h)+':'+two(m)
    line=line.replace(clock[0],'，')
  }
  const size=line.match(/(?:共|约|招|开放|限|一共|最多)?\s*(\d{1,4})\s*(?:个?人|位|个?名额)/)
  if(size) {
    if(+size[1]>=2 && +size[1]<=50) output.capacity=String(Number(size[1]))
    line=line.replace(size[0],'，')
  }
  const parts=line.split(/[，,。；;！!\n]+/).map(s=>s.trim()).filter(Boolean)
  for(let piece of parts) {
    piece=piece.replace(/^(?:城市[：:]?|我们在|在|到|去)/,'').trim()
    const city=cities.filter(v=>v.length>=2 && piece.startsWith(v)).sort((a,b)=>b.length-a.length)[0]
    if(city && !output.city) {
      output.city=city
      piece=piece.slice(city.length).replace(/^市/,'').trim()
    }
    const meeting=piece.match(/^(?:集合地点[：:]?)?(.{1,100}?)(?:集合|碰头|见面)(.*)$/)
    if(meeting) {
      output.place=meeting[1].replace(/^(?:在|到)/,'').trim()
      piece=meeting[2].trim()
    }
    const idea=piece.replace(/^(?:一起|想要|我想|想|活动内容[：:]?|活动[：:]?|我们|去)+/,'').trim()
    if(idea) output.idea=output.idea ? output.idea+'，'+idea : idea
  }
  if(output.idea?.length>120) delete output.idea
  return output
}

export function customWeekendPlan({ city, place, date, time, idea, capacity }, now=Date.now()) {
  if(!city) throw new Error('先选一座城市')
  if(!place.trim()) throw new Error('写一个搭子找得到的集合地点')
  if(!date || !time) throw new Error('请选择活动日期和开始时间')
  const start=Date.parse(date+'T'+time+':00+08:00')
  if(!Number.isFinite(start) || localDay(start)!==date || start<now+3600000) throw new Error('请选择至少 1 小时后的开始时间')
  if(!idea.trim() || idea.trim().length>120) throw new Error('请用 1–120 字写下想做的事')
  if(!/^(?:[2-9]|[1-4]\d|50)$/.test(String(capacity))) throw new Error('报名名额请填写 2–50 人的整数')
  const text=idea.trim()
  const theme=themes.find(t=>t.match.test(text))
  const end=new Date(start+90*60000+bjOffset).toISOString()
  const title=text.length<=30 ? text : Array.from(text).slice(0,14).join('')+'…'
  return {city,place:place.trim(),date,capacity:Number(capacity),title,category:theme?.category||'小型聚会',
    cover:'/static/media/activity-'+(theme?.cover||'cover')+'.jpg',startTime:date+' '+time,
    endTime:end.slice(0,10)+' '+end.slice(11,16),intro:text,stops:[{time,title:'本次安排',text}]}
}
