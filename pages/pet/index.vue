<template>
  <view class="pet-screen" :class="[$userSurface,{night,'in-loft':pet?.name && scene==='home'}]" @touchstart="nudge" @mousedown="nudge">
    <PetLoft v-if="pet?.name && scene==='home'" :pet="pet" :phase="lifePhase" :weather="pet.weather" :night="night" :speech="speech" :talk-open="talkOpen" :prompt-turn="promptTurn" @titles="openPanel('titles')" @talk="toggleTalk" @feeling="answerFeeling" :pose="greeting.pose" :pose-key="poseKey" :asleep="asleep" :away="!!pet.trip || !!pet.batch" :active="pageActive" :fun="fun" :playing="playing" @activity="activity" @rest="pauseTouch" @seek="onFun('seek')" @touch="petTouch" @tickle="onFun('tickle')" @wake="wake" @slide="playSlide" @gacha="onFurniture('gacha')" @find="onFind" @guest="meetVisitor(false)" @greet="meetVisitor(true)" @capture="at=>onFun('photo',loftShot(at))"/>
    <PetHabitat v-else-if="interactive" :home-backdrop="homeBackdrop" :key="background" :scene="background" :pet="pet" :taps="eggTaps" :playing="playing" :motion="motion" :pose="pose" :busy="busy" :due="due" :effect="effect" :speech="speech" :fullness="fullness" :mood="mood" :night="night" :asleep="asleep" :bedtime="bedtime" :stage="stage" :weather="pet?.weather||''" :find-spot="pet?.findSpot||''" :visitor="pet?.visitor||null" :mail-count="mailCount" :postman-seq="postmanSeq" :tool="tool" :server-now="serverNow" :command="command" :fun="fun" :shake="shakeSig" :active="pageActive" @knock="knock" @care="care" @activity="activity" @rest="pauseTouch" @speak="phrase++" @wake="wake" @furniture="onFurniture" @find="onFind" @guest="onGuest" @tiles="onTiles" @hint="toast" @say="onSay" @arriving="onArriving" @fun="onFun" :insets="insets"/>
    <image webp v-else-if="!backdropFailed" :key="background" @error="backdropFailed=true" class="room" :src="asset(background)" mode="aspectFill" />
    <view v-if="!pet?.name || scene!=='home'" class="shade"/>
    <view class="header" role="navigation" aria-label="袋鼠小窝">
      <view class="room-title"><button class="back" aria-label="返回" @click="back"><k-icon legacy name="chevron-left" :size="20"/></button><view class="identity"><text class="heading">{{ heading }}</text></view>
        <button v-if="pet?.name" class="sound-btn" :aria-label="muted?'打开声音':'关掉声音'" @click="toggleSound"><k-icon legacy :name="muted?'volume-x':'volume-2'" :size="17" color="#67452d"/></button></view>
      <view v-if="pet?.name && scene==='home' && !panel" class="vitals">
        <view v-for="stat in stats" :key="stat.key" class="stat" :class="'stat-'+stat.key">
          <text>{{ stat.label }}</text><view class="track"><view class="fill" :style="{width:stat.percent+'%'}"/></view><text class="score">{{ stat.value }}</text>
        </view>
      </view>
      <view v-if="pet?.name && scene==='farm'" class="farm-chips"><text class="chip">☘ 幸运草 {{ pet.grass||0 }}</text><text class="chip">种子 {{ pet.seeds||0 }} 包</text></view>
      <text v-if="pet?.name && ['farm','bath','tree','unpack'].includes(scene)" class="scene-care">{{ sceneCare }}</text>
    </view>
    <template v-if="pet">
      <view v-if="scene==='tree' && effect" class="drops">﹒﹒﹒</view>
      <button v-if="showBag" class="bag-object" aria-label="打开旅行行囊" @click="unpack"><image webp :src="asset('bag')" mode="aspectFit"/></button>
      <view v-if="roomControls && travelling && !motion" class="travel-note">
        <text class="note-city">在{{ pet.trip.city }}探路</text><text>还有 {{ remaining.hours }} 小时 {{ remaining.minutes }} 分</text>
        <text class="note-sign">来自 {{ pet.name }}</text>
      </view>
      <view v-if="scene==='unpack' && pet.batch" class="floor-finds">
        <button v-for="(item,i) in pet.batch" :key="i" @click="openFind(pet.batch,i)"><image webp :src="asset(pictures[item.kind] || 'book')" mode="aspectFit"/><text>{{ category[item.kind] }}</text></button>
        <view v-if="pet.tripSeeds" class="seed-find"><image webp :src="asset('game/seed')" mode="aspectFit"/><text>种子 ×{{ pet.tripSeeds }} · 已放进农场</text></view>
        <view v-if="pet.tripTickets" class="seed-find"><image webp :src="asset('game/ticket')" mode="aspectFit"/><text>扭蛋券 ×{{ pet.tripTickets }} · 去扭蛋机扭一个</text></view>
      </view>
      <view class="dock" v-if="!panel && !viewItems.length && !posterItem">
        <text class="caption" v-if="caption && (!roomControls || motion || playing || fun)">{{ caption }}</text>
        <view v-if="!pet.name" class="actions"><button v-if="eggTaps<3" @click="knock">{{ eggTaps ? '再敲一下' : '轻轻碰一碰' }}</button><template v-else><input class="name-input" v-model="name" maxlength="12" placeholder="给它起名 · 最多6个字" /><button :disabled="busy" @click="adopt">认领</button></template></view>
        <view v-else-if="playing" class="actions"><button @click="stopPlay">结束互动</button></view>
        <view v-else-if="fun" class="actions"><button @click="fun=''">{{ fun==='photo'?'拍好了':'不玩了' }}</button></view>
        <view v-else-if="scene==='unpack'" class="actions"><button @click="action('collect')">收进收藏册</button></view>
        <view v-else-if="scene==='feed' || scene==='bath'" class="actions"><button :disabled="busy || effect" @click="care(scene)">{{ scene==='feed'?'喂一片苹果':'洗个泡泡澡' }} · 2 草</button><button @click="goHome">回客厅</button></view>
        <view v-else-if="scene==='farm'" class="farm-tools">
          <button v-for="t in farmTools" :key="t.key" class="farm-tool" :class="{on:tool===t.key}" :aria-label="t.label" @click="pickTool(t.key)"><image webp class="farm-tool-img" :src="t.src" mode="aspectFit"/><text>{{ t.label }}</text><text v-if="t.key==='seed'" class="tool-n">{{ pet.seeds||0 }}</text></button>
          <button class="farm-tool farm-pond" aria-label="去池塘钓鱼" @click="openFish"><image webp class="farm-tool-img" :src="asset('game/fish-crucian')" mode="aspectFit"/><text>钓鱼</text></button>
          <button class="farm-tool farm-home" @click="goHome"><text class="farm-home-arrow">‹</text><text>回家</text></button>
        </view>
        <view v-else-if="scene==='visit' || scene==='tree'" class="actions"><button v-if="scene==='tree'" @click="action('water',{target:peerId})">给树浇水</button><button v-else @click="leaveNote">留句暗号 · 2 草</button><button @click="goHome">回家</button></view>
        <template v-else-if="roomControls && !motion">
        <!-- 12-06 照顾袋鼠的一排（吃饭 / 咖啡 / 洗澡 / 哄睡），从右边挪到底下，房子整栋露出来 -->
        <view class="care-row room-shelf">
          <button v-for="st in sideTools" :key="st[0]" :id="'home-'+st[0]" :aria-label="st[2]" class="side-tool t-pet-home-tools t-M-pet-index-L46" :disabled="st[0]==='meal' && !!(pet.trip || pet.batch)" @click="sideAction(st[0])">
            <image class="shelf-icon" :src="asset('shelf/'+st[0])" mode="aspectFit"/><text>{{ st[2] }}</text>
          </button>
        </view>
        <view class="journey-nav">
          <button class="nav-round t-pet-home-visits t-M-pet-index-L51" aria-label="串门" @click="openPanel('visits')"><k-icon legacy name="heart-handshake" :size="24"/><text>串门</text><view v-if="hasMail" class="mail-dot"/></button>
          <button class="trip-button" :aria-label="tripLabel" @click="tripAction"><k-icon legacy :name="tripIcon" :size="28" color="#fff8ec"/><text>{{ tripLabel }}</text></button>
          <button class="nav-round" :class="{'mail-nudge':mailNudge}" :aria-label="mailCount?'信箱里有 '+mailCount+' 封新信':'信箱'" @click="mailOpen=true"><k-icon legacy name="inbox" :size="24"/><text>邮筒</text><text v-if="mailCount" class="mail-count">{{ mailCount>9?'9+':mailCount }}</text></button>
        </view>
        </template>
      </view>
      <view v-if="meeting" class="visit-curtain" @click="leaveGuest" @touchmove.stop.prevent>
        <view class="visitor-note" role="dialog" :aria-label="meeting.name" @click.stop>
          <image v-if="!meeting.failed" class="visitor-art" webp :src="meeting.src" mode="aspectFit" @error="meeting.failed=true"/>
          <text v-else class="visitor-face">{{ meeting.table?'🍪':'🐰' }}</text>
          <text class="visitor-name">{{ meeting.name }}</text>
          <text class="visitor-line">{{ meeting.line }}</text>
          <text v-if="meeting.receipt" class="visitor-gift">🎁 {{ meeting.receipt }}</text>
          <button class="visitor-yes" :disabled="busy" @click="receiveGuest">{{ meeting.receipt ? '下次再来呀' : meeting.table ? '打个招呼' : '收下礼物' }}</button>
          <button v-if="!meeting.receipt" :disabled="busy" class="visitor-later" @click="leaveGuest">一会儿再来</button>
        </view>
      </view>
      <PetMail v-if="mailOpen" :mail="pet.mail||[]" :failed="mailFail" @open="openLetter" @close="mailOpen=false" @album="toAlbum"/>
      <PetDrawer v-if="panel" :key="panel" :panel="panel" :pet="pet" :album="album" :more="more" :loading-album="loadingAlbum" :care-turn="visitTurn" :travel-message="sceneWord('away')" :horn-selected="hornSelected" :horn-shopping="hornShopping" @buy-horn="buyHorn" :diary-entries="diaryEntries" :diary-busy="diaryBusy" :diary-error="diaryError" :diary-more="diaryMore" @diary="fetchDiary" @horn="packHorn" @care-tool="sideAction" @close="panel=''" @panel="openPanel" @action="action" @scene="openScene" @play="play" @farm="goFarm" @find="i=>openFind(album,i)" @more="fetchAlbum(true)" @visit="visit" @tree="openTree" @serve="serveSnack" @photos="openPhotos" @task="doTask" @chest="openChest" @fish="openFish"/>
      <!-- 11-30「还有什么能增加游戏的东西」：厨房、池塘钓鱼、去旅伴家串门 -->
      <PetKitchen v-if="kitchenOpen" :pet="pet" :message="mealThanks || sceneWord('meal')" :result="cookResult" @simple-meal="simpleMeal" @set-table="mealTable" :active="pageActive" @close="kitchenOpen=false" @gift="kitchenGift" @cook="finishCook" @eat="eatDish" @serve="serveFromKitchen"/>
      <PetFish :message="careLine('fish',visitTurn)" v-if="fishOpen" :pet="pet" :result="fishResult" @close="fishOpen=false" @reel="finishFish"/>
      <PetVisit v-if="visitOpen && visitPeer" ref="visitRef" :peer="visitPeer" :message="careLine('visit',visitTurn)" :info="peer" :pet="pet" @close="closeVisit" @help="helpPeer" @present="presentPeer" @note="notePeer" @tree="visitTree"/>
      <!-- 11-30 小游戏：果园接苹果、扭蛋机 -->
      <PetGacha :message="careLine('gacha',visitTurn)" v-if="gachaOpen" :pet="pet" :fail-seq="gachaFail" @close="gachaOpen=false" @spin="spinGacha"/>
      <!-- 11-30 夜：跳绳、天气小互动（踩水坑 / 堆雪人）、袋鼠写真 -->
      <PetYard v-if="yardOpen" kind="puddle" :falling="pet.yard==='rain'" :night="nightHours" :result="yardResult" @close="yardOpen=false" @finish="finishYard" @restart="yardResult=null"/>
      <PetPhoto v-if="photosOpen" :photos="pet.photos||[]" :stage="stage" :name="pet.name" :focus="photoFocus" @close="photosOpen=false" @remove="removePhoto"/>
      <PetFind v-if="viewItems.length" :items="viewItems" :index="itemIndex" :pet="pet" @close="viewItems=[]" @step="i=>itemIndex=i" @poster="beginPoster" @use="useFind" @open-link="openLink"/>
      <view v-if="posterItem" class="poster">
        <view class="poster-head"><button @click="posterItem=null">‹ 返回</button><text>我也去了</text></view>
        <image webp v-if="posterUrl" class="preview" :src="posterUrl" mode="aspectFit" />
        <template v-else><image webp class="preview" :src="portrait || asset('postcard')" mode="aspectFit" />
          <view class="actions"><button @click="avatarPhoto">用微信头像</button><button @click="choosePhoto">选一张照片</button><button @click="cutout=!cutout">抠图 {{ cutout?'开':'关' }}</button></view>
          <text class="hint">纯色背景的人像抠图效果更好。</text></template>
        <view class="actions"><button v-if="!posterUrl" :disabled="!portrait || busy" @click="generate">生成海报</button><template v-else><button @click="posterUrl=''">重新制作</button><button @click="save">保存海报</button><button @click="preview">预览分享</button></template></view>
      </view>
    </template>
    <view v-else class="dock"><text class="caption">{{ error || '正在打开小窝…' }}</text><button v-if="error" @click="refresh">重新打开</button></view>
  </view>
