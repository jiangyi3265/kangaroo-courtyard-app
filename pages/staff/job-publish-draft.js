// 未提交的换工表单仅留在当前设备，不进入商家派单或平台审核。
// 不缓存登录信息、协议选择、商家验证结果或完整的门店资料。
const texts = ['title', 'work', 'hope']
const scalar = v => v === null || ['string', 'boolean', 'number'].includes(typeof v)

function normalize(data, defaults, storeId) {
  if (data?.form?.jobType !== 'volunteer') throw new Error('草稿类型不匹配')
  const form = { ...defaults }, gen = {}
  for (const key of Object.keys(form)) {
    const value = data.form[key]
    if (Array.isArray(form[key])) {
      if (Array.isArray(value) && value.every(x => typeof x === 'string')) form[key] = value.slice()
    } else if (typeof form[key] === 'boolean' ? typeof value === 'boolean'
      : typeof form[key] === 'string' ? typeof value === 'string' || typeof value === 'number'
        : scalar(value)) form[key] = value
  }
  for (const key of texts) {
    const value = data.gen?.[key]
    if (typeof value === 'string' && value) gen[key] = value
  }
  // 子表单只会给出编号和允许恢复的差异，验证与合并在重新核对店家时完成。
  const assist = data.assist && String(data.assist.storeId) === String(storeId) ? data.assist : null
  return { form, gen, assist }
}

export function openVolunteerDraft(storage, member, storeId, role, defaults) {
  const key = 'kg:recruit:volunteer:v1:' + [member, storeId, role].join(':')
  const read = () => storage.getStorageSync(key) || ''
  let previous = read()
  const initial = previous ? normalize(JSON.parse(previous), defaults, storeId) : null
  const empty = JSON.stringify({ form: defaults, gen: {}, assist: null })
  function replace(next) {
    const stored = read()
    if (stored !== previous && stored !== next) throw new Error('草稿已在其他页面更新，请重新进入查看')
    if (stored !== next) {
      if (next) storage.setStorageSync(key, next)
      else storage.removeStorageSync(key)
      if (read() !== next) throw new Error('草稿写入失败')
    }
    previous = next
    return !!next
  }
  return {
    initial,
    save(data) {
      const next = JSON.stringify(normalize(data, defaults, storeId))
      return replace(next === empty ? '' : next)
    },
    clear() { replace('') },
    // 返回或切店后提交才成功时，不能删掉另一个页面新写入的内容。
    afterSubmit() {
      const sent = previous
      return () => {
        if (sent && read() === sent) replace('')
      }
    }
  }
}
