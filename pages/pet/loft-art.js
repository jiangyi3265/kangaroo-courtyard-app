import { asset } from './catalog.js'
import { hopAtlas } from './hop.js'
import { hops } from './looks.js'
import { hopAge } from '@/common/pet-hop-age.js'

// 12-13 小窝统一用侧身那套卡通袋鼠：站着、各个动作、蹦跳都是同一种画法，宝宝（0）、少年（1）、成年（2）各一套。
// 正面的成长照只留在成长墙上。还是蛋的时候不变成小袋鼠，蛋自己晃、自己蹦。
export const STAND = ['idle', 'happy', 'wave', 'hungry', 'sulky', 'sleepy', 'giggle', 'stretch']
// 进门问候的动作用哪张图；动作里的小晃动仍在 PetLoft 的样式里。
export const POSE_ART = { listen: 'idle', pat: 'idle', hop: 'idle', lean: 'happy', nuzzle: 'happy', sway: 'happy', rub: 'hungry', curl: 'sulky', wave: 'wave' }
// 这几张图是坐着/站着，帽子、围巾、花戴得上；睡觉、打滚、伸懒腰时先摘下。
export const DRESSABLE = ['idle', 'happy', 'wave', 'hungry', 'sulky']
const STAGE = { baby: 0, teen: 1, adult: 2 }
export const stageOf = phase => STAGE[hopAge(phase)]
const ATLAS = [hops.baby.atlas, hops.teen.atlas, hopAtlas]
const pct = v => v + '%'

// 和大院子 PetHabitat 的 atlasStyle 同一算法：按年龄的裁切窗口，加上每一帧朝下一帧位置的补间（--n 普通跳、--h 大跳）。
function atlasStyle(atlas, set = 'home') {
  const { clip, eyes, maps, ground } = atlas
  const points = eyes[set]
  const style = ['left:' + pct(clip[0]) + ';top:' + pct(clip[1]) + ';width:' + pct(clip[2]) + ';height:' + pct(clip[3])]
  for (const mode of ['normal', 'high']) {
    const path = maps[mode]
    path.forEach((index, j) => {
      const next = path[(j + 1) % path.length]
      const [x, y] = points[index], dx = points[next][0] - x
      const dy = points[next][1] - y - (next === 30 ? 13.49 : 0)
      const lever = y - 99.04
      const fix = ground[index] === '1'
        ? 'matrix(1,0,' + (dx / lever).toFixed(5) + ',' + (1 + dy / lever).toFixed(5) + ',0,0)'
        : 'translate(' + (100 * dx / clip[2]).toFixed(4) + '%,' + (100 * dy / clip[3]).toFixed(4) + '%)'
      style.push('--' + mode[0] + j + ':' + fix)
    })
  }
  return style.join(';')
}
// 少年、宝宝的跳跃图集画的位置比站姿图偏了一截（少年偏左、宝宝偏右），起跳落地换图那一下会闪出一个错开的重影。
// 跳跃图层整体左右挪一下和站姿对齐（% 方框宽，按图算过：站姿和第 0 / 38 / 53 帧重合最多的位置）。成年原本就对得上。
export const HOP_SHIFT = [-18, 15, 0]
// 过渡图还没下载好时的老办法——起跳、落地换图那一下：两张图不交叉淡入淡出（站姿直立、跳跃图蹲着侧身，叠在一起会看见两个脑袋），而是一刀切换。
// 切换前后站姿绕脚底歪一下、压扁或拉长一点，让两眼中点正好落在跳跃图那一帧两眼中点上，脸不跳位置（见 loft-hop.css）。
// --hold-to：起跳第 70 毫秒（跳跃图第 4 帧）站姿变到的样子；--pose-from：落地（第 38 / 53 帧）站姿从哪个样子直起来。
// 按眼睛位置算（.dev/pet-smooth-20261216/morph/morph_fit.py）。顺序：宝宝、少年、成年。
const morph = (hold, pose) => '--hold-to:' + hold + ';--pose-from:' + pose
export const HOP_MORPH = [
  morph('skewX(0.6deg) scaleY(1.05)', 'skewX(-13.2deg) scaleY(0.96)'),
  morph('skewX(-18.7deg) scaleY(0.92)', 'skewX(-11.4deg) scaleY(0.83)'),
  morph('skewX(-9.2deg) scaleY(0.89)', 'skewX(-11.7deg) scaleY(0.8)')
]
const clips = {}
export const hopClip = stage => clips[stage] || (clips[stage] = atlasStyle(ATLAS[stage]))
// 高清图集在服务器上（和大院子同一份）；还没下载好或下载失败时不露跳跃图，站着的那张自己蹦（见 loft-hop.css 的 .frameless）。
// 分包里的 room-items/hop 是给探头袋鼠、周末邀请卡画的老 39 帧，取景和高清图不同、没有大跳的帧，不能拿来顶替。
// 12-16 新画的这套放在 hop60 文件夹；hop39 是旧版小程序还在用的，不能动。
export const hdSheet = stage => asset('hop60/home-grid', 'webp', stage) + '?v=' + ATLAS[stage].grid.home
// 12-16 站着 ↔ 跳的过渡图（9 列 2 排，每格和跳跃图一样大）：第 1 排前 6 格从站着直起来接上跳跃图第 6 格，第 2 排 9 格从落地蹲着回到站着。
// 宝宝坐着时比一格宽一点，画的时候整体往左放了一截，这里再挪回来（按方框宽算）。
const TURN = [['81903e7dfcfd', 3.758], ['5d47cb98df7f', 0], ['050e51c8a3b6', 0]]
export const turnSheet = stage => asset('hop60/turn', 'webp', stage) + '?v=' + TURN[stage][0]
export const turnClip = stage => {
  const [x, y, w, h] = ATLAS[stage].clip
  return 'left:' + pct(x + HOP_SHIFT[stage] + TURN[stage][1]) + ';top:' + pct(y) + ';width:' + pct(w) + ';height:' + pct(h)
}
export const standArt = stage => STAND.map(name => ({ name, src: asset(name, 'webp', stage) }))
export const eggArt = () => [{ name: 'egg', src: asset('egg', 'webp', 0) }]
// 小屋里拍的照片：拍的那一刻看到的样子（站着的侧身图，还是蛋时就是蛋）
export const loftPhotoArt = phase => phase === 0 ? eggArt()[0].src : asset('idle', 'webp', stageOf(phase))