</template>
<script setup>
import {computed,ref,watch,nextTick,getCurrentInstance} from 'vue'
import {onShow,onHide,onUnload,onBackPress} from '@dcloudio/uni-app'
import {get,post,getToken} from '@/common/request.js'
import {absUrl} from '@/common/upload.js'
import {canOpenLead} from './lead-access.js'
import {experience} from '@/common/experience.js'
import {asset,homeBackdrop,category,wishes,pictures,giftText,giftLabel,dishNames,look} from './catalog.js'
import {play as sfx,startMusic,stopMusic,isMuted,toggleMuted,destroyAll,preload} from './sound.js'
import {makePoster,savePoster} from './poster.js'
import PetHabitat from './PetHabitat.vue'
import PetYard from './PetYard.vue'
import PetLoft from './PetLoft.vue'
import {careLine,setting} from './care-voice.js'
import {diaryCalendar} from './diary-calendar.js'
import {companionKey,startVisit,welcomeQueue,touchLine,rememberFeeling,rememberAction,feelingAnswer,welcomeLine,feelingScene,travelLine,readingTime} from './companion-voice.js'
import PetDrawer from './PetDrawer.vue'
import PetFind from './PetFind.vue'
import PetMail from './PetMail.vue'
import PetGacha from './PetGacha.vue'
import PetPhoto from './PetPhoto.vue'
import PetKitchen from './PetKitchen.vue'
import PetFish from './PetFish.vue'
import PetVisit from './PetVisit.vue'

