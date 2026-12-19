import test from 'node:test'
import assert from 'node:assert/strict'
import { roomPriceUnit, bookingPriceDisplay, periodDisplay } from '../pages/stays/period-price.js'

test('直营大床房按整间展示，包括名称带前后缀的房型', () => {
  for (const typeName of ['温馨大床房', '独卫大床房', '公卫大床房（带厨房）']) {
    assert.equal(roomPriceUnit({ typeName, unitLabel: '间' }, true), '整间价')
  }
})

test('直营其他房型显示单个床位价，不把库存单位当计价单位', () => {
  for (const typeName of ['双床房', '三床房', '四人间', '五人套间', '公卫男生多人间', '公卫女生六人间']) {
    for (const unitLabel of ['间', '床位']) {
      assert.equal(roomPriceUnit({ typeName, unitLabel }, true, 2), '单个床位价')
    }
  }
})

test('在线预订与后台实际计价一致，多个床位显示合计，未知单位不猜', () => {
  const room = { typeName: '双床房', unitLabel: '间' }
  assert.equal(bookingPriceDisplay(room, 2).priceUnit, '整间价')
  assert.equal(bookingPriceDisplay({ unitLabel: '床位' }).priceUnit, '单个床位价')
  assert.equal(bookingPriceDisplay({ unitLabel: '床位' }, 3).priceUnit, '3个床位合计')
  assert.equal(roomPriceUnit({}), '')
  assert.equal(roomPriceUnit(null), '')
})

test('三个周期使用服务端报价，不按床数拆价、乘人数或再打折', () => {
  const room = { typeName: '双床房', unitLabel: '间', capacity: 2,
    periodPrices: [{ nights: 7, payFen: 18800 }, { nights: 15, payFen: 37600 }, { nights: 30, payFen: 75000 }] }
  assert.equal(roomPriceUnit(room, true, 2), '单个床位价')
  assert.equal(periodDisplay(room).price, '188')
  assert.match(periodDisplay(room).periodText, /15晚）¥376\n.*30晚）¥750/)
})
