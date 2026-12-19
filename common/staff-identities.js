// 展示身份与实际门店授权分开：城市服务人只选一次身份，业务接口仍使用真实授权门店。
export function grantKey(grant) {
  if (!grant || typeof grant !== 'object') return grant
  if (grant.identityKey) return grant.identityKey
  if (grant.storeId != null && grant.storeId !== '') return grant.storeId
  if (grant.scopeLevel === 'province' && grant.province) return 'province:' + grant.province
  return grant.cityId != null ? 'city:' + grant.cityId : null
}

// 仅整理服务端下发的有效授权。地名、历史等级、客户端缓存都不能产生省级身份。
function identityScope(g) {
  const city = String(g.city || '').trim()
  if (g.roleCode === 'city_lead') {
    if (g.scopeLevel === 'province' && g.province) return ['province', 'province:' + g.province, g.province, '大区经理']
    if (city && (g.fullAccess === true || g.cityId != null))
      return ['legacy-lead', 'legacy-lead:' + city.replace(/市$/, ''), city, '大区经理']
  }
  if (g.roleCode === 'manager' && g.cityId != null && !g.sharedRecruitment)
    return ['mouse-city', 'city:' + g.cityId, g.scopeCity || city, '城市鼠']
  if (g.roleCode === 'manager' && !g.sharedRecruitment && g.storeId != null && g.cityId == null && city)
    return ['legacy-mouse', 'legacy-mouse:' + city.replace(/市$/, ''), city, '城市鼠']
  if (g.roleCode === 'merchant_service' && g.scopeLevel !== 'store' && city)
    return ['service-city', 'service-city:' + encodeURIComponent(city), city, '商家服务人']
  return null
}

export function groupStaffIdentities(grants = []) {
  const identities = [], groups = new Map()
  for (const grant of grants) {
    if (grant.active !== true) continue
    const spec = identityScope(grant)
    if (!spec) {
      identities.push(grant.roleCode === 'city_lead' ? { ...grant, roleName:'大区经理' } : grant)
      continue
    }
    const [scopeKind, key, scopeName, roleName] = spec
    let group = groups.get(key)
    if (!group) {
      const identityKey = scopeKind === 'legacy-lead' && grant.cityId != null ? 'city:' + grant.cityId : key
      group = { ...grant, scopeName, scopeKind, identityKey, roleName, storeIds: [], memberKeys: [], members: [] }
      groups.set(key, group)
      identities.push(group)
    }
    if (grant.storeId == null && scopeName) group.scopeName = scopeName
    if (grant.storeId != null && grant.storeId !== '' && !group.storeIds.some(id => String(id) === String(grant.storeId))) {
      group.storeIds.push(grant.storeId)
      group.members.push(grant)
      if (group.storeId == null || group.storeId === '') Object.assign(group, {
        storeId: grant.storeId, storeName: grant.storeName, city: grant.city, scopeCity: grant.scopeCity
      })
    }
    const member = grantKey(grant)
    if (member != null && !group.memberKeys.includes(member)) group.memberKeys.push(member)
  }
  // 同一原城市已被独立的省级授权覆盖时，不再另列一个没有门店的筹备身份。
  return identities.filter(g => !(g.scopeKind === 'legacy-lead' && !g.storeIds.length
    && identities.some(p => p.scopeKind === 'province' && p.members.some(v => v.city === g.city))))
}

export function findStaffIdentity(identities, selection) {
  const key = grantKey(selection)
  if (key == null) return null
  const matches = g => !selection?.roleCode || g.roleCode === selection.roleCode
  const group = identities.find(g => matches(g) && String(grantKey(g)) === String(key))
    || identities.find(g => matches(g) && g.memberKeys?.some(id => String(id) === String(key)))
  if (!group || !group.members || group.scopeKind === 'service-city') return group || null
  const wanted = selection?.storeId ?? key
  const store = group.members.find(g => String(g.storeId) === String(wanted))
  if (!store || String(group.storeId) === String(store.storeId)) return group
  return { ...group, storeId:store.storeId, storeName:store.storeName, city:store.city, scopeCity:store.scopeCity }
}

export function staffIdentityLabel(grant) {
  if (grant?.scopeKind) return grant.scopeName + ' · ' + grant.roleName + (grant.scopeKind === 'legacy-lead' ? '（原授权）' : grant.scopeKind === 'legacy-mouse' ? '（原授权门店）' : '')
  return [grant?.storeName || grant?.city || '已授权团队', grant?.roleName || '员工'].join(' · ')
}

// 微信提醒使用服务端给出的消息范围；兼容升级前按门店生成的链接。
export function staffIdentityForMessageScope(grants, scope) {
  const identities = groupStaffIdentities(grants)
  // 微信与H5可能保留外层query编码。只解整参数一层，不递归解城市名里的百分号。
  if (/^(service-city|store|city|province)%3A/i.test(scope)) {
    try { scope = decodeURIComponent(scope) } catch { return null }
  }
  const city = identities.find(grant => grant.identityKey === scope)
    || identities.find(grant => grant.scopeKind === 'province' && grant.id != null && 'province:' + grant.id + ':city_lead' === scope)
    || identities.find(grant => grant.scopeKind === 'service-city' && `service-city:${grant.city}` === scope)
  if (city) return city
  const legacy = grants.find(grant => grant.active === true
    && `${grant.storeId != null ? 'store:' + grant.storeId : 'city:' + grant.cityId}:${grant.roleCode}` === scope)
  return legacy ? findStaffIdentity(identities, legacy) : null
}
