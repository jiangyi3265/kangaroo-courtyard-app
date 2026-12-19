<template>
  <view class="veil">
    <!-- 点灰色空白处收起。单独一层放在抽屉后面：小程序不认 .self，点抽屉里的按钮会冒泡到外层把抽屉关掉 -->
    <view class="veil-hit" @click="$emit('close')"/>
    <view class="drawer"><view class="drawer-head"><text>{{ labels[panel] || panel }}</text><button @click="$emit('close')">收起</button></view>
      <scroll-view scroll-y class="scroll">
        <text v-if="panel==='pack'||panel==='travel'" class="hint">{{ panel==='pack' ? careLine('pack',careTurn) : travelMessage }}</text>
        <template v-if="panel==='shop' || panel==='dress'">
          <text class="merch-note">{{ careLine('shop',careTurn) }}</text>
          <view class="shop-top"><view class="shop-tabs"><button v-for="t in shopTabs" :key="t.key" class="t-pet-shop-tab t-M-pet-PetDrawer-L10" :class="{selected:panel===t.key}" @click="$emit('panel',t.key)">{{ t.label }}</button></view><text class="grass-balance">☘ {{ pet.grass }}</text></view>
          <button v-if="hornShopping" class="horn-pack t-pet-shop-pack t-M-pet-PetDrawer-L11" :disabled="!pet.stock.horn && pet.grass<15" @click="$emit('buy-horn')">{{ pet.stock.horn?'把社交喇叭装进行囊':pet.grass<15?'社交喇叭需要 15 株幸运草':'买社交喇叭并装入 · 15 草' }}</button>
          <view class="shelf"><view v-for="entry in panel==='shop'?supplies:wardrobe" :key="entry[0]" class="merch">
            <view class="merch-art"><image webp :src="asset('shop/'+entry[0])" mode="aspectFit"/><text v-if="pet.stock[entry[0]]" class="owned">已有 {{ pet.stock[entry[0]] }}</text></view>
            <text class="merch-name">{{ entry[1] }}</text><text class="merch-note">{{ entry[3] }}</text>
            <button v-if="panel==='dress' && pet.stock[entry[0]]" class="merch-buy t-pet-shop-wear t-M-pet-PetDrawer-L15" @click="action('wear',{value:entry[0]})">{{ Object.values(pet.looks||{}).includes(entry[0])?'卸下':'使用' }}</button>
            <button v-else class="merch-buy t-pet-shop-buy t-M-pet-PetDrawer-L16" :disabled="pet.grass<entry[2]" @click="action('buy',{value:entry[0]})">{{ entry[2] }} 草 · 买入</button>
          </view></view>
        </template>
        <!-- 11-30 招待小客人：冰箱里的三种点心，摆上桌等小客人上门 -->
        <template v-if="panel==='serve'">
          <text class="lead">摆一盘点心，等小客人上门</text>
          <text class="hint">摆好后大约 3–15 分钟，会有小客人来家里吃。点它打个招呼，会收到回礼。摆的是谁的最爱，多半就是谁来。</text>
          <text class="hint">今天还能摆 {{ pet.serveLeft ?? 3 }} 盘 · 幸运草 {{ pet.grass }} 株</text>
          <view v-for="s in snackRows" :key="s.key" class="row">
            <image webp class="snack-icon" :src="s.src" mode="aspectFit"/>
            <view class="item-text"><text class="name">{{ s.name }} · {{ s.price }} 株</text><text class="hint">{{ s.fans }}最爱吃</text></view>
            <button :disabled="(pet.serveLeft ?? 3)<=0 || pet.grass<s.price" @click="(pet.serveLeft ?? 3)>0 && pet.grass>=s.price && $emit('serve',s.key)">摆上桌</button>
          </view>
          <!-- 11-30 下厨：自己做的菜也能摆，哪位客人来都算吃到最爱 -->
          <view v-for="d in dishRows" :key="d.key" class="row">
            <image webp class="snack-icon" :src="d.src" mode="aspectFit"/>
            <view class="item-text"><text class="name">{{ d.name }} · 你做的 × {{ d.n }}</text><text class="hint">亲手做的菜，哪位客人来都算吃到最爱</text></view>
            <button :disabled="(pet.serveLeft ?? 3)<=0" @click="(pet.serveLeft ?? 3)>0 && $emit('serve','dish:'+d.key)">摆上桌</button>
          </view>
          <text class="name">来过的小客人</text>
          <view class="guest-row"><view v-for="g in guestCards" :key="g.key" class="guest-card" :class="{met:g.n}"><image webp class="guest-face" :src="g.src" mode="aspectFit"/><text class="guest-name">{{ g.n?g.name:'还没来过' }}</text><text class="guest-n">{{ g.n?'来过 '+g.n+' 次':'爱吃'+g.fav }}</text></view></view>
        </template>
        <!-- 11-30 每日小任务 + 宝箱 + 节日 -->
        <template v-if="panel==='tasks'">
          <view class="chest-box">
            <image webp class="chest-img" :class="{ready:chestReady}" :src="asset(pet.chestOpened?'game/chest-open':'game/chest')" mode="aspectFit"/>
            <view class="chest-side"><text class="lead">{{ chestTitle }}</text><text class="hint">{{ chestHint }}</text></view>
          </view>
          <button class="primary" :disabled="!chestReady" @click="chestReady && $emit('chest')">{{ chestButton }}</button>
          <view class="streak"><view v-for="d in 7" :key="d" class="sdot" :class="{on:d<=streakDots,gift:d===7}"><text>{{ d===7?'礼':d }}</text></view></view>
          <text class="hint">连着 7 天开宝箱，第 7 天多送 20 棵幸运草和 2 张扭蛋券；断一天从头数。</text>
          <text class="name">今天的小任务</text>
          <view v-for="t in (pet.tasks||[])" :key="t.key" class="row task" :class="{done:t.done}">
            <text class="tick">{{ t.done?'✓':'' }}</text><view class="item-text"><text class="name">{{ t.text }}</text></view>
            <button v-if="!t.done" @click="$emit('task',t.key)">去做</button><text v-else class="state">完成</text>
          </view>
          <view v-if="pet.festival" class="fest-card" :class="{done:pet.festival.done}">
            <image webp class="fest-img" :src="asset('game/dish-'+pet.festival.dish)" mode="aspectFit"/>
            <view class="item-text"><text class="name">{{ pet.festival.name }}限定任务</text><text class="hint">{{ festText }}</text></view>
            <button v-if="!pet.festival.done" @click="$emit('task','cook')">去厨房</button>
          </view>
        </template>
        <!-- 11-30 城市邮票册：袋鼠去过的城市 + 你自己真去过的城市（金色），按省集齐领大奖；徽章、节日纪念 -->
        <template v-if="panel==='stamps'">
          <text class="lead">已经盖了 {{ stampTotal }} 枚邮票</text>
          <text class="hint">袋鼠旅行到过的城市盖一枚；你在袋鼠旅游里真的报名活动、入住小院，去过的城市盖金色的。一个省集齐（最多 4 座城）领大奖：20 棵幸运草 + 2 张扭蛋券。</text>
          <view class="badges"><view v-for="b in badgeCards" :key="b.key" class="badge" :class="{got:b.n}"><text class="badge-n">{{ b.n }}</text><text class="badge-name">{{ b.name }}</text><text class="badge-how">{{ b.how }}</text></view></view>
          <text v-if="!stampGroups.length" class="paragraph">邮票册还是空的。带袋鼠去旅行，或者自己报名一场活动、住一次小院，都会盖上邮票。</text>
          <view v-for="g in stampGroups" :key="g.province" class="prov">
            <view class="prov-head"><text class="name">{{ g.province }}</text><text class="prov-n">{{ g.need?g.cities.length+' / '+g.need:'' }}</text>
              <button v-if="g.ready" class="claim" @click="action('stampSet',{value:g.province})">集齐了，领大奖</button><text v-else-if="g.claimed" class="state">已集齐 ✓</text></view>
            <view class="pstamps"><view v-for="c in g.cities" :key="c.city" class="pstamp" :class="{gold:c.real}"><text>{{ c.city }}</text></view><view v-for="n in g.missing" :key="'m'+n" class="pstamp empty"><text>？</text></view></view>
          </view>
          <text class="name">节日纪念</text>
          <text v-if="!festList.length" class="paragraph">过节时在厨房做一份节日的菜，就会收进这里。</text>
          <view class="pstamps"><view v-for="f in festList" :key="f" class="pstamp fest"><text>{{ f }}</text></view></view>
        </template>
        <template v-if="panel==='go'">
          <!-- 12-06 主人：「出发去旅行」放最上面 -->
          <button class="place place-trip" :class="{off:!canTravel}" @click="travel">
            <image webp class="place-img" :src="asset('game/pc-town')" mode="aspectFill"/>
            <view class="place-text"><text class="name">出发去旅行</text><text class="hint">{{ canTravel?'预计 2–24 小时':'长成少年才能去 · '+teenText }}</text></view>
          </button>
          <view class="travel-note">
            <text class="travel-mark" aria-hidden="true">🧳</text>
            <view><text>点「出发去旅行」，有机会带回当地风景明信片和旅行特产，还能随机认识旅伴。</text>
              <text class="voucher-note">小院住宿体验券仅供展示，不能抵扣订单。</text></view>
          </view>
          <button class="place" @click="$emit('farm')">
            <image webp class="place-img" :src="asset('game/field')" mode="aspectFill"/>
            <view class="place-text"><text class="name">去小农场</text><text class="hint">开垦一整片地种幸运草 · 马上就到，随时回家</text></view>
          </button>
          <button class="place" @click="$emit('fish')">
            <image webp class="place-img" :src="asset('game/pond')" mode="aspectFill"/>
            <view class="place-text"><text class="name">去池塘钓鱼</text><text class="hint">浮漂一沉就收竿 · 鱼能拿去厨房做菜 · 今天还能放进厨房 {{ pet.fishLeft ?? 6 }} 条</text></view>
          </button>
        </template>
        <template v-if="panel==='pack'">
          <text class="lead">{{ pet.levelName }} · 已装 {{ packed.length }} / {{ pet.slots }} 件</text>
          <view v-for="entry in supplies.slice(0,4)" :key="entry[0]" class="row">
            <view><text class="name">{{ entry[1] }}</text><text class="hint">{{ entry[3] }} · 已有 {{ pet.stock[entry[0]] || 0 }}</text></view>
            <button @click="toggle(entry[0])">{{ packed.includes(entry[0])?'取出':'装入' }}</button>
          </view>
          <text class="hint">可以轻装出门。行囊用一次，旅程约 2、6、12 或 24 小时。</text>
          <button class="primary" @click="action('depart',{items:packed.slice()})">背上行囊，出发</button>
        </template>
        <template v-if="panel==='travel' && pet.trip">
          <text class="lead">在{{ pet.trip.city }}探路</text>
          <text class="hint">使用一张加速卡，让它现在就回家。</text>
          <button class="primary" :disabled="!pet.stock.speed" @click="pet.stock.speed && action('speed')">使用加速卡 · 剩余 {{ pet.stock.speed || 0 }} 张</button>
          <button v-if="!pet.stock.speed" @click="$emit('panel','shop')">去行囊商店</button>
        </template>
        <template v-if="panel==='care'"><view class="house-items"><button v-for="game in games" :key="game[0]" class="house-link t-pet-play-game t-M-pet-PetDrawer-L103" @click="$emit('play',game[0])">{{ game[1] }}<text>›</text></button></view></template>
        <template v-if="panel==='house'">
          <view class="house-items"><button v-for="t in houseItems" :key="t[0]" class="house-link t-pet-house-link t-M-pet-PetDrawer-L105" @click="houseItem(t[0])"><k-icon legacy :name="t[2]" :size="21"/><text>{{ t[1] }}</text><text>›</text></button></view>
        </template>
        <template v-if="panel==='grass'">
          <view class="jar-row">
            <view class="jar"><view class="jar-lid"/><view class="jar-glass"><view class="jar-fill" :style="jarFill"/><text class="jar-n">{{ pet.grass }}</text></view></view>
            <view class="jar-sum"><text class="lead">幸运草 {{ pet.grass }} 株</text><text class="hint">今天收入 {{ todayFlow.gain }} · 花掉 {{ todayFlow.spent }}</text><text class="hint">罐子装满是 100 株，喂食、洗澡、买东西都从这里拿。</text></view>
          </view>
          <text class="name">今天能领</text>
          <view v-for="entry in grassActions" :key="entry[0]" class="row"><view><text class="name">{{ entry[1] }}</text><text class="hint">{{ entry[2] }}</text></view><button :disabled="pet[entry[0]+'Day']===today" @click="action(entry[0])">{{ pet[entry[0]+'Day']===today?'今天已领':'领取' }}</button></view>
          <text class="name">还能这样得</text>
          <text class="paragraph">农场收获、旅行带回、邻居和邮差送礼；家里每天藏着一把，看到闪光就去翻翻。</text>
          <text class="name">最近的账</text>
          <text v-if="!ledgerRows.length" class="paragraph">还没有记账。</text>
          <view v-for="line in ledgerRows" :key="line.key" class="row"><text>{{ line.when }} · {{ line.label }}</text><text :class="line.cls">{{ line.amount }}</text></view>
        </template>
        <template v-if="panel==='growth'">
          <!-- 12-06 主人：「身高改成成长（我几岁啦，然后成长逻辑）」「要能够展示他的成长路径，和每个等级的画面」 -->
          <view v-if="pet.growth" class="grow-card">
            <view class="age-row">
              <image webp class="age-roo" :src="asset('life/'+phase)" mode="aspectFit"/>
              <view class="age-text"><text class="age-big">相伴 {{ together }} 天</text><text class="hint">{{ pet.name }}现在是{{ pet.growth.name }}{{ ageNote }}</text></view>
            </view>
            <text class="name">成长路线</text>
            <view class="path">
              <view v-for="s in growPath" :key="s.key" class="path-step" :class="s.cls">
                <view class="path-pic"><image webp class="path-img" :src="s.src" mode="aspectFit"/><text v-if="s.badge" class="path-badge">{{ s.badge }}</text></view>
                <text class="path-name">{{ s.name }}</text><text class="path-age">{{ s.age }}</text><text class="path-perk">{{ s.perk }}</text>
              </view>
            </view>
            <view class="grow-track"><view class="grow-fill" :style="growFill"/></view>
            <text class="paragraph">{{ growText }}</text>
            <view class="grow-rules">
              <text class="name">怎么长大</text>
              <text v-for="r in growRules" :key="r" class="rule-line">{{ r }}</text>
            </view>
          </view>
          <text class="lead">等级 · {{ pet.levelName }} · 行囊 {{ pet.slots }} 格</text>
          <text class="hint">等级跟着你的会员等级走，等级越高，旅行带回的好东西越多。</text>
          <view v-for="row in privRows" :key="row.name" class="row priv" :class="row.cls"><image webp class="shop-icon" :style="row.scale" :src="asset('idle')" mode="aspectFit"/><view class="item-text"><text class="name">{{ row.name }} · {{ row.slots }} 格</text><text class="hint">{{ row.perk }}</text></view><text class="state">{{ row.state }}</text></view>
        </template>
        <template v-if="panel==='diary'">
          <view v-for="d in diaryPages" :key="d.entryDay" class="diary-sheet" :class="{'desk-note':d.note}">
            <view class="diary-head">
              <text class="diary-sticker" aria-hidden="true">{{ d.sticker }}</text>
              <text class="diary-date">{{ d.date }}</text>
              <text v-if="d.day" class="diary-day">{{ d.day }}</text>
            </view>
            <text class="diary-body">{{ d.body }}</text>
            <text class="diary-sign">{{ pet.name }} 🐾</text>
          </view>
          <text v-if="diaryBusy" class="paragraph">正在翻日记…</text>
          <button v-else-if="diaryError" class="t-pet-diary-retry t-M-pet-PetDrawer-L148" @click="$emit('diary',!!diaryEntries.length)">日记暂时翻不开，再试一次</button>
          <button v-else-if="diaryMore" class="t-pet-diary-more t-M-pet-PetDrawer-L149" @click="$emit('diary',true)">读更早的日记</button>
        </template>
        <template v-if="panel==='titles'">
          <view class="plaque-card"><text class="plaque-big">{{ pet.title || '还没挂称号' }}</text></view>
          <text class="hint">称号会挂在小窝楼上的木牌上。点一个已经得到的称号就能换上。</text>
          <view v-for="g in titleRows" :key="g.name" class="title-group"><text class="name">{{ g.name }} · {{ g.progress }}</text><view class="tiles">
            <button v-for="t in g.items" :key="t.name" :class="{worn:t.worn}" :disabled="!t.got" @click="t.got && action('title',{value:t.name})">{{ t.text }}</button>
          </view><text v-if="g.next" class="hint">{{ g.next }}</text></view>
          <button v-if="pet.title" @click="action('title',{value:''})">取下牌匾</button>
        </template>
        <template v-if="panel==='album'">
          <text class="lead">去过 {{ cityList.length }} 座城市 · 收藏 {{ album.length }}{{ more?'+':'' }} 件</text>
          <view class="links"><button class="photo-link" @click="$emit('photos')">袋鼠写真 · {{ (pet.photos||[]).length }} 张 ›</button><button class="photo-link" @click="$emit('panel','stamps')">城市邮票册 · {{ stampTotal }} 枚 ›</button></view>
          <view v-if="cityList.length" class="stamp-row"><text v-for="c in cityList" :key="c" class="stamp">{{ c }}</text></view>
          <text v-else class="hint">还没出过远门。长成少年后从前门出发去旅行，路上会寄明信片回来。</text>
          <text v-if="!album.length" class="paragraph">{{ loadingAlbum?'正在翻开收藏册…':'收藏册还是空的。等它旅行回来，一起拆开行囊。' }}</text>
          <view v-if="album.length" class="wall">
            <view v-for="card in albumCards" :key="card.id" class="card" :class="card.tilt" @click="$emit('find',card.i)">
              <image webp class="card-img" :src="card.src" mode="aspectFill"/><view v-if="card.pin" class="card-pin"/>
              <text class="card-title">{{ card.title }}</text><text class="card-sub">{{ card.sub }}</text>
            </view>
          </view>
          <button v-if="more" @click="$emit('more')">再翻一页</button>
          <!-- 11-30：招待过的小客人、扭蛋扭到的小摆件也记在相册里 -->
          <text class="name">来过的小客人</text>
          <view class="guest-row"><view v-for="g in guestCards" :key="g.key" class="guest-card" :class="{met:g.n}"><image webp class="guest-face" :src="g.src" mode="aspectFit"/><text class="guest-name">{{ g.n?g.name:'还没来过' }}</text><text class="guest-n">{{ g.n?'来过 '+g.n+' 次':'爱吃'+g.fav }}</text></view></view>
          <text class="name">扭蛋小摆件 {{ (pet.figures||[]).length }} / 8</text>
          <view class="fig-row"><view v-for="f in figCards" :key="f.key" class="fig" :class="{got:f.got}"><image webp class="fig-img" :src="f.src" mode="aspectFit"/><text class="fig-name">{{ f.got?f.name:'？' }}</text></view></view>
        </template>
        <template v-if="panel==='visits'">
          <view v-if="pet.met" class="letter"><text class="name">和 {{ pet.met.nickname }} 的偶遇明信片</text><text class="hint">送一份小礼物打招呼 · 2 株幸运草</text>
          <text v-if="pet.met.intro" class="hint">{{ pet.met.intro }}</text><view class="tiles"><button @click="social('greet',pet.met.userId,'鲜花')">送一朵花</button><button @click="social('greet',pet.met.userId,'糖果')">送一颗糖</button></view></view>
          <view v-if="!hasFriends" class="visits-empty"><image webp :src="asset('shop/horn')" mode="aspectFit"/><text class="name">去路上遇见第一位好友</text><text class="hint">旅行时遇见别的袋鼠，互相接受邀请，就能去对方家串门。社交喇叭能增加相遇的机会。</text>
            <button class="primary t-pet-visit-horn t-M-pet-PetDrawer-L183" @click="$emit('horn')">{{ pet.trip||pet.batch?'查看这次旅行':!canTravel?'长成少年就能旅行 · 查看成长':pet.stock.horn?'带上社交喇叭':'去商店拿社交喇叭' }}</button></view>
          <view v-for="peer in pet.peers" :key="peer.peer" class="letter"><text class="name">{{ peer.nickname }}</text>
            <template v-if="peer.state==='pending'"><text class="hint">{{ peer.sender===pet.userId?'已送出，等待回信':'送来了一份'+peer.gift }}</text><view v-if="peer.sender!==pet.userId" class="tiles"><button @click="social('accept',peer.peer)">接受好友邀请</button><button @click="social('decline',peer.peer)">婉拒</button></view></template>
            <template v-else><text class="hint">默契 {{ peer.affinity }}{{ peer.affinity>=2000?' · 灵魂共振':peer.affinity>=500?' · 默契搭档':'' }}</text>
            <text v-if="peer.message" class="paragraph">{{ peer.message }}</text><view class="tiles"><button @click="$emit('visit',peer)">去串门</button><button @click="$emit('tree',peer)">友谊树</button></view></template>
          </view>
        </template>
      </scroll-view>
    </view>
  </view>
