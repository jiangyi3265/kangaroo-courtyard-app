export const storeFields = [
  ['storeName','门店名称',64],['contactName','联系人',32],['contactPhone','门店联系电话',11],
  ['address','详细地址',255],['intro','门店介绍',1000],
  ['managerName','店长称呼',32],['managerYears','店长任职时间',32],['managerSkills','店长擅长',100],
  ['managerQuote','店长介绍',200],['interviewNote','采访说明',100],['facilities','门店实际设施',180],
  ['dailyImages','店内日常照片',2000],['travelRail','如何到达 · 高铁 / 火车',500],['travelAirport','如何到达 · 机场',500],['travelCost','预估出行成本',32]
]
export const jobFields = [
  ['title','岗位标题',30],['content','岗位介绍和工作内容',602],['requirement','岗位要求',300],
  ['address','工作地点',255],['dailyHours','每日工时',32],['shiftDesc','排班说明',128],['boardDesc','食宿说明',255],
  ['images','岗位照片',2000],['bonusDesc','其他福利说明',120],['monthRedpacket','做满一个月可能有红包',1],['commissionDesc','提成说明',120]
]
export const stateLabel = { onboard:'入驻时补充', direct:'已修改', approved:'已通过', rejected:'已退回', withdrawn:'已撤回' }
export function fieldsFor(job) {
  return (job ? jobFields : storeFields).map(([key,label,max]) => ({key,label,max,large:max>100}))
}
export function editPayload(job,original,draft,reason) {
  const changes = {}, seen = {}
  for (const [key,label,max] of (job ? jobFields : storeFields)) {
    const before = String(original[key] || '').trim(), value = String(draft[key] || '').trim()
    if (before === value) continue
    if (value.length > max) throw Error(label+'最多'+max+'字')
    if (!value && ['title','content','storeName','contactName','address','contactPhone','images'].includes(key)) throw Error(label+'不能清空')
    if (key === 'contactPhone' && !/^1[3-9]\d{9}$/.test(value)) throw Error('请核对11位门店联系电话')
    seen[key] = before
    changes[key] = value
  }
  if (!Object.keys(changes).length) throw Error('请先修改至少一项资料')
  const why = String(reason || '').trim()
  if (!why || why.length>200) throw Error('请填写1到200字的修改原因')
  return {changes,seen,reason:why}
}
export function photos(value) {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch (_) { return [] }
}
export const facilityNames={gym:'健身房',pool:'游泳池',ebike:'电动车可用',parking:'免费停车',cook:'可做饭',lounge:'公共休闲区',wifi:'无线网络',ac:'空调',washer:'洗衣机',study:'学习室',bath:'独立卫浴'}
function showValue(key,v){
  if(key==='monthRedpacket')return v==='0'?'已勾选':'未勾选'
  if(key==='facilities')return String(v||'').split(',').map(c=>facilityNames[c]).filter(Boolean).join('、')||'未勾选'
  return v
}
export function differences(r) {
  return fieldsFor(String(r.jobId)!=='0').filter(f=> Object.prototype.hasOwnProperty.call(r.changes,f.key)).map(f=>({
    ...f, before:showValue(f.key,r.previous[f.key])||'未填写', after:showValue(f.key,r.changes[f.key])||'清空',
    oldPhotos:['images','dailyImages'].includes(f.key)?photos(r.previous[f.key]):[], newPhotos:['images','dailyImages'].includes(f.key)?photos(r.changes[f.key]):[]
  }))
}
