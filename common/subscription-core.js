// Request must run synchronously in the tap handler; preload the server receipt separately.
export function groupSubscriptionRows(rows = []) {
  const groups = new Map()
  for (const row of rows) {
    if (!row?.templateId || !row?.bizKey) continue
    if (!groups.has(row.templateId)) groups.set(row.templateId, { templateId: row.templateId, keys: [], labels: [], quota: Number(row.quota) || 0 })
    const group = groups.get(row.templateId)
    if (!group.keys.includes(row.bizKey)) { group.keys.push(row.bizKey); group.labels.push(row.title || row.bizKey) }
  }
  return [...groups.values()]
}

export function allowsRefill(pref, id, purpose = '', guestSend = false) {
  if (!id || !pref.enabled || pref.remembered[id] !== 'accept' || pref.paused.includes(purpose || id)) return false
  const shared = pref.selected.includes(id) && !pref.paused.includes(id)
  if (shared || (purpose && pref.selected.includes(purpose + '/' + id))) return true
  // 仅在本人发送新咨询时沿用此前的回复提醒偏好，每段会话仍须重新取得独立的微信授权。
  return guestSend && purpose.startsWith('reply:') && !pref.paused.includes(id) && pref.selected.some(
    key => typeof key === 'string' && key.startsWith('reply:') && key.endsWith('/' + id) && !pref.paused.includes(key.slice(0,-id.length-1)))
}

// 只在本机保存用户选择。微信是否记住允许由 getSetting 确认，余额只认后台。
export function createRefillPolicy({ account, read, write, settings, changed }) {
  let owner, version = 0, remembered = {}, enabled = true, selected, paused, closed
  let state, prompted, canPrompt = false
  function publish() {
    state = { enabled, remembered, selected: [...selected], paused: [...paused], closed: [...closed], canPrompt }
    changed(state)
  }
  function sync() {
    const id = account()
    if (id === owner && selected) return
    owner = id
    version++
    remembered = {}
    canPrompt = false
    let value
    try { value = id && read(id) } catch { value = { enabled: false } }
    enabled = value?.enabled !== false
    selected = new Set(Array.isArray(value?.selected) ? value.selected : [])
    paused = new Set(Array.isArray(value?.paused) ? value.paused : [])
    closed = new Set(Array.isArray(value?.closed) ? value.closed : [])
    prompted = new Set(Array.isArray(value?.prompted) ? value.prompted : [])
    publish()
  }
  function persist() {
    if (owner) {
      try { write(owner, { enabled, selected: [...selected], paused: [...paused], closed: [...closed], prompted: [...prompted] }) }
      catch { enabled = false }
    }
    publish()
  }
  async function refresh(checkChat = false) {
    sync()
    const current = ++version
    remembered = {}
    canPrompt = false
    publish()
    if (!owner || !enabled || (!selected.size && !checkChat)) return
    let value
    try { value = await settings() } catch { return }
    if (current !== version || owner !== account()) return
    canPrompt = value?.mainSwitch === true
    if (canPrompt) remembered = { ...value.itemSettings }
    publish()
  }
  function toggle(on) {
    sync()
    enabled = !!on
    persist()
    return refresh()
  }
  function pause(key) {
    sync()
    paused.add(key)
    closed.add(key)
    persist()
  }
  function record(ids, results, purpose = '', includeInRefill = false) {
    sync()
    for (const id of ids) {
      const key = purpose || id
      if (results[id] === 'accept') {
        paused.delete(key)
        closed.delete(key)
        if (includeInRefill) selected.add(purpose ? purpose + '/' + id : id)
      } else if (results[id]) paused.add(key)
    }
    persist()
    return refresh()
  }
  function can(id, purpose, guestSend) {
    sync()
    return !!owner && allowsRefill(state, id, purpose, guestSend)
  }
  // 同一身份只在第一次正常操作时询问一次。先持久化，取消、超时、换会话都不重弹。
  function firstChat(id, role, mark = false) {
    sync()
    if (!owner || !id || !enabled || !canPrompt || prompted.has(role) || selected.has(id) || paused.has(id) ||
        (remembered[id] && remembered[id] !== 'accept')) return false
    const matches = k => typeof k === 'string' && (role === 'care' ? k === 'care' || k.startsWith('care/') : k.startsWith('reply:'))
    if ([...selected, ...paused, ...closed].some(matches)) return false
    if (mark) { prompted.add(role); persist() }
    return enabled
  }
  return { refresh, toggle, pause, can, record, firstChat, isClosed(key) { sync(); return closed.has(key) } }
}

