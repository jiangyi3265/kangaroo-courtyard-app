// 只归并调用方提供的有效授权。员工「我的」传入当前选中的身份，不能合并账号兼任的岗位。
// 这里只决定导航；案件范围与可执行操作仍由服务端逐次鉴权。
export function mediationWorkEntries(grants = []) {
  const active = Array.isArray(grants) ? grants.filter(g => g?.active === true) : []
  return [
    { role: 'manager', label: '换工调解跟进', mode: 'support' },
    { role: 'city_lead', label: '辖区调解待办', mode: 'city' }
  ].flatMap(entry => {
    const matches = active.filter(g => g.roleCode === entry.role)
    if (!matches.length) return []
    const scopes = [...new Set(matches.map(g => {
      if (g.scopeKind && g.scopeName) {
        const suffix = g.scopeKind === 'legacy-lead' ? '（原授权）' : g.scopeKind === 'legacy-mouse' ? '（原授权门店）' : ''
        return g.scopeName + suffix
      }
      return [g.city, g.storeName].filter(Boolean).join(' · ')
    }).filter(Boolean))]
    return [{ ...entry, scope: scopes.join('；') || '以后台当前有效授权为准', url: '/pages/governance/mediation?mode=' + entry.mode }]
  })
}
