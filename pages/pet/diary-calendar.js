import letters from './diary-letters.js'

const DAY = 86400000
const shanghaiDay = ms => Math.floor((ms + 8 * 3600000) / DAY)
const dateOf = day => new Date(day * DAY).toISOString().slice(0, 10)

// 旧版服务有领养日期和主人编号。按服务端相同的上海日期和选信规则，
// 主人离开小窝期间的每一天也能读到同一封信。
export function diaryCalendar(pet, now, before) {
  const uid = String(pet?.userId ?? '')
  const born = Number(pet?.born)
  if (!pet?.name || !/^\d+$/.test(uid) || !Number.isFinite(born) || born <= 0
      || !Number.isFinite(now) || (typeof pet.userId === 'number' && !Number.isSafeInteger(pet.userId))) return null
  const first = shanghaiDay(born)
  let day = shanghaiDay(now)
  if (before) {
    const cursor = Date.parse(before + 'T00:00:00Z') / DAY
    if (!Number.isInteger(cursor) || dateOf(cursor) !== before) return null
    day = Math.min(day, cursor - 1)
  }
  const seed = [...uid].reduce((n, digit) => (n * 10 + Number(digit)) % letters.length, 0)
  const rows = []
  while (day >= first && rows.length < 15) {
    rows.push({ entryDay: dateOf(day), body: letters[(seed + day) % letters.length] })
    day--
  }
  return { rows, hasMore: day >= first }
}