</template>
<script setup>
import { computed,ref } from 'vue'
import {careLine,daysTogether} from './care-voice.js'
import {deskNote} from './companion-voice.js'
import { asset,supplies,wardrobe,privileges,titleGroups,category,wishes,findPicture,dishNames } from './catalog.js'
import { absUrl } from '@/common/upload.js'
const props=defineProps({ panel:String,pet:Object,album:Array,more:Boolean,loadingAlbum:Boolean,hornSelected:Boolean,hornShopping:Boolean,careTurn:Number,travelMessage:String,diaryEntries:Array,diaryBusy:Boolean,diaryMore:Boolean,diaryError:String })
const emit=defineEmits(['close','action','panel','scene','play','find','more','visit','tree','farm','serve','photos','task','chest','fish','horn','diary','care-tool','buy-horn'])
// 11-30：做好的菜（招待小客人用）、每日小任务宝箱、邮票册
const dishRows=computed(()=>Object.keys(props.pet.dishes||{}).filter(k=>props.pet.dishes[k]>0 && dishNames[k]).map(k=>({key:k,name:dishNames[k],n:props.pet.dishes[k],src:asset('game/dish-'+k)})))
const chestReady=computed(()=>!props.pet.chestOpened && (props.pet.tasksDone||0)>=3)
const chestTitle=computed(()=>props.pet.chestOpened?'今天的宝箱打开啦':chestReady.value?'宝箱在发光！':'每日宝箱')
const chestButton=computed(()=>props.pet.chestOpened?'今天的宝箱开过了，明天再来':chestReady.value?'打开宝箱':'做完 3 个小任务就能开（'+(props.pet.tasksDone||0)+' / 3）')
const chestHint=computed(()=>{
  const p=props.pet,c=p.lastChest
  if(p.chestOpened && c)return '里面有 '+c.grass+' 棵幸运草、'+c.tickets+' 张扭蛋券'+(c.week?'（连着 7 天的大礼）':'')+'。已经连着开了 '+(p.chestStreak||1)+' 天。'
  return '每天 3 个小任务，做完就能开：幸运草 6–10 棵 + 1 张扭蛋券。'
})
const festText=computed(()=>{const f=props.pet.festival||{};return f.done?'节日的'+f.dishName+'做好啦，收进了邮票册的节日纪念':'在厨房做一份「'+f.dishName+'」，送 8 棵幸运草 + 1 张扭蛋券'})
const streakDots=computed(()=>{const n=props.pet.chestStreak||0;return n<=0?0:n%7===0?7:n%7})
// 省份按集得多少排，「其他」（查不到省的城市）放最后
const stampGroups=computed(()=>(props.pet.stampBook||[]).map(g=>{
  const n=(g.cities||[]).length,need=g.need||0
  return {...g,cities:g.cities||[],ready:need>0 && n>=need && !g.claimed,missing:need>n?need-n:0}
}).sort((a,b)=>((a.province==='其他')-(b.province==='其他'))||(b.cities.length-a.cities.length)))
const stampTotal=computed(()=>(props.pet.stampBook||[]).reduce((n,g)=>n+(g.cities||[]).length,0))
const BADGES=[['activity','活动达人','报名一场活动'],['stay','小院住客','入住一次小院'],['post','生活记录家','发一条动态']]
const badgeCards=computed(()=>BADGES.map(([key,name,how])=>({key,name,how,n:props.pet.badges?.[key]||0})))
// 节日纪念：服务器存的是「冬至2026」，显示成「2026 冬至」
const festList=computed(()=>(props.pet.fests||[]).map(k=>{const m=/^(.*?)(\d{4})$/.exec(k);return m?m[2]+' '+m[1]:k}))
// 11-30 招待小客人、扭蛋小摆件（顺序、价格、谁最爱吃什么都和服务器 PetRules 一样）
const snackRows=[['cookie','坚果饼干',2,'小松鼠、小鸭子'],['pie','苹果派',4,'小鼹鼠'],['berry','一碗莓果',3,'小麻雀']].map(([key,name,price,fans])=>({key,name,price,fans,src:asset('game/snack-'+key)}))
const GUEST_LIST=[['squirrel','小松鼠','坚果饼干'],['sparrow','小麻雀','莓果'],['mole','小鼹鼠','苹果派'],['duck','小鸭子','坚果饼干']]
const guestCards=computed(()=>GUEST_LIST.map(([key,name,fav])=>({key,name,fav,n:props.pet.guestbook?.[key]?.n||0,src:asset('game/guest-'+key)})))
const FIG_LIST=[['pinecone','小松果'],['mushroom','蘑菇灯'],['shell','粉贝壳'],['pinwheel','纸风车'],['snowman','小雪人'],['lantern','红灯笼'],['boat','纸船'],['balloon','热气球']]
const figCards=computed(()=>FIG_LIST.map(([key,name])=>({key,name,got:(props.pet.figures||[]).includes(key),src:asset('game/fig-'+key)})))
// 宝宝只能去农场，少年起才能旅行（旧的服务器没有 growth 时照旧能旅行）
const canTravel=computed(()=>(props.pet.growth?.stage??1)>=1)
const teenText=computed(()=>{
  const g=props.pet.growth;if(!g?.travelAt)return '满十二天就可以旅行'
  const hours=Math.max(1,Math.ceil((g.travelAt-(props.pet.serverTime||Date.now()))/3600000))
  return '大约 '+(hours<24?hours+' 小时':Math.ceil(hours/24)+' 天')+'后'
})
function travel(){
  if(!canTravel.value)return uni.showToast({title:'它还是宝宝，长成少年才能去旅行',icon:'none'})
  emit('panel','pack')
}
// 收藏册做成一面照片墙：明信片、合影、特产一张张钉上去，微微歪一点
const albumCards=computed(()=>(props.album||[]).map((f,i)=>({id:f.id,i,src:findPicture(f,absUrl),title:f.title,sub:(f.city?f.city+' · ':'')+(category[f.kind]||''),tilt:'tilt-'+(i%4),pin:f.kind==='postcard'||f.kind==='photo'})))
const sections=[['album','旅行足迹'],['shop','行囊商店'],['grass','幸运草账本'],['growth','成长'],['titles','称号收藏'],['diary','写给我的主人']]
const labels=Object.fromEntries([...sections,['go','出门去哪儿'],['care','一起玩耍'],['pack','整理行囊'],['dress','行囊商店'],['travel','旅途中'],['visits','串门'],['house','我的小窝'],['serve','冰箱里的点心'],['tasks','今日小任务'],['stamps','城市邮票册']])
// 北京时间的日期（服务器记账用的就是北京时间的「年-月-日」）
const DAY=86400000
const dayOf=ms=>new Date(ms+8*3600000).toISOString().slice(0,10)
const nowMs=computed(()=>props.pet.serverTime||Date.now())
const today=computed(()=>dayOf(nowMs.value)),yesterday=computed(()=>dayOf(nowMs.value-DAY))
function dayTitle(d){if(d===today.value)return '今天';if(d===yesterday.value)return '昨天';const p=d.split('-');return Number(p[1])+'月'+Number(p[2])+'日'}
// 只给日记配表情，不改正文，翻到同一页仍是原来的那枚贴纸。
function diarySticker(text){
  if(/橘子/.test(text))return '🍊'
  if(/面条|碗|开饭|汤勺/.test(text))return '😋'
  if(/困了|枕头|睡|打盹/.test(text))return '😴'
  if(/歇|累|委屈|叹气/.test(text))return '🤗'
  if(/高兴|笑|庆祝/.test(text))return '🥳'
  return '🥰'
}
const diaryPages=computed(()=>{
  if(!props.diaryEntries?.length)return props.diaryBusy?[]:[
    {entryDay:'note',note:true,date:'桌上便笺',sticker:'💌',body:deskNote(props.pet.userId,nowMs.value)}
  ]
  return props.diaryEntries.map(({entryDay,body})=>({
    entryDay,body,sticker:diarySticker(body),date:entryDay.split('-').join(' · '),
    day:entryDay===today.value || entryDay===yesterday.value?dayTitle(entryDay):'周'+'日一二三四五六'[new Date(entryDay+'T00:00:00Z').getUTCDay()]
  }))
})
function untilText(at){const hours=Math.max(1,Math.ceil((at-nowMs.value)/3600000));return hours<24?hours+' 小时':Math.ceil(hours/24)+' 天'}
// 旅行足迹
const cityList=computed(()=>(props.pet.cities||[]).filter(Boolean))
const jarFill=computed(()=>{const g=Math.max(0,props.pet.grass||0);return {height:(g?Math.max(6,Math.min(100,g)):0)+'%'}})
const todayFlow=computed(()=>{let a=0,b=0;for(const l of (props.pet.ledger||[]))if(l?.day===today.value){const n=Number(l.delta)||0;if(n>0)a+=n;else b-=n}return {gain:a,spent:b}})
const ledgerRows=computed(()=>(props.pet.ledger||[]).slice(0,30).map((l,i)=>({key:i,when:dayTitle(l.day),label:l.label,amount:(l.delta>0?'+':'')+l.delta,cls:l.delta>0?'gain':'spend'})))
// 成长：长大 1 天 = 1 岁（服务器给 growth.age；老服务器没有就按下次长大的时间倒推）
const phases=['初生','宝宝','幼童','少年','青年','成年']
const perks=['在蛋壳里打盹','学会坐稳','蹦跳着探索','开放旅行 · 8 块田','独立的小旅客','12 块田全部开放']
const phase=computed(()=>props.pet.growth?.phase ?? [1,3,5][props.pet.growth?.stage??1])
const together=computed(()=>daysTogether(props.pet,nowMs.value))
const ageNote=computed(()=>phase.value===5?'，已长成大袋鼠':'')
const growPath=computed(()=>phases.map((name,i)=>({key:i,name,age:i===5?'第 21 天起':'第 '+(i*4+1)+'–'+(i*4+4)+' 天',perk:perks[i],src:asset('life/'+i),cls:i===phase.value?'now':i<phase.value?'done':'todo',badge:i===phase.value?'现在':''})))
const growRules=['每相伴满四天，袋鼠换一个模样。离开小程序的日子一样计算。','一起吃饭、洗澡和玩耍会改变它的状态，每个阶段都有完整的四天。','长成少年就能出门旅行，成年开放全部十二块农田。']
const growFill=computed(()=>({width:Math.min(100,(phase.value*100+(props.pet.growth?.progress||0))/5)+'%'}))
const growText=computed(()=>phase.value===5?'已经走完全部六个成长阶段。':'再过 '+untilText(props.pet.growth?.nextAt)+'，就长成'+props.pet.growth?.nextName+'了。')
const levelIndex=computed(()=>{const p=props.pet;if(typeof p.level==='number')return p.level;const i=privileges.findIndex(r=>r[0]===p.levelName);return i<0?0:i})
const privRows=computed(()=>privileges.map((r,i)=>{const lv=levelIndex.value;return {name:r[0],slots:r[1],perk:r[2],scale:{transform:'scale('+(.78+i*.04)+')'},cls:i===lv?'now':i<lv?'done':'todo',state:i===lv?'现在':i<lv?'已解锁':'未解锁'}}))
// 称号收藏：陪伴天数、出行次数、去过的城市
const titleRows=computed(()=>{
  const p=props.pet,got=p.titles||[]
  const days=p.born?Math.max(1,Math.round((Date.parse(today.value)-Date.parse(dayOf(p.born)))/DAY)+1):1
  const have={'陪伴':days,'出行':p.trips||0,'探索':cityList.value.length}
  // [现在的说法, 还差多少的说法]
  const say={'陪伴':['已陪伴 # 天','再陪伴 # 天'],'出行':['已出行 # 次','再出行 # 次'],'探索':['去过 # 座城市','再去 # 座城市']}
  return titleGroups.map(group=>{
    const name=group[0],n=have[name]||0,words=say[name]||['#','#']
    const items=group.slice(1).map(label=>{
      const parts=label.split(' · '),need=parseInt(parts[1],10)||0,isGot=got.includes(parts[0])
      return {name:parts[0],need,got:isGot,worn:p.title===parts[0],text:isGot?(p.title===parts[0]?'✓ '+parts[0]:parts[0]):parts[0]+' · '+parts[1]}
    })
    const nx=items.find(t=>!t.got)
    return {name,items,progress:words[0].replace('#',n),next:nx?words[1].replace('#',Math.max(1,nx.need-n))+'，就能得到「'+nx.name+'」':''}
  })
})
const grassActions=[['harvest','小窝采摘','每日 1–3 株'],['checkin','今日签到','3 株'],['business','业务奖励','当天发布活动或报名换工后可领']]
const packed=ref(props.hornSelected && props.pet.stock.horn?['horn']:[])
const hasFriends=computed(()=>(props.pet.peers||[]).some(p=>p.state==='friends'))
const shopTabs=[{key:'shop',label:'旅行用品'},{key:'dress',label:'小窝装扮'}]
const games=[['touch','摸摸头'],['photo','拍张写真'],['hide','捉迷藏']]
const houseItems=computed(()=>[['growth','成长路线','sprout'],['bath','洗澡','bath'],['tuck','哄睡','moon-star'],['tasks','每日小任务','list-checks'],['album','旅行足迹','book-open'],['stamps','城市邮票册','map'],['care','一起玩','sparkles'],['photos','袋鼠写真','camera'],['grass','幸运草账本','leaf']].concat(['rain','puddle'].includes(props.pet.yard)?[['puddle','门口踩水坑','cloud-rain']]:[])
  // 12-13：窗外出彩虹的那天可以对着彩虹许个愿（新小窝里窗外的彩虹太小点不中，入口放这里）
  .concat(props.pet.weather==='rainbow' && !props.pet.rainbowDone && !props.pet.trip && !props.pet.batch?[['rainbow','对彩虹许个愿','sun']]:[]))