// 微信只能在点击时一次询问至多三个不同模板。共用模板的业务合并，下一次使用从上次的位置继续。
export function createVisitSubscriptions({ scope, surface, prepare, accept, request, changed, readCursor, writeCursor, refill }) {
  const initial = () => ({ groups: [], enabled: false, busy: false, loading: false, retry: false, error: '', notice: '' })
  let owner, controller, state = initial()
  const visits = new Map()
  function visit() {
    const key = surface()
    if (!visits.has(key)) visits.set(key, { prompted: false, seen: new Set(), topped: new Set(), separate: new Set() })
    return visits.get(key)
  }
  const eligible = g => g.quota < 5 && !refill?.isClosed(g.templateId)
  function remaining() {
    return state.groups.filter(g => eligible(g) && !visit().seen.has(g.templateId))
  }
  function publish() {
    const left = remaining()
    changed({ ...state, remaining: left.length, separate: left.some(g => visit().separate.has(g.templateId)) })
  }
  function connect() {
    const next = scope()
    if (owner === next) return controller
    controller?.dispose()
    owner = next
    controller = null
    state = initial()
    publish()
    if (!owner) { visits.clear(); return null }
    controller = createSubscriptionController({
      identity: scope, prepare, accept, request,
      answered(ids, results, source) {
        const current = visit()
        ids.forEach(id => {
          current.topped.add(id)
          // 微信可能把同名模板过滤掉。下一次主动点击时单独请求，仍被过滤则到此为止。
          if (source === 'all' && ids.length > 1 && results[id] === 'filter') current.separate.add(id)
          else if (source !== 'auto') { current.seen.add(id); current.separate.delete(id) }
        })
        refill?.record(ids, results, '', source === 'all')
        writeCursor(surface(), ids[ids.length - 1])
      },
      changed(value) { state = value; publish() }
    })
    return controller
  }
  function warm(force = false) {
    refill?.refresh()
    const active = connect()
    if (active && !state.busy && !state.retry && !state.loading && (force || !active.fresh())) return active.refresh()
  }
  function ask(manual = false, scene = '') {
    const active = connect()
    if (!active || state.busy || state.retry || state.loading) return false
    if (!state.enabled) { warm(); return false }
    const current = visit()
    if (!manual && current.prompted && !refill) return false
    // 报名页单独点击时只请求对应模板，不轮换到与本次操作无关的业务。
    if (scene) {
      if (!manual) return false
      const group = state.groups.find(g => g.keys.includes(scene) && g.quota < 5)
      if (!group || !active.ask([group.templateId])) return false
      current.prompted = true
      return true
    }
    if (manual && !remaining().length) current.seen.clear()
    const last = readCursor(surface())
    const cursor = state.groups.findIndex(g => g.templateId === last)
    const ordered = state.groups.slice(cursor + 1).concat(state.groups.slice(0, cursor + 1))
    const auto = !manual && !!refill
    const single = manual && ordered.find(g => eligible(g) && current.separate.has(g.templateId) && !current.seen.has(g.templateId))
    const batch = single ? [single] : ordered.filter(g => eligible(g) && (auto
      ? !current.topped.has(g.templateId) && refill.can(g.templateId)
      : !current.seen.has(g.templateId))).sort((a,b) => a.quota - b.quota).slice(0, 3)
    if (!batch.length) return false
    const started = active.ask(batch.map(g => g.templateId), auto ? 'auto' : 'all')
    if (started && auto) batch.forEach(g => current.topped.add(g.templateId))
    if (started) current.prompted = true
    return started
  }
  // 首页只请求刚才向用户列出的业务模板。授权按钮必须在同一次点击中调起微信。
  function askEntry(ids, expectedScope) {
    if (!expectedScope || owner !== expectedScope || scope() !== owner || !controller ||
        state.loading || state.busy || state.retry || !state.enabled || !ids.length || ids.length > 3) return false
    if (!ids.every(id => state.groups.some(g => g.templateId === id && g.quota === 0 && eligible(g)
        && g.keys.some(key => ['apply_progress', 'activity', 'order'].includes(key))))) return false
    return controller.ask(ids, 'all')
  }
  function endVisit() {
    // 系统授权弹窗或待保存的回执仍属于这一次操作。
    if (state.busy || state.retry) return
    visits.clear()
    controller?.dispose()
    controller = null
    owner = undefined
    state = initial()
    publish()
  }
  function beginRound() {
    connect()
    if (!state.busy && !state.retry) { visit().seen.clear(); visit().separate.clear(); publish() }
  }
  return { warm, ask, askEntry, beginRound, endVisit, retrySave: () => connect()?.retrySave() }
}

