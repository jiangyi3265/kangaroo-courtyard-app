import { recruitmentEnabled, stayBookingEnabled } from '@/common/features.js'

// 旧收获仍能查阅和领取已完成的奖励。关闭期间不展示跳转，也不登记打开线索。
export function canOpenLead(item) {
  if (!item?.targetId) return false
  if (item.kind === 'job') return recruitmentEnabled.value
  if (item.kind === 'stay') return stayBookingEnabled.value
  return item.kind === 'activity'
}
