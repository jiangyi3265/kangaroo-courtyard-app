import { currentStaffStore, getSessionRevision, refreshAccount, selectStaffStore, staffGrantKey, staffIdentities, staffIdentityLabel } from './experience.js'
import { pickWorkIdentity } from './ui.js'
import { toast } from './screen.js'
import R from './routes.js'

// 同店可同时保留不同身份。选完再校验，避免旧选择器覆盖新授权或登录状态。
export async function chooseDesk() {
  const session = getSessionRevision()
  try {
    await refreshAccount()
    if (session !== getSessionRevision()) return
    const options = staffIdentities.value.slice()
    if (options.length < 2) return toast('当前只有一个工作身份')
    const active = currentStaffStore.value
    const matches = (a, b) => a?.roleCode === b?.roleCode && staffGrantKey(a) === staffGrantKey(b)
    const current = options.findIndex(g => matches(g, active))
    const i = await pickWorkIdentity(options.map(staffIdentityLabel), current)
    if (i < 0 || i === current || session !== getSessionRevision()) return
    await refreshAccount()
    if (session !== getSessionRevision() || !matches(currentStaffStore.value, active)) return
    const latest = staffIdentities.value.find(g => matches(g, options[i]))
    if (!latest) return toast('身份授权已变更，请重新选择')
    await selectStaffStore(latest)
    uni.reLaunch({ url: R.staff, fail: () => toast('工作台打开失败，请重新进入') })
  } catch (e) { toast(e.message || '切换身份失败') }
}