export function createSubscriptionController({ prepare, accept, request, identity, changed, clock = Date.now, answered = () => {} }) {
  let sequence = 0, owner = '', expires = 0, pending = null, disposed = false, saving = false
  const state = { loading: false, busy: false, enabled: false, groups: [], ticket: '', error: '', retry: false, notice: '' }
  const emit = () => { if (!disposed) changed({ ...state, groups: [...state.groups] }) }
  async function refresh() {
    if (disposed) return
    const seq = ++sequence; owner = identity(); state.loading = true; state.ticket = ''; state.error = ''; emit()
    try {
      const data = await prepare()
      if (seq !== sequence || owner !== identity()) return
      state.enabled = !!data.enabled; state.groups = groupSubscriptionRows(data.rows); state.ticket = data.ticket || ''
      const ttl = data.ticket ? Number(data.expiresIn) || 0 : 60
      expires = clock() + Math.max(0, ttl) * 1000 - 5000
    } catch (e) { if (seq === sequence) state.error = e?.message || '订阅设置暂时无法读取，请重试' }
    finally { if (seq === sequence) { state.loading = false; emit() } }
  }
  async function save() {
    if (saving) return
    if (disposed || !pending || owner !== identity()) { pending = null; state.busy = false; emit(); return }
    saving = true
    state.busy = true; state.error = ''; emit()
    try {
      const data = await accept(pending.body)
      if (disposed || owner !== identity()) return
      answered(pending.ids, pending.body.results, pending.source)
      pending = null; state.retry = false
      if (Array.isArray(data.rows)) state.groups = groupSubscriptionRows(data.rows)
      if (data.alreadyRecorded || data.accepted == null) state.notice = '本次订阅选择已保存。'
      else state.notice = data.accepted > 0 ? '本次已补充 ' + data.accepted + ' 条微信提醒。' : '本次没有新增授权，站内消息照常接收。'
      await refresh()
    } catch (e) { if (!disposed && owner === identity()) { if (e?.code === 422) { pending = null; state.retry = false; await refresh(); state.error = '授权记录已过期，请重新订阅' } else { state.retry = true; state.error = '授权记录未保存，请重试保存；不会重复弹出授权。' } } }
    finally { saving = false; state.busy = false; emit() }
  }
  function ask(templateIds, source = '') {
    if (disposed || state.busy || state.loading || pending) return false
    if (!state.ticket || clock() >= expires || owner !== identity()) { state.notice = '正在更新订阅设置，请稍后再点击'; emit(); refresh(); return false }
    const allowed = new Set(state.groups.map(g => g.templateId))
    const ids = [...new Set(templateIds)].filter(id => allowed.has(id))
    if (!ids.length || ids.length > 3) { state.error = '每次请选择一至三类提醒'; emit(); return false }
    const ticket = state.ticket, account = owner
    let settled = false
    state.busy = true; state.ticket = ''; state.error = ''; state.notice = ''; emit()
    try {
      request({ tmplIds: ids,
        success(result) {
          if (disposed || settled) return
          settled = true
          if (account !== identity()) { state.busy = false; emit(); return }
          const results = Object.fromEntries(ids.filter(id => ['accept', 'reject', 'ban', 'filter'].includes(result[id])).map(id => [id, result[id]]))
          pending = { ids, source, body: { ticket, results } }
          save()
        },
        fail(error) {
          if (disposed || settled || account !== identity()) return
          settled = true
          state.busy = false
          const reason = error?.message || (Number(error?.errCode) === 20004 ? '请在微信设置中开启订阅消息' : '微信授权未完成，可以重新点击')
          refresh().then(() => { state.error = reason; emit() })
        }
      })
    } catch (e) { state.busy = false; const reason = e?.message || '请在微信小程序内订阅'; refresh().then(() => { state.error = reason; emit() }) }
    return true
  }
  return { refresh, ask, fresh: () => clock() < expires, retrySave: save, dispose() { disposed = true; sequence++; owner = ''; pending = null } }
}