const endpoint='/app/travel-pet'
const pet=ref(null),error=ref(''),busy=ref(false),scene=ref('home'),panel=ref('')
const motion=ref(''),effect=ref(false),playing=ref(''),seconds=ref(0),pose=ref('idle')
const eggTaps=ref(0),name=ref(''),peerId=ref(0)
// 11-30 夜：在房子里玩的「抛点心」「拍照」（toss / photo）
const fun=ref('')
const viewItems=ref([]),itemIndex=ref(0),album=ref([]),more=ref(false),loadingAlbum=ref(false)
const posterItem=ref(null),posterUrl=ref(''),portrait=ref(''),cutout=ref(true)
const now=ref(Date.now()),clockOffset=ref(0)
const phrase=ref(0)
const sideTools=[['meal','utensils','吃饭'],['diary','book-open','日记'],['shop','shopping-bag','商店'],['house','house','小窝']]
let tick,activeMs=0,lastActivity=0,effectTimer,motionTimers=[],alive=true,accountToken='',epoch=0
const serverNow=computed(()=>now.value+clockOffset.value)
const due=computed(()=>!!pet.value?.trip && pet.value.trip.due<=serverNow.value)
const travelling=computed(()=>!!pet.value?.trip && !due.value)
const remaining=computed(()=>{
  const mins=travelling.value?Math.ceil((pet.value.trip.due-serverNow.value)/60000):0
  return {hours:Math.floor(mins/60),minutes:mins%60}
})
const roomControls=computed(()=>pet.value?.name && scene.value==='home' && !panel.value && !posterItem.value && !viewItems.value.length)
const hasMail=computed(()=>pet.value?.met || pet.value?.peers?.some(p=>p.state==='pending' && p.sender!==pet.value.userId))
const tripLabel=computed(()=>travelling.value?remaining.value.hours+'时'+remaining.value.minutes+'分':due.value||pet.value?.batch?'拆行囊':'出发')
const tripIcon=computed(()=>travelling.value?'timer':due.value||pet.value?.batch?'backpack':'compass')
// 出发：先选去小农场还是去旅行（11-29）
function tripAction(){if(due.value||pet.value.batch)unpack();else openPanel(travelling.value?'travel':'go')}
function sideAction(key){
  asleep.value=false
  if(key==='meal'){openKitchen();return}
  if(key==='rainbow'){panel.value='';onFun('rainbow');return}
  if(key==='puddle'){
    if(!['rain','puddle'].includes(pet.value.yard) || pet.value.trip || pet.value.batch){toast('等小窝门前有水坑、袋鼠也在家时再来');return}
    panel.value='';yardResult.value=null;yardOpen.value=true;return
  }
  if(['bath','tuck'].includes(key)){
    if(pet.value.trip||pet.value.batch){toast('等袋鼠回家再照顾它');return}
    panel.value=''
    if(key==='bath')openScene('bath')
    else {tuckIn(true);if(pet.value.bedtime && !pet.value.tuckedTonight)onFun('tuck')}
    return
  }
  openPanel(key)
}
async function simpleMeal(kind){
  if(!['feed','coffee'].includes(kind) || busy.value)return
  if(await action(kind,{},true))toast(kind==='feed'?'苹果吃好了':'热饮喝好了')
}
function mealTable(){
  kitchenOpen.value=false
  if(pet.value.table)plateHint()
  else openServe()
}
// 大房子（11-29 晚）：家具交给页面的事、信箱、藏着的幸运草、敲门的客人
// 页面在前台吗：切到后台（onHide）到回来（onShow）之间是 false，房子和厨房用它暂停动画、计时
const pageActive=ref(true)
const command=ref(null),mailOpen=ref(false),mailFail=ref(0),postmanSeq=ref(0)
const mailCount=computed(()=>pet.value?.mail?.length||0)
// 12-06：房子里门口的信箱去掉了，新信到了就让右下角的「信箱」按钮跳两下
const mailNudge=ref(false)
watch(postmanSeq,(v,o)=>{if(v>(o||0)){mailNudge.value=false;setTimeout(()=>{mailNudge.value=true;setTimeout(()=>mailNudge.value=false,1400)},30)}})
const FIND_PLACE={sofa:'沙发垫底下',bed:'枕头底下',books:'书架上',rug:'地毯下面'}
// 11-30：原来「更多」里的六样都在房子里点：书架=旅行足迹、床头柜=心情日记、草罐子=账本、行囊=商店；12-06 起楼上走廊的成长墙=成长、称号墙=称号
const ROOM_BOOKS=['album','diary','grass','shop','growth','titles']
function onFurniture(key){
  if(key==='mailbox'){mailOpen.value=true;return}
  if(key==='gacha'){asleep.value=false;gachaOpen.value=true;return}
  if(key==='serve'){openServe();return}
  if(key==='plate'){plateHint();return}
  if(key==='greet'){greetGuest();return}
  if(key==='wardrobe'){openPanel('dress');return}
  if(key==='door'){tripAction();return}
  if(key==='kitchen'){openKitchen();return}
  if(ROOM_BOOKS.includes(key))openPanel(key)
}
async function onFind(spot){
  const before=pet.value.grass
  if(await action('find',{value:spot},true))toast('在'+(FIND_PLACE[spot]||'家里')+'摸到 '+(pet.value.grass-before)+' 棵幸运草！')
}
// 先见面，再由主人决定何时收礼。打开或收起卡片不消费来访。
const meeting=ref(null)
function meetVisitor(table){
  const g=table?pet.value?.table:pet.value?.visitor
  if(!g || (table && !g.guest))return
  toggleTalk(false)
  meeting.value={table,stamp:table?g.arriveAt:g.at,name:table?g.name||'小客人':g.from||'兔子邻居',
    src:asset(table?'game/guest-'+g.guest:'game/neighbor'),
    line:table?'闻到点心香，我就跑来啦。一起坐一会儿吧！':g.line||'今天路过小窝，给你带了一份小礼物。'}
}
function leaveGuest(){if(!busy.value)meeting.value=null}
async function receiveGuest(){
  const card=meeting.value
  if(!card || busy.value)return
  if(card.receipt){leaveGuest();return}
  const g=card.table?pet.value?.table:pet.value?.visitor
  if(!g || (card.table?g.arriveAt:g.at)!==card.stamp || accountToken!==getToken()){leaveGuest();return}
  if(!await action(card.table?'greetGuest':'visitor',{},true) || meeting.value!==card)return
  const gift=card.table?pet.value.lastGuest:g
  card.line=card.table && gift?.line || '见到你真好！下回我还要来串门。'
  card.receipt=gift?'收到'+giftLabel(gift.gift,gift.n):'已打招呼'
}
async function onGuest(){
  const g=pet.value.visitor;if(!g)return
  // 等客人说完话、关上门再告诉收到了什么（不挡住客人的话）
  if(await action('visitor',{},true))setTimeout(()=>toast((g.from||'邻居')+'送来'+giftLabel(g.gift,g.n)),2500)
}
function toAlbum(){mailOpen.value=false;openPanel('album')}
// ---------- 11-30 小游戏（主人：「做成那种小游戏，增加点交互性、动画效果」） ----------
// 扭蛋机：每天免费 1 次，之后用扭蛋券
const gachaOpen=ref(false),gachaFail=ref(0)
async function spinGacha(){if(!await action('gacha',{},true))gachaFail.value++}
const shakeSig=ref(null),photosOpen=ref(false),photoFocus=ref(0)
const yardOpen=ref(false),yardResult=ref(null)
async function finishYard(){
  if(pet.value.puddleDone){yardResult.value={rewarded:false};return}
  yardResult.value={pending:true}
  await idle()
  const before=pet.value.grass,ok=await action('puddle',{},true)
  yardResult.value=ok?{rewarded:true,grass:pet.value.grass-before}:{failed:true,why:failWhy}
}
const FUN_GAMES=['photo','hide']
// 小窝写真记下按快门时袋鼠站在哪（脚底，占小窝画面的百分比）；拿不到位置时用楼下中间
function loftShot(at){
  const n=(v,d)=>{v=Number(v);return Number.isFinite(v)?Math.round(Math.min(100,Math.max(0,v))*10)/10:d}
  return 'happy|'+n(at?.x,53)+'|'+n(at?.y,85)+'|50|loft'
}
function startFun(kind){
  if(pet.value.trip||pet.value.batch){toast('等袋鼠回家，再一起玩');return}
  panel.value='';scene.value='home';asleep.value=false;fun.value=kind
}
function openPhotos(at){photoFocus.value=at||0;panel.value='';photosOpen.value=true}
async function removePhoto(at){await idle();if(await action('unphoto',{value:String(at)},true))toast('删掉了')}
// 12-06 两层小楼一屏看全：量出上面状态条、下面按钮占多高，房子放在中间那块（量到之前先用大概的数）。
// 只在平常的样子下量（玩小游戏、出门回家时底下换成别的按钮，不跟着变，免得房子跳来跳去）
const insets=ref({top:150,bottom:190})
const instance=getCurrentInstance()
const restLayout=computed(()=>!!pet.value?.name && !!roomControls.value && !motion.value && !playing.value && !fun.value)
function measureInsets(){
  nextTick(()=>setTimeout(()=>{
    if(!alive||!restLayout.value)return
    uni.createSelectorQuery().in(instance.proxy).select('.pet-screen').boundingClientRect().select('.vitals').boundingClientRect().select('.dock').boundingClientRect().exec(r=>{
      const [s,v,d]=r||[]
      if(!s?.height||!v?.height||!d?.height)return
      const top=Math.round(v.bottom-s.top+6),bottom=Math.round(s.bottom-d.top)
      if(top>40 && bottom>60 && (Math.abs(top-insets.value.top)>2||Math.abs(bottom-insets.value.bottom)>2))insets.value={top,bottom}
    })
  },80))
}
watch(restLayout,v=>{if(v)measureInsets()},{immediate:true})
watch(()=>[pet.value?.tasks?1:0,pet.value?.growth?1:0,pet.value?.fullness!=null].join(),()=>{if(restLayout.value)measureInsets()})
async function onFun(kind,value){
  const p=pet.value;if(!p?.name)return
  if(kind==='photos'){openPhotos(0);return}
  await idle()
  if(kind==='photo'){if(await action('photo',{value},true)){const ph=pet.value.photos?.[0];if(ph)openPhotos(ph.at)}return}
  if(kind==='seek'){fun.value='';const g=p.grass;if(await action('seek',{},true)){const n=pet.value.grass-g;toast(n>0?'找到啦！幸运草 +'+n+'，亲密 +1':'找到啦！今天的捉迷藏奖励领完了')}return}
  if(kind==='toss'){if((p.tossLeft??5)>0 && await action('toss',{value:'hit'},true))toast('接住啦！饱腹 +4'+((pet.value.tossLeft??0)>0?'':'，今天吃饱啦'));return}
  if(kind==='tickle'){if(!p.tickled && await action('tickle',{},true))toast('笑得好开心，亲密 +1');return}
  if(kind==='rainbow'){if(!p.rainbowDone && await action('rainbow',{},true))toast('对着彩虹许了个愿，幸运草 +1');return}
  if(kind==='tuck' && !p.tuckedTonight && await action('tuck',{},true)){
    const t=pet.value.lastTuck||{}
    toast(t.grass?'连着哄睡 '+t.streak+' 晚，幸运草 +'+t.grass:t.streak>1?'连着哄睡 '+t.streak+' 晚啦':'晚安！连着哄睡 3 晚有奖励')
  }
}
// 摇一摇手机：在家袋鼠被晃晕；在农场果树掉苹果（每天一次）。只在这一页开着、没打开别的层时听
let shakeOn=false,lastShake=0,accPrev=null,accHits=[]
function onAcc(a){
  if(!a||a.x==null)return
  const t=Date.now()
  if(accPrev){
    const d=Math.abs(a.x-accPrev.x)+Math.abs(a.y-accPrev.y)+Math.abs(a.z-accPrev.z)
    if(d>1.6){accHits=accHits.filter(v=>t-v<1000);accHits.push(t);if(accHits.length>=3){accHits=[];onShake()}}
  }
  accPrev={x:a.x,y:a.y,z:a.z}
}
function onMotion(e){const a=e.accelerationIncludingGravity;if(a && a.x!=null)onAcc({x:a.x/9.8,y:(a.y||0)/9.8,z:(a.z||0)/9.8})}
function startShake(){
  if(shakeOn)return
  shakeOn=true;accPrev=null;accHits=[]
  // #ifdef MP-WEIXIN
  wx.onAccelerometerChange(onAcc);wx.startAccelerometer({interval:'ui',fail(){}})
  // #endif
  // #ifdef H5
  window.addEventListener('devicemotion',onMotion)
  // #endif
  // 测试用：模拟器、电脑上没法真摇手机
  try{getApp().$petShake=onShake}catch(e){}
}
function stopShake(){
  if(!shakeOn)return
  shakeOn=false
  // #ifdef MP-WEIXIN
  wx.offAccelerometerChange(onAcc);wx.stopAccelerometer({fail(){}})
  // #endif
  // #ifdef H5
  window.removeEventListener('devicemotion',onMotion)
  // #endif
}
async function onShake(){
  const t=Date.now(),p=pet.value
  if(t-lastShake<1800||!p?.name||p.trip||p.batch||busy.value)return
  if(panel.value||motion.value||playing.value||fun.value||gachaOpen.value||photosOpen.value||mailOpen.value||viewItems.value.length||posterItem.value||kitchenOpen.value||fishOpen.value||visitOpen.value)return
  lastShake=t
  if(scene.value==='farm'){
    if(p.fruitShaken){shakeSig.value={seq:t,kind:'leaf'};toast('今天的苹果已经摇下来啦，明天再来摇');return}
    if(await action('shakeFruit',{},true)){const n=pet.value.lastFruit?.n||3;shakeSig.value={seq:t,kind:'fruit',n};toast('果树掉下 '+n+' 个苹果，点一下捡起来！')}
    return
  }
  if(scene.value==='home'){asleep.value=false;nudge();shakeSig.value={seq:t,kind:'dizzy'}}
}
// 招待小客人：冰箱里拿点心摆上桌；客人到了坐在餐桌右边，点它打招呼收回礼
const SNACK_NAMES={cookie:'坚果饼干',pie:'苹果派',berry:'一碗莓果'}
function minutesUntil(at){return Math.max(1,Math.ceil((at-serverNow.value)/60000))}
function plateHint(){
  const t=pet.value.table;if(!t)return
  if(t.guest){greetGuest();return}
  toast('点心摆好啦，小客人大约 '+minutesUntil(t.arriveAt)+' 分钟后到')
}
function openServe(){
  const t=pet.value.table
  if(t){if(t.guest)toast(t.name+'正在吃点心，去打个招呼吧');else plateHint();return}
  openPanel('serve')
}
async function serveSnack(kind){
  // 先看桌上有没有空、今天还能不能摆，再去拿（和服务器同样的规矩）
  const p=pet.value
  if(p.table){toast(p.table.guest?p.table.name+'正在吃点心，等它吃完再摆':'桌上已经摆着点心了，等小客人来吃完吧');return}
  if((p.serveLeft??3)<=0){toast('今天已经招待 3 回啦，明天再摆吧');return}
  if(await action('serve',{value:kind},true)){
    panel.value='';kitchenOpen.value=false;sfx('pop',{volume:.5})
    const t=pet.value.table,name=kind.startsWith('dish:')?dishNames[kind.slice(5)]:SNACK_NAMES[kind]
    toast((name||'点心')+'摆上桌啦，'+(t?'大约 '+minutesUntil(t.arriveAt)+' 分钟后':'过一会儿')+'有小客人来')
  }
}
// ---------- 11-30「还有什么能增加游戏的东西」（8 样全选） ----------
// 每日小任务：做完 3 个开宝箱；「去做」直接带到那件事
const chestReady=computed(()=>!!pet.value && !pet.value.chestOpened && (pet.value.tasksDone||0)>=3)
const taskLabel=computed(()=>{const p=pet.value;return p.chestOpened?'今天的宝箱开过啦':chestReady.value?'宝箱能开啦！':'今日小任务 '+(p.tasksDone||0)+' / 3'})
async function openChest(){
  if(!await action('chest',{},true))return
  const c=pet.value.lastChest||{}
  sfx('chest');try{uni.vibrateShort({type:'heavy',fail(){}})}catch(e){}
  toast('宝箱里有 '+(c.grass||0)+' 棵幸运草、'+(c.tickets||1)+' 张扭蛋券'+(c.week?'，连着 7 天的大礼！':''))
}
function doTask(key){
  const p=pet.value;panel.value=''
  const home=['bath','photo','seek','tickle','feed']
  if(home.includes(key) && (p.trip||p.batch)){toast('等袋鼠回家再做这个任务');return}
  if(key==='feed'){openKitchen();return}
  if(key==='bath'){sideAction('bath');return}
  if(key==='photo'){startFun('photo');return}
  if(key==='seek'){startFun('hide');return}
  if(key==='guest'){openKitchen();return}
  if(key==='cook'){openKitchen();return}
  if(key==='fish'){openFish();return}
  if(key==='gacha'){gachaOpen.value=true;return}
  if(key==='tickle'){scene.value='home';toast('在袋鼠肚子上来回划一划，它最怕痒啦')}
}
// 厨房：炉子点开；见面礼、做菜（火候小游戏的结果交给服务器）、喂它吃
const kitchenOpen=ref(false),cookResult=ref(null)
function openKitchen(){mealThanks.value='';asleep.value=false;panel.value='';cookResult.value=null;kitchenOpen.value=true}
async function kitchenGift(){if(await action('kitchenGift',{},true)){sfx('pop');toast('见面礼收好啦，做第一道菜吧')}}
async function finishCook(dish,quality){
  cookResult.value={pending:true}
  await idle()
  const ok=await action('cook',{value:dish+'|'+quality},true)
  cookResult.value=ok?{...(pet.value.lastCook||{dish,name:dishNames[dish],quality})}:{failed:true}
}
async function eatDish(dish){
  const before=fullness.value
  if(await action('eat',{value:dish},true)){
    sfx('yum');kitchenOpen.value=false;scene.value='home'
    toast('吃了'+(dishNames[dish]||'你做的菜')+'，香得把盘子都舔干净了！饱腹 '+before+' → '+fullness.value)
  }
}
function serveFromKitchen(kind){serveSnack(kind)}
// 池塘钓鱼：浮漂沉下去到点收竿用了几毫秒交给服务器，服务器决定钓到什么
const fishOpen=ref(false),fishResult=ref(null)
function openFish(){
  if(pet.value.trip||pet.value.batch){toast('等袋鼠回家，再一起去池塘钓鱼');return}
  asleep.value=false;panel.value='';fishResult.value=null;fishOpen.value=true
}
async function finishFish(react){
  fishResult.value={pending:true}
  await idle()
  const ok=await action('fish',{value:String(react)},true)
  fishResult.value=ok?{...(pet.value.lastFish||{})}:{failed:true}
}
// 去旅伴家串门：服务器把 TA 小窝的样子一起带回来；浇水、留礼物、留暗号都寄进 TA 的信箱
const visitOpen=ref(false),visitPeer=ref(null),visitRef=ref(null)
function closeVisit(){visitOpen.value=false;visitPeer.value=null;peerId.value=0}
function visitTree(){const id=peerId.value;visitOpen.value=false;peerId.value=id;scene.value='tree'}
async function helpPeer(){
  const g=pet.value.grass
  if(await action('help',{target:peerId.value},true)){visitRef.value?.done('help');toast('帮 TA 的地浇了水，幸运草 +'+(pet.value.grass-g))}
}
async function presentPeer(kind){
  if(await action('present',{target:peerId.value,value:kind},true)){visitRef.value?.done('present');toast('礼物放进 TA 的信箱啦，TA 打开小窝就能拆')}
}
async function notePeer(text){
  if(await action('note',{target:peerId.value,value:text},true)){visitRef.value?.done('note');toast('暗号写在友谊树上，也寄进了 TA 的信箱')}
}
// 声音：音效 + 轻轻的背景音乐，头上的小喇叭一键关掉（记在手机里）
const muted=ref(isMuted())
function toggleSound(){muted.value=toggleMuted();if(!muted.value){startMusic();sfx('ding',{volume:.5})}}
const SFX={feed:'eat',coffee:'eat',toss:'eat',bath:'splash',touch:'giggle',chest:'chest',stampSet:'stamp2',kitchenGift:'pop',catch:'ding',reap:'pop',harvest:'pop',checkin:'ding',
  greetGuest:'ding',visitor:'pop',gacha:'gacha',find:'ding',shakeFruit:'pop',water:'splash',adopt:'ding',buy:'pop',wear:'pop',unpack:'pop',collect:'page',seek:'giggle',rainbow:'ding',tuck:'page',puddle:'splash',snowman:'pop'}