function houseItem(key){
  if(key==='photos')emit('photos',0)
  else if(key==='bath'||key==='tuck'||key==='puddle'||key==='rainbow')emit('care-tool',key)
  else emit('panel',key)
}
function action(type,args={}){emit('action',type,args)}
function social(type,target,value){action(type,{target,value})}
function toggle(key){
  if(packed.value.includes(key)){packed.value=packed.value.filter(k=>k!==key);return}
  if(!props.pet.stock[key])return uni.showToast({title:'先去行囊商店购买',icon:'none'})
  if(packed.value.length>=props.pet.slots)return uni.showToast({title:'行囊已经装满',icon:'none'})
  packed.value.push(key)
}
</script>
<style scoped>
.wall{display:flex;flex-wrap:wrap;justify-content:space-between;row-gap:14px;padding:8px 4px 16px;border-radius:14px;background:repeating-linear-gradient(90deg,#efe1c7 0 22px,#ead9bc 22px 44px)}
.card{position:relative;width:47%;box-sizing:border-box;padding:6px 6px 9px;background:#fffdf6;border-radius:3px;box-shadow:0 3px 9px #5a3f2338}
.tilt-0{transform:rotate(-2.2deg)}.tilt-1{transform:rotate(1.6deg)}.tilt-2{transform:rotate(1.1deg)}.tilt-3{transform:rotate(-1.4deg)}
.card:active{transform:scale(.97)}
.card-img{display:block;width:100%;height:98px;border-radius:2px;background:#efe3cc}
.card-pin{position:absolute;left:50%;top:-5px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#f08a6c,#b4452f);box-shadow:0 2px 3px #4a2a1a55}
.card-title{display:block;margin-top:7px;font-size:13px;font-weight:700;color:#4a3a28;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.card-sub{display:block;margin-top:2px;font-size:11px;color:#8a735b;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.shop-icon{width:42px;height:42px;flex-shrink:0}
.snack-icon{width:52px;height:42px;flex-shrink:0}
.guest-row,.fig-row{display:flex;flex-wrap:wrap;gap:8px 0;margin:4px 0 12px;padding:10px 4px 8px;border-radius:14px;background:#f3e6cf}
.guest-card{width:25%;display:flex;flex-direction:column;align-items:center}.guest-face{width:52px;height:52px;filter:grayscale(1) opacity(.35)}.guest-card.met .guest-face{filter:drop-shadow(0 2px 2px #4a2a1238)}
.guest-name{margin-top:3px;font-size:12px;font-weight:700;color:#a8957c}.guest-card.met .guest-name{color:#5a3f26}.guest-n{font-size:11px;color:#8a735b}
.fig{width:25%;display:flex;flex-direction:column;align-items:center}.fig-img{width:44px;height:44px;filter:brightness(0) opacity(.18)}.fig.got .fig-img{filter:drop-shadow(0 2px 2px #4a2a1240)}
.fig-name{margin-top:2px;font-size:11px;color:#a8957c}.fig.got .fig-name{color:#6a4a2c;font-weight:700}
.item-icon{width:40px;height:40px;flex-shrink:0;border-radius:12px;background:#f3e6cf;display:flex;align-items:center;justify-content:center}.item-text{flex:1;min-width:0}
.stamp-row{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 14px}
.stamp{padding:4px 10px;border:1.5px dashed #b4452f;border-radius:4px;color:#a04030;font-size:12px;font-weight:700;background:#fff7ef;transform:rotate(-2deg)}
.paper{margin:8px 0 12px;padding:12px 14px;border-radius:10px;background:repeating-linear-gradient(#fffdf6 0 25px,#ecdfc6 25px 26px);box-shadow:0 2px 6px #5a3f2320;border-left:4px solid #e2a2a2}
.paper-date{font-size:13px;font-weight:700;color:#9a6b3f;margin-bottom:4px}.paper-line{font-size:15px;line-height:26px;color:#4a3a28}.paper-meta{font-size:12px;line-height:26px;color:#8a735b}
.jar-row{display:flex;align-items:center;gap:16px;margin:6px 0 10px}.jar{width:84px;flex-shrink:0;display:flex;flex-direction:column;align-items:center}
.jar-lid{width:56px;height:11px;border-radius:5px 5px 2px 2px;background:linear-gradient(#c58c4e,#9c6633)}
.jar-glass{position:relative;width:76px;height:92px;border-radius:12px 12px 22px 22px;background:#eef6f1;border:2px solid #cfe0d8;overflow:hidden;box-sizing:border-box}
.jar-fill{position:absolute;left:0;right:0;bottom:0;background:radial-gradient(circle at 30% 35%,#a6dc7f 0 4px,transparent 5px),radial-gradient(circle at 70% 70%,#86c763 0 4px,transparent 5px),linear-gradient(#7cc45a,#4f9a3a);background-size:16px 16px,20px 20px,100% 100%}
.jar-n{position:absolute;left:0;right:0;top:34%;text-align:center;font-size:22px;font-weight:800;color:#2f4a22;text-shadow:0 1px 0 #ffffffb0}
.jar-sum{flex:1;min-width:0}.jar-sum .lead{margin:0 0 4px}
.gain{color:#4a7a2e;font-weight:700}.spend{color:#a0523a;font-weight:700}
.grow-card{margin:4px 0 14px;padding:12px 14px;border-radius:16px;background:#f6ecda}.grow-card .lead{margin:0 0 10px}
.age-row{display:flex;align-items:center;gap:12px;margin:0 0 10px}.age-roo{width:76px;height:76px;flex-shrink:0}
.age-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.age-big{font-size:22px;font-weight:800;color:#5a3a1c;letter-spacing:1px}
.path{display:flex;gap:6px;margin:8px 0 2px}.path-step{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;text-align:center}
.path-pic{position:relative;width:100%;height:76px;border-radius:14px;background:#fffaf0;box-shadow:inset 0 0 0 1px #ead9bd;display:flex;align-items:center;justify-content:center}
.path-img{width:70px;height:70px}.path-step.todo .path-img{opacity:.55}
.path-step.now .path-pic{background:#fff3d6;box-shadow:inset 0 0 0 2px #f2b43a,0 3px 10px #f2b43a40}
.path-badge{position:absolute;top:-7px;right:-2px;padding:1px 6px;border-radius:9px;font-size:10px;font-weight:800;line-height:16px;background:#8fb46a;color:#fff}
.path-step.now .path-badge{background:#f2b43a}
.path-name{margin-top:6px;font-size:14px;font-weight:800;color:#4a3a28}.path-age{font-size:11px;font-weight:700;color:#b9772f}
.path-perk{margin-top:2px;font-size:10px;line-height:1.35;color:#8a735b}.path-step.todo .path-name{color:#a8957c}
.grow-rules{margin-top:10px;padding:10px 12px;border-radius:12px;background:#fffaf0}.rule-line{display:block;margin-top:4px;font-size:12px;line-height:1.55;color:#6b5640}
.grow-track{height:8px;margin:12px 0 8px;border-radius:4px;background:#e6d8bf;overflow:hidden}.grow-fill{height:100%;border-radius:4px;background:linear-gradient(90deg,#8fb46a,#f2b43a)}
.priv.todo{opacity:.55}.priv.now{background:#fff3d6;border-radius:12px;padding-left:8px;padding-right:8px}.state{flex-shrink:0;font-size:12px;font-weight:700;color:#9a6b3f}
.plaque-card{display:flex;justify-content:center;margin:8px 0 6px}.plaque-big{padding:8px 22px;border-radius:8px;border:1px solid #6e4422;background:linear-gradient(#c99257,#a8703c);color:#fff3dc;font-size:17px;font-weight:800;letter-spacing:2px;box-shadow:0 3px 6px #3a210d40}
.drawer .worn{background:#ffd16b}
.place{display:flex!important;align-items:center;gap:14px;width:100%;margin:0 0 12px!important;padding:10px!important;border-radius:18px!important;background:#f3e9d6!important;text-align:left;box-sizing:border-box}
.place.place-trip{background:#fbe5c0!important;box-shadow:inset 0 0 0 2px #efb453}.place.off{opacity:.62}.place-img{width:86px;height:64px;border-radius:12px;flex-shrink:0}.place-text{flex:1;min-width:0}.place-text .name{font-size:16px}.place-text .hint{margin:3px 0 0}
.travel-note{display:flex;align-items:flex-start;gap:8px;margin:-3px 0 14px;padding:0 6px;color:#704e32;font-size:13px;line-height:1.6}
.travel-mark{font-size:21px}.voucher-note{margin-top:3px;color:#80674f;font-size:12px}
.veil{position:absolute;inset:0;z-index:5;background:rgba(35,27,18,.23);display:flex;align-items:flex-end}.veil-hit{position:absolute;left:0;top:0;width:100%;height:100%}.drawer{position:relative;z-index:1;box-sizing:border-box;width:100%;background:#fcf8ef;color:#473c2c;border-radius:24px 24px 0 0;padding:20px 20px calc(20px + env(safe-area-inset-bottom));box-shadow:0 -6px 40px #35271520}.drawer-head,.row,.tiles{display:flex;align-items:center;gap:10px}.drawer-head,.row{justify-content:space-between}.drawer-head{font-size:21px;font-weight:700;margin-bottom:12px}.scroll{max-height:60vh}.scroll text{display:block}.row,.letter{padding:13px 0;border-bottom:1px solid #e7dfcf}.tiles{flex-wrap:wrap;margin:10px 0}.lead,.name{font-weight:650}.lead{font-size:18px;margin:12px 0}.hint,.paragraph{font-size:13px;line-height:1.65;margin:4px 0 9px;color:#746553}.title-group{padding:8px 0}.drawer button{margin:0;padding:8px 13px;font-size:13px;line-height:1.5;color:#493d2b;background:#efe5d1;border-radius:16px}.drawer button:after{border:none}.drawer button[disabled]{opacity:.55}.drawer .primary{background:#ffd16b;margin-top:12px;width:100%}
.links{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}.links .photo-link{margin:0}
.chest-box{display:flex;align-items:center;gap:14px;margin:4px 0 4px}.chest-img{width:96px;height:96px;flex-shrink:0;filter:drop-shadow(0 4px 4px #4a2a1238)}
.chest-img.ready{animation:chest-wiggle 1.2s ease-in-out infinite}.chest-side{flex:1;min-width:0}.chest-side .lead{margin:0 0 4px}
.streak{display:flex;justify-content:space-between;margin:14px 0 6px}.sdot{width:32px;height:32px;border-radius:50%;background:#efe5d1;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#a8957c}
.sdot.on{background:#f2b43a;color:#fff}.sdot.gift{border:2px dashed #e0703a;box-sizing:border-box}.sdot.gift.on{background:#e0703a;border-style:solid}
.task .tick{width:24px;height:24px;flex-shrink:0;border-radius:7px;border:2px solid #d8c7a8;text-align:center;line-height:22px;font-size:15px;font-weight:900;color:#fff;box-sizing:border-box}
.task.done .tick{background:#8fb46a;border-color:#8fb46a}.task.done .name{color:#a8957c;text-decoration:line-through}
.fest-card{display:flex;align-items:center;gap:10px;margin:12px 0 4px;padding:10px 12px;border-radius:14px;background:linear-gradient(90deg,#ffe0c2,#ffeed6);border:1.5px dashed #e0703a}
.fest-card.done{background:#f1ecdf;border-color:#c9b48f}.fest-img{width:52px;height:44px;flex-shrink:0}
.badges{display:flex;gap:8px;margin:6px 0 12px}.badge{flex:1;padding:10px 4px;border-radius:14px;background:#f1ecdf;display:flex;flex-direction:column;align-items:center}
.badge.got{background:linear-gradient(#fff1c2,#ffd98a)}.badge-n{font-size:20px!important;font-weight:900;color:#a8957c}.badge.got .badge-n{color:#a0581a}
.badge-name{font-size:13px;font-weight:800;color:#5a3f26}.badge-how{font-size:11px;color:#8a735b}
.prov{margin:6px 0 10px;padding:10px 12px;border-radius:14px;background:#f6ecda}
.prov-head{display:flex;align-items:center;gap:8px}.prov-head .name{flex:1}.prov-n{font-size:12px;color:#8a735b}
.drawer .claim{background:linear-gradient(#f6b84a,#e08a2a);color:#fff;font-weight:800}
.pstamps{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.pstamp{min-width:56px;padding:9px 8px;box-sizing:border-box;text-align:center;background:#fffdf6;color:#a04030;font-size:12px;font-weight:800;border:2px dotted #c9a27a;border-radius:3px;box-shadow:0 2px 4px #5a3f2320;transform:rotate(-1.5deg)}
.pstamp:nth-child(2n){transform:rotate(1.8deg)}
.pstamp.gold{background:linear-gradient(135deg,#fff3c2,#f2c45a);color:#7a4a10;border-color:#d8a030}
.pstamp.empty{background:transparent;color:#c9b48f;box-shadow:none}
.pstamp.fest{color:#b4452f;border-color:#e0703a}
@keyframes chest-wiggle{0%,60%,100%{transform:rotate(0)}70%{transform:rotate(-6deg) scale(1.05)}80%{transform:rotate(5deg) scale(1.05)}90%{transform:rotate(-2deg)}}
.photo-link{align-self:flex-start;margin:0 0 10px;padding:6px 12px!important;border-radius:14px!important;background:#fff2d8!important;color:#8a4a1c!important;font-size:13px!important;font-weight:800}

.shop-top,.shop-tabs{display:flex;align-items:center}.shop-top{justify-content:space-between;margin:0 0 14px}.shop-tabs{gap:3px;padding:3px;border-radius:20px;background:#efe3cb}.shop-tabs button{padding:6px 11px;border-radius:16px;background:transparent;font-size:13px;color:#735941}.shop-tabs button.selected{background:#fffaf0;color:#513b26;box-shadow:0 1px 4px #6a451728}.grass-balance{color:#4c6445;font-weight:700;font-size:14px}
.horn-pack{display:block;width:100%;margin:0 0 10px!important;background:#fff1cf!important;color:#6b4e2d!important}.shelf{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.merch{display:flex;flex-direction:column;align-items:stretch;border:1px solid #e9dbc0;border-radius:15px;overflow:hidden;background:#fffcf5;padding:8px 9px 10px}.merch-art{position:relative;height:89px;background:#faf4e7;border-radius:9px;overflow:hidden}.merch-art image{width:100%;height:100%}.owned{position:absolute;right:4px;bottom:4px;background:#f5ead5eb;color:#795b3e;border-radius:9px;padding:2px 5px;font-size:10px}.merch-name{margin:8px 1px 1px;font-size:15px;font-weight:700;color:#4f3929}.merch-note{font-size:11px;color:#806c56;margin:0 1px 7px}.merch button.merch-buy{background:#6b563e;color:#fff8e8;border-radius:9px;font-size:12px;padding:6px;align-self:stretch;margin-top:auto}.merch button[disabled]{background:#e5d9c6;color:#6a5949}
.house-items{display:flex;flex-direction:column}.house-items button.house-link{display:flex;align-items:center;gap:12px;padding:13px 5px;background:transparent;border-bottom:1px solid #e4d7c0;border-radius:0;text-align:left;color:#58422e}.house-link text:last-child{margin-left:auto}
.diary-sheet{margin:3px 1px 16px;padding:13px 16px;border:1px solid #eadcc6;border-radius:6px 16px 16px 6px;border-left:4px solid #d6a577;background:#fffdf7;box-shadow:0 3px 0 #f0e4cf}
.diary-head{display:flex;align-items:center;gap:9px;margin-bottom:8px;color:#775539}
.diary-sticker{width:33px;line-height:33px;border-radius:50%;background:#ffefcc;text-align:center;font-size:21px;transform:rotate(-8deg)}
.diary-date{font-size:13px;font-weight:600;letter-spacing:.5px}
.diary-day{margin-left:auto;padding:3px 9px;border-radius:12px;background:#edf1e1;color:#536746;font-size:12px}
.diary-body{color:#49382e;font-size:14px;line-height:25px;overflow-wrap:anywhere;white-space:pre-wrap;background:repeating-linear-gradient(transparent 0 24px,#f1e9d8 24px 25px)}
.diary-sign{text-align:right;margin-top:8px;font-size:13px;color:#805b40;overflow-wrap:anywhere}
.visits-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:9px;padding:12px 8px 18px}.visits-empty image{width:100px;height:85px;border-radius:15px}
.path{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.path-step{width:auto!important;min-width:0}.path-step.todo .path-img{opacity:.8;filter:none}.path-pic{height:80px}
</style>
