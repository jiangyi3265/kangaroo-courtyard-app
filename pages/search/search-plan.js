// 省份只用于扩展城市范围。用平台城市字典和实际营业城市交集，避免将省名当店名或单个城市。
const provincePattern = /新疆(?:维吾尔自治区)?|广西(?:壮族自治区)?|宁夏(?:回族自治区)?|(?:西藏|内蒙古)(?:自治区)?|(?:河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|台湾)省?/
const short = name => String(name || '').replace(/维吾尔自治区$|壮族自治区$|回族自治区$|自治区$|省$/, '')
const trim = s => String(s || '').replace(/^[\s，。、！!？?]+|[\s，。、！!？?]+$/g,'')
const verbs = /^(?:我?想要?|我?想去|准备|打算|去|到|在|找|做|当|住|住宿|旅居|旅游|酒店|民宿|房间|订房|看看|的|有|什么|可以|哪儿|哪里|呢|吗|呀|吧|啊|\s)+$/
let directory
async function places(raw, plan, apiCities) {
  const token = raw.match(provincePattern)?.[0] || ''
  const namedCity = plan.postCity || ''
  if (!token && !raw.includes('伊犁')) return { city:namedCity }
  if (!directory) directory = apiCities().then(res => res.data.all).catch(e => { directory=null; throw e })
  const all = await directory
  const region = token ? all.filter(r=>short(r.province)===short(token)) : all
  const exact = region.find(r=>r.level!=='district' && [r.name,r.fullName].some(n=>n && n.length>1 && raw.includes(n) && !token.includes(n)))
  const alias = !exact && raw.includes('伊犁') && region.find(r=>r.name.startsWith('伊犁') && r.level==='city')
  const found=exact || alias
  if (found) return {city:found.cityName||found.name, alias:alias?'伊犁':found.name, token}
  if (!token) return {city:namedCity}
  const cities=[...new Set(region.flatMap(r=>[r.cityName,r.name,r.fullName]).filter(Boolean))]
  return {city:'',cities,token}
}
export async function planSearch(raw,p,apiCities) {
  const {city,cities,token,alias}=await places(raw,p,apiCities)
  const clean = value => {
    let remaining = String(value || '')
    for(const n of [token,token && short(token),city,alias]) if(n)remaining=remaining.split(n).join(' ')
    remaining=trim(remaining)
    return verbs.test(remaining)?'':remaining
  }
  const q={...p.roomQuery}
  const place = city || token
  const job = p.jobKeyword ?? raw
  const social = clean(p.postKeyword ?? raw).replace(/找搭子|搭子|活动|帖子|动态|贴子|攒局/g,'').trim()
  const topic = verbs.test(social) ? '' : social
  const detail = !!(q.roomType || q.minPrice || q.maxPrice || q.guests || p.defaultDates===false || p.defaultNights===false)
  if (cities) delete q.city
  else if (city) q.city=city
  const extra = clean(q.keyword)
  if(extra)q.keyword=extra
  else delete q.keyword
  const jobs = p.scope==='jobs'
  const stays = p.scope==='stays'
  const socialOnly = p.scope==='posts' || /活动|攒局|搭子/.test(raw)
  let jobKeyword = jobs ? (token ? clean(job) : job) : place ? (stays || socialOnly ? '' : clean(job)) : job
  if (city && jobs && !token && ['做','当','找'].some(v=>jobKeyword===city+v)) jobKeyword=city
  if (city && !jobKeyword && !cities) jobKeyword=city
  if ((jobs || socialOnly) && place) {
    for (const k of ['keyword','roomType','guests','minPrice','maxPrice']) delete q[k]
  }
  return { ...p, city, cities, province:cities?short(token):'', jobKeyword, roomQuery:q,
    detailed:!jobs && !socialOnly && detail,
    related:!!place, socialKeyword:place && (jobs || stays) ? '' : topic,
    activityQuery:/活动|攒局/.test(raw), buddyQuery:/搭子/.test(raw) }
}
export async function searchJobs({plan,page,apiJobList,jobCities}) {
  const params={type:plan.jobType || undefined,keyword:plan.jobKeyword,smart:2,pageNum:page,pageSize:10}
  if (!plan.cities) return apiJobList(params)
  const names=(await jobCities(params.type)).filter(name=>plan.cities.includes(name))
  const rows=[], hints=new Set()
  let more=false
  for(let i=0;i<names.length;i+=5) {
    const group=names.slice(i,i+5)
    const data=await apiJobList({...params,cities:group.join(',')})
    for(const row of data.rows || []) if(row.city && row.city!=='不限' && !rows.some(v=>v.jobId===row.jobId)) rows.push(row)
    for(const hint of data.searchHints||[])hints.add(hint)
    more=more || !!data.hasMore || data.total>page*10
  }
  return {rows,searchHints:[...hints],hasMore:more}
}