async function greetGuest(){
  const t=pet.value.table;if(!t?.guest)return
  if(await action('greetGuest',{},true)){
    const g=pet.value.lastGuest
    if(g)setTimeout(()=>toast((g.name||'小客人')+'送来'+giftLabel(g.gift,g.n)+(g.fav?'（吃到最爱的点心啦）':'')),2600)
  }
}
// 页面开着时客人到了：到点刷新一下，让客人从前门蹦进来
let guestTimer=0
// 每次拿到新数据都重新算（从别的页面回来、刷新后也会接上）
watch(pet,()=>{
  clearTimeout(guestTimer)
  const t=pet.value?.table,at=t?.arriveAt
  if(!at || t.guest)return
  const wait=at-serverNow.value+800
  if(wait>16*60000)return
  guestTimer=setTimeout(function due(){if(!alive)return;if(busy.value){guestTimer=setTimeout(due,1500);return}refresh()},Math.max(500,wait))
})
// 袋鼠自己找事做时说的话（盖过平时轮换的那几句，说 3 秒）
const said=ref('');let saidTimer=0
function onSay(text){said.value=text;clearTimeout(saidTimer);saidTimer=setTimeout(()=>said.value='',3200)}
// 小客人正从前门蹦进来：等它坐稳了，袋鼠再提醒去打招呼
const guestArriving=ref(false)
function onArriving(v){guestArriving.value=!!v}
watch(()=>pet.value?.table?.guest,g=>{if(!g)guestArriving.value=false})
// 先等手上的事办完再拆（不然会被当成拆失败、把正在拆的信收起来）
async function openLetter(m){await idle();if(!await action('mail',{target:m.id},true))mailFail.value++}
// 邮差：有新信（编号比上次看到的大）就在家里演一遍邮差送信
function checkMail(data){
  const ids=(data.mail||[]).map(m=>m.id),top=ids.length?Math.max(...ids):0,key='kangaroo:mail-seen:'+(data.userId||'')
  let seen=0;try{seen=Number(uni.getStorageSync(key))||0}catch(e){}
  // 等家里的画面摆好再让邮差进门
  if(top>seen){try{uni.setStorageSync(key,top)}catch(e){}setTimeout(()=>{if(alive)postmanSeq.value++},1500)}
}
// 长大：宝宝 → 少年 → 成年（服务器算好；旧服务器没有时按少年处理）
const growth=computed(()=>pet.value?.name?pet.value.growth:null)
const stage=computed(()=>growth.value?.stage??1)
// 12-01 袋鼠按年龄换样子：告诉画图的地方现在是宝宝、少年还是成年（小窝、小游戏、照片、海报都按它取图）
watch(stage,v=>{look.value=v},{immediate:true})
// 点上面的「少年」那一条：直接打开门框身高尺那一页（长高 + 等级）
function growInfo(){if(growth.value)openPanel('growth')}
// 睡觉：每次进小窝都在小床上睡，点一下伸懒腰醒来；晚上 22 点到早上 7 点，45 秒没人理它会自己回小床睡
const asleep=ref(false),bedtime=ref('now')
let lastPoke=Date.now()
const nightHours=computed(()=>{const h=pet.value?.hour??new Date(now.value).getHours();return h>=22||h<7})
function nudge(){lastPoke=Date.now()}
function wake(){asleep.value=false;nudge();phrase.value++}
function tuckIn(walk){
  // 只在家里、袋鼠在家、没有别的事时才睡
  const p=pet.value
  if(p?.name && !p.trip && !p.batch && scene.value==='home' && !panel.value && !motion.value && !playing.value && !fun.value && !photosOpen.value && !yardOpen.value && !kitchenOpen.value && !fishOpen.value && !visitOpen.value){bedtime.value=walk?'walk':'now';asleep.value=true}
}
watch([scene,motion,playing,fun],()=>{if(scene.value!=='home'||motion.value||playing.value||fun.value)asleep.value=false})
watch(now,()=>{if(!asleep.value && nightHours.value && roomControls.value && !busy.value && Date.now()-lastPoke>45000)tuckIn(true)})
// 小农场（11-29 晚第二版）：一整片地，宝宝能开 4 块、少年 8 块、成年 12 块。工具：手（收获、赶走小家伙）、锄头、种子、水壶、肥料
const tool=ref('hand')
const farmTools=[['hand','收获'],['hoe','锄头'],['seed','种子'],['can','浇水'],['fert','施肥']].map(([key,label])=>({key,label,src:asset('game/'+({hand:'ripe',hoe:'hoe',seed:'seed',can:'can',fert:'fert'})[key])}))
const TOOL_TIPS={hand:'点熟了的幸运草收获；点小虫子、小鸟、杂草把它们赶走',hoe:'在草地上挖三下开出一块地，划过去能连着挖',seed:'把种子撒在开好的地上',can:'划过种着的地浇水，能早 1 小时熟',fert:'划过种着的地施肥，收获时多 1 棵'}
const ripeCount=computed(()=>(pet.value?.field||[]).filter(t=>t.plantedAt && (t.ripe||t.ripeAt<=serverNow.value)).length)
// 换工具不弹提示（底下一行字已经说了怎么用）；只有种子用完时提醒一下
function pickTool(key){tool.value=key;if(key==='seed' && !(pet.value.seeds>0))toast('种子用完了，带袋鼠去旅行能捡到种子')}
async function goFarm(){
  if(pet.value.trip||pet.value.batch){toast('等袋鼠回家并收好行囊后再去');return}
  panel.value='';asleep.value=false;scene.value='farm'
  const field=pet.value.field||[]
  tool.value=field.some(t=>t.plantedAt)?'hand':'hoe'
  if(!pet.value.seedGift && await action('farmGift',{},true))
    uni.showModal({title:'第一次来小农场',content:'送你 5 包幸运草种子！\n① 拿起锄头，在草地上挖三下开出一块地；\n② 撒上种子，约 4 小时成熟；\n③ 浇水能早 1 小时熟，施肥能多收 1 棵；\n④ 有时会来杂草、小虫、小鸟捣乱，记得赶走，不然少收 1 棵。\n种子用完了，带袋鼠去旅行能捡回来。',showCancel:false,confirmText:'开始种地'})
}
// 拖着工具划过好几块地：一次交给服务器；先赶走再收获，按顺序一个个来
const tileQueue=[];let tileRunning=false
const idle=()=>new Promise(r=>{const t0=Date.now();const check=()=>(!busy.value||Date.now()-t0>4000)?r():setTimeout(check,60);check()})
async function onTiles(type,items){
  tileQueue.push([type,items]);if(tileRunning)return
  tileRunning=true
  try{
    while(tileQueue.length){
      const [t,list]=tileQueue.shift();await idle()
      const grass=pet.value.grass,seeds=pet.value.seeds||0
      if(await action(t,{items:list.map(String)},true) && t==='reap'){
        const g=pet.value.grass-grass,s=(pet.value.seeds||0)-seeds
        toast('收获 '+g+' 棵幸运草'+(s>0?'，还捡到 '+s+' 包种子':''))
      }
    }
  }finally{tileRunning=false}
}
const fullness=computed(()=>{
  const p=pet.value
  if(p?.fullness==null)return null
  const elapsed=p.fullnessNextAt?serverNow.value-p.fullnessNextAt:-1
  return Math.max(0,p.fullness-(elapsed>=0?1+Math.floor(elapsed/900000):0))
})
const mood=computed(()=>{
  const p=pet.value||{},fallback={'心情很好':95,'好想出去看看':70,'气鼓鼓':45,'没精神':20}
  return Math.max(0,(p.moodValue??fallback[p.mood]??95)-(p.fullness>=20 && fullness.value<20?20:0))
})
const stats=computed(()=>{
  const p=pet.value||{},bond=p.bond||0,starts=[0,10,30,60,100,160]
  const level=p.bondLevel??starts.filter(n=>bond>=n).length
  const need=p.bondRequired??(level<6?starts[level]-starts[level-1]:0)
  const progress=p.bondProgress??(bond-starts[level-1])
  const bars=[{key:'bond',label:'亲密度',value:String(bond),percent:need?Math.min(100,100*progress/need):100}]
  if(fullness.value!=null)bars.push({key:'food',label:'饱腹',value:fullness.value,percent:fullness.value})
  bars.push({key:'mood',label:'心情',value:mood.value,percent:mood.value})
  return bars
})
const lifePhase=computed(()=>growth.value?.phase ?? [1,3,5][stage.value])
const greeting=ref({pose:'listen',text:''}),poseKey=ref(0),visitTurn=ref(0)
const conversation=ref(null),talkOpen=ref(false),mealThanks=ref(''),promptTurn=ref(0)
let memoryKey=''
function saveConversation(memory){
  conversation.value=memory
  if(!memoryKey)return
  try{uni.setStorageSync(memoryKey,memory)}
  catch(error){console.warn('小窝暂时只能记住这次见面的话',error.errMsg || error.message)}
}
function clearConversation(){
  clearTimeout(greetingTimer);needGreeting=true;memoryKey='';conversation.value=null
  talkOpen.value=false;mealThanks.value='';said.value='';greeting.value={pose:'listen',text:''}
}
function sceneWord(group){
  if(group==='away')return travelLine(pet.value?.trip?.city,visitTurn.value)
  return feelingScene(group,conversation.value,serverNow.value) || careLine(group,visitTurn.value)
}
const sceneCare=computed(()=>sceneWord(setting(pet.value,scene.value)))
let greetingTimer,needGreeting=true
function showGreeting(line){greeting.value=line;poseKey.value++}
function greetOnEntry(data){
  if(!needGreeting || !pageActive.value || !data?.name)return
  needGreeting=false;asleep.value=false
  const key=companionKey(data.userId),time=data.serverTime ?? Date.now()
  let saved=conversation.value
  if(key!==memoryKey || !saved){
    saved=null
    try{if(key)saved=uni.getStorageSync(key)}
    catch(error){console.warn('暂时读不到上次的小窝问候',error.errMsg || error.message)}
  }
  memoryKey=key
  const memory=startVisit(saved,time)
  promptTurn.value=Number.isSafeInteger(saved?.promptTurn)?saved.promptTurn:0
  memory.promptTurn=promptTurn.value
  saveConversation(memory)
  visitTurn.value=memory.visits+Number(String(data.userId||0).slice(-3))
  const queue=welcomeQueue(data,memory,time,visitTurn.value)
  function advance(){
    if(!pageActive.value || talkOpen.value || !queue.length)return
    const line=queue.shift()
    showGreeting(line)
    if(queue.length)greetingTimer=setTimeout(advance,readingTime(line.text))
  }
  clearTimeout(greetingTimer);advance()
}
function toggleTalk(open){
  clearTimeout(greetingTimer);nudge()
  if(open && !talkOpen.value && conversation.value){
    promptTurn.value++
    saveConversation({...conversation.value,promptTurn:promptTurn.value})
  }
  talkOpen.value=!!open
}
function answerFeeling(key){
  if(!talkOpen.value || !pageActive.value || !conversation.value || accountToken!==getToken())return
  const next=rememberFeeling(conversation.value,key,serverNow.value)
  if(next===conversation.value)return
  saveConversation(next);toggleTalk(false);wake();said.value='';mealThanks.value=''
  showGreeting({pose:key==='glad'?'hop':key==='quiet'?'lean':'listen',text:feelingAnswer(next)})
}
function noteCareAction(type){
  const next=rememberAction(conversation.value,type,serverNow.value)
  if(next===conversation.value)return
  saveConversation(next)
  const text=welcomeLine({...next,feeling:null},serverNow.value)
  clearTimeout(greetingTimer);showGreeting({pose:'nuzzle',text})
  if(type!=='tuck')mealThanks.value=text
}
watch(()=>roomControls.value && !kitchenOpen.value && !fishOpen.value && !photosOpen.value && !gachaOpen.value && !mailOpen.value && !asleep.value && !playing.value && !fun.value && !pet.value?.trip && !pet.value?.batch,canTalk=>{
  if(!canTalk)talkOpen.value=false
})
function petTouch(){
  nudge()
  if(playing.value){activity();return}
  clearTimeout(greetingTimer);visitTurn.value++
  const text=touchLine(pet.value,conversation.value,serverNow.value,visitTurn.value,greeting.value.text)
  showGreeting({pose:'nuzzle',text})
}
function playSlide(){
  wake();clearTimeout(greetingTimer);showGreeting({pose:'hop',text:careLine('slide',visitTurn.value++)})
}
const speech=computed(()=>asleep.value?sceneWord('sleep'):said.value || greeting.value.text)
const peer=computed(()=>pet.value?.peers?.find(p=>p.peer===peerId.value))
const background=computed(()=>{
  if(!pet.value)return 'room'
  if(!pet.value.name)return 'room'
  if(['feed','bath','tree','visit','farm'].includes(scene.value))return scene.value
  return 'room'
})
const heading=computed(()=>!pet.value?.name?'袋鼠小窝':scene.value==='tree'?'窗边友谊树':scene.value==='visit'?(peer.value?.nickname||'旅伴')+'的小窝':scene.value==='bath'?'洗个泡泡澡':scene.value==='feed'?'厨房里的零食':scene.value==='farm'?'小农场':pet.value.name+'的小窝')
const backdropFailed=ref(false)
watch(background,()=>backdropFailed.value=false)
const night=computed(()=>motion.value==='arrive'||(!motion.value && (due.value||!!pet.value?.batch||pet.value?.looks?.room==='stars'||(nightHours.value && scene.value==='home'))))
const interactive=computed(()=>['room','feed','bath','farm'].includes(background.value))
const showBag=computed(()=>!panel.value && scene.value==='home' && !motion.value && (due.value||!!pet.value?.batch))
const caption=computed(()=>{
  if(!pet.value?.name)return ['小小的壳动了一下。里面有只袋鼠，正把耳朵贴过来听你的脚步。','咦，是谁的手这么暖？再轻轻敲两下，我就能看见你啦。','我把壳顶开一条缝了。我的主人，再碰一下，让我好好看看你。','原来我的主人是这个样子呀。给我起个名字吧，以后你一叫，我就知道是你。'][eggTaps.value]
  if(playing.value)return (playing.value==='touch'?'用手指来回摸摸它':'点窗边的树叶')+' · 还差 '+seconds.value+' 秒'
  if(fun.value==='toss')return (pet.value.tossLeft??5)>0?'按住右下角的苹果片，往袋鼠那边一甩 · 今天还能喂 '+(pet.value.tossLeft??5)+' 片':'今天的苹果片吃够啦，扔着玩也行'
  if(fun.value==='photo')return '按快门，把现在的模样收进写真册'
  if(fun.value==='hide')return '找找哪件家具旁露出了一对长耳朵'
  if(motion.value)return motion.value==='leave'?'背好啦，出发！':motion.value==='arrive'?'回来啦！':'正在背上行囊'
  if(scene.value==='unpack')return '点地上的一件收获，放大看看'
  if(scene.value==='farm')return TOOL_TIPS[tool.value]
  if(scene.value==='tree')return peer.value?.wateredAt && serverNow.value-peer.value.wateredAt>=7*86400000?'叶子耷拉下来了，浇点水吧':'和旅伴一起照顾这棵树'
  if(scene.value==='visit')return peer.value?.message || '它们交换了特产，还拍了一张合影'
  if(scene.value!=='home')return effect.value?(scene.value==='bath'?'泡泡冲干净了':'它开心地嚼着苹果片'):(scene.value==='bath'?'在袋鼠身上来回搓出泡泡 · 2 草':'把右边的苹果片拖给它 · 2 草')
  return ''
})
const toast=message=>uni.showToast({title:message,icon:'none'})
function setPet(data){pet.value=data;now.value=Date.now();clockOffset.value=(data.serverTime??now.value)-now.value;phrase.value=0;if(data.name){checkMail(data);greetOnEntry(data)}}
// 回来得慢的刷新结果比已经显示的旧（中间又做了别的事），就不拿它盖掉新的
const older=d=>!!(pet.value && d && d.revision!=null && pet.value.revision!=null && Number(d.revision)<Number(pet.value.revision))
async function refresh(){
  const seq=++epoch, token=getToken()
  // 换了账号：上一个账号开着的弹层（串门、邮筒、厨房、池塘、扭蛋、写真、水坑）一起关掉，不把别人的画面留给新账号
  if(accountToken!==token){meeting.value=null;clearConversation();pet.value=null;eggTaps.value=0;name.value='';goHome();closeVisit();mailOpen.value=false;kitchenOpen.value=false;fishOpen.value=false;gachaOpen.value=false;photosOpen.value=false;yardOpen.value=false;viewItems.value=[];album.value=[];posterItem.value=null;accountToken=token}
  error.value=''
  try{const r=await get(endpoint);if(alive && seq===epoch && token===getToken()){if(!older(r.data))setPet(r.data);if(due.value && !motion.value)animateReturn();}}
  catch(e){if(alive && seq===epoch){error.value=e.message||'小窝暂时打不开';pet.value=null}}
}
function clearMotion(){motionTimers.forEach(clearTimeout);motionTimers=[];motion.value='';pose.value='idle'}
function later(fn,ms){motionTimers.push(setTimeout(fn,ms))}
function animateReturn(){
  clearMotion();motion.value='arrive';pose.value='return'
  later(()=>{pose.value='wave'},2300);later(clearMotion,2960)
}
function animateDeparture(){
  clearMotion();panel.value='';scene.value='home';motion.value='packing';pose.value='pack'
  later(()=>{motion.value='leave';pose.value='hop'},1180)
  later(clearMotion,3900)
}
watch(due,(done,was)=>{if(done&&!was&&pet.value?.trip&&!motion.value){if(panel.value==='travel')panel.value='';animateReturn()}})
// 上一次失败时服务器给的原因：小游戏结果卡用它，不再一律说「网络不好」
let failWhy=''
async function action(type,args={},quiet=false){
  failWhy=''
  if(busy.value||!pet.value)return false
  const token=getToken(),before=pet.value.grass
  busy.value=true
  try{
    const r=await post(endpoint+'/'+type,{...args,revision:pet.value.revision})
    if(!alive||getToken()!==token)return false
    setPet(r.data)
    noteCareAction(type)
    if(SFX[type])sfx(SFX[type],{volume:SFX[type]==='stamp2'?.9:.6})
    if(type==='depart')animateDeparture()
    else if(type==='unpack'){clearMotion();scene.value='unpack';panel.value=''}
    else if(type==='collect'||type==='speed')goHome()
    else if((['feed','bath','coffee'].includes(type) && (scene.value===type||scene.value==='home'))||(type==='water' && scene.value==='tree')){effect.value=true;clearTimeout(effectTimer);effectTimer=setTimeout(()=>effect.value=false,2300)}
    else if(!quiet && !['visit','adopt','speed','openLead','plant'].includes(type)){const gain=r.data.grass-before;toast(gain>0?'幸运草 +'+gain:'已完成')}
    return true
  }catch(e){failWhy=e.message||'';toast(e.message||'操作失败');if(alive)await refresh();return false}
  finally{busy.value=false}
}
function knock(){
  if(eggTaps.value>=3)return
  eggTaps.value++
  // #ifdef MP-WEIXIN
  if(eggTaps.value===3)uni.vibrateShort({type:'light',fail(){}})
  // #endif
}
function care(kind){if(!busy.value && !effect.value && (scene.value===kind||scene.value==='home'))action(kind)}
async function adopt(){await action('adopt',{value:name.value.trim()})}
function unpack(){if(pet.value.batch){scene.value='unpack';return}action('unpack')}
function goHome(){stopPlay();fun.value='';scene.value='home';panel.value='';peerId.value=0;effect.value=false}
function openScene(s){if(pet.value.trip){toast('等袋鼠回家再照顾它');return}panel.value='';scene.value=s}
const hornShopping=ref(false),hornSelected=ref(false),diaryEntries=ref([]),diaryBusy=ref(false),diaryError=ref(''),diaryMore=ref(false)
let diaryRequest=0
async function fetchDiary(older=false){
  if(older && diaryBusy.value)return
  const seq=++diaryRequest,token=getToken()
  if(!older){diaryEntries.value=[];diaryMore.value=false}
  diaryBusy.value=true;diaryError.value=''
  const items=diaryEntries.value,before=older && items.length?items[items.length-1].entryDay:''
  try{
    const res=await get(endpoint+'/diary'+(before?'?before='+encodeURIComponent(before):''))
    if(token!==getToken() || seq!==diaryRequest)return
    diaryEntries.value=older?items.concat(res.data):res.data
    diaryMore.value=res.data.length===15
  }catch(e){
    if(!alive || seq!==diaryRequest || token!==getToken() || token!==accountToken)return
    const calendar=token && e.code===405 ? diaryCalendar(pet.value,serverNow.value,before) : null
    if(calendar){
      diaryEntries.value=older?items.concat(calendar.rows):calendar.rows
      diaryMore.value=calendar.hasMore
    }else diaryError.value=e.message||'日记暂时打不开'
  }
  finally{if(seq===diaryRequest)diaryBusy.value=false}
}
function packHorn(){
  if(pet.value.trip || pet.value.batch){tripAction();return}
  if(growth.value?.stage===0){openPanel('growth');toast('长成少年就能带喇叭出发');return}
  if(!pet.value.stock.horn){openPanel('shop');hornShopping.value=true;return}
  openPanel('pack');hornSelected.value=true
}
async function buyHorn(){
  if(!pet.value.stock.horn && !await action('buy',{value:'horn'},true))return
  packHorn()
}
function openPanel(s){
  hornShopping.value=false;hornSelected.value=false
  if(s==='diary')fetchDiary()

  if(s==='home'){goHome();return}
  if(['care','pack','go'].includes(s) && (pet.value.trip||pet.value.batch)){toast('等袋鼠回家并收好行囊后再来');return}
  panel.value=s;if(s==='album')fetchAlbum(false)
}
async function fetchAlbum(append){
  if(loadingAlbum.value)return
  const token=getToken();loadingAlbum.value=true
  try{const r=await get(endpoint+'/album',{before:append?album.value[album.value.length-1]?.id:0});if(!alive||getToken()!==token)return
    album.value=append?album.value.concat(r.data):r.data;more.value=r.data.length===30
  }catch(e){toast(e.message)}finally{loadingAlbum.value=false}
}
function openFind(items,index){viewItems.value=items;itemIndex.value=index}
async function useFind(type,item){
  // 换特产、核对线索发的是积分（幸运草不变），自己提示积分到账，不走通用的「已完成」
  const points=type==='redeem'||type==='lead'
  if(await action(type,{target:item.id},points)){if(points)toast('积分 +5');viewItems.value=[];if(pet.value.batch && type!=='lead')pet.value.batch.forEach(f=>{if(f.id===item.id)f.redeemed=1});if(panel.value==='album')await fetchAlbum(false)}
}
async function openLink(item){
  const target={job:'/pages/jobs/detail?jobId=',stay:'/pages/stays/detail?stayId=',activity:'/pages/community/activity?id='}[item.kind]
  if(target && canOpenLead(item) && await action('openLead',{target:item.id}) && canOpenLead(item)) uni.navigateTo({url:target+item.targetId})
}
function stopPlay(){playing.value='';activeMs=0;lastActivity=0}
// 手指离开袋鼠只暂停计时、不清零（和改版前一样：停下的时间不算，已摸的秒数保留）
function pauseTouch(){if(playing.value==='touch')lastActivity=0}
function play(kind){
  if(FUN_GAMES.includes(kind)){startFun(kind);return}
  if(playing.value || busy.value)return
  if(pet.value.playDay && pet.value.playDay===pet.value.seenDay){toast('今天的互动奖励已领，可以继续摸摸它');panel.value='';return}
  panel.value='';scene.value='home';activeMs=0;lastActivity=0;seconds.value=10;playing.value=kind
}
function activity(){
  if(!playing.value || busy.value)return
  const time=Date.now()
  activeMs+=lastActivity ? Math.min(650,time-lastActivity) : 0
  lastActivity=time;seconds.value=Math.max(0,Math.ceil((10000-activeMs)/1000))
  if(seconds.value===0){const kind=playing.value;stopPlay();action(kind)}
}
async function visit(p){
  if(!await action('visit',{target:p.peer},true))return
  peerId.value=p.peer;panel.value=''
  // 服务器连着 TA 小窝的样子一起带回来；旧服务器没有就照旧去串门场景
  if(pet.value.visitPeer){visitPeer.value=pet.value.visitPeer;visitOpen.value=true;sfx('knock2',{volume:.8})}
  else scene.value='visit'
}
function openTree(p){peerId.value=p.peer;panel.value='';scene.value='tree'}
function leaveNote(){const options=['来蹭饭啦','一起去散步','下次见'];uni.showActionSheet({itemList:options,success:r=>action('note',{target:peerId.value,value:options[r.tapIndex]})})}
function beginPoster(item){posterUrl.value='';portrait.value='';posterItem.value=item}
function avatarPhoto(){const url=absUrl(experience.account?.avatar);if(url)portrait.value=url;else toast('账号还没有头像，可以选一张照片')}
function choosePhoto(){uni.chooseImage({count:1,success:r=>{portrait.value=r.tempFilePaths[0]}})}
async function generate(){if(busy.value||!portrait.value)return;busy.value=true;try{posterUrl.value=await makePoster(posterItem.value,portrait.value,cutout.value,pet.value.name)}catch(e){toast(e.message)}finally{busy.value=false}}
async function save(){try{await savePoster(posterUrl.value);toast('海报已保存')}catch(e){if(!e.shown)toast(e.message)}}
function preview(){uni.previewImage({urls:[posterUrl.value]})}
function closeLayer(){if(meeting.value){leaveGuest();return true}if(talkOpen.value){toggleTalk(false);return true}if(yardOpen.value){yardOpen.value=false;return true}if(fishOpen.value){fishOpen.value=false;return true}if(kitchenOpen.value){kitchenOpen.value=false;return true}if(visitOpen.value){closeVisit();return true}if(photosOpen.value){photosOpen.value=false;return true}if(fun.value){fun.value='';return true}if(gachaOpen.value){gachaOpen.value=false;return true}if(playing.value){stopPlay();return true}if(posterItem.value){posterItem.value=null;return true}if(viewItems.value.length){viewItems.value=[];return true}if(mailOpen.value){mailOpen.value=false;return true}if(panel.value||scene.value!=='home'){goHome();return true}return false}
function back(){if(!closeLayer())uni.navigateBack({fail:()=>uni.reLaunch({url:'/pages/profile/index'})})}
function stopTimers(){meeting.value=null;talkOpen.value=false;yardOpen.value=false;clearTimeout(greetingTimer);clearInterval(tick);stopPlay();clearTimeout(effectTimer);effect.value=false;clearMotion();clearTimeout(guestTimer);clearTimeout(saidTimer);said.value='';fun.value='';fishOpen.value=false;stopMusic()}
onBackPress(e=>e.from!=='navigateBack' && closeLayer())
// 摇一摇：页面在前台才听手机晃动
onShow(startShake);onHide(stopShake);onUnload(stopShake)
// 刚打开页面、或离开超过 10 分钟再回来，袋鼠都在睡
onShow(()=>{alive=true;pageActive.value=true;needGreeting=true;lastPoke=Date.now();clearInterval(tick);tick=setInterval(()=>now.value=Date.now(),1000);refresh()
  // 背景音乐（关了声音就不放）；常用的几个音效先下载好
  muted.value=isMuted();if(!muted.value)startMusic();preload(['eat','ding','pop'])})
onHide(()=>{pageActive.value=false;stopTimers()})
onUnload(()=>{alive=false;++epoch;stopTimers();destroyAll()})
</script>
<style scoped src="./room.css"></style>
<!-- 12-01：微信里面板的滚动条藏起来（电脑上的开发者工具、部分手机会把滚动条画在内容上，右边一截被盖住，看起来左右不对称）。只管袋鼠这一页 -->
<style>
/* #ifdef MP-WEIXIN */
::-webkit-scrollbar{display:none;width:0!important;height:0!important;background:transparent}
/* #endif */
</style>
