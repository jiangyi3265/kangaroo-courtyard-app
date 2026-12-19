import { computed, ref, watch } from 'vue'
import { apiMessages } from './api.js'
import { deleteMessage, experience, getMessageScopeKey } from './experience.js'
import { toast } from './screen.js'

export function useMessageSelection({ managing, deleting, filter, refresh }) {
  const selected = ref([]), allSelected = ref(false), selecting = ref(false)
  let revision = 0
  const scope = () => JSON.stringify([getMessageScopeKey(), filter().category, filter().bucket])
  watch([scope, managing], () => {
    revision++
    selected.value = []; allSelected.value = false; selecting.value = false
  }, { flush: 'sync' })
  const count = computed(() => selected.value.length)
  function toggle(id) {
    if (deleting.value || selecting.value) return
    allSelected.value = false
    selected.value = selected.value.includes(id) ? selected.value.filter(x => x !== id) : [...selected.value,id]
  }
  async function toggleAll() {
    if (deleting.value || selecting.value) return
    if (allSelected.value) { selected.value = []; allSelected.value = false; return }
    const request = ++revision, {category,bucket,includes} = filter()
    selecting.value = true
    try {
      const ids = new Set()
      for (let page = 1; ; page++) {
        const result = await apiMessages(experience.mode,category,{bucket,page,size:50})
        if (request !== revision) return
        const list = result.rows || []
        for (const item of list) if (includes(item)) ids.add(item.id)
        if (!result.hasMore) break
        if (!list.length) throw new Error('消息分页未完成，请重试')
      }
      selected.value = [...ids]; allSelected.value = ids.size > 0
    } catch (error) { if (request === revision) toast(error.message || '读取全部消息失败') }
    finally { if (request === revision) selecting.value = false }
  }
  async function removeSelected() {
    if (deleting.value || selecting.value || !count.value || !managing.value) return
    const request = revision, ids = selected.value.slice()
    deleting.value = true
    try {
      const agreed = await new Promise(resolve => uni.showModal({title:'删除选中的 '+ids.length+' 条消息？',content:'仅移除当前身份的这些提醒。',confirmText:'删除',cancelText:'取消',success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
      if (!agreed || request !== revision) return
      for (const id of ids) {
        if (request !== revision || !await deleteMessage(id) || request !== revision) return
        selected.value = selected.value.filter(value => value !== id)
      }
      allSelected.value = false
      toast('已删除 '+ids.length+' 条消息')
    } catch (error) {
      if (request === revision) { allSelected.value = false; toast('剩余 '+selected.value.length+' 条，'+(error.message || '请重试')) }
    } finally {
      deleting.value = false
      if (request === revision && selected.value.length < ids.length) await refresh()
    }
  }
  return { selected, count, selecting, allSelected, toggle, toggleAll, removeSelected }
}
