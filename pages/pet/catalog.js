import { roomImage } from './local-art.js'
import { ref } from 'vue'
import { API_BASE } from '@/common/config.js'
import { aged } from './looks.js'

const photoPath = '/pages/pet/static/h5/toon/'
export const homeBackdrop = '/pages/pet/static/wood-house.jpg'
// 12-01 袋鼠按年龄换样子：宝宝（0）、少年（1）各有一套动作图，放在 toon/baby/、toon/teen-blue/，名字和成年（2，原来那套）一样。
// 12-02 少年改穿天蓝雨衣（成年是黄雨衣），图换到新文件夹 teen-blue/；老版本小程序还在读的 toon/teen/ 留在服务器上不动。
// look 是现在这只袋鼠的年龄段，index.vue 拿到成长数据后设置；asset() 没指定年龄时按 look 取图（读了 look，页面会跟着刷新）。
export const look = ref(2)
const DIRS = ['baby/', 'teen-blue/']
const SETS = [new Set(aged.baby), new Set(aged.teen)]
export function lookOf(stage) { return Math.max(0, Math.min(2, stage ?? look.value ?? 2)) }
// 这个年龄画了就用这个年龄的；没画的（宝宝不出门、没有背包图，少年没有出壳图）用另一个小年龄的，不会变回成年样子
export function artName(name, stage) {
  const s = lookOf(stage)
  if (s === 2 || !(SETS[0].has(name) || SETS[1].has(name))) return name
  return (SETS[s].has(name) ? DIRS[s] : DIRS[1 - s]) + name
}
// 页面上的 <image> 用 webp；海报画布用 jpg/png（个别机型的画布读不了 webp），只有 room、visit（jpg）和 idle-poster（png）有这两种格式。
export function asset(name, ext = 'webp', stage) {
  if (/^(life|shop|shelf)\//.test(name) || name === 'game/gacha') return roomImage('room-items/' + name + '.' + ext)
  let base = ''
  // #ifdef MP-WEIXIN
  base = API_BASE
  // #endif
  return base + photoPath + artName(name, stage) + '.' + ext
}
export const supplies = [
  ['map','万能地图',20,'随机小院'],['satchel','兼职小书包',30,'必带换工线索'],
  ['camera','相机',25,'必带明信片'],['horn','社交喇叭',15,'更容易偶遇'],
  ['speed','加速卡',15,'立即回家'],['shield','羁绊保护卡',10,'离线时自动照顾']
]
export const wardrobe = [
  ['hat','草帽',25,'头部'],['scarf','绿围巾',25,'颈部'],['flower','鲜花',25,'手持'],
  ['stars','星夜',25,'小窝背景'],['sea','海边',25,'小窝背景']
]
export const privileges = [
  ['幼崽鼠',1,'本省出行'],['小袋鼠',2,'全国出行 · 优惠券概率 +10%'],
  ['袋鼠',2,'行程缩短 10% · 明信片概率 +20%'],['大袋鼠',3,'工作线索概率 +30%'],
  ['巨袋鼠',3,'每次至少一件稀有物品'],['袋鼠王',4,'发现概率加倍 · 每日多一次出行']
]
export const titleGroups = [
  ['陪伴','初来乍到 · 7天','庭院常客 · 30天','百日守候 · 100天','岁月旅人 · 365天'],
  ['出行','短途游侠 · 10次','轨迹猎人 · 50次','流浪大师 · 100次','时空旅者 · 500次'],
  ['探索','拾光者 · 5城','图鉴收藏家 · 15城','九州行者 · 30城']
]
export const category = { grass:'幸运草',coupon:'体验券',postcard:'明信片',photo:'合影',specialty:'特产',job:'换工线索',activity:'活动线索',stay:'住宿线索' }
export const pictures = { grass:'clovers',coupon:'envelope',postcard:'postcard',photo:'photos',specialty:'pastry',job:'book',activity:'book',stay:'book' }
export const wishes = {feed:'今天想吃一片脆脆的苹果。',bath:'想在泡泡里好好洗个澡。',specialty:'想尝尝旅行带回来的特产。'}
// 明信片配图（11-29 晚）：没有门店照片的明信片按城市名配 8 张风景画之一。和服务器 PetRules.postcardPic 同一算法（Java 的 String.hashCode）
const POSTCARDS=['town','sea','snow','grass','lake','forest','night','flower']
export function postcardPic(city){
  let h=0;const s=city==null?'':String(city)   // Java 的 Objects.hashCode(null) 是 0，空串也是 0
  for(let i=0;i<s.length;i++)h=(Math.imul(31,h)+s.charCodeAt(i))|0
  return 'pc-'+POSTCARDS[((h%8)+8)%8]
}
export function findPicture(item,absUrl){
  if(item.photo && ['photo','postcard','job','stay','activity'].includes(item.kind))return absUrl(item.photo)
  if(item.kind==='postcard')return asset('game/'+postcardPic(item.city))
  return asset(pictures[item.kind]||'postcard')
}
export const giftText={seeds:n=>n+' 包幸运草种子',grass:n=>n+' 棵幸运草',snack:()=>'一块胡萝卜蛋糕（饱腹 +15）',ticket:n=>n+' 张扭蛋券',
  carrot:n=>n+' 根胡萝卜',pumpkin:n=>n+' 个南瓜',apple:n=>n+' 个苹果',fish:n=>n+' 条鲜鱼'}
// 11-30 下厨：菜名（和服务器 PetRules.DISHES 一样）
export const dishNames={soup:'胡萝卜浓汤',pancake:'南瓜小饼',grill:'盐烤小鱼',fishsoup:'鲜鱼豆腐汤',salad:'田园沙拉',turnover:'苹果酥',
  dumpling:'饺子',ginger:'姜饼小人',cake:'草莓奶油蛋糕',tangyuan:'汤圆',zongzi:'粽子',mooncake:'月饼'}
// 礼物写成一句话：旅伴送的菜是 dish:xxx
export function giftLabel(kind,n){
  if(kind && kind.startsWith('dish:'))return '一份'+(dishNames[kind.slice(5)]||'好吃的')
  return giftText[kind]?giftText[kind](n):'一份礼物'
}
