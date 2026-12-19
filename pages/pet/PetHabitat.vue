<template>
  <view class="habitat" :class="{house, dark:house && night, 'painted-home':atHome && homeBackdrop, 'painted-night':atHome && homeBackdrop && night}" @touchmove.stop.prevent="move" @touchend="end" @touchcancel="cancel" @mousemove="move" @mouseup="end" @mouseleave="cancelMouse">
    <view class="world" :style="worldStyle">
      <image v-if="!house && !sceneFailed" :key="scenery" webp class="scenery" :src="atHome && homeBackdrop ? homeBackdrop : asset(scenery)" :mode="atHome ? 'scaleToFill' : 'aspectFill'" @error="sceneFailed=true"/>
      <!-- 12-06 两层小楼（主人：「改成两层，整个页面能看到」）：楼下客厅和厨房、楼上走廊和卧室浴室，左边一列管子滑梯，一屏看全。
           每层是一个只露出自己那一段的窗口，家具、提示字还按全景图的百分比摆；袋鼠单独一层，对齐它所在的那层 -->
      <template v-if="house">
        <view class="roof" :style="towerDecor.roof"><view class="chimney"/><view class="roof-tri"/><view class="attic"/></view>
        <view class="ground" :style="towerDecor.ground"/>
        <view v-for="s in towerDecor.slabs" :key="s.key" class="slab" :style="s.style"/>
        <image v-if="slideCol" :key="slideCol.src" webp class="stair-seg" :style="slideCol.style" :src="slideCol.src" mode="scaleToFill"/>
        <view v-for="fl in floorViews" :key="fl.i" class="floor-box" :style="fl.box">
          <image v-if="!sliceFailed[fl.i]" :key="fl.slice" webp class="slice" :style="fl.sliceStyle" :src="fl.slice" mode="scaleToFill" @error="sliceFail(fl.i)"/>
          <view class="floor-world" :style="fl.world">
            <template v-if="pet">
              <view v-for="w in fl.windows" :key="w.key" class="window-fx" :class="'wx-'+weather" :style="w.style"/>
              <view v-if="fl.i===0 && lampOn" class="lamp-glow"/>
              <!-- 家具上的袋鼠是全景图里裁出来重画的贴片，正好盖回原处 -->
              <image v-for="o in fl.ov" :key="o.key" webp class="overlay" :class="{on:o.on}" :style="o.style" :src="o.src" mode="scaleToFill"/>
              <!-- 哄睡：盖在床上的小毯子（12-06 盖上去自己展开；今晚哄睡过就一直盖着） -->
              <image v-if="fl.i===1 && blanketOnBed" webp class="bed-blanket" :class="{dim:night,unfold:blanketUnfold}" :style="bedBlanketStyle" :src="asset('game/home2-blanket')" mode="scaleToFill"/>
              <!-- 衣柜前的行囊（商店）、床头柜上的日记本、炉子前的跳绳、节日布置 -->
              <image v-for="pr in fl.props" :key="pr.key" webp class="prop" :class="{dim:night}" :style="pr.style" :src="pr.src" mode="aspectFit"/>
              <!-- 12-06 楼上走廊：成长墙（出壳、宝宝、少年、成年四张小照片，现在这张亮着，没到的是剪影）、称号墙（挂着的称号） -->
              <view v-if="fl.i===1 && pet.name" class="grow-wall" :style="growWallStyle">
                <view v-for="g in growFrames" :key="g.key" class="gw-frame" :class="g.cls"><image webp class="gw-img" :src="g.src" mode="aspectFit"/></view>
              </view>
              <view v-if="fl.i===1 && pet.name" class="title-wall" :style="titleWallStyle"><view class="tw-nail"/><text class="tw-text">{{ pet.title || '还没有称号' }}</text></view>
              <!-- 12-06 沙发边小圆桌上的咖啡机：煮咖啡时抖一抖、冒热气 -->
              <view v-if="fl.i===0 && pet.name" class="coffee-prop" :class="{brew:brewing,dim:night}" :style="coffeeStyle"><image webp class="coffee-img" :src="asset('game/home2-coffee')" mode="aspectFit"/><view v-if="brewing" class="brew-steam"><view class="bs bs1"/><view class="bs bs2"/><view class="bs bs3"/></view></view>
              <!-- 11-30 招待小客人：冰箱里拿点心摆上餐桌，过一会儿小客人从滑梯口蹦进来，坐在右边椅子上吃 -->
              <image v-if="fl.i===0 && plate" webp class="plate" :class="{dim:night,gone:plate.gone}" :style="plate.style" :src="plate.src" mode="aspectFit"/>
              <view v-if="fl.i===0 && diner" class="diner" :class="[diner.cls,{dim:night}]" :style="diner.style"><image webp class="diner-img" :src="diner.src" mode="aspectFit"/></view>
              <button class="floor" :style="fl.floorBtn" :aria-label="bed==='in'?'轻点一下，叫袋鼠起床':'点一下袋鼠蹦过去；按住拖动它会追着你跳'" @touchstart="beginFloor" @mousedown="mouseFloor" @click="callHere"/>
              <template v-if="pet.name">
                <button v-for="f in fl.furn" :key="f.key" class="furn" :style="f.style" :aria-label="f.label" @touchstart="beginFloor" @mousedown="mouseFloor" @click="tapFurn(f.key)"/>
                <!-- 能点的东西都挂一个小字（主人 11-30：「睡觉、吃饭这种提示词让我知道这里能交互」），点小字和点家具一样 -->
                <view v-for="t in fl.tags" :key="t.key" class="hint-tag" :class="{bob:t.bob}" :style="t.style" @touchstart="beginFloor" @mousedown="mouseFloor" @click="tapFurn(t.key)"><text>{{ t.text }}</text></view>
                <template v-if="fl.i===1">
                  <view v-if="bathGuideOn && seat!=='tub'" class="tub-glow"/>
                  <button v-if="seat==='tub'" class="tub-hit" aria-label="在浴缸上来回搓出泡泡" @touchstart="begin('tub',$event)" @mousedown="mouseBegin('tub',$event)" @click="tapTub"/>
                  <view v-if="bed==='in'" class="snore"><text class="z z1">z</text><text class="z z2">z</text><text class="z z3">Z</text></view>
                  <view v-if="bed==='in' && !motion && !lightsOff && !nightLine" class="wake-hint">{{ wakeHint }}</view>
                  <!-- 晚安仪式：床边的小毯子，按住拖到床上盖好；再点床头灯「关灯」 -->
                  <button v-if="blanketFree" class="blanket" :style="blanketStyle" aria-label="按住小毯子拖到床上，给袋鼠盖好" @touchstart="begin('blanket',$event)" @mousedown="mouseBegin('blanket',$event)"><image webp class="blanket-img" :src="asset('game/blanket')" mode="aspectFit"/></button>
                  <view v-if="nightLine" class="night-say" :style="nightSayStyle">{{ nightLine }}</view>
                </template>
                <!-- 11-30 夜捉迷藏：躲起来只露出耳朵或尾巴，点它跳出来 -->
                <button v-if="hidePeek && hidePeek.fl===fl.i" class="peek" :class="'peek-'+hidePeek.kind" :style="hidePeek.style" aria-label="好像有什么露在外面" @click="foundHider">
                  <view v-if="hidePeek.kind==='ears'" class="peek-actor" :style="hidePeek.actor">
                    <view class="part ear ear-l" :style="hidePeek.earL.box"><image webp class="part-img" :style="hidePeek.earL.origin" :src="hidePeek.earL.src" mode="scaleToFill"/></view>
                    <view class="part ear ear-r" :style="hidePeek.earR.box"><image webp class="part-img" :style="hidePeek.earR.origin" :src="hidePeek.earR.src" mode="scaleToFill"/></view>
                  </view>
                  <view v-else class="peek-tip"><image webp class="peek-tip-img" :src="hidePeek.src" mode="scaleToFill"/></view>
                </button>
                <button v-if="sparkle && sparkle.fl===fl.i" class="sparkle" :style="sparkle.style" aria-label="这里好像藏着什么" @click="seekFind"><text>✦</text></button>
                <template v-if="fl.i===0">
                  <view v-if="knocking" class="knock"><text>咚 咚</text></view>
                  <image v-if="guest" webp class="guest" :style="guestStyle" :src="asset('game/neighbor')" mode="aspectFit"/>
                  <view v-if="guest && guestLine" class="guest-say">{{ guestLine }}</view>
                  <button class="gacha-prop" :class="{dim:night,wiggle:gachaWiggle}" :style="gachaStyle" aria-label="扭蛋机：每天免费扭一次" @touchstart="beginFloor" @mousedown="mouseFloor" @click="tapFurn('gacha')"><image webp class="gacha-img" :src="asset('game/gacha')" mode="aspectFit"/></button>
                </template>
                <template v-if="fl.i===0">
                  <view v-for="s in steam" :key="s" class="steam" :class="'steam-'+(s%3)"/>
                  <view v-if="dinerLine" class="diner-say" :style="dinerSayStyle">{{ dinerLine }}</view>
                </template>
              </template>
              <button v-if="fl.i===0 && playing==='shake'" class="tree-hit" aria-label="摇一摇窗边树枝" @click="shake"><text>☘</text></button>
            </template>
          </view>
        </view>
        <template v-if="pet && pet.name">
          <!-- 点滑梯：叫袋鼠到这一层来（下楼钻管子滑下来，上楼蓄力一蹦） -->
          <button v-for="s in stairHits" :key="s.key" class="stair-hit" :style="s.style" :aria-label="s.label" @touchstart="beginFloor" @mousedown="mouseFloor" @click="tapStairs(s.f)"/>
          <view v-for="t in stairTags" :key="t.key" class="hint-tag stair-tag" :style="t.style" @touchstart="beginFloor" @mousedown="mouseFloor" @click="tapStairs(t.f)"><text>{{ t.text }}</text></view>
        </template>
        <!-- 关了灯：整栋房子暗下来（提示字、毯子还在上面） -->
        <view v-if="lightsOff" class="lights-off" :style="lightsOffStyle"/>
      </template>
      <template v-if="pet">
        <PetField v-if="atFarm && pet.name" :field="pet.field" :tool="tool" :seeds="pet.seeds||0" :bounds="bounds" :now="serverNow" :weather="weather" :stage="stage" @work="fieldWork" @walk="fieldWalk" @hint="fieldHint"/>
        <!-- 袋鼠这一层：大房子里对齐它所在的那层（上下楼途中还是出发那层的坐标），别的场景就是整个屏幕 -->
        <view class="pet-layer" :style="petLayerStyle">
          <button v-if="atHome && !pet.name && taps<3" class="egg-target" :style="eggStyle" aria-label="轻敲蛋壳" @click="knock">
            <view class="ground-shadow"/><view class="egg-base"/><image :key="taps" webp class="egg" :class="{'egg-knocked':taps>0}" :src="asset('egg')" mode="aspectFit"/>
            <view v-if="taps>0" class="crack" :class="{'crack-long':taps===2}"/>
          </button>
          <view v-if="visiblePet" class="pet-position" :class="positionClass" :style="actorStyle">
            <view v-if="speech" class="speech" :class="{hush:high}" :style="speechShift">{{ speech }}</view>
            <view v-if="!inBath && seat!=='tub' && seat!=='table'" class="ground-shadow" :class="{'shadow-hop':running,fast:motion==='leave',high:high,hop39:hop39}"/>
            <view class="body-window" :class="{'warm-fur':night}">
              <view class="body-turn" :class="{flipped:turned,snap:running}">
                <view class="hop-layer" :class="{run:running,fast:motion==='leave',packing:motion==='packing',ready:framesReady,settle:settling,'settle-high':settling && lastHigh,'settle-cycle':settling && cycleEnded,turned:turnHop,charge:power==='charge',full:chargeFull,unch:power==='unch',launch:launched,high:high,hop39:hop39}" :style="hopMorph">
                  <view class="swap-layer" :class="{swap:swapping}">
                    <view class="pet-body" :class="[bodyClass,{blink:blinking,'twitch-l':twitch==='l','twitch-r':twitch==='r',rolling:rolling,woozy:woozy}]">
                      <!-- 这一场景会用到的动作一次全叠好（提前加载）。常用动作拆成尾巴、身体、两只耳朵、眼皮，各自会动 -->
                      <view v-for="v in poseViews" :key="v.name" class="pose" :class="[v.cls,{on:v.name===sprite}]">
                        <template v-if="v.rig">
                          <view class="part tail" :style="v.tail.box"><image webp class="part-img" :style="v.tail.origin" :src="v.tail.src" mode="scaleToFill"/></view>
                          <image webp class="part" :style="v.body.box" :src="v.body.src" mode="scaleToFill" @error="lost(v.name)"/>
                          <view class="part ear ear-l" :style="v.earL.box"><image webp class="part-img" :style="v.earL.origin" :src="v.earL.src" mode="scaleToFill"/></view>
                          <view class="part ear ear-r" :style="v.earR.box"><image webp class="part-img" :style="v.earR.origin" :src="v.earR.src" mode="scaleToFill"/></view>
                          <image v-if="v.shut" webp class="part shut" :style="v.shut.box" :src="v.shut.src" mode="scaleToFill"/>
                        </template>
                        <image v-else webp class="whole" :src="v.src" mode="aspectFit" @error="lost(v.name)"/>
                      </view>
                      <!-- 39 / 33 / 54 帧共用当前场景的精灵图和裁切窗口。 -->
                      <view v-if="frameViews.length" class="hop-frames" :class="{'atlas-frames':frameViews[0].atlas}" :style="hopShift">
                        <view v-for="f in frameViews" :key="f.key" :class="f.cls" :style="f.clip"><image webp :class="f.atlas?'atlas-sheet':'hf-img'" :style="f.box" :src="f.src" mode="scaleToFill" @load="frameOk(f.key)" @error="frameError(f)" @animationiteration="walkBoundary" @animationend="holdLanding"/></view>
                      </view>
                      <!-- 12-16 站着 ↔ 跳的过渡图，和小窝同一张；任何一刻站姿、过渡图、跳跃图只露一张 -->
                      <view v-if="homeAtlas" class="turn-frames" :style="turnBox"><image webp class="turn-sheet" :src="bigTurn" mode="scaleToFill" @load="turnLoaded" @error="turnLost"/></view>
                      <!-- 12-06 喝咖啡：捧在爪子上的咖啡杯，冒热气 -->
                      <view v-if="cupOn" class="cup" :class="wearAge"><image webp class="cup-img" :src="asset('game/home2-cup')" mode="aspectFit"/><view class="cup-steam"/></view>
                      <view v-if="failed[sprite]" class="pet-offline"><k-icon legacy name="heart" :size="30" color="red"/><text>{{ pet.name || '小袋鼠' }}</text></view>
                      <!-- 12-16 戴的东西一直挂着，走路一跳一跳时也跟着身子（live）；出门回家背着包那套照旧不戴 -->
                      <view v-if="pet.looks && !failed[sprite]" class="wears" :class="{on:canDress||homeAtlas && (running||settling),live:homeAtlas}">
                        <view v-if="pet.looks.hat" class="wear-slot" :style="slotStyle('hat')"><view class="wear straw-hat" :class="wearAge"/></view>
                        <view v-if="pet.looks.scarf" class="wear-slot" :style="slotStyle('scarf')"><view class="wear neckerchief" :class="wearAge"/></view>
                        <view v-if="pet.looks.flower" class="wear-slot" :style="slotStyle('flower')"><view class="wear blossom" :class="wearAge" :style="{fontSize:Math.round(actorHeight*0.16)+'px'}">✿</view></view>
                      </view>
                    </view>
                  </view>
                </view>
              </view>
            </view>
            <button v-if="pet.name && !motion && playing!=='shake'" class="pet-gesture" :class="{'body-hit':!inBath,'farm-pass':atFarm}" :aria-label="inBath?'给袋鼠搓泡泡':'摸摸袋鼠，长按蓄力松手大跳'" @touchstart="begin('pet',$event)" @mousedown="mouseBegin('pet',$event)" @click="tapPet"/>
          </view>
          <view v-if="house && pet.name && holding && visiblePet" class="held" :style="heldStyle"><image webp class="held-img" :src="asset('game/can')" mode="aspectFit"/></view>
          <!-- 袋鼠在外旅行时先把回家要用的背包蹦跳图加载好 -->
          <view v-if="pet.trip && !visiblePet" class="preload"><image v-for="f in packViews" :key="f.key" webp :src="f.src" mode="scaleToFill" @load="frameOk(f.key)" @error="frameError(f)"/></view>
          <button v-if="scene==='feed'" class="snack" :class="{'snack-drag':dragging,'snack-offered':offering}" :style="snackStyle" aria-label="拿苹果片喂给袋鼠，消耗两棵幸运草" @touchstart="begin('snack',$event)" @mousedown="mouseBegin('snack',$event)" @click="tapSnack"><view v-if="appleFailed" class="apple-slice"/><image v-else webp class="apple-photo" :src="asset('apple')" mode="aspectFit" @error="appleFailed=true"/></button>
          <!-- 11-30 夜抛点心：按住右下角的苹果片往袋鼠那边一甩，它蹦过去用嘴接 -->
          <template v-if="fun==='toss' && house && pet.name">
            <view class="toss-dish" :style="tossDishStyle"/>
            <button v-if="!tossFlying" class="toss-apple" :style="tossAppleStyle" aria-label="按住苹果片往袋鼠那边一甩" @touchstart="begin('toss',$event)" @mousedown="mouseBegin('toss',$event)"><image webp class="toss-img" :src="asset('apple')" mode="aspectFit"/></button>
            <view v-else :key="tossFlying.id" class="toss-fly" :style="tossFlying.style"><view class="toss-arc" :style="tossFlying.arc"><image webp class="toss-img" :src="asset('apple')" mode="aspectFit"/></view></view>
          </template>
          <!-- 摇一摇：农场果树掉下来的苹果，点一下捡起来 -->
          <button v-for="a in fallen" :key="a.id" class="fallen" :class="{picked:a.picked}" :style="a.style" aria-label="捡起掉下来的苹果" @click="pickFallen(a)"><image webp class="fallen-img" :src="asset('game/c-apple')" mode="aspectFit"/></button>
        </view>
        <!-- 12-06 泡澡：浴缸前半边盖在袋鼠前面，只露出上半身；缸沿上一圈泡沫 -->
        <view v-if="house && seat==='tub'" class="tub-front" :style="tubFrontStyle">
          <image webp class="tub-front-img" :src="asset('game/home2-tubfront'+(night?'-n':''))" mode="scaleToFill"/>
          <view class="foam"><view v-for="i in 7" :key="i" class="foam-puff" :class="'fp'+i"/></view>
        </view>
        <view v-for="p in particles" :key="p.id" class="particle" :class="'particle-'+p.kind" :style="p.style"><text v-if="p.text">{{ p.text }}</text></view>
      </template>
    </view>
    <!-- 11-30 夜拍照：取景框跟着袋鼠，袋鼠自己换姿势；按快门拍下来 -->
    <view v-if="fun==='photo' && pet && pet.name" class="viewfinder">
      <view class="vf-frame" :style="vfFrameStyle"><view class="vf-c tl"/><view class="vf-c tr"/><view class="vf-c bl"/><view class="vf-c br"/></view>
      <view class="vf-tools">
        <button class="vf-side" @click="nextPose">换个姿势</button>
        <button class="vf-shutter" aria-label="按快门拍照" @click="shoot"><view class="vf-shutter-in"/></button>
        <button class="vf-side" @click="$emit('fun','photos')">相册 {{ (pet.photos||[]).length }}</button>
      </view>
      <view v-if="flashOn" class="vf-flash"/>
    </view>
  </view>
</template>
<script setup>
import {computed,getCurrentInstance,onMounted,onUnmounted,ref,watch,nextTick} from 'vue'
import {asset,look} from './catalog.js'
import {rigs as adultRigs} from './rig.js'
import {hopBoxes,hopAtlas} from './hop.js'
import {rigs as agedRigs,hops as agedHops} from './looks.js'
import {HOP_MORPH,HOP_SHIFT,turnClip,turnSheet} from './loft-art.js'
import {wearSlot} from './loft-wear.js'
import PetField from './PetField.vue'
import {frameBox} from './photo.js'
import {play} from './sound.js'
const props=defineProps({scene:String,homeBackdrop:String,pet:Object,taps:Number,playing:String,motion:String,pose:String,busy:Boolean,due:Boolean,effect:Boolean,speech:String,fullness:Number,mood:Number,night:Boolean,asleep:Boolean,bedtime:String,stage:{type:Number,default:1},
  weather:String,findSpot:String,visitor:Object,mailCount:Number,postmanSeq:Number,tool:String,serverNow:Number,command:Object,fun:String,shake:Object,active:{type:Boolean,default:true},insets:Object})
// 页面藏起来（去了别的页面）时不出声
const sfx=(name,o)=>{if(props.active)play(name,o)}
const emit=defineEmits(['knock','care','activity','speak','rest','wake','furniture','find','guest','tiles','hint','seat','say','arriving','fun'])
const atHome=computed(()=>props.scene==='room'),inBath=computed(()=>props.scene==='bath'),atFarm=computed(()=>props.scene==='farm')
// 在家和农场里袋鼠都能自己蹦、跟着手指跳
const roam=computed(()=>atHome.value||atFarm.value)
// 11-29 晚：家换成大房子（一张 2:1 的全景）；11-30 改成三层小楼；12-06 改成一屏看全的两层小楼（见 TOWER）；农场换成一整片草地
const house=computed(()=>atHome.value && !props.homeBackdrop)
const scenery=computed(()=>atHome.value?(props.night?'game/house-night':'game/house'):atFarm.value?'game/field':props.scene)
// 平时站的位置、能蹦到的范围 [左,右,上,下]（脚底的位置；大房子里是整栋房子的百分比，其他是屏幕百分比）
const SPOT={room:[12,84],farm:[62,82]}
const FLOOR={room:[4,96,79,92],farm:[8,92,56,84]}
const FLOOR_BOX={room:'left:0;top:0;width:100%;height:100%',farm:'left:0;top:52%;width:100%;height:36%'}
// ---------- 12-06 两层小楼（主人：「改成两层，整个页面能看到，层高可以降低」） ----------
// 楼下 = 全景图 0–64%（前门、客厅、厨房）；楼上 = 新画的走廊（成长墙、称号墙）+ 全景图 64–100%（卧室、浴室）。
// 楼上用虚拟坐标：走廊 100–128，卧室浴室 128–164（= 全景 64–100 再加 64）；家具、提示字还按全景图量的百分比（楼上的加 64）。
// 量都按房子宽算：S 滑梯那一列、SLAB 楼板、ROOF 屋顶、GROUND 地面；Y0 每层顶上裁掉的天花板（占全景高）。
// 每层的图：.dev/pet-home2-20261206/art/slices；左边一列管子滑梯：art/slide（params.json 和这里一致，改了要重画图、重导 path.json）
const TOWER={S:.2,SLAB:.03,ROOF:.2,GROUND:1.2,Y0:.1}
const SPAN=64
const LEVELS=[{a:0,lo:3,hi:61,name:'楼下'},{a:100,lo:102.5,hi:161,name:'楼上'}]
const floorOf=px=>px<82?0:1
// 管子滑梯（art/slide/path.json）：画里的位置 [宽的比例, 高的比例]，这一列从楼上房间顶到楼下房间底。
// mouth 楼上管口、exit 楼下出口（exitFoot 出口底下的地面）、deck 楼上平台站的地方、land 楼下出口前站的地方、along 管子沿线
const SLIDE={mouth:[.58,.3851],exit:[.7,.8958],exitFoot:[.7,.9283],deck:[.83,.4058],land:[.83,.9188],
  along:[[.58,.3851],[.5604,.3742],[.4668,.3751],[.3873,.3955],[.3291,.4216],[.2852,.449],[.2602,.477],[.2741,.5047],[.3336,.5308],[.4132,.5555],[.4927,.5802],[.5742,.6047],[.6645,.6284],[.7319,.654],[.7225,.6814],[.648,.7064],[.5572,.7301],[.4759,.7547],[.3898,.779],[.3065,.8036],[.26,.8309],[.3124,.8582],[.4298,.879],[.5791,.8886],[.7,.8958]]}
// 家具：box 是能点的范围 [左,上,宽,高]，spot 是袋鼠走过去站的位置（都按全景图量的，楼上的加 64）
const FURN={
  door:{box:[1.2,29,6.6,47],spot:[10,84],label:'前门：出门去农场或旅行'},
  shelf:{box:[11.6,30,5.6,26],spot:[15,84],label:'书架'},
  lamp:{box:[17.3,36,4,15],label:'落地灯：开灯关灯'},
  sofa:{box:[15.5,51,21,23],spot:[26,84],label:'沙发：让袋鼠坐上去看书'},
  stove:{box:[36.8,50,6.6,18],spot:[40,83],label:'炉子：下厨做菜'},
  table:{box:[44,56,17.5,21],spot:[44.5,86],label:'餐桌：去吃点东西 · 2 草'},
  fridge:{box:[56.8,36.5,6.8,31],spot:[60,82],label:'冰箱：拿个苹果 · 2 草'},
  // 12-06 沙发边小圆桌上的咖啡机
  coffee:{box:[13.6,55,4.4,9.6],spot:[17.8,85.5],label:'咖啡机：煮杯咖啡喝 · 2 草'},
  bed:{box:[129.6,50,9.8,22],spot:[138,84],label:'小床：去睡一觉'},
  tub:{box:[154.2,55,6.3,18],spot:[153,85],label:'浴缸：把袋鼠拖进来洗个泡泡澡 · 2 草'},
  // 11-30：原来「更多」里的几样（书架就是旅行相册）
  jars:{box:[43.6,26,7.2,9],label:'厨房的草罐子：幸运草账本'},
  diary:{box:[139.4,51,5,17],label:'床头柜：心情日记'},
  bag:{box:[144.2,66,4.2,9],label:'衣柜前的行囊：行囊商店'},
  // 12-06 楼上走廊：成长墙、称号墙（换掉原来厨房门口的身高尺、前门的门牌）
  growwall:{box:[101.5,30,15,27],label:'成长墙：看看袋鼠长大的样子'},
  titlewall:{box:[119,33,7.8,19],label:'称号墙：挂着的称号'},
  // 11-30 小游戏：厨房台面上的水果篮（去果园接苹果）、餐桌右边椅子上的小客人、桌上等客人的点心
  basket:{box:[44.2,46.3,5,5.6],label:'水果篮：去果园接苹果'},
  diner:{box:[55,57,6.6,12.5],label:'来吃点心的小客人：打个招呼'},
  plate:{box:[53.6,56.4,4,4.4],label:'桌上的点心：等小客人来吃'},
  // 11-30 夜：炉子前地上的一卷跳绳（玩跳绳小游戏）
  rope:{box:[38.1,85,3,6.2],label:'地上的跳绳：玩跳绳小游戏'}}
// 提示字挂在哪儿 [左,下沿]、写什么
// 12-06 两层一屏看全，房子比以前小了一半，提示字挪开不叠在一起（按 11px 字量过）
const TAGS={door:[4.5,29.5,'出门'],shelf:[14.6,30,'相册'],lamp:[21,44.5,'开灯'],sofa:[28.5,52,'坐坐'],coffee:[15.8,55,'咖啡'],
  stove:[39.5,44,'下厨'],jars:[47.2,26,'账本'],table:[47.5,57.5,'吃饭'],fridge:[60.2,36,'招待'],bed:[134.6,49.5,'睡觉'],
  diary:[142,51.5,'日记'],bag:[146.2,66,'商店'],tub:[157,55.5,'洗澡'],growwall:[108.5,29.5,'成长'],titlewall:[122.9,32.5,'称号'],
  basket:[47.8,46,'接苹果'],gacha:[30.5,73.4,'扭蛋'],diner:[58.4,57.2,'打招呼'],plate:[56,56.4,'等客人'],rope:[39.6,84.6,'跳绳']}
// 这些只是打开本子、小游戏看看，袋鼠出门旅行时也能点（接苹果要袋鼠在家，页面会提醒）
const INFO={jars:'grass',diary:'diary',bag:'shop',growwall:'growth',titlewall:'titles',basket:'catch',gacha:'gacha',rope:'rope'}
// 袋鼠不在家（旅行、拆行囊）时，要它本人才能做的就不挂提示（招待小客人不用袋鼠在家）
const NEEDS_PET=['sofa','table','bed','tub','basket','rope','coffee']
// 扭蛋机：站在客厅沙发右前方的地上（脚底在 [30.5,91]，高占一层楼高的 17%）
const GACHA_AT=[30.5,91],GACHA_H=.17,GACHA_RATIO=375/640
// 小客人：图的宽高比、坐在餐桌右边椅子上的位置（脚底）、点心盘子摆在桌面右边
const GUEST_RATIO={squirrel:359/448,sparrow:310/448,mole:309/448,duck:260/448}
// 12-06 两层小楼：小客人从前门蹦进来
const SEAT=[58.4,69.4],DOOR_IN=[8,86],PLATE_AT=[55.6,60.6]
const SNACK_RATIO={cookie:174/256,pie:204/256,berry:233/256,empty:159/256}
// 贴片（overlays.json）：坐沙发看书、在床上睡觉的袋鼠，开着的门和冰箱（12-06 起吃饭、泡澡换成袋鼠本身坐上去、会动，不用贴片）
const OV={sofa:[14.193,45.833,23.438,31.25],bed:[128.583,45.833,14.062,27.083],door:[0.521,28.125,8.333,48.958],fridge:[56.25,35.417,8.333,34.375]}
// 12-06 坐上去也看得见、会动的地方（袋鼠的脚底）：餐桌左边椅子上吃饭、地毯上捧着咖啡、浴缸里泡澡
const LIVE_SEAT={table:[46.6,66.2],coffee:[23.5,82.5],tub:[157.4,63.5]}
// 浴缸前半边（从全景图抠出来，盖在泡澡的袋鼠前面）[左,上,宽,高]
const TUB_FRONT=[154.312,56.875,5.781,12.188]
// 咖啡机：小圆桌上（脚底 [15.8,64.3]，高占一层楼高的 8%）
const COFFEE_AT=[15.8,64.3],COFFEE_H=.09,COFFEE_RATIO=280/259
// 盖到床上的小毯子（展开后）：上沿中间 [135.7,57.6]，宽占全景宽的 11.6%
const BED_SPREAD=[135.7,57.6],SPREAD_W=11.6,SPREAD_RATIO=560/271
const WINDOWS=[[23.2,32.6,6.9,17.8],[51.5,33.8,4.4,14.2],[133.8,30.8,6.8,18.6]]
// 每天藏一把幸运草的地方（闪光的位置）；找的时候袋鼠走到哪件家具前
const SPARK={sofa:[20,63],bed:[133.5,58],books:[14.3,45],rug:[19,81]},FIND_AT={sofa:'sofa',bed:'bed',books:'shelf',rug:'sofa'}
// 不同阶段的身高（占屏幕高的比例；大房子里是占一层楼高）。大房子里袋鼠小一点；厨房、浴室近景
// 12-02 少年比成年再小一点（.155→.148），和天蓝雨衣一起让两个年龄一眼分得开
const SIZES={room:[.13,.148,.18],farm:[.12,.138,.17],feed:[.37,.40,.43],bath:[.37,.40,.43]}
// 12-06 两层一屏看全后房子小了一半，袋鼠在房子里放大一点（不然只有三十几像素，点不准、看不清；照片 photo.js 跟着一样）
const HOUSE_PET=1.22
const sceneFailed=ref(false),appleFailed=ref(false),failed=ref({})
watch(scenery,()=>sceneFailed.value=false)
function lost(name){failed.value={...failed.value,[name]:true}}
// view 是量出来的屏幕上的方框；insets 是页面上面状态条、下面按钮占的高（index.vue 量好传进来），房子放在中间那块。bounds 是袋鼠所在那层的方框
const view=ref({left:0,top:0,width:375,height:750})
// 12-06 一屏看全整栋楼，不再上下滑、不再进门先看全景：镜头固定（cam：世界往上挪多少像素）
// BODY：两层房间加楼板有多高（按房子宽算）
const BODY=2*(1-TOWER.Y0)*(1-TOWER.S)/(SPAN/100)/2+TOWER.SLAB
const insetTop=computed(()=>props.insets?.top??150),insetBottom=computed(()=>props.insets?.bottom??190)
const clearH=computed(()=>Math.max(220,view.value.height-insetTop.value-insetBottom.value))
// 一般按屏幕宽铺满；矮屏（两层放不下）按高收窄、放在中间
const houseW=computed(()=>house.value?Math.min(view.value.width,Math.floor(clearH.value/BODY)):view.value.width)
const ox=computed(()=>house.value?(view.value.width-houseW.value)/2:0)
const stairW=computed(()=>houseW.value*TOWER.S)
// 世界：大房子里是「一层楼」那么大（全景图宽 worldW、高 worldH，每层露出 SPAN% 那一段、顶上裁掉 Y0）；别的场景就是屏幕
const worldW=computed(()=>house.value?(houseW.value-stairW.value)*100/SPAN:view.value.width)
const worldH=computed(()=>house.value?worldW.value/2:view.value.height)
const cut=computed(()=>worldH.value*TOWER.Y0),boxH=computed(()=>worldH.value-cut.value)
const slab=computed(()=>houseW.value*TOWER.SLAB),roofH=computed(()=>houseW.value*TOWER.ROOF)
const bodyH=computed(()=>2*boxH.value+slab.value)
const towerH=computed(()=>roofH.value+bodyH.value+houseW.value*TOWER.GROUND)
// 第 f 层（0 楼下）房间方框的上沿（离楼顶多少像素）；floorTop 是这层全景图的顶（比方框高出裁掉的天花板）
const boxTop=f=>roofH.value+(1-f)*(boxH.value+slab.value)
const floorTop=f=>boxTop(f)-cut.value
// 第 f 层的全景百分比 → 楼里的像素
const towerX=(px,f)=>stairW.value+(px-LEVELS[f].a)*worldW.value/100
const towerY=(py,f)=>floorTop(f)+py*worldH.value/100
const cam=computed(()=>house.value?Math.round(roofH.value-insetTop.value-Math.max(0,(clearH.value-bodyH.value)/2)):0)
const bounds=computed(()=>{
  if(!house.value)return view.value
  const f=petFloor.value
  return {left:view.value.left+ox.value+towerX(0,f),top:view.value.top+floorTop(f)-cam.value,width:worldW.value,height:worldH.value}
})
const worldStyle=computed(()=>house.value?{left:ox.value.toFixed(1)+'px',width:houseW.value.toFixed(1)+'px',height:towerH.value.toFixed(1)+'px',transform:'translate3d(0,'+(-cam.value).toFixed(1)+'px,0)'}:{})
// 以前上下滑镜头、跟着袋鼠走的地方：现在整栋楼都在屏幕里，不用挪
function focus(){}
function focusFloor(){}
function focusPet(){}
let lastPan=0
const instance=getCurrentInstance()
function measure(){
  const query=uni.createSelectorQuery().in(instance.proxy)
  query.select('.habitat').boundingClientRect(r=>{if(r?.width && r.height)view.value=r}).exec()
}
onMounted(()=>{
  nextTick(measure)
  // 坐滑梯用的「坐着」、吃饭喝咖啡用的「吃」先加载
  if(house.value)addPoses(['plop','eat'])
  // #ifdef H5
  window.addEventListener('resize',measure)
  // #endif
  // #ifdef MP-WEIXIN
  uni.onWindowResize(measure)
  // #endif
  idleLater();blinkLater();twitchLater()
  // 新动作（笑、摔、晕、吃、欢呼）进门 3 秒后再加载，不挤第一屏
  poseTimer=setTimeout(()=>addPoses(atFarm.value?['giggle']:['giggle','plop','dizzy','eat','cheer']),3000)
  if(atFarm.value)setTimeout(()=>{if(canLead.value && !hopping.value)hopTo(SPOT.farm[0],SPOT.farm[1])},500)
})
const sleepingAtStart=atHome.value && props.asleep && props.pet?.name && !props.pet.trip
const hatchSpot=props.homeBackdrop?[50,83]:[24,84]
const start=atFarm.value?[38,82]:sleepingAtStart?FURN.bed.spot:!props.pet?.name?hatchSpot:(SPOT[props.scene]||SPOT.room)
const x=ref(start[0]),y=ref(start[1]),faceLeft=ref(false)
// 三层小楼：袋鼠在第几层（0 一楼）。在滑梯上（蹦到一半）时还是出发那层（坐标也按那层算，到了另一头才换）
// onStairs 正在上下楼；sliding 坐在滑梯上（换成坐着的姿势）
const petFloor=ref(house.value?floorOf(start[0]):0)
const onStairs=ref(false),stairBehind=ref(false),sliding=ref(false),stairSnap=ref(false)
let trip=null,stairTo=0,transitTimers=[],stairSnapTimer
// 小床：out 醒着 / in 在床上睡 / waking 正在伸懒腰（要在 sprite、visiblePet 之前定义，watch(sprite) 一建好就会读它）
// seat 坐在哪件家具上、carried 正被抱着：下面的 sprite、visiblePet 一建好就会读，必须先定义（11-29 晚：放后面时进农场、回家会报错白屏）
const seat=ref(''),carried=ref(false)
const bed=ref(sleepingAtStart?'in':'out'),reaction=ref(''),dragging=ref(false),offering=ref(false)
// 11-30 夜：funPose 临时换的动作（被找到时欢呼、接住苹果在吃、摔屁股墩、笑成一团、晕乎乎）；hiding 捉迷藏躲在哪儿；photoIdx 拍照时摆的姿势；extraPoses 进门后再加载的动作图
const funPose=ref(''),hiding=ref(''),photoIdx=ref(0),extraPoses=ref([])
const PHOTO_POSES=['wave','happy','cheer','heart','jump','stretch','eat','idle']
const cheer=ref(false),hopping=ref(false),travelMs=ref(0)
const apple=ref(null),particles=ref([])
let leadTarget=null,chargeTimer,chargeFullTimer,unchargeTimer,chargeAt=0,tapCount=0,lastTap=0,gesture=null,reactionTimer,cheerTimer,idleTimer,offerTimer,blinkTimer,twitchTimer,swapTimer,arriveTimer,particleTimers=[],hopTimers=[],queued=null,serial=0,suppressClick=0,lastPulse=0,rubDistance=0,careLatched=false
// 一跳 0.64 秒：0–27% 踩在地上（下蹲、发力、蹬地），27%–75% 在空中（只在这段往前挪），75% 起着地、落地缓冲
// 每帧的时刻、淡入、弧线由 .dev/pet-redesign-20261127/art/hopcss.py 生成，改节奏要改那里再生成
const HOP_MS=640,LIFT=.27,LAND=.75
// 39 帧（每秒 60 张）是均匀排的，离地、着地落在别的位置：[离地, 着地] 占一跳的比例，要和 arc-normal / arc-fast / arc-high 对上
const PHASE39={normal:[15/39,30/39],fast:[10/33,24/33],high:[15/54,41/54]}
// 长按袋鼠蓄力：压扁、攒满了会抖；松手原地大跳（HIGH_MS 一跳，跳得更高）。跟着手指跳时每跳最多挪 STEP
const HIGH_MS=900
// 跳的步长：大房子里袋鼠小，一跳挪 6.5%（整栋房子宽的百分比）
const stepLen=()=>house.value?6.5:10
const power=ref(''),chargeFull=ref(false),launched=ref(false),high=ref(false)
// 回家时先蹦 3 下到地毯上，再转过来抱着背包
const arriveHop=ref(false)
const running=computed(()=>hopping.value||props.motion==='leave'||(props.motion==='arrive' && arriveHop.value))
const turned=computed(()=>props.motion==='arrive'?running.value:faceLeft.value && !props.motion)
// 小动作：隔几秒随机眨眼（偶尔连眨两下）、随机抖一只耳朵；换表情时身子轻轻一弹
const blinking=ref(false),twitch=ref(''),swapping=ref(false)
function blinkLater(){clearTimeout(blinkTimer);blinkTimer=setTimeout(blinkOnce,2200+Math.random()*3400)}
function blinkOnce(twice){
  if(!props.motion && !running.value){blinking.value=true;setTimeout(()=>blinking.value=false,140)}
  if(!twice && Math.random()<.28){blinkTimer=setTimeout(()=>blinkOnce(true),330);return}
  blinkLater()
}
function twitchLater(){clearTimeout(twitchTimer);twitchTimer=setTimeout(twitchOnce,2600+Math.random()*4200)}
function twitchOnce(){
  if(!props.motion && !running.value && !reaction.value){twitch.value=Math.random()<.5?'l':'r';setTimeout(()=>twitch.value='',560)}
  twitchLater()
}
const position=computed(()=>inBath.value?{x:48,y:83}:props.scene==='feed'?{x:44,y:81}:{x:x.value,y:y.value})
// 袋鼠在屏幕边上时，头上的话往里挪一点，不被屏幕切掉（估个宽度：每个字 14px，最宽 62% 屏宽）
const speechShift=computed(()=>{
  if(!props.speech)return null
  const vw=house.value?houseW.value:view.value.width,px=house.value?towerX(position.value.x,petFloor.value):position.value.x*worldW.value/100
  const half=Math.min(vw*.62,String(props.speech).length*14+30)/2,m=8
  // 在滑梯上：话挪到滑梯右边，绕到柱子后面时也不被滑梯盖住
  const lo=house.value && onStairs.value?stairW.value+4:m
  const shift=px-half<lo?lo-(px-half):px+half>vw-m?vw-m-(px+half):0
  return Math.abs(shift)>=1?{transform:'translateX(calc(-50% + '+shift.toFixed(0)+'px))','--sx':shift.toFixed(0)+'px'}:null
})
// 地毯两端最多相隔三跳。一次写好当前点和三个落点，改点地毯才重排。
const waypoints=ref({}),lastHigh=ref(false),cycleEnded=ref(false)
// 换路线时把整段动画时长改一点点（2.56s ↔ 2.5600001s，看不出差别）：Chrome 内核在动画事件里改落点变量时，
// 画面那边会接着用旧落点（袋鼠在楼梯顶上打转、走到头再一下跳过去），改一下时长才会重新读落点
const routeFlip=ref(false)
function setRoute(route){waypoints.value=route;routeFlip.value=!routeFlip.value}
let walked=0,walkEnd=0,walkTarget=null
// 位置过渡的快慢：平时匀速；蓄力一蹦上楼时竖着先快后慢（像跳到最高处正好落到上一层）
const travelEase=ref('linear')
const actorHeight=computed(()=>{
  const {width,height}=bounds.value
  const k=(SIZES[props.scene]||SIZES.room)[Math.max(0,Math.min(2,props.stage??1))]
  return Math.min(height*k,width*k*2.19)*(house.value?HOUSE_PET:1)
})
// 动作图都按同一张画布对齐（脚底在画布底边正中），换动作时袋鼠不会跳位置
const actorStyle=computed(()=>{
  const style={left:position.value.x+'%',top:position.value.y+'%',width:actorHeight.value+'px',height:actorHeight.value+'px'}
  if(hopping.value && hop39.value && !high.value){
    Object.assign(style,waypoints.value,{left:'0px',top:'0px',transition:'none',animationDuration:routeFlip.value?'2.5600001s':'2.56s','--wx':bounds.value.width/100+'px','--wy':bounds.value.height/100+'px'})
  }
  else if(cycleEnded.value||carried.value)style.transition='none'
  else if(travelMs.value)style.transition='left '+travelMs.value+'ms linear,top '+travelMs.value+'ms '+travelEase.value
  // 上下楼途中、刚到另一层换坐标的那一下：直接放到位（不用默认的 .6 秒过渡）
  else if(onStairs.value||stairSnap.value)style.transition='none'
  return style
})
// 12-06 吃饭、喝咖啡、泡澡坐上去也看得见（LIVE_SEAT），坐沙发看书还是贴片
const visiblePet=computed(()=>props.pet && (props.pet.name||props.taps>=3) && (!props.pet.trip||props.due||props.motion) && bed.value!=='in' && (!seat.value||!!LIVE_SEAT[seat.value]) && !hiding.value)
const positionClass=computed(()=>({talking:!!props.speech,stairs:onStairs.value,'tube-in':tube.value==='in','tube-out':tube.value==='out','in-tub':seat.value==='tub',carried:carried.value,'pet-leaving':props.motion==='leave','pet-arriving':props.motion==='arrive','new-pet':!props.pet?.name,'bath-pet':inBath.value,travel39:hop39.value,walk39:hopping.value && hop39.value && !high.value}))
const fed=computed(()=>offering.value||(props.scene==='feed' && props.effect))
const sprite=computed(()=>{
  if(props.motion)return props.pose
  if(!props.pet?.name)return 'hatch'
  if(sliding.value)return 'plop'
  if(props.fun==='photo' && atHome.value)return PHOTO_POSES[photoIdx.value]
  if(funPose.value)return funPose.value
  if(bed.value==='waking')return 'stretch'
  if(carried.value)return 'happy'
  if(seat.value==='table'||seat.value==='coffee')return 'eat'
  if(seat.value==='tub')return 'happy'
  if(inBath.value)return 'tub'
  if(props.scene==='feed')return fed.value?'eat':cheer.value?'happy':props.fullness!=null && props.fullness>=80?'idle':'hungry'
  if(cheer.value)return 'happy'
  if(props.due||props.pet.batch)return 'wave'
  if(props.fullness!=null && props.fullness<20)return 'hungry'
  // 只按心情趴下：夜晚背景（星夜装扮、到家后）只压暗毛色，不让袋鼠一直犯困
  if(props.mood<=20)return 'sleepy'
  if(props.mood<=45)return 'sulky'
  return 'idle'
})
// 本场景可能用到的全部动作（固定清单，挂载时一起加载）
const poses=computed(()=>{
  if(inBath.value)return ['tub']
  if(props.scene==='feed')return ['hungry','eat','happy','idle']
  if(!props.pet?.name)return ['hatch','idle']
  if(atFarm.value)return ['idle','happy','hungry','sulky','sleepy',...extraPoses.value]
  return ['idle','happy','wave','hungry','sulky','sleepy','pack','hop','return','stretch',...extraPoses.value]
})
// 拆块动作：每块的位置、转轴、图片地址一次算好（小程序里模板不调函数更稳）
const pct=v=>v+'%'
// 12-01 袋鼠按年龄换样子：拆块、逐帧蹦跳都用这个年龄自己的数据（look 由 index.vue 按成长阶段设置，asset() 也按它取图）。
// 某个年龄的蹦跳图还没做好时（hops 里是 null）不用逐帧，用这个年龄自己的动作图跳，不借成年的图。
const AGE_KEYS=['baby','teen']
const rigs=computed(()=>look.value>=2?adultRigs:(agedRigs[AGE_KEYS[look.value]]||{}))
const hopArt=computed(()=>look.value>=2?{boxes:hopBoxes,atlas:hopAtlas}:agedHops[AGE_KEYS[look.value]])
function piece(name,part,box){
  const origin='transform-origin:'+pct(box[4])+' '+pct(box[5])
  return {src:asset(name+'-'+part),origin,box:'left:'+pct(box[0])+';top:'+pct(box[1])+';width:'+pct(box[2])+';height:'+pct(box[3])+';'+origin}
}
const poseViews=computed(()=>poses.value.map(name=>{
  const r=rigs.value[name]
  if(!r)return {name,cls:'pose-'+name,src:asset(name)}
  const b=r.body
  return {name,cls:'pose-'+name,rig:true,
    body:{src:asset(name+'-body'),box:'left:'+pct(b[0])+';top:'+pct(b[1])+';width:'+pct(b[2])+';height:'+pct(b[3])},
    tail:piece(name,'tail',r.tail),earL:piece(name,'earl',r.earL),earR:piece(name,'earr',r.earR),
    shut:r.shut && {src:asset(name+'-shut'),box:'left:'+pct(r.shut[0])+';top:'+pct(r.shut[1])+';width:'+pct(r.shut[2])+';height:'+pct(r.shut[3])}}
}))
// 每次进入页面时读取覆盖值。精灵图加载失败时，该套回退到原有 13 帧。
const DEFAULT_HOP_FRAMES=39
const overrideFrames=Number(uni.getStorageSync('kangaroo:hop-frames'))
const hopFrameCount=[13,39].includes(overrideFrames)?overrideFrames:DEFAULT_HOP_FRAMES
const failedAtlas=ref({})
function frameError(f){if(f.atlas)failedAtlas.value={...failedAtlas.value,[f.fail]:true}}
const FRAME_NAMES=['crouch','rising','push','extend','takeoff','rise','jump','apex','drop','fall','touch','absorb','land']
const boxStyle=b=>'left:'+pct(b[0])+';top:'+pct(b[1])+';width:'+pct(b[2])+';height:'+pct(b[3])
// 每套图只计算一次三种跳法的眼位修正，起跳时只切 CSS 类名。
function atlasStyle(set,atlas){
  const {clip,eyes,maps,ground}=atlas
  const points=eyes[set],style=[boxStyle(clip)]
  for(const mode of ['normal','fast','high']){
    const path=maps[mode]
    path.forEach((index,j)=>{
      const next=path[(j+1)%path.length]
      const [x,y]=points[index],dx=points[next][0]-x
      const dy=points[next][1]-y-(next===30?13.49:0)
      const lever=y-99.04
      const fix=ground[index]==='1'
        ?'matrix(1,0,'+(dx/lever).toFixed(5)+','+(1+dy/lever).toFixed(5)+',0,0)'
        :'translate('+(100*dx/clip[2]).toFixed(4)+'%,'+(100*dy/clip[3]).toFixed(4)+'%)'
      style.push('--'+mode[0]+j+':'+fix)
    })
  }
  return style.join(';')
}
// 缓存仅保存样式文本，图片元素随当前场景挂载。
const atlasStyles={}
function frameList(set){
  const art=hopArt.value,age=look.value,ck=age+'-'+set
  if(!art || !art.boxes[set==='pack'?'crouch-pack':'crouch'])return []   // 这个年龄没有这套图（宝宝不出门，没有背包套）
  if(hopFrameCount===39 && art.atlas?.grid[set] && !failedAtlas.value[ck]){
    if(!atlasStyles[ck])atlasStyles[ck]=atlasStyle(set,art.atlas)
    return [{key:'atlas-'+ck,set,fail:ck,atlas:true,cls:'atlas-clip atlas-'+set,clip:atlasStyles[ck],
      src:asset('hop60/'+set+'-grid')+'?v='+art.atlas.grid[set]}]
  }
  return FRAME_NAMES.map((n,i)=>{
    const key=set==='pack'?n+'-pack':n,b=art.boxes[key]
    return {key:age+'-'+key,cls:'hf hf-'+(i+1),src:asset('hop-'+key),box:boxStyle(b)}
  })
}
const frameSet=computed(()=>{
  if(!props.pet?.name)return ''
  if(props.motion||props.pet.trip||props.pet.batch||props.due)return 'pack'
  return roam.value?'home':''
})
const frameViews=computed(()=>frameSet.value?frameList(frameSet.value):[])
// 正在用 39 帧精灵图（没加载失败）：跳的弧线、往前挪的时刻、出门回家的路线都换成 39 帧的节奏
const hop39=computed(()=>!!(frameViews.value.length && frameViews.value[0].atlas))
// 12-16 换图前后脸不跳位置：和小窝同一套图，用同一份按眼睛算好的对齐值（loft-art.js）。少年、宝宝的跳跃图整体挪齐；起跳前、落地后站姿的变形按年龄换（蓄力、没攒够站起来另有自己的蹲姿，不套）。
const homeAtlas=computed(()=>hop39.value && frameSet.value==='home')
const hopShift=computed(()=>homeAtlas.value?'left:'+HOP_SHIFT[look.value]+'%':'')
const hopMorph=computed(()=>homeAtlas.value && !power.value?HOP_MORPH[look.value]:'')
const turnBox=computed(()=>turnClip(look.value)),bigTurn=computed(()=>turnSheet(look.value)),turnFor=ref('')
function turnLoaded(){turnFor.value=bigTurn.value}
function turnLost(){turnFor.value=''}
const slotStyle=item=>wearSlot(look.value,item)
// 起跳、停下那一刻定下来这一下用不用过渡图（中途才下载好也不换）；蓄力起跳本来就蹲着，不用。
const turnHop=ref(false)
watch(running,()=>{turnHop.value=homeAtlas.value && !power.value && !launched.value && turnFor.value===bigTurn.value},{flush:'sync'})
const packViews=computed(()=>frameList('pack'))
const frames=ref({})
function frameOk(key){if(!frames.value[key])frames.value={...frames.value,[key]:true}}
const framesReady=computed(()=>frameViews.value.length>0 && frameViews.value.every(f=>frames.value[f.key]))
// 蹦完那一下：跳跃图立刻收起，站姿从蹲着的样子直起来（settling 期间放 pose-in）。12-14 起不再让「着地」那张留着淡出，淡出的那段两只叠着就是重影
const settling=ref(false);let settleTimer
watch(running,(now,before)=>{
  clearTimeout(settleTimer);settling.value=!now && before && framesReady.value
  if(settling.value || cycleEnded.value)settleTimer=setTimeout(()=>{settling.value=false;cycleEnded.value=false},170)
})
watch(sprite,(now,before)=>{
  if(!before || now===before || running.value || props.motion)return
  swapping.value=false;clearTimeout(swapTimer)
  nextTick(()=>{swapping.value=true;swapTimer=setTimeout(()=>swapping.value=false,280)})
})
const canDress=computed(()=>['idle','happy','hungry','sulky','wave'].includes(sprite.value))
// 12-02 装扮按年龄摆：宝宝头大脖子低、少年自带绿方巾，草帽/围巾/鲜花各自挪到这个年龄的头顶、脖子、爪子上
const wearAge=computed(()=>['w-baby','w-teen',''][look.value]??'')
// 12-06 坐在椅子上吃：一直嚼；捧着咖啡：隔一会儿抿一口；泡在浴缸里：左右晃
const bodyClass=computed(()=>props.motion==='leave'||props.motion==='arrive'?'':reaction.value||(seat.value==='table'?'chew':seat.value==='coffee'?'sip':seat.value==='tub'?'wash':'breathe'))
const cupOn=computed(()=>seat.value==='coffee' && sprite.value==='eat')
const snackStyle=computed(()=>{
  const p=apple.value || {x:78,y:78}
  return {left:p.x+'%',top:p.y+'%'}
})
// 手指位置 → 百分比。大房子里先认手指在哪层（不给 f 时），再换成那层的全景百分比；给了 f 就按那层算（拖着走时手指出了这层也照算）
function point(evt,f){
  const t=evt.touches?.[0]||evt.changedTouches?.[0]||evt.detail||evt
  const cx=t.clientX??t.x??evt.clientX,cy=t.clientY??t.y??evt.clientY
  if(!Number.isFinite(cx)||!Number.isFinite(cy))return null
  if(!house.value){const b=bounds.value;return {x:(cx-b.left)*100/b.width,y:(cy-b.top)*100/b.height}}
  const ty=cy-view.value.top+cam.value,fl=f??floorAt(ty)
  return {x:LEVELS[fl].a+(cx-view.value.left-ox.value-stairW.value)*100/worldW.value,y:(ty-floorTop(fl))*100/worldH.value,f:fl}
}
const floorAt=ty=>ty<boxTop(0)-slab.value/2?1:0
function react(value,ms){
  clearTimeout(reactionTimer);reaction.value=value;reactionTimer=setTimeout(()=>reaction.value='',ms)
}
// 开心表情保持一会儿；持续摸的时候只延长，不反复切换
function cheerFor(ms){clearTimeout(cheerTimer);cheer.value=true;cheerTimer=setTimeout(()=>cheer.value=false,ms)}
const PARTICLE_TEXT={leaf:'☘',star:'✦',heart:'♥'}
function burst(kind,p){
  const id=++serial,offset=(id%3-1)*3
  const text=kind==='note'?(id%2?'♪':'♫'):PARTICLE_TEXT[kind]||''
  // 大房子里粒子画在整栋楼上（像素）：默认在袋鼠那层，家具上的传 f
  const f=p.f??petFloor.value
  const style=house.value?{left:towerX(p.x+offset,f).toFixed(1)+'px',top:towerY(p.y,f).toFixed(1)+'px'}:{left:(p.x+offset)+'%',top:p.y+'%'}
  particles.value=[...particles.value.slice(-8),{id,kind,text,style}]
  const timer=setTimeout(()=>{particles.value=particles.value.filter(v=>v.id!==id);particleTimers=particleTimers.filter(v=>v!==timer)},1150)
  particleTimers.push(timer)
}
function knock(){burst('ring',{x:hatchSpot[0],y:hatchSpot[1]-4,f:0});emit('knock')}
// 一跳一跳地走到目标点：脚踩在地上时不动，每跳只在空中那一段往前挪一格，落地时刚好到。
// opt.inPlace 原地蹦；opt.single 只跳一下（跟着手指时用，每下最多挪 STEP）；opt.turn 原地蹦并在最高点转身；opt.high 蓄力大跳；opt.launch 从蓄力的样子直接起跳
// opt.leap 一下跳到目标（不管多远，蓄力一蹦上楼用）
function stopHops(){hopTimers.forEach(clearTimeout);hopTimers=[];queued=null}
function finishAtlasHop(){
  if(props.motion==='arrive'){
    clearTimeout(arriveTimer);cycleEnded.value=true;arriveHop.value=false
    return
  }
  if(!hopping.value)return
  const next=!high.value && nextTarget()
  if(next){hopTo(next[0],next[1],{single:next[2]});return}
  if(onStairs.value)return
  cycleEnded.value=!high.value
  stopHops();hopping.value=false;travelMs.value=0;high.value=false;launched.value=false
}
function holdLanding(){
  // 先绘制 CSS 终点那一格，再收起跳跃图换回站姿。
  if(hopping.value && !high.value){
    walked=walkEnd
    const next=nextTarget()
    if(next){hopTo(next[0],next[1],{single:next[2]});return}
    if(onStairs.value)return
  }
  if(hopping.value || arriveHop.value)hopTimers.push(setTimeout(finishAtlasHop,20))
}
function walkBoundary(){
  if(!hopping.value || high.value)return
  walked++
  const target=leadTarget||walkGoal||queued
  if(!target || (target[0]===walkTarget?.[0] && target[1]===walkTarget?.[1]))return
  const next=nextTarget()
  if(next)hopTo(next[0],next[1],{single:next[2]})
  else if(!onStairs.value)finishAtlasHop()
}
function hopTo(tx,ty,opt={}){
  const {inPlace,single,turn}=opt,sx=x.value,sy=y.value
  let dx=tx-sx,dy=ty-sy
  const dist=Math.hypot(dx,dy*1.6)
  stopHops()
  if(dist<1.5 && !inPlace){hopping.value=false;travelMs.value=0;high.value=false;launched.value=false;return}
  const planLead=single && hop39.value
  const STEP=stepLen()
  if(single && !planLead && dist>STEP && !opt.leap){dx*=STEP/dist;dy*=STEP/dist}
  const dur=opt.high?HIGH_MS:HOP_MS
  const [lift,land]=hop39.value?PHASE39[opt.high?'high':'normal']:[LIFT,LAND]
  const hops=inPlace||opt.leap?1:planLead?Math.max(1,Math.min(3,Math.ceil((dist-1.5)/STEP))):single?1:Math.max(1,Math.min(3,Math.round(dist/9)))
  const fraction=i=>planLead && dist?Math.min(1,i*STEP/dist):i/hops
  if(hop39.value && !opt.high){
    if(!hopping.value)walked=0
    walkTarget=[tx,ty];walkEnd=walked+hops
    const route={'--reps':String(walkEnd)}
    for(let i=0;i<4;i++){
      const slot=(walked+i)%4,f=fraction(Math.min(i,hops))
      route['--x'+slot]=String(sx+dx*f);route['--y'+slot]=String(sy+dy*f)
    }
    setRoute(route)
  }
  cycleEnded.value=false
  lastHigh.value=!!opt.high
  high.value=!!opt.high;launched.value=!!opt.launch
  hopping.value=true;travelMs.value=inPlace?0:Math.round(dur*(land-lift))
  // 要往反方向跳：在离地那一下转过去（转身藏在起跳的动作里）；原地转身在最高点转
  if(!inPlace && Math.abs(dx)>1 && (dx<0)!==faceLeft.value)hopTimers.push(setTimeout(()=>faceLeft.value=dx<0,lift*dur))
  if(turn)hopTimers.push(setTimeout(()=>faceLeft.value=!faceLeft.value,(lift+land)/2*dur))
  for(let i=1;i<=hops;i++){
    if(!inPlace)hopTimers.push(setTimeout(()=>{x.value=sx+dx*fraction(i);y.value=sy+dy*fraction(i)},(i-1+lift)*dur))
    hopTimers.push(setTimeout(()=>landed(opt.high),(i-1+land)*dur))
  }
  if(hop39.value){
    // 正常收尾跟随 CSS 的真实结束事件；减少动态或页面切后台时也能退出。
    hopTimers.push(setTimeout(finishAtlasHop,hops*dur+250))
    return
  }
  hopTimers.push(setTimeout(()=>{
    // 跳的时候又点了地毯、或手指还按着往前拖：落地后接着跳（不打断这一跳，动作不乱）
    const next=!opt.high && nextTarget()
    if(next){hopTimers.push(setTimeout(()=>hopTo(next[0],next[1],{single:next[2]}),40));return}
    hopping.value=false;travelMs.value=0;hopTimers=[];high.value=false;launched.value=false
  },hops*dur-40))
}
// 落地：脚下扬起一小团土；大跳落地再冒星星、手机轻轻一震（12-01 主人嫌乱：小窝里蹦跳不出声）
function landed(big){
  if(!roam.value)return
  burst('dust',{x:position.value.x-2,y:position.value.y});burst('dust',{x:position.value.x+3,y:position.value.y})
  if(big){burst('star',{x:position.value.x-6,y:position.value.y-actorHeight.value/bounds.value.height*70});burst('star',{x:position.value.x+8,y:position.value.y-actorHeight.value/bounds.value.height*60});buzz('medium')}
}
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
function nextTarget(){
  if(leadTarget){
    const d=Math.hypot(leadTarget[0]-x.value,(leadTarget[1]-y.value)*1.6)
    if(d>=1.5)return [leadTarget[0],leadTarget[1],true]
    if(!gesture||gesture.kind!=='lead')leadTarget=null
    return null
  }
  if(walkGoal){
    const d=Math.hypot(walkGoal[0]-x.value,(walkGoal[1]-y.value)*1.6)
    if(d>=1.5)return [walkGoal[0],walkGoal[1],true]
    // 走到了：坐下、吃饭这类「到了再做」的事接着做（单独的计时，不跟跳的计时一起被清掉）
    walkGoal=null
    // 走到滑梯口的平台：接着就滑下去 / 蹦上去（climb 里把这一跳收住）
    if(arrival?.fn===climb && hopping.value && hop39.value){arrive();return null}
    if(arrival)setTimeout(arrive,40)
  }
  if(queued){const q=queued;queued=null;return [q[0],q[1],false]}
  return null
}
const floorBox=computed(()=>FLOOR_BOX[props.scene]||FLOOR_BOX.room)
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const floorPoint=p=>{
  if(house.value){const L=LEVELS[p.f??petFloor.value];return [clamp(p.x,L.lo,L.hi),clamp(p.y,79,92)]}
  const f=FLOOR[props.scene]||FLOOR.room;return [clamp(p.x,f[0],f[1]),clamp(p.y,f[2],f[3])]
}
function callHere(e){
  if(Date.now()<suppressClick)return
  touched()
  if(props.fun)return
  if(hiding.value){emit('hint','它躲起来了，楼上楼下找找露在外面的'+(HIDE[hiding.value].kind==='ears'?'耳朵':'尾巴'));return}
  if(bed.value==='waking')return
  if(bed.value==='in'){wakeOrShow();return}
  if(!floorTap.value)return
  const p=point(e);if(!p)return
  const [tx,ty]=floorPoint(p)
  burst('ring',{x:tx,y:ty});idleLater()
  if(house.value){standUp();walkTo(tx,ty,null,true);return}
  if(hopping.value)queued=[tx,ty]
  else hopTo(tx,ty)
}
// 走到某处（大房子里用）：每次最多跳三下，落地后接着往目标跳；到了再做 onArrive
// 两层小楼：目标在别的楼层就先走到滑梯口，钻管子滑下去 / 蓄力一蹦上去，再走过去。follow：人叫它去的（以前镜头跟着走，现在一屏看全，留着不用）
let walkGoal=null,arrival=null
function walkTo(tx,ty,onArrive,follow){
  if(house.value){
    const tf=floorOf(tx)
    if(onStairs.value||tf!==petFloor.value){
      trip={tx,ty,fn:onArrive||null,f:tf,follow:!!follow||!!trip?.follow}
      if(follow && Date.now()-lastPan>600)focusPet()
      if(!onStairs.value)toStairs()
      return
    }
    trip=null
    if(follow)focusFloor(tf)
  }
  walkGoal=[tx,ty];arrival=onArrive?{x:tx,y:ty,fn:onArrive}:null
  if(Math.hypot(tx-x.value,(ty-y.value)*1.6)<1.5){walkGoal=null;arrive();return}
  if(!hopping.value)hopTo(tx,ty,{single:true})
}
function arrive(){const a=arrival;arrival=null;if(a && Math.hypot(a.x-x.value,(a.y-y.value)*1.6)<3)a.fn()}
// ---------- 12-06 管子滑梯（主人：「改成不是这种下来，就是纯滑梯下来」；换掉 12-01 的螺旋滑梯） ----------
// 下楼：走到楼上平台，坐下往管口一钻，在管子里「呼——」滑下去，从楼下出口滑出来；上楼：在楼下出口前蹲一下蓄力，「嘣」地蹦上平台。
// 直接放到某处（坐下、起床、躲猫猫……）：顺便认出在哪层，滑到一半、蹦到一半的都作废
function place(px,py){stopStairs();x.value=px;y.value=py;if(house.value)petFloor.value=floorOf(px)}
// snap：正在上下楼就直接放到要去的那层滑梯口旁边
function stopStairs(snap){
  const busy=onStairs.value
  if(snap && busy){const f=stairTo;petFloor.value=f;x.value=LEVELS[f].lo+1;y.value=86}
  transitTimers.forEach(clearTimeout);transitTimers=[]
  trip=null;onStairs.value=false;tube.value=''
  if(!busy)return
  sliding.value=false;travelMs.value=0;travelEase.value='linear'
  if(power.value==='charge')power.value=''
  if(high.value){stopHops();hopping.value=false;high.value=false;launched.value=false}
}
// 滑梯那一列里的点（画里宽、高的比例，见 SLIDE）→ 第 f 层的百分比坐标
function colPoint(c,f){
  const X=c[0]*stairW.value,Y=boxTop(1)+c[1]*bodyH.value
  return [LEVELS[f].a+(X-stairW.value)*100/worldW.value,(Y-floorTop(f))*100/worldH.value]
}
// 第 from 层的坐标换成第 to 层的（楼里同一个位置）
const toFloor=(p,from,to)=>[p[0]-LEVELS[from].a+LEVELS[to].a,p[1]+(floorTop(from)-floorTop(to))*100/worldH.value]
// 每层的滑梯口：楼上是管口右边的平台，楼下是出口前面
const stairSpot=f=>colPoint(f?SLIDE.deck:SLIDE.land,f)
// 先跳到这层的滑梯口
function toStairs(){
  const e=stairSpot(petFloor.value)
  walkGoal=[e[0],e[1]];arrival={x:e[0],y:e[1],fn:climb}
  if(Math.hypot(e[0]-x.value,(e[1]-y.value)*1.6)<1.5){walkGoal=null;arrival=null;climb();return}
  if(!hopping.value)hopTo(e[0],e[1],{single:true})
}
// 到了滑梯口：往下就钻管子，往上就蓄力一蹦
function climb(){
  if(!trip||!house.value||!canWalk.value){trip=null;return}
  const f=petFloor.value,to=trip.f>f?f+1:f-1
  // 跳过来的那一下就此收住
  stopHops();hopping.value=false;high.value=false;launched.value=false;cycleEnded.value=false;travelMs.value=0
  stairTo=to;onStairs.value=true;idleLater()
  if(to<f)slideDown(f,to);else jumpUp(f,to)
}
// 钻管子：坐下，往管口一钻（缩小、淡掉）；在管子里滑 TUBE_MS（沿着管子冒几个小音符）；从楼下出口冒出来，滑到出口前面
const tube=ref(''),TUBE_MS=950
function slideDown(f,to){
  const m=colPoint(SLIDE.mouth,f)
  sliding.value=true;faceLeft.value=true
  transitTimers.push(setTimeout(()=>{travelMs.value=260;x.value=m[0];y.value=m[1];tube.value='in';sfx('slide',{volume:.75})},180))
  // 钻进去了：换成楼下那层的坐标，先放在出口里（这时看不见）
  transitTimers.push(setTimeout(()=>{
    const e=colPoint(SLIDE.exit,to)
    stairSnap.value=true;clearTimeout(stairSnapTimer);stairSnapTimer=setTimeout(()=>stairSnap.value=false,90)
    travelMs.value=0;petFloor.value=to;x.value=e[0];y.value=e[1];faceLeft.value=false
    const n=SLIDE.along.length
    SLIDE.along.forEach((c,i)=>{if(i>2 && i<n-2 && i%3===0)transitTimers.push(setTimeout(()=>{const p=colPoint(c,to);burst('note',{x:p[0],y:p[1],f:to})},i*TUBE_MS/n))})
  },480))
  // 从出口冒出来、滑到前面的地上
  transitTimers.push(setTimeout(()=>{
    const s=colPoint(SLIDE.exitFoot,to),land=[LEVELS[to].lo+1.5,86]
    tube.value='out';travelMs.value=160;x.value=s[0];y.value=s[1]
    transitTimers.push(setTimeout(()=>{travelEase.value='cubic-bezier(.2,.7,.3,1)';travelMs.value=520;x.value=land[0];y.value=land[1]},170))
    transitTimers.push(setTimeout(()=>{
      sliding.value=false;tube.value='';travelMs.value=0;travelEase.value='linear'
      burst('dust',{x:land[0]-1.5,y:land[1]});burst('dust',{x:land[0]+1.5,y:land[1]});cheerFor(700);stairArrived(true)
    },730))
  },480+TUBE_MS))
}
// 蓄力一蹦：在出口前蹲 0.42 秒（和长按袋鼠蓄力一个样子），然后大跳，空中那一段竖着直接升到楼上平台（先快后慢）
const CHARGE_MS=420
function jumpUp(f,to){
  const p=toFloor(stairSpot(to),to,f)
  clearTimeout(unchargeTimer);power.value='charge';buzz('light');faceLeft.value=false
  transitTimers.push(setTimeout(()=>{
    power.value=''
    travelEase.value='cubic-bezier(.2,.8,.4,1)'
    hopTo(p[0],p[1],{high:true,launch:true,leap:true})
    transitTimers.push(setTimeout(()=>{stopHops();hopping.value=false;high.value=false;launched.value=false;travelMs.value=0;travelEase.value='linear';stairArrived()},HIGH_MS+40))
  },CHARGE_MS))
}
// 以前「你正看着它这层」才让它自己溜达到别层；现在一屏看全
function watching(){return false}
// 到了另一层：换成那层的坐标（屏幕上的位置不变；钻管子的已经换好了 done），接着去要去的地方（还要再上 / 下一层就接着来）
function stairArrived(done){
  const from=petFloor.value,to=stairTo
  transitTimers=[]
  if(!done){
    const p=toFloor([x.value,y.value],from,to)
    stairSnap.value=true;clearTimeout(stairSnapTimer);stairSnapTimer=setTimeout(()=>stairSnap.value=false,90)
    petFloor.value=to;x.value=p[0];y.value=p[1]
  }
  onStairs.value=false;tube.value=''
  if(hop39.value){const route={...waypoints.value};for(let s=0;s<4;s++){route['--x'+s]=String(x.value);route['--y'+s]=String(y.value)}setRoute(route)}
  const t=trip
  if(!t)return
  if(t.f!==to){climb();return}
  trip=null;walkGoal=[t.tx,t.ty];arrival=t.fn?{x:t.tx,y:t.ty,fn:t.fn}:null
  const next=nextTarget()
  if(next)hopTo(next[0],next[1],{single:next[2]})
}
// 点滑梯：叫袋鼠到这一层来
function tapStairs(f){
  if(Date.now()<suppressClick)return
  touched()
  if(props.fun)return
  if(hiding.value){emit('hint','它躲起来了，先把它找出来吧～');return}
  if(bed.value==='waking')return
  if(bed.value==='in'){wakeUp();return}
  if(!canAct.value){emit('hint','等袋鼠回家，再叫它上楼下楼');return}
  standUp()
  const L=LEVELS[f];burst('ring',{x:L.lo,y:86,f});walkTo(L.lo+2,86,null,true)
}
// 按住地上：大房子里先等一下——按住不动 0.32 秒、或者按住就拖，是「领着袋鼠跳」（只在袋鼠那层）；点一下交给 click
let holdTimer
function raw(e){
  const t=e.touches?.[0]||e.changedTouches?.[0]||e.detail||e
  const cx=t.clientX??t.x??e.clientX,cy=t.clientY??t.y??e.clientY
  return Number.isFinite(cx)&&Number.isFinite(cy)?{x:cx,y:cy}:null
}
function beginFloor(e){
  touched()
  if(e.touches?.length>1)return
  if(!house.value){beginLead(e);return}
  const r=raw(e),p=point(e);if(!r||!p)return
  gesture={kind:'floor',sx:r.x,sy:r.y,prev:p,origin:p,dist:0,mouse:e.type==='mousedown',f:p.f}
  clearTimeout(holdTimer)
  holdTimer=setTimeout(()=>{if(gesture?.kind==='floor' && bed.value==='out' && gesture.f===petFloor.value){const g=gesture;gesture=null;startLead(g.prev,g.mouse)}},320)
}
function mouseFloor(e){if(Date.now()>=suppressClick)beginFloor(e)}
// 按住地毯：袋鼠一下一下追着手指跳；松手后跳到最后按的地方停下
const canLead=computed(()=>roam.value && !onStairs.value && bed.value==='out' && props.pet?.name && !props.pet.trip && !props.pet.batch && !props.motion && !props.playing && !props.busy && !props.fun && !hiding.value)
function beginLead(e){const p=point(e);if(p)startLead(p,e.type==='mousedown')}
function startLead(p,mouse){
  if(!canLead.value || power.value==='charge')return
  standUp();walkGoal=null;arrival=null;trip=null
  gesture={kind:'lead',prev:p,origin:p,dist:0,mouse,ring:Date.now(),f:house.value?petFloor.value:undefined}
  leadTarget=floorPoint(p);burst('ring',{x:leadTarget[0],y:leadTarget[1]});idleLater();buzz('light')
  if(!hopping.value)hopTo(leadTarget[0],leadTarget[1],{single:true})
}
// 长按袋鼠蓄力（要有逐帧图、袋鼠没在跳；坐在椅子上、浴缸里不行）
const canCharge=computed(()=>canLead.value && framesReady.value && !running.value && !seat.value)
function startCharge(){
  if(!gesture||gesture.kind!=='pet'||gesture.dist>12||!canCharge.value)return
  clearTimeout(unchargeTimer);power.value='charge';chargeAt=Date.now();buzz('light')
  chargeFullTimer=setTimeout(()=>{if(power.value==='charge'){chargeFull.value=true;buzz('light')}},700)
}
function stopCharge(release){
  clearTimeout(chargeTimer);clearTimeout(chargeFullTimer)
  // 蓄力一蹦上楼时的蹲下不是手按出来的：松手、拖开都不管
  if(power.value!=='charge'||onStairs.value)return false
  const held=Date.now()-chargeAt,full=chargeFull.value
  power.value='';chargeFull.value=false
  if(release && held>=120){hopTo(x.value,y.value,{inPlace:true,high:full||held>=450,launch:true});return true}
  // 没攒够或改成摸了：慢慢站起来
  power.value='unch';unchargeTimer=setTimeout(()=>{if(power.value==='unch')power.value=''},170)
  return false
}
// 没人碰的时候，袋鼠自己找点事做：蹦到地毯别处、原地蹦一下、转个身
const canIdle=computed(()=>props.active && roam.value && !onStairs.value && bed.value==='out' && !seat.value && !carried.value && props.pet?.name && !props.pet.trip && !props.pet.batch && !props.due && !props.motion && !props.playing && !props.busy && !props.fun && !hiding.value && !funPose.value && ['idle','sulky','hungry'].includes(sprite.value))
function idleLater(){clearTimeout(idleTimer);idleTimer=setTimeout(idleTick,4200+Math.random()*3800)}
function idleTick(){
  if(canIdle.value && !gesture && !hopping.value && !reaction.value && house.value && Date.now()>=choreUntil && Date.now()-lastTouch>12000 && Math.random()<.55){doChore();idleLater();return}
  if(canIdle.value && !gesture && !hopping.value && !reaction.value && house.value && Date.now()>=choreUntil){
    const r=Math.random(),hungry=props.fullness!=null && props.fullness<35
    const L=LEVELS[petFloor.value],w=watching()
    // 饿了自己去厨房（你正看着它就镜头跟着）；你正看着它这层时不自己跑去别层的沙发（免得一转眼屋里就空了）
    if(hungry && r<.35){const s=FURN.table.spot;walkTo(s[0]-5,s[1],null,w);emit('speak')}
    else if(r<.18 && (petFloor.value===0||!w))goSit('sofa',14000+Math.random()*12000,true)
    else if(r<.6)walkTo(L.lo+1+Math.random()*(L.hi-L.lo-2),80+Math.random()*10)
    else if(framesReady.value)hopTo(x.value,y.value,{inPlace:true,turn:r>.85})
    else faceLeft.value=!faceLeft.value
    idleLater();return
  }
  if(canIdle.value && !gesture && !hopping.value && !reaction.value){
    const r=Math.random()
    if(r<.5){const f=FLOOR[props.scene]||FLOOR.room;hopTo(f[0]+6+Math.random()*(f[1]-f[0]-12),f[2]+1+Math.random()*(f[3]-f[2]-4))}
    else if(r<.78){if(framesReady.value)hopTo(x.value,y.value,{inPlace:true});else react('boing',720)}   // 原地蹦：有逐帧图就用逐帧
    else if(framesReady.value)hopTo(x.value,y.value,{inPlace:true,turn:true})   // 转身：原地蹦起来在空中转过去
    else faceLeft.value=!faceLeft.value
  }
  idleLater()
}
// ---------- 11-30 袋鼠自己找事做（主人：「增加点交互性、动画效果」）：看书、看窗外、浇花、跳舞、煮汤、打个盹，头上冒一句话 ----------
let lastTouch=Date.now(),choreUntil=0,lastChore='',choreTimers=[],napping=false
const holding=ref('')
function touched(){lastTouch=Date.now();choreUntil=0;if(holding.value)holding.value=''}
function chore(fn,ms){choreTimers.push(setTimeout(fn,ms))}
function windowLine(){
  const w=props.weather
  if(w==='rain')return '下雨啦，窗户上滴滴答答的。'
  if(w==='snow')return '下雪了！外面白茫茫一片。'
  if(w==='rainbow')return '快看，窗外挂着彩虹！'
  if(props.night)return '星星出来了，一闪一闪的。'
  return Math.random()<.5?'今天太阳真好，想出去走走。':'窗外的小鸟在唱歌。'
}
// 每层看窗外站的地方：楼下客厅沙发前、楼上卧室小床前
const WINDOW_SPOTS=[[26.5,85],[136.5,86]]
// 每件事要走去的地方（横向位置）；看窗外走到最近的窗，跳舞原地
const CHORE_AT={read:26,water:17.5,cook:40.5,nap:138}
function doChore(){
  let list=['read','window','water','dance','cook'].filter(k=>k!==lastChore)
  if(!props.night && props.mood!=null && props.mood<=70 && lastChore!=='nap')list.push('nap')
  if(lastChore!=='hide'){list.push('hide');if((props.pet?.seekLeft??0)>0)list.push('hide')}
  // 大多时候只挑这层就能做的事，偶尔才自己上楼下楼（12-06 一屏看全，看得见它钻滑梯）
  const here=petFloor.value,inView=v=>floorOf(v)===here
  // 只剩这层的事时捉迷藏只留一份，免得一半时候都在喊「玩捉迷藏」（和以前一样大约四次里一次）
  if(Math.random()<.75){const ok=list.filter(k=>k==='dance'||k==='hide'||k==='window'||inView(CHORE_AT[k]));list=ok.length?[...new Set(ok)]:['dance']}
  const kind=list[Math.floor(Math.random()*list.length)];lastChore=kind
  choreUntil=Date.now()+9000
  const top=()=>position.value.y-actorHeight.value/bounds.value.height*95
  if(kind==='hide'){startHide(false);return}
  if(kind==='read'){emit('say','看会儿书～');goSit('sofa',14000+Math.random()*10000,true);return}
  if(kind==='window'){
    // 每层一扇窗：看自己这层的
    const s=WINDOW_SPOTS[petFloor.value]
    walkTo(s[0],s[1],()=>{emit('say',windowLine());burst('star',{x:s[0]+2,y:top()})})
    return
  }
  if(kind==='water'){
    walkTo(17.5,83,()=>{
      faceLeft.value=true;holding.value='can';emit('say','给小花浇浇水～')
      for(let i=0;i<6;i++)chore(()=>burst('drop',{x:14.2+(i%3-1)*.5,y:57.5}),300+i*320)
      chore(()=>{holding.value='';burst('heart',{x:14,y:57});burst('leaf',{x:13.5,y:59})},2600)
    })
    return
  }
  if(kind==='dance'){
    emit('say','啦啦啦～跳个舞！')
    for(let i=0;i<4;i++)chore(()=>{
      if(!canIdle.value)return
      if(framesReady.value && !running.value)hopTo(x.value,y.value,{inPlace:true,turn:i%2===1});else react('boing',720)
      burst('note',{x:position.value.x-4,y:top()});burst('note',{x:position.value.x+5,y:top()+3})
    },i*(HOP_MS+140))
    return
  }
  if(kind==='cook'){
    walkTo(40.5,83,()=>{
      faceLeft.value=false;emit('say','咕嘟咕嘟，煮点汤喝～')
      for(let i=0;i<6;i++)chore(puff,i*420)
      chore(()=>{burst('heart',{x:40.5,y:top()});cheerFor(1400)},2700)
    })
    return
  }
  // 打个盹：躺到小床上，20 秒后自己醒（点小床也能叫醒）
  emit('say','有点困，眯一会儿…');napping=true
  goSit('bed',0,true)
  chore(()=>{if(napping && bed.value==='in' && !props.asleep)wakeUp();napping=false},22000)
}
// 点袋鼠：点头眯眼享受、点脚丫痒得原地一蹦、点身子弹一下；连着点 3 下开心得原地跳一下冒星星
function tapPet(e){
  if(Date.now()<suppressClick)return
  touched()
  if(props.fun==='photo'){nextPose();return}
  if(inBath.value){rub({x:50,y:58},22);return}
  if(seat.value==='tub'){rub({x:position.value.x,y:position.value.y-9},22);return}
  const now=Date.now(),top=position.value.y-actorHeight.value/bounds.value.height*80
  tapCount=now-lastTap<520?tapCount+1:1;lastTap=now
  cheerFor(1500);idleLater();emit('speak')
  const free=canLead.value && framesReady.value && !running.value && power.value!=='charge'
  if(tapCount>=3 && free){
    tapCount=0;hopTo(x.value,y.value,{inPlace:true});buzz('light')
    burst('star',{x:position.value.x-5,y:top});burst('star',{x:position.value.x+7,y:top+4});burst('heart',{x:position.value.x+1,y:top-3})
    return
  }
  const p=e && point(e,house.value?petFloor.value:undefined),h=p?(position.value.y-p.y)*bounds.value.height/100/actorHeight.value:.5   // 0 在脚底，1 在头顶
  if(h>.56 && !running.value){
    react('pet',900);clearTimeout(blinkTimer);blinking.value=true;setTimeout(()=>{blinking.value=false;blinkLater()},520)
    burst('heart',{x:position.value.x+5,y:top})
  }else if(h<.16 && free){
    hopTo(x.value,y.value,{inPlace:true});burst('heart',{x:position.value.x+5,y:top})
  }else{
    if(!running.value)react('boing',720)
    burst('heart',{x:position.value.x+5,y:top})
  }
}
function shake(){burst('leaf',{x:28,y:30,f:0});react('boing',720);cheerFor(1200);emit('activity')}
function begin(kind,e){
  touched()
  if(e.touches?.length>1||gesture?.kind==='pan')return
  if(props.busy||props.motion||careLatched||offering.value)return
  const f=house.value?petFloor.value:undefined,p=point(e,f);if(!p)return
  gesture={kind,prev:p,origin:p,dist:0,mouse:e.type==='mousedown',f}
  if(kind==='snack'){dragging.value=true;apple.value=p}
  if(kind==='toss'){if(tossFlying.value||props.fun!=='toss'){gesture=null;return}gesture.samples=[{x:p.x,y:p.y,t:Date.now()}];tossHeld.value=p}
  if(kind==='blanket')blanketHeld.value=p
  if(kind==='pet' && canCharge.value){clearTimeout(chargeTimer);chargeTimer=setTimeout(startCharge,260)}
}
function mouseBegin(kind,e){if(Date.now()>=suppressClick)begin(kind,e)}
function rub(p,distance){
  if(props.busy||careLatched||props.effect)return
  rubDistance+=distance
  if(Date.now()-lastPulse>=120){lastPulse=Date.now();burst('bubble',p)}
  react('wash',700)
  if(rubDistance>=72){rubDistance=0;careLatched=true;emit('care','bath')}
}
function move(e){
  if(!gesture)return
  if(gesture.kind==='floor'){
    const r=raw(e);if(!r)return
    if(Math.abs(r.x-gesture.sx)<8 && Math.abs(r.y-gesture.sy)<8){gesture.prev=point(e,gesture.f)||gesture.prev;return}
    // 12-06 一屏看全，不用滑镜头：在袋鼠那层按住一拖就领着它跳，别的层拖了就算了（不当成点一下）
    clearTimeout(holdTimer);const g=gesture;gesture=null;suppressClick=Date.now()+450
    if(bed.value==='out' && g.f===petFloor.value)startLead(point(e,g.f)||g.prev,g.mouse)
    return
  }
  const p=point(e,gesture.f);if(!p)return
  const g=bounds.value,prev=gesture.prev,d=Math.hypot((p.x-prev.x)*g.width/100,(p.y-prev.y)*g.height/100)
  if(d<3)return
  gesture.dist+=d;gesture.prev=p
  if(gesture.kind==='snack'){apple.value=p;return}
  if(gesture.kind==='toss'){tossHeld.value=p;gesture.samples.push({x:p.x,y:p.y,t:Date.now()});if(gesture.samples.length>10)gesture.samples.shift();return}
  if(gesture.kind==='blanket'){blanketHeld.value=p;return}
  if(gesture.kind==='carry'){
    // 12-06 一屏看全两层：抱着袋鼠可以拖到楼上楼下（主人：「洗澡要拉进去」，拖进楼上的浴缸）
    let q=p
    if(house.value){const r=point(e);if(r){q=r;if(r.f!==petFloor.value){petFloor.value=r.f;gesture.f=r.f}}}
    const lift=actorHeight.value*.55*100/bounds.value.height,L=house.value?LEVELS[petFloor.value]:null
    x.value=L?clamp(q.x,L.a-3,L.a+SPAN-1):clamp(q.x,2,98);y.value=clamp(q.y+lift,12,98);return
  }
  if(gesture.kind==='pet' && power.value==='charge' && gesture.dist>14 && roam.value){startCarry();return}
  if(gesture.kind==='tub'){rub(p,d);return}
  if(gesture.kind==='lead'){
    leadTarget=floorPoint(p)
    if(Date.now()-gesture.ring>=260){gesture.ring=Date.now();burst('ring',{x:leadTarget[0],y:leadTarget[1]})}
    if(!hopping.value)hopTo(leadTarget[0],leadTarget[1],{single:true})
    return
  }
  if(gesture.dist>12)stopCharge(false)
  if(!onPet(p)){if(props.playing==='touch')emit('rest');return}
  if(inBath.value||seat.value==='tub'){rub(p,d);return}
  // 11-30 夜挠痒痒：在肚子上快速来回划
  if(roam.value && tickle(p)){idleLater();return}
  // 摸着的时候：开心表情 + 轻轻摇摆；只延长时间，不重新开始动画
  if(reaction.value!=='pet')react('pet',800);else{clearTimeout(reactionTimer);reactionTimer=setTimeout(()=>reaction.value='',800)}
  cheerFor(1100);idleLater()
  if(Date.now()-lastPulse>=280){lastPulse=Date.now();burst('heart',p)}
  if(props.playing==='touch')emit('activity')
}
function onPet(p){
  const a=position.value,b=bounds.value,h=actorHeight.value
  return Math.abs(p.x-a.x)*b.width/100<h*.40 && p.y<a.y && (a.y-p.y)*b.height/100<h
}
function offer(){
  if(props.busy||careLatched||offering.value||props.effect)return
  careLatched=true;offering.value=true;apple.value={x:position.value.x+4,y:position.value.y-actorHeight.value/bounds.value.height*62}
  react('chew',4000)
  clearTimeout(offerTimer);offerTimer=setTimeout(()=>{apple.value=null;emit('care','feed')},350)
}
function tapSnack(){if(Date.now()>=suppressClick)offer()}
function end(e){
  if(!gesture)return
  const g=gesture,p=point(e,g.f)||g.prev;gesture=null;dragging.value=false
  clearTimeout(holdTimer)
  if(g.kind==='floor')return
  if(g.kind==='carry'){suppressClick=Date.now()+450;drop();return}
  if(g.kind==='tub'){if(g.dist>6)suppressClick=Date.now()+450;return}
  if(g.kind==='toss'){suppressClick=Date.now()+450;throwApple(g,p);return}
  if(g.kind==='blanket'){suppressClick=Date.now()+450;dropBlanket(p);return}
  if(g.kind==='snack'){
    suppressClick=Date.now()+450
    if(g.dist<8||onPet(p))offer()
    else apple.value=null
  }else if(g.kind==='lead'){
    suppressClick=Date.now()+450
  }else{
    if(stopCharge(true)||g.dist>6)suppressClick=Date.now()+450
    if(props.playing==='touch')emit('rest')
  }
}
function cancel(){clearTimeout(holdTimer);tossHeld.value=null;blanketHeld.value=null;if(gesture?.kind==='carry')drop();gesture=null;dragging.value=false;stopCharge(false);if(!offering.value)apple.value=null;if(props.playing==='touch')emit('rest')}
function cancelMouse(){if(gesture?.mouse)cancel()}
// 喂食：从递出苹果到吃完一直是「吃」的样子（中间等网络也不切回去）；没喂成就收起
watch(()=>props.busy,(busy)=>{if(!busy){careLatched=false;if(offering.value && !props.effect)setTimeout(()=>{if(offering.value && !props.effect){offering.value=false;reaction.value=''}},120)}})
watch(()=>props.effect,on=>{
  if(on){const wet=inBath.value||seat.value==='tub';react(wet?'wash':seat.value==='coffee'?'sip':'chew',2300);burst(wet?'bubble':'heart',{x:position.value.x+4,y:position.value.y-actorHeight.value/bounds.value.height*80})}
  else{offering.value=false;reaction.value='';cheerFor(1600)}
})
watch(()=>props.motion,v=>{
  if(v){stopHops();stopCharge(false);leadTarget=null;walkGoal=null;arrival=null;clearTimeout(seatTimer);clearInterval(readTimer);seat.value='';carried.value=false;if(house.value)focus(8);hopping.value=false;high.value=false;lastHigh.value=false;cycleEnded.value=false;launched.value=false;travelMs.value=0;place(SPOT.room[0],SPOT.room[1]);bed.value='out'}
  clearTimeout(arriveTimer);arriveHop.value=v==='arrive'
  if(v==='arrive')arriveTimer=hop39.value?setTimeout(finishAtlasHop,3*HOP_MS+250):setTimeout(()=>arriveHop.value=false,3*HOP_MS-40)
})
// 睡觉：每次进小窝袋鼠都在小床上睡（床上的贴片）；点小床、地板，伸个懒腰醒来。晚上没人理它，会自己蹦回小床睡（由页面决定 asleep）
let bedTimer
const bedFront=()=>FURN.bed.spot
function wakeUp(){
  if(bed.value!=='in')return
  clearTimeout(bedTimer);stopHops()
  place(bedFront()[0],bedFront()[1]);faceLeft.value=true
  bed.value='waking';buzz('light')
  burst('heart',{x:bedFront()[0]+1,y:bedFront()[1]-actorHeight.value*95/bounds.value.height})
  bedTimer=setTimeout(()=>{
    bed.value='out';emit('wake');idleLater()
    bedTimer=setTimeout(()=>{if(canLead.value && !hopping.value && !gesture)walkTo(FURN.bed.spot[0]-7,86)},450)
  },1600)
}
// 在床上睡着：镜头没对着三楼（看不见它）时先带你去看，再点一下才叫醒
function wakeOrShow(){wakeUp()}
// 自己回小床：先蹦到床边，落稳了再躺下
function settleInBed(){
  if(!props.asleep || bed.value!=='out' || props.motion || props.playing)return
  standUp()
  if(hopping.value||running.value||gesture){bedTimer=setTimeout(settleInBed,300);return}
  if(Math.hypot(x.value-bedFront()[0],(y.value-bedFront()[1])*1.6)>2){walkTo(bedFront()[0],bedFront()[1]);bedTimer=setTimeout(settleInBed,500);return}
  bed.value='in'
}
watch(()=>props.asleep,v=>{
  if(!atHome.value)return
  // 醒来时页面会把 asleep 改回 false：这时袋鼠已经起床（out），别清掉「蹦回地毯」的计时
  if(v || bed.value!=='out')clearTimeout(bedTimer)
  // 进门：直接在床上睡着；晚上没人理它：自己蹦回小床再躺下
  if(v){if(props.bedtime==='walk')settleInBed();else{stopHops();hopping.value=false;standUp();bed.value='in';place(bedFront()[0],bedFront()[1]);focus(bedFront()[0])}}
  else if(bed.value==='in'){bed.value='out';place(bedFront()[0],bedFront()[1])}
})
// ---------- 大房子里的家具 ----------
const doorOpen=ref(false),fridgeOpen=ref(false),lampOn=ref(false)
const guest=ref(false),guestLine=ref(''),found=ref(false),steam=ref([])
let seatTimer,doorTimer,fridgeTimer,guestTimers=[],readTimer,steamSerial=0
watch(seat,v=>emit('seat',v))
watch(()=>props.findSpot,()=>found.value=false)
const box=b=>({left:b[0]+'%',top:b[1]+'%',width:b[2]+'%',height:b[3]+'%'})
const overlayViews=computed(()=>{
  if(!house.value)return []
  const n=props.night?'-n':'',door=doorOpen.value||props.motion==='leave'||props.motion==='arrive'
  const on={sofa:seat.value==='sofa',bed:bed.value==='in',door,fridge:fridgeOpen.value}
  return Object.keys(OV).map(k=>({key:k,fl:floorOf(OV[k][0]),on:on[k],style:box(OV[k]),src:asset('game/ov-'+k+n)}))
})
const furnViews=computed(()=>Object.keys(FURN).filter(k=>(k!=='diner'||!!dinerKey.value)&&(k!=='plate'||(!!table.value && !dinerKey.value))).map(k=>({key:k,fl:floorOf(FURN[k].box[0]),label:FURN[k].label,style:box(FURN[k].box)})))
const doorShut=computed(()=>!(doorOpen.value||props.motion==='leave'||props.motion==='arrive'))
const tagViews=computed(()=>{
  const p=props.pet
  if(!house.value||!p?.name||props.motion||props.playing||props.fun||carried.value)return []
  const away=!!(p.trip||p.batch)
  const list=Object.keys(TAGS).filter(k=>{
    if(away && NEEDS_PET.includes(k))return false
    if(k==='bed' && bed.value==='in')return false
    if(k==='door' && knocking.value)return false
    if(k==='diner')return !!dinerKey.value && !dinerLeaving.value
    if(k==='plate')return !!table.value && !dinerKey.value
    // 12-06 坐在餐桌、地毯上吃喝的时候不挂「起来」（字会盖在袋鼠头上，吃完自己会下来）
    if(seat.value===k && (k==='table'||k==='coffee'))return false
    return true
  }).map((k,i)=>{
    const t=TAGS[k]
    let text=t[2],top=t[1]
    if(k==='lamp' && lampOn.value)text='关灯'
    if(k==='door' && p.trip)text='旅途中'
    if(seat.value===k){text='起来';if(k==='tub')top=Math.min(top,LIVE_SEAT.tub[1]-actorHeight.value*.86*100/worldH.value-4)}
    const free=k==='gacha' && p.gachaFree!==false
    if(free)text='免费扭蛋'
    const tuck=k==='bed' && tuckReady.value && bed.value!=='in'
    if(tuck)text='哄睡'
    const guide=k==='tub' && bathGuideOn.value
    return {key:k,fl:floorOf(t[0]),text,bob:free||tuck||guide||k==='diner',style:{left:t[0]+'%',top:top+'%',animationDelay:(-i*.37).toFixed(2)+'s'}}
  })
  return list.concat(funTags(p,away))
})
// 行囊放在衣柜前、日记本放在床头柜上（都按一层楼高定大小，脚底对齐）
const propViews=computed(()=>[
  {key:'bag',fl:1,src:asset('bag'),style:figure(.075,412/420,[146.2,74.6])},
  {key:'book',fl:1,src:asset('book'),style:figure(.04,296/360,[140.4,58.1])},
  {key:'rope',fl:0,src:asset('game/ropecoil'),style:figure(.06,320/317,[39.6,91])}].concat(festDecor()))
// 11-30 节日：房子里自动换上节日布置（服务器说今天是什么节）。[高占屏幕, 宽高比, 脚底位置]
const FEST_DECOR={lanterns:[.11,289/320,[40.5,22.5]],tree:[.17,231/360,[149.6,92]],bunting:[.1,360/268,[57.5,24]],mugwort:[.1,225/320,[8.2,40.5]],rabbit:[.08,210/300,[141.6,38.5]]}
function festDecor(){
  const k=props.pet?.festival?.decor,d=FEST_DECOR[k]
  return d?[{key:'fest',fl:floorOf(d[2][0]),src:asset('game/fest-'+k),style:figure(d[0],d[1],d[2])}]:[]
}
// 12-06 楼上走廊的成长墙：出壳、宝宝、少年、成年四张小照片（现在这张亮着，长过的正常，还没长到的是剪影）；称号墙挂着称号
const growFrames=computed(()=>{
  const s=props.pet?.growth?.stage??1
  return [['hatch',0,-1],['idle',0,0],['idle',1,1],['idle',2,2]].map(([n,a,i])=>({key:i,src:asset(n,'webp',a),cls:i<s?'done':i===s?'now':'todo'}))
})
const growWallStyle=computed(()=>box(FURN.growwall.box))
const titleWallStyle=computed(()=>({...box(FURN.titlewall.box),fontSize:Math.max(8,Math.round(worldH.value*.036))+'px'}))
// 咖啡机、浴缸前半边
const brewing=ref(false)
const coffeeStyle=computed(()=>figure(COFFEE_H,COFFEE_RATIO,COFFEE_AT))
const tubFrontStyle=computed(()=>{const t=TUB_FRONT;return {left:towerX(t[0],1).toFixed(1)+'px',top:towerY(t[1],1).toFixed(1)+'px',width:(t[2]*worldW.value/100).toFixed(1)+'px',height:(t[3]*worldH.value/100).toFixed(1)+'px'}})
const windowViews=computed(()=>['rain','snow','rainbow'].includes(props.weather)?WINDOWS.map((w,i)=>({key:i,fl:floorOf(w[0]),style:box(w)})):[])
const sparkle=computed(()=>{const s=house.value && !found.value && SPARK[props.findSpot];return s?{fl:floorOf(s[0]),style:{left:s[0]+'%',top:s[1]+'%'}}:null})
const knocking=computed(()=>house.value && !!props.visitor && !guest.value && !!props.pet?.name && !props.pet.trip && !props.motion)
watch(knocking,k=>{if(k)sfx('knock2',{volume:.9})})
// 站在地上的东西（邻居、扭蛋机、咖啡机……）：按一层楼高定大小，脚底对齐
function figure(h,ratio,at){const px=worldH.value*h;return {left:at[0]+'%',top:at[1]+'%',height:px+'px',width:px*ratio+'px'}}
const guestStyle=computed(()=>figure(.2,390/512,[5.4,79]))
const gachaStyle=computed(()=>figure(GACHA_H,GACHA_RATIO,GACHA_AT))
const gachaWiggle=ref(false)
// 餐桌上的点心和小客人。客人到了服务器才说是谁（table.guest）；页面开着时客人到了，从前门蹦到椅子上
const table=computed(()=>house.value && props.pet?.name?props.pet.table||null:null)
const dinerKey=computed(()=>table.value?.guest||'')
const dinerShown=ref(''),dinerArrive=ref(false),dinerLeaving=ref(false),dinerLine=ref(''),dinerPos=ref(SEAT),plateEmpty=ref('')
let dinerTimers=[]
function plateStyle(kind){const w=worldH.value*.052;return {left:PLATE_AT[0]+'%',top:PLATE_AT[1]+'%',width:w+'px',height:w*(SNACK_RATIO[kind]||.7)+'px'}}
const plate=computed(()=>{
  if(table.value)return {src:asset('game/snack-'+table.value.snack),style:plateStyle(table.value.snack)}
  if(plateEmpty.value)return {src:asset('game/snack-empty'),style:plateStyle('empty'),gone:plateEmpty.value==='fade'}
  return null
})
const diner=computed(()=>{
  const k=dinerShown.value;if(!k)return null
  const h=worldH.value*.105,p=dinerPos.value
  return {src:asset('game/guest-'+k),cls:dinerLeaving.value?'leave':dinerArrive.value?'arrive':'eat',
    style:{left:p[0]+'%',top:p[1]+'%',height:h+'px',width:h*(GUEST_RATIO[k]||.75)+'px'}}
})
// 气泡放在「打招呼」小字上面，不挡字
const dinerSayStyle=computed(()=>({left:dinerPos.value[0]+'%',top:(dinerPos.value[1]-10.5-5.2)+'%',...bubbleShift(0,dinerPos.value[0],dinerLine.value,190)}))
// 每层只露出全景的一段，气泡别伸出这层左右两边（被裁掉）
// 按字数估个宽度（13 号字每字约 13.5 像素），算出要左右挪多少
function bubbleShift(f,px,text,maxW){
  if(!house.value)return {}
  const W=worldW.value,w=Math.min(maxW||999,String(text||'').length*13.5+26),half=w/2
  const at=(px-LEVELS[f].a)*W/100,lo=half+4,hi=W*SPAN/100-half-4
  const shift=Math.max(lo-at,Math.min(0,hi-at))
  return Math.abs(shift)>=1?{marginLeft:shift.toFixed(0)+'px'}:{}
}
function sayAsGuest(text,ms){dinerLine.value=text;dinerTimers.push(setTimeout(()=>{if(dinerLine.value===text)dinerLine.value=''},ms))}
let dinerInit=false
watch(dinerKey,(k,old)=>{
  if(!dinerInit){dinerInit=true;dinerShown.value=k;return}
  if(k && k!==old){
    // 客人到了：前门开一下，客人从前门蹦到椅子上
    dinerTimers.forEach(clearTimeout);dinerTimers=[];dinerLeaving.value=false
    openDoor(1600);dinerShown.value=k;dinerArrive.value=true;dinerPos.value=DOOR_IN;emit('arriving',true)
    dinerTimers.push(setTimeout(()=>emit('arriving',false),4600))
    if(!gesture && !walkGoal && !trip?.follow && Date.now()-lastPan>2500)focus(SEAT[0])
    dinerTimers.push(setTimeout(()=>{dinerPos.value=SEAT},60))
    dinerTimers.push(setTimeout(()=>{dinerArrive.value=false;burst('heart',{x:SEAT[0],y:SEAT[1]-9,f:0});sayAsGuest('我来吃点心啦！',2600);if(!gesture && !walkGoal && !trip?.follow && Date.now()-lastPan>2500)focus(SEAT[0])},1900))
    return
  }
  if(!k && old){
    // 打过招呼：客人说句话，吃完的空盘子留一会儿，客人蹦回前门
    const last=props.pet?.lastGuest
    dinerLeaving.value=false;plateEmpty.value='on'
    if(last?.line)sayAsGuest(last.line,3400)
    burst('heart',{x:SEAT[0]-1,y:SEAT[1]-10,f:0});burst('star',{x:SEAT[0]+2,y:SEAT[1]-12,f:0})
    dinerTimers.push(setTimeout(()=>{dinerLeaving.value=true;dinerPos.value=DOOR_IN;openDoor(2400)},2600))
    dinerTimers.push(setTimeout(()=>{dinerShown.value='';dinerLeaving.value=false;dinerPos.value=SEAT;plateEmpty.value='fade'},4500))
    dinerTimers.push(setTimeout(()=>{plateEmpty.value=''},5400))
  }
},{immediate:true})
// 袋鼠手里的水壶（浇花时）
const heldStyle=computed(()=>{
  const h=actorHeight.value,p=position.value
  return {left:(p.x-(faceLeft.value?2.6:-2.6))+'%',top:(p.y-h*.86*100/bounds.value.height)+'%',width:h*.46+'px',height:h*.35+'px',transform:'translate(-50%,-50%) scaleX('+(faceLeft.value?1:-1)+')'}
})
const eggStyle=computed(()=>house.value?{left:'24%',top:'86%',width:actorHeight.value*.8+'px',height:actorHeight.value*.9+'px'}:{})
// 能走动（上下楼途中也算：叫它去别处，到了这层再去）
const canWalk=computed(()=>house.value && !!props.pet?.name && !props.pet.trip && !props.pet.batch && !props.motion)
const canAct=computed(()=>!!props.pet?.name && !props.pet.trip && !props.pet.batch && !props.motion && !props.playing && !carried.value && !props.fun && !hiding.value)
function flash(flag,ms){flag.value=true;return setTimeout(()=>flag.value=false,ms)}
// 坐上去：沙发、小床换成家具贴片里的它；吃饭、喝咖啡、泡澡（12-06）是袋鼠本身一下蹦上椅子、坐到地毯上、跳进浴缸，会动
function sitDown(name,ms){
  stopHops();hopping.value=false;walkGoal=null;arrival=null;leadTarget=null
  const s=FURN[name].spot;place(s[0],s[1])
  if(name==='bed'){bed.value='in';return}
  if(name==='table' && props.fullness!=null && props.fullness>=90){emit('hint','它还不饿呢，过会儿再来吃吧');cheerFor(1200);return}
  clearTimeout(seatTimer);clearInterval(readTimer);seat.value=name;buzz('light')
  const live=LIVE_SEAT[name]
  if(live){
    faceLeft.value=false;travelMs.value=320;x.value=live[0];y.value=live[1]
    setTimeout(()=>{if(seat.value===name)travelMs.value=0},360)
    const head=()=>live[1]-actorHeight.value*100/worldH.value*.82
    if(name==='table'){emit('care','feed');readTimer=setInterval(()=>{if(seat.value==='table')burst('heart',{x:live[0]+2.5,y:head()})},1300)}
    if(name==='coffee'){emit('care','coffee');readTimer=setInterval(()=>{if(seat.value==='coffee')burst('heart',{x:live[0]+2,y:head()})},1800)}
    if(name==='tub'){emit('hint','在袋鼠身上来回搓，搓出泡泡就洗好了 · 2 草');readTimer=setInterval(()=>{if(seat.value==='tub')burst('bubble',{x:live[0]-2+Math.random()*4,y:head()+Math.random()*6})},650)}
  }
  if(name==='sofa'){
    burst('heart',{x:25,y:60})
    readTimer=setInterval(()=>{if(seat.value==='sofa')burst(Math.random()<.5?'heart':'star',{x:23+Math.random()*4,y:57})},2600)
    if(props.findSpot==='sofa'||props.findSpot==='rug')setTimeout(()=>{if(seat.value==='sofa' && !found.value){found.value=true;foundBurst(25,62);emit('find',props.findSpot)}},1500)
  }
  if(ms)seatTimer=setTimeout(standUp,ms)
}
function standUp(){
  if(!seat.value)return
  clearTimeout(seatTimer);clearInterval(readTimer)
  const s=FURN[seat.value].spot;seat.value='';place(s[0],s[1]);faceLeft.value=s[0]>50;react('boing',720);idleLater()
}
// 走到家具前面再坐上去；quiet：袋鼠自己去的，镜头不跟
function goSit(name,ms,quiet){
  if(!canAct.value)return
  // 在床上打盹：先叫醒，醒过来（1.6 秒）再接着去（和 goCoffee 一样）
  if(bed.value==='in'){if(name==='bed')return;wakeUp();setTimeout(()=>{if(bed.value==='out' && seat.value!==name)goSit(name,ms,quiet)},2200);return}
  standUp()
  const s=FURN[name].spot
  walkTo(s[0],s[1],()=>sitDown(name,ms),!quiet)
}
function openDoor(ms){clearTimeout(doorTimer);doorTimer=flash(doorOpen,ms)}
function tapFurn(key){
  if(Date.now()<suppressClick)return
  if(props.fun)return
  if(hiding.value && NEEDS_PET.includes(key)){emit('hint','它躲起来了，先把它找出来吧～');return}
  if(key==='yard'){touched();emit('furniture','yard');return}
  if(key==='rainbow'){touched();watchRainbow();return}
  if(key==='blanket'){emit('hint','按住小毯子，拖到床上给它盖好');return}
  if(key==='lampoff'){touched();lightsOut();return}
  touched()
  if(key==='gacha'){gachaWiggle.value=false;setTimeout(()=>gachaWiggle.value=true,20);setTimeout(()=>gachaWiggle.value=false,600)}
  if(INFO[key]){const t=TAGS[key];burst('star',{x:t[0],y:t[1]+3,f:floorOf(t[0])});buzz('light');emit('furniture',INFO[key]);return}
  // 冰箱：拿点心招待小客人（袋鼠不在家也行）
  if(key==='fridge'){clearTimeout(fridgeTimer);fridgeTimer=flash(fridgeOpen,1500);buzz('light');setTimeout(()=>emit('furniture','serve'),380);return}
  if(key==='plate'){emit('furniture','plate');return}
  if(key==='diner'){
    if(!dinerKey.value||dinerLeaving.value)return
    burst('heart',{x:SEAT[0],y:SEAT[1]-11,f:0});buzz('light')
    if(canAct.value && !seat.value && bed.value==='out')walkTo(SEAT[0]-4,86,null,true)
    emit('furniture','greet');return
  }
  // 书架：今天幸运草藏在书里就先翻出来，不然打开旅行相册
  if(key==='shelf'){if(props.findSpot==='books' && !found.value && canAct.value){seekFind();return}burst('star',{x:14.5,y:44,f:0});buzz('light');emit('furniture','album');return}
  if(key==='door'){
    // 有客人敲门就开门迎客（和敲门动画同一条件，行囊没拆也能迎；袋鼠能动才会走过去，meetGuest 里自己判断）
    if(props.visitor && !props.pet?.trip && !props.motion){meetGuest();return}
    openDoor(1100);setTimeout(()=>emit('furniture','door'),420);return
  }
  if(key==='lamp'){lampOn.value=!lampOn.value;buzz('light');return}
  // 11-30：炉子打开厨房（袋鼠不在家也能做菜）
  if(key==='stove'){for(let i=0;i<3;i++)setTimeout(puff,i*260);buzz('light');setTimeout(()=>emit('furniture','kitchen'),420);return}
  if(key==='coffee'){goCoffee();return}
  if(!canAct.value||bed.value==='waking')return
  if(key==='bed'){if(bed.value==='in')wakeUp();else goSit('bed');return}
  if(seat.value===key){standUp();return}
  if(key==='table'){clearTimeout(fridgeTimer);fridgeTimer=flash(fridgeOpen,1500);goSit('table',0);return}
  if(key==='sofa'){goSit('sofa',22000);return}
  // 12-06 主人：「洗澡要拉进去」——点浴缸不自己走过去，提示把它拖进来
  if(key==='tub')bathGuide()
}
function puff(){const id=++steamSerial;steam.value=[...steam.value.slice(-5),id];setTimeout(()=>steam.value=steam.value.filter(v=>v!==id),1600)}
function tapTub(){if(Date.now()>=suppressClick)rub({x:155,y:58},14)}
// 吃完、洗完过一会儿自己下来；没吃成（草不够等）也下来
watch(()=>props.effect,on=>{if(!on && ['table','tub','coffee'].includes(seat.value)){clearTimeout(seatTimer);seatTimer=setTimeout(standUp,{coffee:3500,table:2600}[seat.value]||1300)}})
watch(()=>props.busy,b=>{if(!b && ['table','coffee'].includes(seat.value)){const k=seat.value;setTimeout(()=>{if(seat.value===k && !props.effect)standUp()},700)}})
// 抱起来：长按袋鼠攒力时拖动手指；松手放到家具上就坐上去，放在别处就落到地上
function startCarry(){
  clearTimeout(chargeTimer);clearTimeout(chargeFullTimer);power.value='';chargeFull.value=false
  stopHops();hopping.value=false;walkGoal=null;arrival=null;leadTarget=null;trip=null
  carried.value=true;gesture.kind='carry';buzz('light');emit('speak')
}
function dropSeat(px,py){
  if(!house.value)return ''
  const cy=py-actorHeight.value*.5*100/bounds.value.height
  // 只认袋鼠这层的家具（左右放宽一点，好拖进浴缸）
  for(const k of ['sofa','bed','tub','table']){const b=FURN[k].box;if(floorOf(b[0])!==petFloor.value)continue;if(px>=b[0]-2 && px<=b[0]+b[2]+2 && cy>=b[1]-4 && cy<=b[1]+b[3])return k}
  return ''
}
function drop(){
  if(!carried.value)return
  carried.value=false
  const onto=dropSeat(x.value,y.value)
  if(onto){sitDown(onto,onto==='sofa'?22000:onto==='tub'?30000:0);return}
  const [tx,ty]=floorPoint({x:x.value,y:Math.max(y.value,79)})
  travelMs.value=320;x.value=tx;y.value=ty
  setTimeout(()=>{travelMs.value=0;burst('dust',{x:tx-1.5,y:ty});burst('dust',{x:tx+1.5,y:ty});react('boing',720);buzz('light');idleLater()},330)
}
// 今天藏着幸运草的地方：袋鼠走过去翻一翻
function foundBurst(px,py){burst('leaf',{x:px-1,y:py});burst('leaf',{x:px+1,y:py-2});burst('star',{x:px,y:py-4});cheerFor(1600)}
function seekFind(){
  const spot=props.findSpot;if(!spot||found.value)return
  // 袋鼠出门了、行囊还没拆：闪光照样在，点到就算找到（后端领这份不要求袋鼠在家），不用它走过去
  if(props.pet?.trip||props.pet?.batch){found.value=true;const k=SPARK[spot],f=floorOf(k[0]);burst('leaf',{x:k[0]-1,y:k[1],f});burst('star',{x:k[0],y:k[1]-4,f});emit('find',spot);return}
  if(!canAct.value)return
  const s=spot==='rug'?[20,85]:FURN[FIND_AT[spot]].spot
  standUp()
  walkTo(s[0],s[1],()=>{found.value=true;const k=SPARK[spot];foundBurst(k[0],k[1]);emit('find',spot)},true)
}
// 有客人：门口「咚咚」；点门开门，兔子邻居站在门口说句话、递上礼物
function meetGuest(){
  guestTimers.forEach(clearTimeout);guestTimers=[]
  openDoor(3600);focus(8);guest.value=true;guestLine.value=props.visitor?.line||'来串门啦！'
  if(canAct.value && !seat.value)walkTo(FURN.door.spot[0]+2,85)
  guestTimers.push(setTimeout(()=>emit('guest'),900))
  guestTimers.push(setTimeout(()=>{guest.value=false;guestLine.value=''},3400))
}
watch(()=>!!props.visitor,v=>{if(v && canIdle.value && !gesture)walkTo(FURN.door.spot[0]+3,85)})
// 页面下面的快捷按钮（12-06：吃饭、咖啡、洗澡、哄睡）
watch(()=>props.command?.seq,()=>{
  const c=props.command;if(!c)return
  if(c.name==='hide'){if(bed.value==='in')wakeUp();else startHide(true);return}
  // 它躲起来了：吃饭、咖啡、洗澡、哄睡都要先把它找出来（和点家具一样提示，不能点了没反应）
  if(hiding.value){emit('hint','它躲起来了，先把它找出来吧～');return}
  if(c.name==='coffee'){goCoffee();return}
  if(c.name==='bathGuide'){bathGuide();return}
  if(c.name==='tuck'){tuckMe();return}
  if(c.name==='table'){clearTimeout(fridgeTimer);fridgeTimer=flash(fridgeOpen,1500)}
  goSit(c.name,c.name==='tub'?30000:0)
})
// 12-06 喝咖啡：走到小圆桌边，咖啡机咕嘟咕嘟煮好，捧着杯子坐到地毯上慢慢喝
function goCoffee(){
  if(!canAct.value||bed.value==='waking')return
  if(bed.value==='in'){wakeUp();setTimeout(goCoffee,2200);return}
  if(seat.value==='coffee')return
  standUp()
  const s=FURN.coffee.spot
  walkTo(s[0],s[1],brewCoffee,true)
}
function brewCoffee(){
  if(!canAct.value||seat.value)return
  faceLeft.value=true;brewing.value=true;buzz('light');emit('say','咕嘟咕嘟，煮一杯香香的咖啡～')
  chore(()=>{brewing.value=false;if(canAct.value && !seat.value && bed.value==='out')sitDown('coffee',9000)},1600)
}
// 12-06 洗澡（主人：「洗澡要拉进去」）：浴缸亮一会儿，提示按住袋鼠拖进去
const bathGuideOn=ref(false);let bathGuideTimer
function bathGuide(){
  if(seat.value==='tub'){emit('hint','它已经在浴缸里啦，在它身上来回搓出泡泡');return}
  if(bed.value==='in')wakeUp()
  clearTimeout(bathGuideTimer);bathGuideOn.value=true;bathGuideTimer=setTimeout(()=>bathGuideOn.value=false,10000)
  emit('hint','按住袋鼠别松手，把它拖进楼上的浴缸里')
}
// 12-06 哄睡（右下的「哄睡」按钮，白天也能哄它睡个午觉）：它自己去床上躺好，你把小毯子拖到床上
const tuckAsk=ref(false)
function tuckMe(){
  if(!canAct.value||bed.value==='waking')return
  tuckAsk.value=true
  if(bed.value==='in'){if(tuckStage.value==='blanket')emit('hint','把床边的小毯子拖到床上给它盖好');return}
  emit('say',['困困的，想睡觉了～','要主人哄我睡～','陪我去床上好不好？'][Math.floor(Math.random()*3)])
  emit('hint','它去床上躺好后，把床边的小毯子拖到床上给它盖好')
  goSit('bed',0)
}
// 农场：干完活袋鼠蹦到那块地旁边；点草坪蹦过去
function fieldWalk(p){if(canLead.value && !hopping.value)hopTo(...floorPoint(p));else if(canLead.value)queued=floorPoint(p)}
function fieldWork(a,items){emit('tiles',a,items);if(a==='reap')cheerFor(1500)}
function fieldHint(m){emit('hint',m)}
// =====================================================================
// 11-30 夜「再好玩一点」（主人 8 个全选）：捉迷藏、抛点心、挠痒痒、摇一摇、天气小互动、晚安仪式、拍照（跳绳是单独的小游戏）
// 只用平移、透明度做动画；数都写在这里好改
let funTimer,poseTimer
function funFor(p,ms){clearTimeout(funTimer);funPose.value=p;funTimer=setTimeout(()=>{if(funPose.value===p)funPose.value=''},ms)}
function addPoses(list){const add=list.filter(n=>!extraPoses.value.includes(n));if(add.length)extraPoses.value=[...extraPoses.value,...add]}
const headTop=()=>position.value.y-actorHeight.value/bounds.value.height*88
// ---------- 捉迷藏：袋鼠偶尔自己躲起来（也能从「玩耍」里叫它躲）。沙发后面露耳朵、衣柜门缝露尾巴、床底下露尾巴（11-30 三层小楼：浴室帘子在右边按钮底下，换成床底） ----------
// at：露出来那一块的位置（耳朵是沙发靠背上沿；尾巴是尾巴根），front：被找到后跳出来站的地方
const HIDE={sofa:{kind:'ears',at:[23.6,52.8],front:[24,85]},wardrobe:{kind:'tail',at:[148.7,61.5],front:[148,83]},bed:{kind:'tail',at:[139.5,72.6],front:[137,86]}}
let hideTimers=[]
const hidePeek=computed(()=>{
  const k=hiding.value;if(!k||!house.value)return null
  const s=HIDE[k],h=actorHeight.value
  if(s.kind==='ears'){
    const r=rigs.value.idle
    return {kind:'ears',fl:floorOf(s.at[0]),style:{left:s.at[0]+'%',top:s.at[1]+'%',width:h+'px',height:(h*.2).toFixed(1)+'px'},actor:'width:'+h+'px;height:'+h+'px',
      earL:piece('idle','earl',r.earL),earR:piece('idle','earr',r.earR)}
  }
  const t=rigs.value.idle?.tail
  if(!t)return null
  return {kind:'tail',fl:floorOf(s.at[0]),src:asset('idle-tail'),style:{left:s.at[0]+'%',top:s.at[1]+'%',width:(h*t[2]/100*1.5).toFixed(1)+'px',height:(h*t[3]/100*1.5).toFixed(1)+'px'}}
})
function startHide(manual){
  if(!canAct.value||bed.value!=='out'||hiding.value||onStairs.value){if(manual && canAct.value && !hiding.value)emit('hint',onStairs.value?'等它到了楼层，再玩捉迷藏':'等它醒了，再玩捉迷藏');return}
  // 躲到另一层去
  const keys=Object.keys(HIDE),out=keys.filter(k=>floorOf(HIDE[k].at[0])!==petFloor.value)
  const pool=out.length?out:keys,k=pool[Math.floor(Math.random()*pool.length)]
  // 原来要去的地方作废；数到三之间别自己溜达（不然会被当成「被叫走了」）
  standUp();walkGoal=null;arrival=null;trip=null;idleLater();emit('say',manual?'好呀！闭上眼睛，数到三～':'我们玩捉迷藏吧！闭上眼睛，数到三～')
  if(framesReady.value)hopTo(x.value,y.value,{inPlace:true})
  choreTimers.push(setTimeout(()=>{
    // 数到三之间被叫走了（坐下、上下楼、去别处）：这次不躲了
    if(!canAct.value||bed.value!=='out'||hiding.value||gesture||seat.value||onStairs.value||trip||walkGoal||(!manual && Date.now()-lastTouch<1500)){if(manual && !hiding.value)emit('say','先不躲啦，等会儿再玩～');return}
    burst('dust',{x:position.value.x-2,y:position.value.y});burst('dust',{x:position.value.x+2,y:position.value.y});burst('star',{x:position.value.x,y:headTop()})
    stopHops();hopping.value=false;walkGoal=null;arrival=null;leadTarget=null
    const f=HIDE[k].front;place(f[0],f[1]);hiding.value=k
    emit('hint','袋鼠躲起来啦！楼上楼下找找露在外面的'+(HIDE[k].kind==='ears'?'耳朵':'尾巴'))
    hideTimers.push(setTimeout(()=>{if(hiding.value===k)comeOut(false)},150000))
    // 躲着的地方时不时冒个小音符（偷偷笑），手机上好找一点
    const ping=()=>{if(hiding.value!==k)return;burst('note',{x:HIDE[k].at[0],y:HIDE[k].at[1]-(HIDE[k].kind==='ears'?6:3)});hideTimers.push(setTimeout(ping,4500))}
    hideTimers.push(setTimeout(ping,3000))
  },2400))
}
function unhide(){hideTimers.forEach(clearTimeout);hideTimers=[];hiding.value=''}
function comeOut(found){
  const k=hiding.value;if(!k)return
  unhide()
  const f=HIDE[k].front;place(f[0],f[1]);faceLeft.value=f[0]>50
  if(!found){emit('say','你都没来找我……下次要快点哦');react('boing',720);idleLater();return}
  // 被找到后先站着高兴一会儿（重新计时），别马上自己跑去沙发坐下，把「找到啦」那句话也带走
  lastTouch=Date.now();idleLater();funFor('cheer',1400);buzz('medium')
  burst('star',{x:f[0]-5,y:headTop()});burst('star',{x:f[0]+6,y:headTop()+3});burst('heart',{x:f[0],y:headTop()-2})
  emit('say','哇！被你找到啦！');emit('fun','seek')
  setTimeout(()=>{if(!funPose.value && canLead.value && framesReady.value && !hopping.value)hopTo(x.value,y.value,{inPlace:true})},1450)
}
function foundHider(){if(Date.now()>=suppressClick)comeOut(true)}
// 出门、睡觉、玩别的、离开房子：先从藏的地方出来
watch(()=>[props.motion,props.asleep,props.playing,props.fun,props.scene],()=>{if(hiding.value)unhide()})
// ---------- 挠痒痒：在肚子上快速来回划（1.4 秒内来回 4 次）就笑成一团；挠 2.5 秒打个滚；挠到 6 秒假装生气躲开，20 秒内不让挠 ----------
let tk=null,tickleSince=0,tickleLast=0,tickleBlock=0,tickleRolled=false,tickleSaid=false,tickleTimer
const rolling=ref(false),woozy=ref(false)
function tickle(p){
  const now=Date.now(),giggling=funPose.value==='giggle'
  if(now<tickleBlock||props.fun||(!canLead.value && !giggling))return false
  const a=position.value,h=(a.y-p.y)*bounds.value.height/100/actorHeight.value
  if(h<.14||h>.64)return giggling
  if(!tk||now-tk.t>450)tk={x:p.x,dir:0,flips:[],t:now}
  const dx=(p.x-tk.x)*bounds.value.width/100
  if(Math.abs(dx)>=5){
    const dir=dx>0?1:-1
    if(tk.dir && dir!==tk.dir)tk.flips=[...tk.flips.filter(t=>now-t<1400),now]
    tk.dir=dir;tk.x=p.x
  }
  tk.t=now
  if(!giggling && tk.flips.length<4)return false
  if(!giggling){tickleSince=now;tickleRolled=false;tickleSaid=false;stopHops();hopping.value=false;stopCharge(false)}
  clearTimeout(funTimer);funPose.value='giggle';clearTimeout(tickleTimer);tickleTimer=setTimeout(endTickle,650)
  if(now-tickleLast>=260){tickleLast=now;burst('note',{x:a.x+(Math.random()<.5?-5:5),y:headTop()});buzz('light')}
  if(!tickleSaid){tickleSaid=true;sfx('giggle');emit('say','哈哈哈哈，好痒好痒！');emit('fun','tickle')}
  if(!tickleRolled && now-tickleSince>2500){tickleRolled=true;rolling.value=false;nextTick(()=>{rolling.value=true;setTimeout(()=>rolling.value=false,900)})}
  if(now-tickleSince>6000)angryTickle()
  return true
}
function endTickle(){if(funPose.value==='giggle'){funPose.value='';cheerFor(1200)}tk=null}
function angryTickle(){
  clearTimeout(tickleTimer);tk=null;tickleBlock=Date.now()+20000;gesture=null
  funFor('sulky',2400);react('boing',720);emit('say','哼！不让你挠了！')
  // 往这层空地多的那边躲开
  const L=house.value?LEVELS[petFloor.value]:{lo:6,hi:94}
  const away=x.value-L.lo>L.hi-x.value?x.value-13:x.value+13
  setTimeout(()=>{if(roam.value && bed.value==='out' && !props.fun)walkTo(clamp(away,L.lo,L.hi),y.value)},700)
}
// ---------- 抛点心：按住右下角的苹果片往袋鼠那边一甩；落点在两跳以内它就蹦过去用嘴接住，太远或太猛就扑空摔个屁股墩 ----------
const tossHeld=ref(null),tossFlying=ref(null)
let tossTimers=[],tossSerial=0
// 盘子放在屏幕右边 80% 的地方（袋鼠那层的坐标）
const tossHome=computed(()=>[LEVELS[petFloor.value].a+(houseW.value*.8-stairW.value)*100/worldW.value,80])
const tossSize=()=>worldH.value*.075
const tossAppleStyle=computed(()=>{const p=tossHeld.value||{x:tossHome.value[0],y:tossHome.value[1]},w=tossSize();return {left:p.x+'%',top:p.y+'%',width:w+'px',height:(w*210/300).toFixed(1)+'px'}})
const tossDishStyle=computed(()=>{const w=worldH.value*.12;return {left:tossHome.value[0]+'%',top:(tossHome.value[1]+.8)+'%',width:w+'px',height:(w*.34).toFixed(1)+'px'}})
function throwApple(g,p){
  tossHeld.value=null
  if(!p||props.fun!=='toss'||tossFlying.value)return
  // 速度：从松手前 0.14 秒内最早的一个点算起；手机一帧里攒了好几下移动时，最近只有一个点，就往前多取一个点
  const now=Date.now(),s=g.samples||[]
  let i=s.findIndex(v=>now-v.t<=140);if(i<0||i>=s.length-1)i=Math.max(0,s.length-2)
  const a=s[i]||{...g.origin,t:now-140},dt=Math.max(16,now-a.t),Wd=bounds.value.width,Ht=bounds.value.height
  const vx=(p.x-a.x)*Wd/100/dt,vy=(p.y-a.y)*Ht/100/dt   // 像素/毫秒，往上是负的
  if(vy>-.15){emit('hint','按住苹果片，往袋鼠那边快速一甩');return}
  // 落点出了屏幕就算扔飞了（袋鼠只扑到屏幕边上，不跑出镜头）
  const Lv=LEVELS[petFloor.value],lo=Lv.a,hi=Lv.a+SPAN
  const STEP=stepLen(),land=clamp(p.x+vx*520*100/Wd,lo+2,hi-2),d=Math.abs(land-x.value),offView=land<lo+1||land>hi-1
  const tooHard=vy<-3.2,good=!tooHard && !offView && d<=STEP*2+1.5
  const hops=d<1.5?0:d<=STEP+1?1:2
  const T=good?Math.max(720,hops*HOP_MS+200):850
  const endY=good?y.value-actorHeight.value*.64*100/Ht:(tooHard?-6:clamp(y.value+3,80,95))
  const w=tossSize(),h=w*210/300,dx=(land-p.x)*Wd/100,dy=(endY-p.y)*Ht/100,up=Math.min(0,dy)-Math.max(50,Math.min(260,-vy*80))
  tossFlying.value={id:++tossSerial,style:{left:p.x+'%',top:p.y+'%',width:w+'px',height:h.toFixed(1)+'px',marginLeft:(-w/2).toFixed(1)+'px',marginTop:(-h/2).toFixed(1)+'px','--dx':dx.toFixed(1)+'px',animationDuration:T+'ms'},
    arc:{'--dy':dy.toFixed(1)+'px','--up':up.toFixed(1)+'px',animationDuration:T+'ms'}}
  buzz('light');stopHops();hopping.value=false;walkGoal=null;arrival=null;leadTarget=null;funPose.value=''
  if(good){
    if(hops)walkTo(clamp(land,Lv.lo,Lv.hi),y.value);else faceLeft.value=land<x.value
    tossTimers.push(setTimeout(()=>{tossFlying.value=null;caughtApple()},T))
    return
  }
  // 扑空：往落点那边扑一两下（太猛的原地一蹦），落地摔个屁股墩
  const lunge=tooHard||d<1.5?x.value:clamp(x.value+(land>x.value?1:-1)*STEP*2,Lv.lo,Lv.hi),moved=Math.abs(lunge-x.value)>1.5
  if(moved)walkTo(lunge,y.value);else if(framesReady.value)hopTo(x.value,y.value,{inPlace:true})
  tossTimers.push(setTimeout(()=>{tossFlying.value=null},T))
  tossTimers.push(setTimeout(missedApple,Math.max(T,(moved?2:1)*HOP_MS+120)))
}
function caughtApple(){
  const left=props.pet?.tossLeft??5
  funFor('eat',1500);react('chew',1500);buzz('light')
  burst('heart',{x:position.value.x+3,y:headTop()});burst('heart',{x:position.value.x-3,y:headTop()-2})
  emit('say',left>0?'啊呜！接住啦，真甜～':'接住啦！今天吃得好饱～')
  if(left>0)emit('fun','toss')
}
function missedApple(){
  funFor('plop',1500);buzz('medium')
  burst('dust',{x:position.value.x-2,y:position.value.y});burst('dust',{x:position.value.x+3,y:position.value.y})
  emit('say','哎哟！没接住，摔了个屁股墩……')
}
// ---------- 摇一摇手机（页面听手机晃动，晃了就把 shake.seq 加一）：屋里袋鼠晕乎乎；农场掉苹果，点一下捡起来 ----------
const fallen=ref([]);let fallSerial=0
watch(()=>props.shake?.seq,()=>{
  const s=props.shake;if(!s)return
  if(s.kind==='dizzy'){
    if(!house.value||!props.pet?.name||props.pet.trip||props.pet.batch||props.motion)return
    if(hiding.value)comeOut(false)
    if(onStairs.value)return
    if(bed.value==='in'){bed.value='out';place(bedFront()[0],bedFront()[1])}
    standUp();stopHops();hopping.value=false;touched()
    funFor('dizzy',2800);woozy.value=true;setTimeout(()=>woozy.value=false,2800);buzz('medium')
    for(let i=0;i<3;i++)setTimeout(()=>burst('star',{x:position.value.x+(i-1)*5,y:headTop()-i*2}),i*260)
    emit('say','晕乎乎……眼冒金星～')
    return
  }
  if(!atFarm.value)return
  if(s.kind==='fruit')dropApples(s.n||3)
  else for(let i=0;i<4;i++)setTimeout(()=>burst('leaf',{x:20+Math.random()*60,y:12+Math.random()*20}),i*180)
})
function dropApples(n){
  const H=view.value.height,size=Math.round(H*.055),list=[]
  for(let i=0;i<n;i++){
    const fx=14+Math.random()*72,fy=62+Math.random()*20
    list.push({id:++fallSerial,picked:false,x:fx,y:fy,style:{left:fx+'%',top:fy+'%',width:size+'px',height:size+'px','--from':(-fy*H/100-size).toFixed(0)+'px','--delay':(i*.22).toFixed(2)+'s'}})
  }
  fallen.value=[...fallen.value,...list];buzz('medium')
}
function pickFallen(a){
  if(a.picked)return
  fallen.value=fallen.value.map(v=>v.id===a.id?{...v,picked:true}:v)
  burst('leaf',{x:a.x,y:a.y-4});buzz('light')
  if(canLead.value && !hopping.value)hopTo(...floorPoint({x:a.x,y:a.y}))
  setTimeout(()=>{fallen.value=fallen.value.filter(v=>v.id!==a.id);if(!fallen.value.length)emit('hint','苹果都捡起来啦，已经换成幸运草！')},350)
}
// ---------- 天气小互动：下雨或雨后有水坑、下雪或地上有雪时前门挂「踩水坑/堆雪人」；出彩虹时窗上挂「看彩虹」 ----------
const yardKind=computed(()=>{const y=props.pet?.yard;return y==='rain'||y==='puddle'?'puddle':y==='snow'||y==='snowy'?'snowman':''})
function watchRainbow(){
  if(!canAct.value){emit('hint','等袋鼠回家，一起看彩虹');return}
  if(bed.value==='in'){wakeUp();return}
  const s=WINDOW_SPOTS[0];standUp()
  walkTo(s[0],s[1],()=>{faceLeft.value=true;funFor('cheer',1800);emit('say','哇，彩虹！快许个愿～');burst('star',{x:s[0]-3,y:headTop()});burst('heart',{x:s[0]+3,y:headTop()+2});emit('fun','rainbow')},true)
}
// ---------- 晚安仪式：晚上 8 点到早上 7 点（或者点了下面的「哄睡」），袋鼠躺下后床边有条小毯子，拖到床上盖好（12-06 毯子自己展开、袋鼠说句暖心话），晚上再点床头灯「关灯」说晚安 ----------
const BLANKET_AT=[133.4,91],LAMP_TAG=[142.2,51]
// 12-06 主人：「哄睡的时候，袋鼠会随机说一句什么主人对我真好巴拉巴拉的」
const SWEET=['主人对我真好，小毯子暖乎乎的～','主人对我最好啦，我要做个甜甜的梦！','有你陪着，我一点都不怕黑了。','小毯子软软的，像被主人抱着一样～','今天也好开心，谢谢主人照顾我。','我会梦见和主人一起去旅行的！']
const NIGHT_SWEET=['晚安主人，明天见～','主人对我真好，晚安，做个好梦～','晚安～梦里也要和主人一起玩！']
const pick=list=>list[Math.floor(Math.random()*list.length)]
const tuckLocal=ref(''),blanketHeld=ref(null),nightLine=ref(''),blanketUnfold=ref(false)
let nightTimer
// 是不是晚上（晚 8 点到早 7 点，北京时间）按服务器时钟现算：页面开着跨过 20:00 / 07:00 不会重新取数据，pet.bedtime 会是旧的
const nightNow=computed(()=>{const h=new Date((props.serverNow||Date.now())+8*3600000).getUTCHours();return h>=20||h<7})
const tuckReady=computed(()=>house.value && !!props.pet?.name && (tuckAsk.value||(nightNow.value && !props.pet.tuckedTonight)) && !props.pet.trip && !props.pet.batch && !props.motion && !props.fun)
const tuckStage=computed(()=>tuckReady.value && bed.value==='in'?(tuckLocal.value||'blanket'):'')
const blanketFree=computed(()=>tuckStage.value==='blanket')
const blanketOnBed=computed(()=>house.value && bed.value==='in' && (!!props.pet?.tuckedTonight||tuckLocal.value==='covered'||tuckLocal.value==='dark'))
// 关了灯就一直暗着（哄睡过的晚上再打开小窝也是关着灯睡），叫醒它才亮
const lightsOff=computed(()=>house.value && bed.value==='in' && (tuckLocal.value==='dark'||(!!props.pet?.tuckedTonight && nightNow.value)))
watch(bed,v=>{if(v!=='in'){tuckLocal.value='';blanketUnfold.value=false;if(v==='out')tuckAsk.value=false}})
const blanketW=()=>worldH.value*.12
const blanketStyle=computed(()=>{const p=blanketHeld.value||{x:BLANKET_AT[0],y:BLANKET_AT[1]},w=blanketW();return {left:p.x+'%',top:p.y+'%',width:w+'px',height:(w*264/384).toFixed(1)+'px'}})
const bedBlanketStyle=computed(()=>{const w=worldW.value*SPREAD_W/100;return {left:BED_SPREAD[0]+'%',top:BED_SPREAD[1]+'%',width:w.toFixed(1)+'px',height:(w/SPREAD_RATIO).toFixed(1)+'px'}})
const nightSayStyle=computed(()=>({left:'135%',top:'45%',...bubbleShift(1,135,nightLine.value)}))
const wakeHint=computed(()=>tuckStage.value==='blanket'?'把床边的小毯子拖到床上':tuckStage.value==='covered' && nightNow.value?'再点床头的「关灯」':'嘘，睡着了 · 点小床叫醒')
function sayNight(t,ms){clearTimeout(nightTimer);nightLine.value=t;nightTimer=setTimeout(()=>nightLine.value='',ms)}
function dropBlanket(p){
  blanketHeld.value=null
  if(tuckStage.value!=='blanket')return
  const b=FURN.bed.box
  if(p && p.x>=b[0]-2 && p.x<=b[0]+b[2]+2 && p.y>=b[1]-4 && p.y<=b[1]+b[3]+4){
    tuckLocal.value='covered';blanketUnfold.value=true;buzz('light');burst('heart',{x:134,y:56,f:1});burst('star',{x:137.5,y:54,f:1})
    sayNight(pick(SWEET),3600)
    // 白天哄睡：盖好就睡个午觉，过一会儿自己醒
    if(!nightNow.value){napping=true;chore(()=>{if(napping && bed.value==='in' && !props.asleep)wakeUp();napping=false},30000)}
  }else emit('hint','拖到小床上再松手')
}
function lightsOut(){
  if(tuckStage.value!=='covered')return
  tuckLocal.value='dark';buzz('light');sayNight(pick(NIGHT_SWEET),3600)
  if(nightNow.value && !props.pet.tuckedTonight)emit('fun','tuck')
}
function funTags(p,away){
  const tags=[]
  if(!away && yardKind.value){const pd=yardKind.value==='puddle';tags.push(['yard',4.6,61,pd?'踩水坑':'堆雪人',!(pd?p.puddleDone:p.snowmanDone)])}
  if(!away && p.weather==='rainbow')tags.push(['rainbow',26.6,31.6,'看彩虹',!p.rainbowDone])
  if(tuckStage.value==='blanket')tags.push(['blanket',BLANKET_AT[0],BLANKET_AT[1]-blanketW()*264/384*100/worldH.value-1,'盖被子',true])
  if(tuckStage.value==='covered' && nightNow.value)tags.push(['lampoff',LAMP_TAG[0],LAMP_TAG[1],'关灯',true])
  return tags.map(([key,l,t,text,bob],i)=>({key,fl:floorOf(l),text,bob,style:{left:l+'%',top:t+'%',animationDelay:(-i*.41).toFixed(2)+'s'}}))
}
// ---------- 拍照：袋鼠站好不乱跑、自己换姿势（每 2.6 秒），取景框是照片拍下的范围；按快门交给页面存起来 ----------
const flashOn=ref(false)
let photoTimer,shotAt=0
function photoCycle(){clearInterval(photoTimer);photoTimer=setInterval(()=>{photoIdx.value=(photoIdx.value+1)%PHOTO_POSES.length},2600)}
function nextPose(){if(props.fun!=='photo')return;photoIdx.value=(photoIdx.value+1)%PHOTO_POSES.length;buzz('light');photoCycle()}
function shoot(){
  if(props.fun!=='photo'||Date.now()-shotAt<900)return
  shotAt=Date.now();clearInterval(photoTimer);flashOn.value=true;buzz('medium')
  setTimeout(()=>flashOn.value=false,320)
  // 12-06 楼上的虚拟坐标是 100–164，照片里存楼上图自己的 0–64（cam 100 = 楼上）
  const a=house.value?LEVELS[petFloor.value].a:0
  emit('fun','photo',PHOTO_POSES[photoIdx.value]+'|'+Math.max(0,x.value-a).toFixed(1)+'|'+y.value.toFixed(1)+'|'+a)
  setTimeout(()=>{if(props.fun==='photo')photoCycle()},1500)
}
const vfFrameStyle=computed(()=>{
  const pf=petFloor.value,f=frameBox(x.value,y.value,house.value?LEVELS[pf].a:undefined),W=worldW.value,H=worldH.value
  const left=house.value?ox.value+towerX(f.left,pf):f.left*W/100,top=house.value?towerY(f.top,pf)-cam.value:f.top*H/100
  return {width:(f.width*W/100).toFixed(1)+'px',height:(f.height*H/100).toFixed(1)+'px',transform:'translate('+left.toFixed(1)+'px,'+top.toFixed(1)+'px)'}
})
// 进出「抛点心」「拍照」：袋鼠起床、站好，镜头对准它
watch(()=>props.fun,f=>{
  clearInterval(photoTimer);tossTimers.forEach(clearTimeout);tossTimers=[];tossFlying.value=null;tossHeld.value=null
  if(!f)return
  touched();clearTimeout(funTimer);funPose.value='';tk=null
  if(bed.value==='in'){bed.value='out';place(bedFront()[0],bedFront()[1])}
  stopStairs(true);standUp();stopHops();hopping.value=false;walkGoal=null;arrival=null;leadTarget=null
  if(f==='photo'){addPoses(['cheer','heart','jump','eat']);photoIdx.value=0;faceLeft.value=false;photoCycle()}
})
// ---------- 12-06 两层小楼：每层的窗口、滑梯图、屋顶地面、袋鼠那层 ----------
const sliceFailed=ref([false,false])
function sliceFail(i){const s=[...sliceFailed.value];s[i]=true;sliceFailed.value=s}
watch(()=>props.night,()=>{sliceFailed.value=[false,false]})
const floorTap=computed(()=>house.value && !!props.pet?.name && !props.pet.trip && !props.pet.batch && !props.motion && !props.playing)
const floorViews=computed(()=>{
  if(!house.value)return []
  const W=worldW.value,H=worldH.value,n=props.night?'-n':'',g=[0,1].map(()=>({ov:[],windows:[],props:[],furn:[],tags:[]}))
  overlayViews.value.forEach(o=>g[o.fl].ov.push(o))
  windowViews.value.forEach(o=>g[o.fl].windows.push(o))
  propViews.value.forEach(o=>g[o.fl].props.push(o))
  furnViews.value.forEach(o=>g[o.fl].furn.push(o))
  tagViews.value.forEach(o=>g[o.fl].tags.push(o))
  // 房间方框只露出全景图天花板以下那段（图和家具那一层都往上挪 cut）
  return LEVELS.map((L,i)=>({i,name:L.name,slice:asset('game/home2-f'+i+n),...g[i],
    box:{left:stairW.value.toFixed(1)+'px',top:boxTop(i).toFixed(1)+'px',width:(houseW.value-stairW.value).toFixed(1)+'px',height:boxH.value.toFixed(1)+'px'},
    sliceStyle:{top:(-cut.value).toFixed(1)+'px',height:H.toFixed(1)+'px'},
    world:{left:(-L.a*W/100).toFixed(1)+'px',top:(-cut.value).toFixed(1)+'px',width:W.toFixed(1)+'px',height:H.toFixed(1)+'px'},
    floorBtn:{left:L.a+'%',top:'0',width:SPAN+'%',height:'100%'}}))
})
// 管子滑梯那一列：一张图，从楼上房间顶到楼下房间底
const slideCol=computed(()=>house.value?{src:asset('game/home2-slide'+(props.night?'-n':'')),style:{left:'0',top:boxTop(1).toFixed(1)+'px',width:stairW.value.toFixed(1)+'px',height:bodyH.value.toFixed(1)+'px'}}:null)
const stairHits=computed(()=>[0,1].map(f=>({key:f,f,label:'滑梯：叫袋鼠到'+LEVELS[f].name+'来',style:{top:(boxTop(f)-(f?0:slab.value)).toFixed(1)+'px',width:stairW.value.toFixed(1)+'px',height:(boxH.value+(f?0:slab.value)).toFixed(1)+'px'}})))
// 袋鼠这层的滑梯上挂「蹦上楼」（楼下那段中间）、「滑下楼」（楼上管口上面）：点了它就蹦上楼 / 钻管子滑下楼
const stairTags=computed(()=>{
  if(!house.value||!canAct.value||onStairs.value||bed.value!=='out'||seat.value||props.fun||props.playing)return []
  const x=(stairW.value*.5).toFixed(1)+'px'
  if(petFloor.value===0)return [{key:'up',f:1,text:'蹦上楼',style:{left:x,top:(boxTop(0)+boxH.value*.5).toFixed(1)+'px'}}]
  const m=boxTop(1)+SLIDE.mouth[1]*bodyH.value-stairW.value*.24
  return [{key:'down',f:0,text:'滑下楼',style:{left:(stairW.value*SLIDE.mouth[0]).toFixed(1)+'px',top:m.toFixed(1)+'px'}}]
})
const towerDecor=computed(()=>{
  const G0=boxTop(0)+boxH.value
  return {roof:{height:roofH.value.toFixed(1)+'px'},ground:{top:G0.toFixed(1)+'px',height:(towerH.value-G0+2).toFixed(1)+'px'},
    slabs:[{key:0,style:{left:stairW.value.toFixed(1)+'px',top:(boxTop(0)-slab.value).toFixed(1)+'px',height:slab.value.toFixed(1)+'px'}}]}
})
// 袋鼠那层：对齐它所在的楼层（大房子）；别的场景铺满
const petLayerStyle=computed(()=>house.value?{left:towerX(0,petFloor.value).toFixed(1)+'px',top:floorTop(petFloor.value).toFixed(1)+'px',width:worldW.value.toFixed(1)+'px',height:worldH.value.toFixed(1)+'px'}:{})
// 关灯：整栋楼暗下来，床那儿留一点光
const lightsOffStyle=computed(()=>({background:'radial-gradient(ellipse at '+towerX(135,1).toFixed(0)+'px '+towerY(60,1).toFixed(0)+'px,#0a0f2a50,#060a1ec4 '+(worldH.value*.9).toFixed(0)+'px)'}))
onUnmounted(()=>{
  hideTimers.forEach(clearTimeout);tossTimers.forEach(clearTimeout);[funTimer,poseTimer,tickleTimer,nightTimer,bathGuideTimer].forEach(clearTimeout);clearInterval(photoTimer)
  transitTimers.forEach(clearTimeout);clearTimeout(stairSnapTimer)
})
onUnmounted(()=>{
  clearTimeout(bedTimer);clearTimeout(holdTimer);clearTimeout(seatTimer);clearTimeout(doorTimer);clearTimeout(fridgeTimer);clearInterval(readTimer);guestTimers.forEach(clearTimeout)
  choreTimers.forEach(clearTimeout);dinerTimers.forEach(clearTimeout)
  clearTimeout(settleTimer);[chargeTimer,chargeFullTimer,unchargeTimer].forEach(clearTimeout)
  // #ifdef H5
  window.removeEventListener('resize',measure)
  // #endif
  // #ifdef MP-WEIXIN
  uni.offWindowResize(measure)
  // #endif
  ;[reactionTimer,cheerTimer,idleTimer,offerTimer,blinkTimer,twitchTimer,swapTimer,arriveTimer].forEach(clearTimeout);particleTimers.forEach(clearTimeout);stopHops()
})
</script>
<style scoped>
.habitat,.world,.scenery{position:absolute;inset:0}.habitat{overflow:hidden;touch-action:none;background:#ecd8b8;user-select:none}.world{width:100%;height:100%}.scenery{width:100%;height:100%;pointer-events:none}
.painted-home{top:calc(60px + var(--status-bar-height,0px));bottom:calc(97px + env(safe-area-inset-bottom));max-width:580px;margin:auto}
.painted-home .egg-target{left:50%;top:83%}.painted-night .scenery{filter:brightness(.78) saturate(.88)}
.habitat button{background:transparent;margin:0;padding:0;border:0;line-height:1;overflow:visible}.habitat button::after{border:none}
.floor{position:absolute;left:9%;top:53%;width:83%;height:29%}.egg-target,.pet-position,.snack,.pack-prop{position:absolute;transform:translate(-50%,-100%)}.egg-target{left:48.6%;top:67.6%;width:20.5%;height:12.2%}
.egg{width:100%;height:100%;position:relative;animation:rock 3.6s ease-in-out infinite;transform-origin:52% 96%}.egg-knocked{animation:knock .52s ease-out,rock 3.6s .52s infinite}.crack{position:absolute;left:47%;top:34%;width:11%;height:17%;border-left:2px solid #845f39;border-bottom:2px solid #845f39;transform:skew(-21deg,23deg)}.crack-long{height:29%}
.ground-shadow{position:absolute;bottom:-1.5%;left:17%;width:64%;height:10%;border-radius:50%;background:radial-gradient(ellipse,#54352180,transparent 70%)}.shadow-hop{animation:shadow-hop 0.64s linear infinite}.shadow-hop.fast{animation-duration:0.544s}
.pet-position{transition:left .6s ease-out,top .6s ease-out;pointer-events:none}.pet-position.new-pet{animation:hatch-in .7s ease-out}.body-window,.body-turn,.hop-layer,.swap-layer,.pet-body{position:relative;width:100%;height:100%}
.pose,.whole,.hop-frames,.part-img{position:absolute;left:0;top:0;width:100%;height:100%}.pose{opacity:0}.pose.on{opacity:1}.part,.hf,.hf-img{position:absolute}.hf{left:0;top:0;width:100%;height:100%;transform-origin:50% 99.04%}
.hop-frames{opacity:0;pointer-events:none}.ready .hop-frames{opacity:1}.hf{opacity:0}.preload{position:absolute;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none}.preload image{width:1px;height:1px}
.ear{transition:transform .34s cubic-bezier(.34,1.56,.64,1)}.ear-l .part-img{animation:ear-sway-l 3.4s ease-in-out infinite}.ear-r .part-img{animation:ear-sway-r 4.1s ease-in-out infinite}
.tail .part-img{animation:tail-wag 2.3s ease-in-out infinite}.pose-happy .tail .part-img,.pet .tail .part-img,.boing .tail .part-img{animation-duration:.62s}.pose-sulky .tail .part-img{animation-duration:3.6s}
.twitch-l .ear-l .part-img{animation:twitch-l .52s ease-out}.twitch-r .ear-r .part-img{animation:twitch-r .52s ease-out}
.boing .ear-l .part-img{animation:flop-l .82s ease-out}.boing .ear-r .part-img{animation:flop-r .82s .05s ease-out}
.chew .ear-l .part-img{animation:bob-l .6s ease-in-out infinite}.chew .ear-r .part-img{animation:bob-r .6s ease-in-out infinite}
.pet .ear-l{transform:rotate(-17deg)}.pet .ear-r{transform:rotate(15deg)}.wash .ear-l,.pose-sulky .ear-l{transform:rotate(-9deg)}.wash .ear-r,.pose-sulky .ear-r{transform:rotate(8deg)}.pose-hungry .ear-l{transform:rotate(-5deg)}.pose-hungry .ear-r{transform:rotate(4deg)}
.shut{opacity:0}.blink .shut{opacity:1}.pose-return .whole{transform:scale(1.12);transform-origin:50% 99.8%}
.swap{animation:pop .28s ease-out}.run.ready .pose,.run .wears:not(.live) .wear{opacity:0}.run.ready .pose.on{animation:hold-out 70ms linear,hold-hide 70ms steps(1,end)}.run.ready .wears:not(.live) .wear{animation:hold-hide 70ms steps(1,end)}.run.ready .hop-frames{animation:frames-in 70ms steps(1,end)}.settle.ready .pose.on{animation:pose-in 150ms ease-out}.pose,.hop-frames{transform-origin:50% 99.04%}@keyframes hold-out{from{transform:none}to{transform:var(--hold-to,skewX(-11.93deg) scaleY(0.8))}}@keyframes hold-hide{from{opacity:1}to{opacity:0}}@keyframes frames-in{from{opacity:0}to{opacity:1}}@keyframes pose-in{from{transform:var(--pose-from,skewX(-12deg) scaleY(0.79))}to{transform:none}}
.run .hf-1{animation:f1 0.64s linear infinite}.run .hf-2{animation:f2 0.64s linear infinite}.run .hf-3{animation:f3 0.64s linear infinite}.run .hf-4{animation:f4 0.64s linear infinite}.run .hf-5{animation:f5 0.64s linear infinite}.run .hf-6{animation:f6 0.64s linear infinite}.run .hf-7{animation:f7 0.64s linear infinite}.run .hf-8{animation:f8 0.64s linear infinite}.run .hf-9{animation:f9 0.64s linear infinite}.run .hf-10{animation:f10 0.64s linear infinite}.run .hf-11{animation:f11 0.64s linear infinite}.run .hf-12{animation:f12 0.64s linear infinite}.run .hf-13{animation:f13 0.64s linear infinite}.run.fast .hf{animation-duration:0.544s}
.egg-base{position:absolute;inset:7% 16% 4%;background:#eedcb7;border-radius:50% 50% 43% 43%}
.wear{position:absolute;pointer-events:none}.wears,.wear-slot{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}.wears{opacity:0}.wears.on{opacity:1}
.straw-hat{left:43%;top:12.5%;width:25%;height:3.4%;border-radius:50%;transform:rotate(-7deg);background:repeating-linear-gradient(4deg,#deba79 0 2px,#c29a5f 2px 3px);box-shadow:0 2px 3px #553a2150}
.straw-hat::before{content:"";position:absolute;left:19%;bottom:45%;width:62%;height:185%;border-radius:50% 50% 15% 15%;background:repeating-linear-gradient(0deg,#d8b575 0 2px,#c7a369 2px 3px);border-bottom:3px solid #78583c}
.neckerchief{top:45%;left:45%;width:21%;height:3.8%;border-radius:25% 38% 50% 48%;transform:rotate(-9deg);background:linear-gradient(170deg,#758661,#405738);box-shadow:0 2px 3px #543f2c44}
.neckerchief::after{content:"";position:absolute;top:54%;right:7%;width:26%;height:170%;background:#526848;transform:rotate(-23deg);border-radius:2px 2px 60% 15%}
.blossom{left:57%;top:66%;color:#e06f78;line-height:1;transform:translate(-50%,-50%);text-shadow:0 1px 1px #9a434b}
.blossom::after{content:"";position:absolute;left:50%;top:50%;width:26%;height:26%;border-radius:50%;background:#f6cf5a;transform:translate(-50%,-50%)}
.straw-hat.w-teen{left:40%;top:16%;width:27%;height:3.7%}.neckerchief.w-teen{left:43%;top:45.2%;width:26%;height:4.6%}.blossom.w-teen{left:55.5%;top:70%}
.straw-hat.w-baby{left:33%;top:9.5%;width:37%;height:5%}.neckerchief.w-baby{left:42%;top:55%;width:27%;height:4.8%}.blossom.w-baby{left:57.5%;top:69%}
.warm-fur{filter:brightness(.89) sepia(.09)}.apple-photo{width:100%;height:100%}
.pet-offline{position:absolute;left:50%;top:55%;transform:translate(-50%,-50%);padding:12px 16px;display:flex;align-items:center;flex-direction:column;border-radius:22px;background:#fff2d8;color:#724e35;font-size:13px}
.body-turn{transition:transform .22s ease-in-out}.body-turn.snap{transition:none}.body-turn.flipped{transform:scaleX(-1)}.hop-layer,.pet-body{transform-origin:50% 98%;will-change:transform}.run{animation:hop-arc 0.64s linear infinite}.run.fast{animation-duration:0.544s}.pet-gesture{position:absolute;inset:0;width:100%;height:100%;pointer-events:auto}.pet-gesture.body-hit{left:21%;top:5%;width:58%;height:95%}
.snack{width:13%;height:6%;z-index:4;display:flex;align-items:center;justify-content:center;transition:top .18s,left .18s}.snack-drag{transition:none}.snack-offered{opacity:0;transition:top .3s,left .3s,opacity .35s}
.apple-slice{width:79%;height:48%;border-radius:6% 8% 85% 85%;border-bottom:5px solid #c4442d;background:radial-gradient(ellipse at 47% 10%,#b48549 0% 4%,transparent 5%),linear-gradient(#fff2ba,#f5cf8d);box-shadow:1px 4px 4px #63472855;transform:rotate(-20deg)}
.pack-prop{left:49%;top:73%;width:12%;height:6%;animation:lift-pack 1s ease both}.pack-prop image{width:100%;height:100%}.tree-hit{position:absolute;left:27.3%;top:27.3%;width:15.2%;height:7.6%;color:#4d7a3d;font-size:36px}.starshine{position:absolute;left:12%;top:20%;color:#fff4ab}
.particle{position:absolute;pointer-events:none;color:#ffb0a7;font-size:23px;text-shadow:0 1px 2px #974929;animation:rise 1.1s cubic-bezier(.2,.7,.3,1) forwards}.particle-bubble,.particle-ring{width:19px;height:19px;border-radius:50%;border:1.5px solid #fff9e7;background:radial-gradient(circle at 32% 25%,white 6%,transparent 22%),#abddf460}.particle-ring{border-color:#ffedbc;background:transparent;animation:ring .65s ease-out forwards}.particle-leaf{color:#a9ce62}
.breathe{animation:breath 3s ease-in-out infinite}.boing{animation:boing .72s cubic-bezier(.3,.6,.4,1)}.pet{animation:sway 1.3s ease-in-out infinite}.chew{animation:chew .6s ease-in-out infinite}.wash{animation:wiggle .9s ease-in-out infinite}.pet-leaving,.pet-arriving{transform-origin:50% 100%}.pet-leaving{animation:depart 2.72s linear both}.pet-arriving{animation:arrive 2.3s linear both}
.speech{position:absolute;z-index:4;left:50%;bottom:calc(100% + 12px);transform:translateX(-50%);width:max-content;max-width:62vw;box-sizing:border-box;padding:10px 15px;border-radius:16px;background:#fff3dc;color:#654328;font-size:14px;line-height:1.45;font-weight:600;box-shadow:0 3px 12px #51321538;text-align:center}
.speech{transition:opacity .15s}
/* 12-06 两层一屏看全：房子小了，气泡、飘起来的小心心也跟着小一点；钻进管子里时不说话 */
.house .speech{max-width:54vw;padding:7px 11px;border-radius:13px;font-size:12.5px;bottom:calc(100% + 8px)}
.house .particle{font-size:16px}.house .particle-note{font-size:15px}.house .particle-bubble,.house .particle-ring{width:14px;height:14px}
.pet-position.tube-in .speech{opacity:0}
.house .pet-gesture.body-hit{left:6%;top:-4%;width:88%;height:104%}.speech.hush{opacity:0}.speech::after{content:"";position:absolute;bottom:-5px;left:54%;left:max(12px,min(calc(100% - 22px),calc(54% - var(--sx, 0px))));width:11px;height:11px;background:#fff3dc;transform:rotate(45deg)}
@keyframes rock{0%,72%,100%{transform:rotate(0)}79%{transform:rotate(3deg)}87%{transform:rotate(-2deg)}}@keyframes knock{20%{transform:rotate(-13deg)}48%{transform:rotate(10deg) translateY(-4%)}75%{transform:rotate(-5deg)}}
@keyframes hatch-in{0%{opacity:0;transform:translate(-50%,-100%) scale(.4)}70%{transform:translate(-50%,-114%) scale(1.08)}}@keyframes breath{0%,100%{transform:scale(1,1)}50%{transform:scale(.99,1.025)}}@keyframes boing{0%{transform:scale(1,1)}14%{transform:scale(1.1,.88)}38%{transform:translateY(-13%) scale(.93,1.09)}58%{transform:translateY(-15%) scale(1,1)}78%{transform:translateY(0) scale(1.08,.92)}90%{transform:scale(.98,1.03)}100%{transform:scale(1,1)}}@keyframes sway{0%,100%{transform:rotate(0)}25%{transform:rotate(-3.5deg) scale(1.01,.99)}75%{transform:rotate(3.5deg) scale(1.01,.99)}}@keyframes chew{0%,100%{transform:scale(1,1)}50%{transform:translateY(.6%) scale(1.02,.975)}}@keyframes wiggle{0%,100%{transform:rotate(0)}25%{transform:rotate(-2.5deg)}75%{transform:rotate(2.5deg)}}@keyframes hop-arc{0%{transform:translateY(0%) rotate(0deg) scale(1.03,0.97)}6%{transform:translateY(0%) rotate(0deg) scale(1.05,0.95)}17%{transform:translateY(0%) rotate(0deg) scale(0.99,1.02)}27%{transform:translateY(0%) rotate(0deg) scale(0.97,1.05);animation-timing-function:cubic-bezier(.5,1,.89,1)}46.66%{transform:translateY(-12.5%) rotate(1.5deg) scale(1,1);animation-timing-function:cubic-bezier(.11,0,.5,0)}75%{transform:translateY(13.49%) rotate(-1.5deg) scale(1,1)}75.01%{transform:translateY(0%) rotate(0deg) scale(1.02,0.98)}86%{transform:translateY(0%) rotate(0deg) scale(1.05,0.95)}94%{transform:translateY(0%) rotate(0deg) scale(0.99,1.01)}100%{transform:translateY(0%) rotate(0deg) scale(1.03,0.97)}}
@keyframes f1{0%{opacity:1;transform:translate(0%,0%) skewX(-0.19deg) scaleY(1)}7%{opacity:1;transform:translate(0%,0%) skewX(0.84deg) scaleY(1.09)}9%{opacity:1;transform:translate(0%,0%) skewX(0.84deg) scaleY(1.09)}9.01%{opacity:0;transform:translate(0%,0%) skewX(0.84deg) scaleY(1.09)}100%{opacity:0;transform:translate(0%,0%) skewX(0.84deg) scaleY(1.09)}}@keyframes f2{0%{opacity:0;transform:translate(0%,0%) skewX(-0.84deg) scaleY(0.92)}7%{opacity:0;transform:translate(0%,0%) skewX(-0.84deg) scaleY(0.92)}9%{opacity:1;transform:translate(0%,0%) skewX(-0.26deg) scaleY(0.98)}12%{opacity:1;transform:translate(0%,0%) skewX(0.61deg) scaleY(1.07)}14%{opacity:1;transform:translate(0%,0%) skewX(0.61deg) scaleY(1.07)}14.01%{opacity:0;transform:translate(0%,0%) skewX(0.61deg) scaleY(1.07)}100%{opacity:0;transform:translate(0%,0%) skewX(0.61deg) scaleY(1.07)}}@keyframes f3{0%{opacity:0;transform:translate(0%,0%) skewX(-0.61deg) scaleY(0.94)}12%{opacity:0;transform:translate(0%,0%) skewX(-0.61deg) scaleY(0.94)}14%{opacity:1;transform:translate(0%,0%) skewX(-0.14deg) scaleY(0.97)}17%{opacity:1;transform:translate(0%,0%) skewX(0.57deg) scaleY(1.01)}19%{opacity:1;transform:translate(0%,0%) skewX(0.57deg) scaleY(1.01)}19.01%{opacity:0;transform:translate(0%,0%) skewX(0.57deg) scaleY(1.01)}100%{opacity:0;transform:translate(0%,0%) skewX(0.57deg) scaleY(1.01)}}@keyframes f4{0%{opacity:0;transform:translate(0%,0%) skewX(-0.57deg) scaleY(0.99)}17%{opacity:0;transform:translate(0%,0%) skewX(-0.57deg) scaleY(0.99)}19%{opacity:1;transform:translate(0%,0%) skewX(0.06deg) scaleY(1.01)}22%{opacity:1;transform:translate(0%,0%) skewX(1.01deg) scaleY(1.04)}24%{opacity:1;transform:translate(0%,0%) skewX(1.01deg) scaleY(1.04)}24.01%{opacity:0;transform:translate(0%,0%) skewX(1.01deg) scaleY(1.04)}100%{opacity:0;transform:translate(0%,0%) skewX(1.01deg) scaleY(1.04)}}@keyframes f5{0%{opacity:0;transform:translate(0%,0%) skewX(-1.01deg) scaleY(0.97)}22%{opacity:0;transform:translate(0%,0%) skewX(-1.01deg) scaleY(0.97)}24%{opacity:1;transform:translate(0%,0%) skewX(-0.6deg) scaleY(0.98)}27%{opacity:1;transform:translate(0%,0%) skewX(0deg) scaleY(1)}29%{opacity:1;transform:translate(0%,0%) skewX(0deg) scaleY(1)}29.01%{opacity:0;transform:translate(0%,0%) skewX(0deg) scaleY(1)}100%{opacity:0;transform:translate(0%,0%) skewX(0deg) scaleY(1)}}@keyframes f6{0%{opacity:0;transform:translate(-0.12%,-0.55%) skewX(0deg) scaleY(1)}27%{opacity:0;transform:translate(-0.12%,-0.55%) skewX(0deg) scaleY(1)}29%{opacity:1;transform:translate(-0.09%,-0.45%) skewX(0deg) scaleY(1)}36%{opacity:1;transform:translate(0.01%,-0.11%) skewX(0deg) scaleY(1)}38%{opacity:1;transform:translate(0.01%,-0.11%) skewX(0deg) scaleY(1)}38.01%{opacity:0;transform:translate(0.01%,-0.11%) skewX(0deg) scaleY(1)}100%{opacity:0;transform:translate(0.01%,-0.11%) skewX(0deg) scaleY(1)}}@keyframes f7{0%{opacity:0;transform:translate(-0.01%,0.11%) skewX(0deg) scaleY(1)}36%{opacity:0;transform:translate(-0.01%,0.11%) skewX(0deg) scaleY(1)}38%{opacity:1;transform:translate(0.07%,0.53%) skewX(0deg) scaleY(1)}45%{opacity:1;transform:translate(0.33%,2%) skewX(0deg) scaleY(1)}47%{opacity:1;transform:translate(0.33%,2%) skewX(0deg) scaleY(1)}47.01%{opacity:0;transform:translate(0.33%,2%) skewX(0deg) scaleY(1)}100%{opacity:0;transform:translate(0.33%,2%) skewX(0deg) scaleY(1)}}@keyframes f8{0%{opacity:0;transform:translate(-0.33%,-2%) skewX(0deg) scaleY(1)}45%{opacity:0;transform:translate(-0.33%,-2%) skewX(0deg) scaleY(1)}47%{opacity:1;transform:translate(-0.59%,-1.71%) skewX(0deg) scaleY(1)}56%{opacity:1;transform:translate(-1.74%,-0.43%) skewX(0deg) scaleY(1)}58%{opacity:1;transform:translate(-1.74%,-0.43%) skewX(0deg) scaleY(1)}58.01%{opacity:0;transform:translate(-1.74%,-0.43%) skewX(0deg) scaleY(1)}100%{opacity:0;transform:translate(-1.74%,-0.43%) skewX(0deg) scaleY(1)}}@keyframes f9{0%{opacity:0;transform:translate(1.74%,0.43%) skewX(0deg) scaleY(1)}56%{opacity:0;transform:translate(1.74%,0.43%) skewX(0deg) scaleY(1)}58%{opacity:1;transform:translate(1.18%,0.21%) skewX(0deg) scaleY(1)}65.5%{opacity:1;transform:translate(-0.93%,-0.59%) skewX(0deg) scaleY(1)}67.5%{opacity:1;transform:translate(-0.93%,-0.59%) skewX(0deg) scaleY(1)}67.51%{opacity:0;transform:translate(-0.93%,-0.59%) skewX(0deg) scaleY(1)}100%{opacity:0;transform:translate(-0.93%,-0.59%) skewX(0deg) scaleY(1)}}@keyframes f10{0%{opacity:0;transform:translate(0.93%,0.59%) skewX(0deg) scaleY(1)}65.5%{opacity:0;transform:translate(0.93%,0.59%) skewX(0deg) scaleY(1)}67.5%{opacity:1;transform:translate(0.83%,0.63%) skewX(0deg) scaleY(1)}75%{opacity:1;transform:translate(0.46%,0.77%) skewX(0deg) scaleY(1)}77%{opacity:1;transform:translate(0.46%,0.77%) skewX(0deg) scaleY(1)}77.01%{opacity:0;transform:translate(0.46%,0.77%) skewX(0deg) scaleY(1)}100%{opacity:0;transform:translate(0.46%,0.77%) skewX(0deg) scaleY(1)}}@keyframes f11{0%{opacity:0;transform:translate(0%,0%) skewX(0deg) scaleY(1)}75%{opacity:0;transform:translate(0%,0%) skewX(0deg) scaleY(1)}77%{opacity:1;transform:translate(0%,0%) skewX(-0.65deg) scaleY(0.99)}82%{opacity:1;transform:translate(0%,0%) skewX(-2.27deg) scaleY(0.96)}84%{opacity:1;transform:translate(0%,0%) skewX(-2.27deg) scaleY(0.96)}84.01%{opacity:0;transform:translate(0%,0%) skewX(-2.27deg) scaleY(0.96)}100%{opacity:0;transform:translate(0%,0%) skewX(-2.27deg) scaleY(0.96)}}@keyframes f12{0%{opacity:0;transform:translate(0%,0%) skewX(2.27deg) scaleY(1.05)}82%{opacity:0;transform:translate(0%,0%) skewX(2.27deg) scaleY(1.05)}84%{opacity:1;transform:translate(0%,0%) skewX(0.58deg) scaleY(1.02)}89%{opacity:1;transform:translate(0%,0%) skewX(-3.63deg) scaleY(0.96)}91%{opacity:1;transform:translate(0%,0%) skewX(-3.63deg) scaleY(0.96)}91.01%{opacity:0;transform:translate(0%,0%) skewX(-3.63deg) scaleY(0.96)}100%{opacity:0;transform:translate(0%,0%) skewX(-3.63deg) scaleY(0.96)}}@keyframes f13{0%{opacity:0;transform:translate(0%,0%) skewX(3.63deg) scaleY(1.05)}89%{opacity:0;transform:translate(0%,0%) skewX(3.63deg) scaleY(1.05)}91%{opacity:1;transform:translate(0%,0%) skewX(3.01deg) scaleY(1.04)}100%{opacity:1;transform:translate(0%,0%) skewX(0.19deg) scaleY(1)}}
@keyframes ear-sway-l{0%,100%{transform:rotate(0)}50%{transform:rotate(-2.5deg)}}@keyframes ear-sway-r{0%,100%{transform:rotate(0)}50%{transform:rotate(2.2deg)}}@keyframes tail-wag{0%,100%{transform:rotate(0)}50%{transform:rotate(7deg)}}
@keyframes twitch-l{0%{transform:rotate(0)}22%{transform:rotate(-12deg)}50%{transform:rotate(4deg)}75%{transform:rotate(-2deg)}100%{transform:rotate(0)}}@keyframes twitch-r{0%{transform:rotate(0)}22%{transform:rotate(13deg)}50%{transform:rotate(-4deg)}75%{transform:rotate(2deg)}100%{transform:rotate(0)}}
@keyframes flop-l{0%{transform:rotate(0)}18%{transform:rotate(8deg)}42%{transform:rotate(-13deg)}68%{transform:rotate(5deg)}100%{transform:rotate(0)}}@keyframes flop-r{0%{transform:rotate(0)}18%{transform:rotate(-8deg)}42%{transform:rotate(13deg)}68%{transform:rotate(-5deg)}100%{transform:rotate(0)}}
@keyframes bob-l{0%,100%{transform:rotate(0)}50%{transform:rotate(-4deg)}}@keyframes bob-r{0%,100%{transform:rotate(0)}50%{transform:rotate(4deg)}}
@keyframes pop{0%{transform:scale(1.07,.92)}45%{transform:scale(.97,1.04)}100%{transform:scale(1,1)}}@keyframes shadow-hop{0%,27%{transform:scale(1);opacity:1}46.66%{transform:scale(.7);opacity:.5}75%,100%{transform:scale(1);opacity:1}}
@keyframes rise{0%{opacity:0;transform:translate(0,0) scale(.3)}18%{opacity:1;transform:translate(2px,-8px) scale(1.15)}100%{opacity:0;transform:translate(10px,-62px) scale(.85)}}@keyframes ring{to{opacity:0;transform:scale(2.6)}}@keyframes lift-pack{75%,100%{opacity:0;transform:translate(-110%,-180%) rotate(18deg)}}
/* 出门 5 跳、回家 3 跳：每跳只在空中那段挪位置（越走越远越小），踩地时不滑 */
@keyframes depart{0%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1);opacity:1}5.4%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1);opacity:1}15%{left:53.31%;top:65.02%;transform:translate(-50%,-100%) scale(0.89)}25.4%{left:53.31%;top:65.02%;transform:translate(-50%,-100%) scale(0.89)}35%{left:58.03%;top:60.15%;transform:translate(-50%,-100%) scale(0.78)}45.4%{left:58.03%;top:60.15%;transform:translate(-50%,-100%) scale(0.78)}55%{left:62.75%;top:55.28%;transform:translate(-50%,-100%) scale(0.67)}65.4%{left:62.75%;top:55.28%;transform:translate(-50%,-100%) scale(0.67)}75%{left:67.47%;top:50.41%;transform:translate(-50%,-100%) scale(0.56)}85.4%{left:67.47%;top:50.41%;transform:translate(-50%,-100%) scale(0.56);opacity:1}95%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:0}100%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:0}}
@keyframes arrive{0%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:0}7.51%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:1}20.87%{left:64.33%;top:53.66%;transform:translate(-50%,-100%) scale(0.633)}35.34%{left:64.33%;top:53.66%;transform:translate(-50%,-100%) scale(0.633)}48.7%{left:56.46%;top:61.77%;transform:translate(-50%,-100%) scale(0.817)}63.17%{left:56.46%;top:61.77%;transform:translate(-50%,-100%) scale(0.817)}76.52%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1)}100%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1);opacity:1}}
/* 长按蓄力：换成下蹲那张、慢慢压扁，攒满了抖；松手接大跳（launch：不再淡入淡出一遍）；没攒够就慢慢站起来（unch） */
.hop-layer{transition:transform .2s ease-out}.charge{transform:scale(1.08,.86);transition:transform .7s cubic-bezier(.2,.7,.3,1)}.charge.full{animation:charge-shake .1s linear infinite}
.charge.ready .pose,.charge .wear{opacity:0}.charge.ready .pose.on{animation:hold-out 70ms linear,hold-hide 70ms steps(1,end)}.charge.ready .hop-frames{animation:frames-in 70ms steps(1,end)}.charge .hf-1{opacity:1}
.launch.ready .pose.on,.launch.ready .hop-frames,.launch.ready .wear{animation:none}.unch.ready .pose.on{animation:pose-in 150ms ease-out}
@keyframes charge-shake{0%,100%{transform:scale(1.08,.86)}50%{transform:translateX(.7%) scale(1.08,.86)}}
.run.high{animation:hop-arc-high 0.9s linear infinite}.run.high .hf{animation-duration:0.9s}.shadow-hop.high{animation:shadow-high 0.9s linear infinite}@keyframes hop-arc-high{0%{transform:translateY(0%) rotate(0deg) scale(1.08,0.86)}12%{transform:translateY(0%) rotate(0deg) scale(1.02,0.96)}20%{transform:translateY(0%) rotate(0deg) scale(0.96,1.06)}27%{transform:translateY(0%) rotate(0deg) scale(0.94,1.09);animation-timing-function:cubic-bezier(.5,1,.89,1)}49%{transform:translateY(-34%) rotate(2.5deg) scale(1,1);animation-timing-function:cubic-bezier(.11,0,.5,0)}75%{transform:translateY(13.49%) rotate(-2deg) scale(1,1)}75.01%{transform:translateY(0%) rotate(0deg) scale(1.05,0.94)}85%{transform:translateY(0%) rotate(0deg) scale(1.09,0.89)}93%{transform:translateY(0%) rotate(0deg) scale(0.98,1.03)}100%{transform:translateY(0%) rotate(0deg) scale(1,1)}}@keyframes shadow-high{0%,27%{transform:scale(1);opacity:1}49%{transform:scale(.5);opacity:.35}75%,100%{transform:scale(1);opacity:1}}
/* 落地扬土、星星 */
.particle-dust{width:30px;height:12px;margin:-6px 0 0 -15px;border-radius:50%;background:radial-gradient(ellipse,#f6e6c8 0%,#ecd3a8b0 45%,transparent 72%);animation:dust .55s ease-out forwards}.particle-star{color:#ffd45c;text-shadow:0 1px 3px #a0661f}
@keyframes dust{0%{opacity:.95;transform:translateY(0) scale(.35)}100%{opacity:0;transform:translateY(-55%) scale(2.3,1.8)}}
@media(prefers-reduced-motion:reduce){.egg,.pet-body,.hop-layer,.run.fast,.shadow-hop.fast,.swap-layer,.ground-shadow,.particle,.pack-prop,.new-pet,.part-img{animation-duration:.01s;animation-iteration-count:1}.pet-position,.snack,.ear,.body-turn{transition-duration:.01s}.hop-frames,.turn-frames{display:none}.run.ready .pose.on,.settle.ready .pose.on{opacity:1;animation:none!important}.wear-slot{animation:none!important}}
/* hop39 generated */
.atlas-clip{position:absolute;overflow:hidden;transform-origin:0 98.75477%}
.atlas-sheet{position:absolute;left:-1.25000%;top:-1.02302%;max-width:none;width:922.50000%;height:612.27621%;transform:translate(0.00000%,0.00000%)}
.atlas-frames{visibility:hidden}.run.ready .atlas-frames,.charge.ready .atlas-frames{visibility:visible}
.packing.ready .atlas-frames{visibility:visible;opacity:.004}/* 收拾背包时在暗处先过一遍图；动画名不能和出门那段（cells-fast）相同，否则出门时不会从第一张重播 */.packing.ready .atlas-sheet{animation:cells-normal .64s steps(1,end) infinite}
.packing .atlas-sheet,.charge .atlas-sheet,.run .atlas-sheet{will-change:transform}.run.ready .pose .part-img,.charge.ready .pose .part-img{animation:none!important}.packing .atlas-clip,.charge .atlas-clip,.run .atlas-clip{will-change:transform}
/* 12-14 主人说「掉下来都有重影」：落地（settle）、蓄力没攒够站起来（unch）时跳跃图层立刻收起，不再一边淡出一边露出站姿（那 150 毫秒是两只叠着）；站姿自己从蹲着的样子直起来（pose-in）。起跳也一样：站姿先歪一下（hold-out），70 毫秒到点和跳跃图一刀切换（hold-hide / frames-in 用 steps） */
.walk39{animation:walk39 2.56s linear infinite}@keyframes walk39{0%,9.61538%,94.23077%,100%{transform:translate(calc(var(--wx) * var(--x0)),calc(var(--wy) * var(--y0))) translate(-50%,-100%)}19.23077%,34.61538%{transform:translate(calc(var(--wx) * var(--x1)),calc(var(--wy) * var(--y1))) translate(-50%,-100%)}44.23077%,59.61538%{transform:translate(calc(var(--wx) * var(--x2)),calc(var(--wy) * var(--y2))) translate(-50%,-100%)}69.23077%,84.61538%{transform:translate(calc(var(--wx) * var(--x3)),calc(var(--wy) * var(--y3))) translate(-50%,-100%)}}
/* 换图和弧线必须同时开始：这里不等图片加载完（加载完前图层是隐藏的，见 .atlas-frames） */.run .atlas-sheet{animation:cells-normal .64s steps(1,end) infinite}
.run .atlas-clip{animation:eyes-normal .64s linear infinite}
@keyframes cells-normal{
0%{transform:translate(0.00000%,0.00000%)}
2.5641%{transform:translate(-11.11111%,0.00000%)}
5.12821%{transform:translate(-22.22222%,0.00000%)}
7.69231%{transform:translate(-33.33333%,0.00000%)}
10.25641%{transform:translate(-44.44444%,0.00000%)}
12.82051%{transform:translate(-55.55556%,0.00000%)}
15.38462%{transform:translate(-66.66667%,0.00000%)}
17.94872%{transform:translate(-77.77778%,0.00000%)}
20.51282%{transform:translate(-88.88889%,0.00000%)}
23.07692%{transform:translate(0.00000%,-16.66667%)}
25.64103%{transform:translate(-11.11111%,-16.66667%)}
28.20513%{transform:translate(-22.22222%,-16.66667%)}
30.76923%{transform:translate(-33.33333%,-16.66667%)}
33.33333%{transform:translate(-44.44444%,-16.66667%)}
35.89744%{transform:translate(-55.55556%,-16.66667%)}
38.46154%{transform:translate(-66.66667%,-16.66667%)}
41.02564%{transform:translate(-77.77778%,-16.66667%)}
43.58974%{transform:translate(-88.88889%,-16.66667%)}
46.15385%{transform:translate(0.00000%,-33.33333%)}
48.71795%{transform:translate(-11.11111%,-33.33333%)}
51.28205%{transform:translate(-22.22222%,-33.33333%)}
53.84615%{transform:translate(-33.33333%,-33.33333%)}
56.41026%{transform:translate(-44.44444%,-33.33333%)}
58.97436%{transform:translate(-55.55556%,-33.33333%)}
61.53846%{transform:translate(-66.66667%,-33.33333%)}
64.10256%{transform:translate(-77.77778%,-33.33333%)}
66.66667%{transform:translate(-88.88889%,-33.33333%)}
69.23077%{transform:translate(0.00000%,-50.00000%)}
71.79487%{transform:translate(-11.11111%,-50.00000%)}
74.35897%{transform:translate(-22.22222%,-50.00000%)}
76.92308%{transform:translate(-33.33333%,-50.00000%)}
79.48718%{transform:translate(-44.44444%,-50.00000%)}
82.05128%{transform:translate(-55.55556%,-50.00000%)}
84.61538%{transform:translate(-66.66667%,-50.00000%)}
87.17949%{transform:translate(-77.77778%,-50.00000%)}
89.74359%{transform:translate(-88.88889%,-50.00000%)}
92.30769%{transform:translate(0.00000%,-66.66667%)}
94.87179%{transform:translate(-11.11111%,-66.66667%)}
97.4359%{transform:translate(-22.22222%,-66.66667%)}
100%{transform:translate(0.00000%,0.00000%)}}
@keyframes eyes-normal{
0%,2.5641%,5.12821%,7.69231%,10.25641%,12.82051%,15.38462%,17.94872%,20.51282%,23.07692%,25.64103%,28.20513%,30.76923%,33.33333%,35.89744%,38.46154%,41.02564%,43.58974%,46.15385%,48.71795%,51.28205%,53.84615%,56.41026%,58.97436%,61.53846%,64.10256%,66.66667%,69.23077%,71.79487%,74.35897%,76.92308%,79.48718%,82.05128%,84.61538%,87.17949%,89.74359%,92.30769%,94.87179%,97.4359%,100%{transform:none}
2.564%{transform:var(--n0)}
5.12811%{transform:var(--n1)}
7.69221%{transform:var(--n2)}
10.25631%{transform:var(--n3)}
12.82041%{transform:var(--n4)}
15.38452%{transform:var(--n5)}
17.94862%{transform:var(--n6)}
20.51272%{transform:var(--n7)}
23.07682%{transform:var(--n8)}
25.64093%{transform:var(--n9)}
28.20503%{transform:var(--n10)}
30.76913%{transform:var(--n11)}
33.33323%{transform:var(--n12)}
35.89734%{transform:var(--n13)}
38.46144%{transform:var(--n14)}
41.02554%{transform:var(--n15)}
43.58964%{transform:var(--n16)}
46.15375%{transform:var(--n17)}
48.71785%{transform:var(--n18)}
51.28195%{transform:var(--n19)}
53.84605%{transform:var(--n20)}
56.41016%{transform:var(--n21)}
58.97426%{transform:var(--n22)}
61.53836%{transform:var(--n23)}
64.10246%{transform:var(--n24)}
66.66657%{transform:var(--n25)}
69.23067%{transform:var(--n26)}
71.79477%{transform:var(--n27)}
74.35887%{transform:var(--n28)}
76.92298%{transform:var(--n29)}
79.48708%{transform:var(--n30)}
82.05118%{transform:var(--n31)}
84.61528%{transform:var(--n32)}
87.17939%{transform:var(--n33)}
89.74349%{transform:var(--n34)}
92.30759%{transform:var(--n35)}
94.87169%{transform:var(--n36)}
97.4358%{transform:var(--n37)}
99.9999%{transform:var(--n38)}
}
.run.hop39{animation-name:arc-normal}
.shadow-hop.hop39{animation-name:shade-normal}
@keyframes arc-normal{0%{transform:translateY(0%) rotate(0deg) scale(1.03,0.97)}6.59341%{transform:translateY(0%) rotate(0deg) scale(1.05,0.95)}23.07692%{transform:translateY(0%) rotate(0deg) scale(0.99,1.02)}38.46154%{transform:translateY(0%) rotate(0deg) scale(0.97,1.05);animation-timing-function:cubic-bezier(.5,1,.89,1)}55.00699%{transform:translateY(-12.5%) rotate(1.5deg) scale(1,1);animation-timing-function:cubic-bezier(.11,0,.5,0)}76.92298%{transform:translateY(13.49%) rotate(0deg) scale(1,1)}76.92308%{transform:translateY(0%) rotate(0deg) scale(1,1)}89.01099%{transform:translateY(0%) rotate(0deg) scale(1.05,0.95)}95.8042%{transform:translateY(0%) rotate(0deg) scale(0.99,1.01)}100%{transform:translateY(0%) rotate(0deg) scale(1.03,0.97)}}
@keyframes shade-normal{0%,38.46154%{transform:scale(1);opacity:1}55.00699%{transform:scale(.7);opacity:.5}76.92308%,100%{transform:scale(1);opacity:1}}
.run.fast .atlas-sheet{animation:cells-fast .544s steps(1,end) infinite}
.run.fast .atlas-clip{animation:eyes-fast .544s linear infinite}
@keyframes cells-fast{
0%{transform:translate(0.00000%,0.00000%)}
3.0303%{transform:translate(-11.11111%,0.00000%)}
6.06061%{transform:translate(-33.33333%,0.00000%)}
9.09091%{transform:translate(-44.44444%,0.00000%)}
12.12121%{transform:translate(-66.66667%,0.00000%)}
15.15152%{transform:translate(-88.88889%,0.00000%)}
18.18182%{transform:translate(0.00000%,-16.66667%)}
21.21212%{transform:translate(-22.22222%,-16.66667%)}
24.24242%{transform:translate(-33.33333%,-16.66667%)}
27.27273%{transform:translate(-55.55556%,-16.66667%)}
30.30303%{transform:translate(-66.66667%,-16.66667%)}
33.33333%{transform:translate(-88.88889%,-16.66667%)}
36.36364%{transform:translate(0.00000%,-33.33333%)}
39.39394%{transform:translate(-11.11111%,-33.33333%)}
42.42424%{transform:translate(-22.22222%,-33.33333%)}
45.45455%{transform:translate(-33.33333%,-33.33333%)}
48.48485%{transform:translate(-44.44444%,-33.33333%)}
51.51515%{transform:translate(-55.55556%,-33.33333%)}
54.54545%{transform:translate(-66.66667%,-33.33333%)}
57.57576%{transform:translate(-77.77778%,-33.33333%)}
60.60606%{transform:translate(-88.88889%,-33.33333%)}
63.63636%{transform:translate(0.00000%,-50.00000%)}
66.66667%{transform:translate(-11.11111%,-50.00000%)}
69.69697%{transform:translate(-22.22222%,-50.00000%)}
72.72727%{transform:translate(-33.33333%,-50.00000%)}
75.75758%{transform:translate(-44.44444%,-50.00000%)}
78.78788%{transform:translate(-55.55556%,-50.00000%)}
81.81818%{transform:translate(-66.66667%,-50.00000%)}
84.84848%{transform:translate(-77.77778%,-50.00000%)}
87.87879%{transform:translate(-88.88889%,-50.00000%)}
90.90909%{transform:translate(0.00000%,-66.66667%)}
93.93939%{transform:translate(-11.11111%,-66.66667%)}
96.9697%{transform:translate(-22.22222%,-66.66667%)}
100%{transform:translate(0.00000%,0.00000%)}}
@keyframes eyes-fast{
0%,3.0303%,6.06061%,9.09091%,12.12121%,15.15152%,18.18182%,21.21212%,24.24242%,27.27273%,30.30303%,33.33333%,36.36364%,39.39394%,42.42424%,45.45455%,48.48485%,51.51515%,54.54545%,57.57576%,60.60606%,63.63636%,66.66667%,69.69697%,72.72727%,75.75758%,78.78788%,81.81818%,84.84848%,87.87879%,90.90909%,93.93939%,96.9697%,100%{transform:none}
3.0302%{transform:var(--f0)}
6.06051%{transform:var(--f1)}
9.09081%{transform:var(--f2)}
12.12111%{transform:var(--f3)}
15.15142%{transform:var(--f4)}
18.18172%{transform:var(--f5)}
21.21202%{transform:var(--f6)}
24.24232%{transform:var(--f7)}
27.27263%{transform:var(--f8)}
30.30293%{transform:var(--f9)}
33.33323%{transform:var(--f10)}
36.36354%{transform:var(--f11)}
39.39384%{transform:var(--f12)}
42.42414%{transform:var(--f13)}
45.45445%{transform:var(--f14)}
48.48475%{transform:var(--f15)}
51.51505%{transform:var(--f16)}
54.54535%{transform:var(--f17)}
57.57566%{transform:var(--f18)}
60.60596%{transform:var(--f19)}
63.63626%{transform:var(--f20)}
66.66657%{transform:var(--f21)}
69.69687%{transform:var(--f22)}
72.72717%{transform:var(--f23)}
75.75748%{transform:var(--f24)}
78.78778%{transform:var(--f25)}
81.81808%{transform:var(--f26)}
84.84838%{transform:var(--f27)}
87.87869%{transform:var(--f28)}
90.90899%{transform:var(--f29)}
93.93929%{transform:var(--f30)}
96.9696%{transform:var(--f31)}
99.9999%{transform:var(--f32)}
}
.run.hop39.fast{animation-name:arc-fast}
.shadow-hop.hop39.fast{animation-name:shade-fast}
@keyframes arc-fast{0%{transform:translateY(0%) rotate(0deg) scale(1.03,0.97)}5.41126%{transform:translateY(0%) rotate(0deg) scale(1.05,0.95)}18.18182%{transform:translateY(0%) rotate(0deg) scale(0.99,1.02)}30.30303%{transform:translateY(0%) rotate(0deg) scale(0.97,1.05);animation-timing-function:cubic-bezier(.5,1,.89,1)}46.82645%{transform:translateY(-12.5%) rotate(1.5deg) scale(1,1);animation-timing-function:cubic-bezier(.11,0,.5,0)}72.72717%{transform:translateY(13.49%) rotate(0deg) scale(1,1)}72.72727%{transform:translateY(0%) rotate(0deg) scale(1,1)}87.01299%{transform:translateY(0%) rotate(0deg) scale(1.05,0.95)}95.04132%{transform:translateY(0%) rotate(0deg) scale(0.99,1.01)}100%{transform:translateY(0%) rotate(0deg) scale(1.03,0.97)}}
@keyframes shade-fast{0%,30.30303%{transform:scale(1);opacity:1}46.82645%{transform:scale(.7);opacity:.5}72.72727%,100%{transform:scale(1);opacity:1}}
.run.high .atlas-sheet{animation:cells-high .9s steps(1,end) infinite}
.run.high .atlas-clip{animation:eyes-high .9s linear infinite}
@keyframes cells-high{
0%{transform:translate(0.00000%,0.00000%)}
1.85185%{transform:translate(-11.11111%,0.00000%)}
3.7037%{transform:translate(-22.22222%,0.00000%)}
5.55556%{transform:translate(-33.33333%,0.00000%)}
7.40741%{transform:translate(-44.44444%,0.00000%)}
9.25926%{transform:translate(-55.55556%,0.00000%)}
11.11111%{transform:translate(-66.66667%,0.00000%)}
12.96296%{transform:translate(-77.77778%,0.00000%)}
14.81481%{transform:translate(-88.88889%,0.00000%)}
16.66667%{transform:translate(0.00000%,-16.66667%)}
18.51852%{transform:translate(-11.11111%,-16.66667%)}
20.37037%{transform:translate(-22.22222%,-16.66667%)}
22.22222%{transform:translate(-33.33333%,-16.66667%)}
24.07407%{transform:translate(-44.44444%,-16.66667%)}
25.92593%{transform:translate(-55.55556%,-16.66667%)}
27.77778%{transform:translate(-66.66667%,-16.66667%)}
29.62963%{transform:translate(-33.33333%,-66.66667%)}
31.48148%{transform:translate(-77.77778%,-16.66667%)}
33.33333%{transform:translate(-44.44444%,-66.66667%)}
35.18519%{transform:translate(-88.88889%,-16.66667%)}
37.03704%{transform:translate(-55.55556%,-66.66667%)}
38.88889%{transform:translate(0.00000%,-33.33333%)}
40.74074%{transform:translate(-11.11111%,-33.33333%)}
42.59259%{transform:translate(-22.22222%,-33.33333%)}
44.44444%{transform:translate(-66.66667%,-66.66667%)}
46.2963%{transform:translate(-33.33333%,-33.33333%)}
48.14815%{transform:translate(-44.44444%,-33.33333%)}
50%{transform:translate(-77.77778%,-66.66667%)}
51.85185%{transform:translate(-55.55556%,-33.33333%)}
53.7037%{transform:translate(-66.66667%,-33.33333%)}
55.55556%{transform:translate(-88.88889%,-66.66667%)}
57.40741%{transform:translate(-77.77778%,-33.33333%)}
59.25926%{transform:translate(0.00000%,-83.33333%)}
61.11111%{transform:translate(-88.88889%,-33.33333%)}
62.96296%{transform:translate(-11.11111%,-83.33333%)}
64.81481%{transform:translate(0.00000%,-50.00000%)}
66.66667%{transform:translate(-22.22222%,-83.33333%)}
68.51852%{transform:translate(-11.11111%,-50.00000%)}
70.37037%{transform:translate(-33.33333%,-83.33333%)}
72.22222%{transform:translate(-22.22222%,-50.00000%)}
74.07407%{transform:translate(-44.44444%,-83.33333%)}
75.92593%{transform:translate(-33.33333%,-50.00000%)}
77.77778%{transform:translate(-44.44444%,-50.00000%)}
79.62963%{transform:translate(-55.55556%,-50.00000%)}
81.48148%{transform:translate(-66.66667%,-50.00000%)}
83.33333%{transform:translate(-55.55556%,-83.33333%)}
85.18519%{transform:translate(-77.77778%,-50.00000%)}
87.03704%{transform:translate(-88.88889%,-50.00000%)}
88.88889%{transform:translate(0.00000%,-66.66667%)}
90.74074%{transform:translate(-66.66667%,-83.33333%)}
92.59259%{transform:translate(-11.11111%,-66.66667%)}
94.44444%{transform:translate(-77.77778%,-83.33333%)}
96.2963%{transform:translate(-22.22222%,-66.66667%)}
98.14815%{transform:translate(-88.88889%,-83.33333%)}
100%{transform:translate(-88.88889%,-83.33333%)}}
@keyframes eyes-high{
0%,1.85185%,3.7037%,5.55556%,7.40741%,9.25926%,11.11111%,12.96296%,14.81481%,16.66667%,18.51852%,20.37037%,22.22222%,24.07407%,25.92593%,27.77778%,29.62963%,31.48148%,33.33333%,35.18519%,37.03704%,38.88889%,40.74074%,42.59259%,44.44444%,46.2963%,48.14815%,50%,51.85185%,53.7037%,55.55556%,57.40741%,59.25926%,61.11111%,62.96296%,64.81481%,66.66667%,68.51852%,70.37037%,72.22222%,74.07407%,75.92593%,77.77778%,79.62963%,81.48148%,83.33333%,85.18519%,87.03704%,88.88889%,90.74074%,92.59259%,94.44444%,96.2963%,98.14815%,100%{transform:none}
1.85175%{transform:var(--h0)}
3.7036%{transform:var(--h1)}
5.55546%{transform:var(--h2)}
7.40731%{transform:var(--h3)}
9.25916%{transform:var(--h4)}
11.11101%{transform:var(--h5)}
12.96286%{transform:var(--h6)}
14.81471%{transform:var(--h7)}
16.66657%{transform:var(--h8)}
18.51842%{transform:var(--h9)}
20.37027%{transform:var(--h10)}
22.22212%{transform:var(--h11)}
24.07397%{transform:var(--h12)}
25.92583%{transform:var(--h13)}
27.77768%{transform:var(--h14)}
29.62953%{transform:var(--h15)}
31.48138%{transform:var(--h16)}
33.33323%{transform:var(--h17)}
35.18509%{transform:var(--h18)}
37.03694%{transform:var(--h19)}
38.88879%{transform:var(--h20)}
40.74064%{transform:var(--h21)}
42.59249%{transform:var(--h22)}
44.44434%{transform:var(--h23)}
46.2962%{transform:var(--h24)}
48.14805%{transform:var(--h25)}
49.9999%{transform:var(--h26)}
51.85175%{transform:var(--h27)}
53.7036%{transform:var(--h28)}
55.55546%{transform:var(--h29)}
57.40731%{transform:var(--h30)}
59.25916%{transform:var(--h31)}
61.11101%{transform:var(--h32)}
62.96286%{transform:var(--h33)}
64.81471%{transform:var(--h34)}
66.66657%{transform:var(--h35)}
68.51842%{transform:var(--h36)}
70.37027%{transform:var(--h37)}
72.22212%{transform:var(--h38)}
74.07397%{transform:var(--h39)}
75.92583%{transform:var(--h40)}
77.77768%{transform:var(--h41)}
79.62953%{transform:var(--h42)}
81.48138%{transform:var(--h43)}
83.33323%{transform:var(--h44)}
85.18509%{transform:var(--h45)}
87.03694%{transform:var(--h46)}
88.88879%{transform:var(--h47)}
90.74064%{transform:var(--h48)}
92.59249%{transform:var(--h49)}
94.44434%{transform:var(--h50)}
96.2962%{transform:var(--h51)}
98.14805%{transform:var(--h52)}
}
.run.hop39.high{animation-name:arc-high}
.shadow-hop.hop39.high{animation-name:shade-high}
@keyframes arc-high{0%{transform:translateY(0%) rotate(0deg) scale(1.08,0.86)}11.11111%{transform:translateY(0%) rotate(0deg) scale(1.02,0.96)}20%{transform:translateY(0%) rotate(0deg) scale(0.96,1.06)}27.77778%{transform:translateY(0%) rotate(0deg) scale(0.94,1.09);animation-timing-function:cubic-bezier(.5,1,.89,1)}48.48485%{transform:translateY(-34%) rotate(2.5deg) scale(1,1);animation-timing-function:cubic-bezier(.11,0,.5,0)}75.92583%{transform:translateY(13.49%) rotate(0deg) scale(1,1)}75.92593%{transform:translateY(0%) rotate(0deg) scale(1,1)}85.71429%{transform:translateY(0%) rotate(0deg) scale(1.09,0.89)}92.92929%{transform:translateY(0%) rotate(0deg) scale(0.98,1.03)}100%{transform:translateY(0%) rotate(0deg) scale(1,1)}}
@keyframes shade-high{0%,27.77778%{transform:scale(1);opacity:1}48.48485%{transform:scale(.5);opacity:.35}75.92593%,100%{transform:scale(1);opacity:1}}
/* 39 帧出门、回家的路线：只在空中那段往前挪 */@keyframes depart39{0%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1);opacity:1}6.061%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1);opacity:1}14.545%{left:53.31%;top:65.02%;transform:translate(-50%,-100%) scale(0.89)}26.061%{left:53.31%;top:65.02%;transform:translate(-50%,-100%) scale(0.89)}34.545%{left:58.03%;top:60.15%;transform:translate(-50%,-100%) scale(0.78)}46.061%{left:58.03%;top:60.15%;transform:translate(-50%,-100%) scale(0.78)}54.545%{left:62.75%;top:55.28%;transform:translate(-50%,-100%) scale(0.67)}66.061%{left:62.75%;top:55.28%;transform:translate(-50%,-100%) scale(0.67)}74.545%{left:67.47%;top:50.41%;transform:translate(-50%,-100%) scale(0.56)}86.061%{left:67.47%;top:50.41%;transform:translate(-50%,-100%) scale(0.56);opacity:1}94.545%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:0}100%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:0}}@keyframes arrive39{0%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:0}10.702%{left:72.19%;top:45.54%;transform:translate(-50%,-100%) scale(0.45);opacity:1}21.405%{left:64.33%;top:53.66%;transform:translate(-50%,-100%) scale(0.633)}38.528%{left:64.33%;top:53.66%;transform:translate(-50%,-100%) scale(0.633)}49.231%{left:56.46%;top:61.77%;transform:translate(-50%,-100%) scale(0.817)}66.355%{left:56.46%;top:61.77%;transform:translate(-50%,-100%) scale(0.817)}77.057%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1)}100%{left:48.6%;top:69.89%;transform:translate(-50%,-100%) scale(1);opacity:1}}.pet-leaving.travel39{animation-name:depart39}.pet-arriving.travel39{animation-name:arrive39}
.run.hop39.high,.shadow-hop.hop39.high,.run.high .atlas-sheet,.run.high .atlas-clip{animation-iteration-count:1;animation-fill-mode:forwards}
.pet-arriving.travel39{--reps:3}.walk39 .run,.walk39 .shadow-hop,.walk39 .run .atlas-sheet,.walk39 .run .atlas-clip,.pet-arriving.travel39 .run,.pet-arriving.travel39 .shadow-hop,.pet-arriving.travel39 .run .atlas-sheet,.pet-arriving.travel39 .run .atlas-clip{animation-iteration-count:var(--reps);animation-fill-mode:forwards}
/* end hop39 */
/* 12-16 站着 ↔ 跳的过渡图、戴的东西跟着走：和小窝 loft-hop.css 同一套图、同一套时刻（那边有说明；动画名各文件会加编号，只能两边各写一份，测试会核对一字不差） */
.turn-frames{position:absolute;overflow:hidden;pointer-events:none;opacity:0}
.turn-sheet{position:absolute;left:-1.25%;top:-1.02302%;max-width:none;width:922.5%;height:204.09207%;will-change:transform}
.run.ready.turned .pose.on{animation:none}
.run.ready.turned .turn-frames{animation:turn-off 98.46154ms steps(1,end) both}
.run.ready.turned .turn-sheet{animation:turn-up 98.46154ms steps(6,end) both}
.run.ready.turned .hop-frames{animation:frames-in 98.46154ms steps(1,end) both}
.run.ready.turned.high .turn-frames,.run.ready.turned.high .turn-sheet,.run.ready.turned.high .hop-frames{animation-duration:.1s}
/* 提前 3 毫秒：落地过渡每张图正好 1/60 秒，别和屏幕刷新撞在同一刻 */
.settle.ready.turned .pose.on{animation:stand-back 150ms steps(1,end) -3ms both}
.settle.ready.turned .turn-frames{animation:turn-gone 150ms steps(1,end) -3ms both}
.settle.ready.turned .turn-sheet{animation:turn-down 150ms steps(9,end) -3ms both}
.run.ready .live .wear-slot{animation:wear-normal .64s linear infinite,wear-start 98.46154ms linear}
.run.ready.high .live .wear-slot{animation:wear-high .9s linear forwards,wear-start .1s linear}
.walk39 .run.ready .live .wear-slot{animation-iteration-count:var(--reps),1;animation-fill-mode:forwards,none}
.settle.ready .live .wear-slot{animation:wear-land 150ms linear}
@keyframes wear-start{0%{transform:var(--u0)}33.33333%{transform:var(--u1)}50%{transform:var(--u2)}66.66667%{transform:var(--u3)}100%{transform:var(--a4)}}
@keyframes stand-back{from{opacity:0}to{opacity:1}}
@keyframes turn-off{from{opacity:1}to{opacity:0}}
@keyframes turn-gone{from{opacity:1}to{opacity:0}}
@keyframes turn-up{from{transform:translate(0,0)}to{transform:translate(-66.66667%,0)}}
@keyframes turn-down{from{transform:translate(0,-50%)}to{transform:translate(-100%,-50%)}}
@keyframes wear-land{0%{transform:var(--d0)}22.22222%{transform:var(--d1)}44.44444%{transform:var(--d2)}66.66667%{transform:var(--d3)}100%{transform:none}}
@keyframes wear-normal{
0%{transform:var(--a0)}
5.12821%{transform:var(--a1)}
7.69231%{transform:var(--a2)}
10.25641%{transform:var(--a3)}
15.38462%{transform:var(--a4)}
20.51282%{transform:var(--a5)}
23.07692%{transform:var(--a6)}
28.20513%{transform:var(--a7)}
30.76923%{transform:var(--a8)}
35.89744%{transform:var(--a9)}
46.15385%{transform:var(--a10)}
48.71795%{transform:var(--a11)}
56.41026%{transform:var(--a12)}
61.53846%{transform:var(--a13)}
66.66667%{transform:var(--a14)}
71.79487%{transform:var(--a15)}
74.35897%{transform:var(--a16)}
76.92298%{transform:var(--a17)}
76.92308%{transform:var(--a18)}
82.05128%{transform:var(--a19)}
84.61538%{transform:var(--a20)}
89.74359%{transform:var(--a21)}
92.30769%{transform:var(--a22)}
97.4359%,100%{transform:var(--a23)}
}
@keyframes wear-high{
0%{transform:var(--b0)}
3.7037%{transform:var(--b1)}
5.55556%{transform:var(--b2)}
7.40741%{transform:var(--b3)}
11.11111%{transform:var(--b4)}
14.81481%{transform:var(--b5)}
16.66667%{transform:var(--b6)}
20.37037%{transform:var(--b7)}
22.22222%{transform:var(--b8)}
38.88889%{transform:var(--b9)}
40.74074%{transform:var(--b10)}
46.2963%{transform:var(--b11)}
51.85185%{transform:var(--b12)}
55.55556%{transform:var(--b13)}
59.25926%{transform:var(--b14)}
70.37037%{transform:var(--b15)}
74.07407%{transform:var(--b16)}
75.92583%{transform:var(--b17)}
75.92593%{transform:var(--b18)}
79.62963%{transform:var(--b19)}
81.48148%{transform:var(--b20)}
85.18519%{transform:var(--b21)}
87.03704%{transform:var(--b22)}
88.88889%{transform:var(--b23)}
94.44444%{transform:var(--b24)}
98.14815%,100%{transform:var(--b25)}
}
/* 11-29 小床、打呼噜、农场地块 */
.bed,.plot{position:absolute;transform:translate(-50%,-100%)}.bed-img,.plot-img{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
.bed-full{opacity:0;transition:opacity .35s;transform-origin:50% 100%}.bed-full.on{opacity:1;animation:sleep-breathe 3.4s ease-in-out infinite}
@keyframes sleep-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.012,1.025)}}
.snore{position:absolute;pointer-events:none;width:40px;height:60px}.z{position:absolute;left:0;bottom:0;color:#fff8e6;font-weight:700;text-shadow:0 1px 3px #5a3d22;opacity:0;animation:snore 3s ease-out infinite}
.z{color:#fffaf0;text-shadow:0 1px 2px #6b4524,0 0 6px #6b452499}.z1{font-size:16px}.z2{font-size:21px;animation-delay:1s}.z3{font-size:27px;animation-delay:2s}
@keyframes snore{0%{opacity:0;transform:translate(0,0) scale(.6)}15%{opacity:1}100%{opacity:0;transform:translate(22px,-48px) scale(1.15)}}
.wake-hint{position:absolute;transform:translate(-50%,-100%);pointer-events:none;white-space:nowrap;padding:5px 10px;border-radius:12px;background:#fff3dcee;color:#654328;font-size:12px;font-weight:600;box-shadow:0 2px 8px #51341a33}
.plot-tag{position:absolute;left:50%;bottom:-9px;transform:translateX(-50%);white-space:nowrap;padding:3px 9px;border-radius:11px;background:#fff6e4f0;color:#5a3f28;font-size:11px;font-weight:700;box-shadow:0 2px 6px #3c2a1530}
.plot-locked .plot-img{filter:grayscale(.7) brightness(.85);opacity:.75}.plot-locked .plot-tag{background:#eadfcae8;color:#7a6650}
.plot-ripe .plot-img{animation:ripe-bob 1.8s ease-in-out infinite;transform-origin:50% 100%}.plot-ripe .plot-tag{background:#5f8a3b;color:#fff}
@keyframes ripe-bob{0%,100%{transform:scale(1)}50%{transform:scale(1.03,1.05)}}
@media(prefers-reduced-motion:reduce){.z,.bed-full.on,.plot-ripe .plot-img,.hint-tag{animation:none}.z3{opacity:1}}
/* ---------- 大房子（11-29 晚） ---------- */
.house .world{will-change:transform;transform-origin:0 0}
.overlay{position:absolute;pointer-events:none;opacity:0;transition:opacity .35s ease-out}.overlay.on{opacity:1}
.furn{position:absolute}
.tub-hit{position:absolute;left:151.5%;top:47%;width:12.5%;height:27%}
/* 11-30：搬进房子的东西 + 能点的提示字 */
.prop{position:absolute;transform:translate(-50%,-100%);pointer-events:none;filter:drop-shadow(0 3px 3px #4a2a1240)}.prop.dim{filter:brightness(.72) drop-shadow(0 3px 3px #00000040)}
.hint-tag{position:absolute;z-index:2;transform:translate(-50%,-100%);width:max-content;padding:0 6px;border-radius:10px;border:1px solid #ffe6bf;background:#85552fef;color:#fff8ea;font-size:11px;font-weight:700;line-height:16px;white-space:nowrap;box-shadow:0 2px 7px #2a170950}
.hint-tag.bob{animation:tag-bob 2.6s ease-in-out infinite}
.hint-tag::after{content:'';position:absolute;left:50%;bottom:-5px;margin-left:-5px;border-left:5px solid transparent;border-right:5px solid transparent;border-top:5px solid #85552fef}
/* 楼上那层的东西在这层方框右边外面（虚拟坐标 100–164），不写宽度会被挤成一个字一行 */
.hint-tag text{white-space:nowrap}
@keyframes tag-bob{0%,100%{transform:translate(-50%,-100%)}50%{transform:translate(-50%,-100%) translateY(-3px)}}
/* 农场里袋鼠常站在地上：点它就是点脚下那块地 */
.farm-pass{pointer-events:none}
.house .snore{left:136.5%;top:53%}.house .wake-hint{left:145.5%;top:33%;font-size:11px;padding:3px 8px}
.window-fx{position:absolute;pointer-events:none;overflow:hidden;border-radius:3px}
/* 雨丝、雪花单独一层只平移（原来挪背景位置，每帧整面墙连房子底图都要重画，下雨天蹦跳会卡）；多出来的边正好是花纹的整数倍，看起来和原来一样 */
.wx-rain{background:linear-gradient(#7d93a855,#7d93a822)}.wx-rain::before{content:'';position:absolute;left:0;right:-34px;top:-60px;bottom:0;background:repeating-linear-gradient(105deg,transparent 0 7px,#e4f2ffb0 7px 8px,transparent 8px 17px);background-size:34px 60px;animation:win-rain .4s linear infinite}
.wx-snow::before,.wx-snow::after{content:'';position:absolute;bottom:0}.wx-snow::before{left:-22px;right:0;top:-88px;background-image:radial-gradient(circle,#fff 0 1.6px,transparent 2.4px);background-size:22px 22px;animation:win-snow 3.6s linear infinite}.wx-snow::after{left:0;right:-15px;top:-60px;background-image:radial-gradient(circle,#ffffffb0 0 1.2px,transparent 2px);background-size:15px 15px;animation:win-snow2 3.6s linear infinite}
.wx-rainbow{background:radial-gradient(ellipse at 50% 110%,transparent 46%,#ff8a8a70 48%,#ffc66d70 51%,#fff17a70 54%,#8ee08a70 57%,#7ac8ff70 60%,#b48cff70 63%,transparent 66%);animation:fade-in 1.6s ease-out}
.lamp-glow{position:absolute;left:19.4%;top:41%;width:16%;height:40%;transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;background:radial-gradient(ellipse,#ffd98a66 0%,#ffcf7a33 35%,transparent 68%);mix-blend-mode:screen;animation:fade-in .4s ease-out}
.sparkle{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;display:flex;align-items:center;justify-content:center;color:#fff6b0;font-size:22px;text-shadow:0 0 8px #ffe066,0 0 2px #a06a10;animation:twinkle 1.5s ease-in-out infinite}
.knock{position:absolute;left:5%;top:36%;transform:translateX(-50%);padding:4px 10px;border-radius:12px;background:#fff6e2;color:#7a4a22;font-size:13px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px #3a210d40;animation:knock-bob 1.1s ease-in-out infinite}
.guest{position:absolute;transform:translate(-50%,-100%)}
.guest{animation:guest-in .5s cubic-bezier(.3,1.5,.5,1) both;pointer-events:none}
.guest-say{position:absolute;z-index:3;left:8%;top:41%;max-width:168px;padding:9px 13px;border-radius:15px;background:#fff6e2;color:#5c3d22;font-size:13px;line-height:1.5;font-weight:600;box-shadow:0 3px 10px #3a210d40;pointer-events:none;animation:fade-in .3s ease-out}
.steam{position:absolute;left:39.6%;top:46%;width:18px;height:18px;border-radius:50%;background:radial-gradient(circle,#fffffff0,#ffffff00 70%);pointer-events:none;animation:steam 1.6s ease-out forwards}.steam-1{left:40.2%}.steam-2{left:39.1%}
.carried .ground-shadow{opacity:0}.carried .body-window{animation:dangle 1.1s ease-in-out infinite;transform-origin:50% 12%}
.house .pet-leaving{animation-name:depart-house}.house .pet-arriving{animation-name:arrive-house}
@keyframes win-rain{from{transform:translate(0,0)}to{transform:translate(-14px,60px)}}
@keyframes win-snow{from{transform:translate(0,0)}to{transform:translate(10px,88px)}}@keyframes win-snow2{from{transform:translate(0,0)}to{transform:translate(-6px,60px)}}
@keyframes fade-in{from{opacity:0}to{opacity:1}}
@keyframes twinkle{0%,100%{opacity:.35;transform:scale(.75)}50%{opacity:1;transform:scale(1.2)}}
@keyframes knock-bob{0%,100%{transform:translateX(-50%) rotate(0)}20%{transform:translateX(-50%) rotate(-8deg) scale(1.08)}40%{transform:translateX(-50%) rotate(7deg) scale(1.08)}60%{transform:translateX(-50%)}}
@keyframes guest-in{from{opacity:0;transform:translate(-50%,-92%) scale(.85)}to{opacity:1;transform:translate(-50%,-100%)}}
@keyframes steam{0%{opacity:0;transform:translate(-50%,0) scale(.5)}20%{opacity:.9}100%{opacity:0;transform:translate(-50%,-90px) scale(2.4)}}
@keyframes dangle{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}
@keyframes depart-house{0%,5.4%{left:12%;top:84%;transform:translate(-50%,-100%) scale(1);opacity:1}15%,25.4%{left:10.6%;top:82.2%;transform:translate(-50%,-100%) scale(.95)}35%,45.4%{left:9.2%;top:80.4%;transform:translate(-50%,-100%) scale(.9)}55%,65.4%{left:7.8%;top:78.6%;transform:translate(-50%,-100%) scale(.85)}75%,85.4%{left:6.4%;top:76.8%;transform:translate(-50%,-100%) scale(.8);opacity:1}95%,100%{left:5%;top:75%;transform:translate(-50%,-100%) scale(.75);opacity:0}}
@keyframes arrive-house{0%{left:5%;top:75%;transform:translate(-50%,-100%) scale(.75);opacity:0}7.51%{left:5%;top:75%;transform:translate(-50%,-100%) scale(.75);opacity:1}20.87%,35.34%{left:7.3%;top:78%;transform:translate(-50%,-100%) scale(.83)}48.7%,63.17%{left:9.6%;top:81%;transform:translate(-50%,-100%) scale(.91)}76.52%,100%{left:12%;top:84%;transform:translate(-50%,-100%) scale(1);opacity:1}}
@media(prefers-reduced-motion:reduce){.window-fx,.window-fx::before,.window-fx::after,.sparkle,.knock,.steam,.carried .body-window{animation-duration:.01s;animation-iteration-count:1}.house .world{transition-duration:.01s!important}}
/* 11-30 小游戏：扭蛋机、餐桌上的点心和小客人、浇花的水壶、音符和水滴 */
.gacha-prop{position:absolute;transform:translate(-50%,-100%);transform-origin:50% 100%}.gacha-img{width:100%;height:100%;filter:drop-shadow(0 4px 4px #4a2a1250)}
.gacha-prop.dim .gacha-img{filter:brightness(.74) drop-shadow(0 4px 4px #00000050)}.gacha-prop.wiggle{animation:gacha-wiggle .55s ease-in-out}
@keyframes gacha-wiggle{0%,100%{transform:translate(-50%,-100%) rotate(0)}25%{transform:translate(-50%,-100%) rotate(-4deg)}60%{transform:translate(-50%,-100%) rotate(3deg)}}
.plate{position:absolute;transform:translate(-50%,-100%);pointer-events:none;filter:drop-shadow(0 2px 2px #4a2a1240);animation:fade-in .4s ease-out;transition:opacity .8s}.plate.dim{filter:brightness(.74)}.plate.gone{opacity:0}
.diner{position:absolute;transform:translate(-50%,-100%);pointer-events:none;transition:left 1.8s linear,top 1.8s linear}.diner-img{width:100%;height:100%;transform-origin:50% 100%}.diner.dim{filter:brightness(.8)}
.diner.eat .diner-img{animation:nibble 1.6s ease-in-out infinite}.diner.arrive .diner-img,.diner.leave .diner-img{animation:guest-hop .45s ease-in-out infinite}.diner.leave{transition-duration:1.8s;opacity:.9}
@keyframes nibble{0%,100%{transform:scale(1,1)}30%{transform:scale(1.02,.97)}55%{transform:scale(.99,1.02) rotate(-1.5deg)}80%{transform:scale(1.01,.98)}}
@keyframes guest-hop{0%,100%{transform:translateY(0) scale(1.04,.95)}50%{transform:translateY(-22%) scale(.97,1.04)}}
.diner-say{position:absolute;z-index:3;transform:translate(-50%,-100%);max-width:190px;width:max-content;padding:8px 12px;border-radius:14px;background:#fff6e2;color:#5c3d22;font-size:13px;line-height:1.5;font-weight:600;box-shadow:0 3px 10px #3a210d40;pointer-events:none;animation:fade-in .3s ease-out}
.diner-say::after{content:'';position:absolute;left:50%;bottom:-5px;margin-left:-5px;width:10px;height:10px;background:#fff6e2;transform:rotate(45deg)}
.held{position:absolute;pointer-events:none}.held-img{width:100%;height:100%;transform-origin:70% 60%;animation:pour 1s ease-in-out infinite}
@keyframes pour{0%,100%{transform:rotate(-14deg)}50%{transform:rotate(-30deg)}}
.particle-note{color:#8a4a22;font-size:22px;text-shadow:0 1px 0 #fff6e2,0 0 4px #fff6e2}
.particle-drop{width:7px;height:10px;margin-left:-3px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:#7cc3ef;box-shadow:0 0 2px #2a6a9a;animation:drip .8s ease-in forwards}
@keyframes drip{from{opacity:1;transform:translate(0,0)}to{opacity:0;transform:translate(-5px,30px)}}
/* 11-30 夜「再好玩一点」 */
.rolling .pose.on{animation:roll .9s ease-in-out;transform-origin:50% 62%}
.woozy .pose.on{animation:woozy .7s ease-in-out 4;transform-origin:50% 100%}
.peek{position:absolute;z-index:1;padding:0}.peek::before{content:'';position:absolute;left:-16px;right:-16px;top:-18px;bottom:-16px}
.habitat .peek-ears{transform:translate(-50%,-100%);overflow:hidden}.peek-actor{position:absolute;left:0;top:0;animation:ears-peek 2.6s ease-in-out infinite}
.peek-tail{transform:translate(-86%,-55%)}.peek-tip{position:absolute;inset:0}.peek-tip-img{position:absolute;inset:0;width:100%;height:100%;transform-origin:86% 55%;animation:tail-peek 1.3s ease-in-out infinite}
/* 12-06 盖到床上的小毯子：上沿对齐床头那边，从上往下自己展开 */
.bed-blanket{position:absolute;pointer-events:none;transform:translateX(-50%);transform-origin:50% 0;filter:drop-shadow(0 2px 3px #3a210d40)}.bed-blanket.dim{filter:brightness(.74) drop-shadow(0 2px 3px #00000040)}
.bed-blanket.unfold{animation:blanket-unfold 1.1s cubic-bezier(.3,1.25,.5,1) both}
@keyframes blanket-unfold{0%{opacity:0;transform:translateX(-50%) scale(.42,.12) rotate(-6deg)}22%{opacity:1;transform:translateX(-50%) scale(.6,.22) rotate(-4deg)}55%{transform:translateX(-50%) scale(1.04,.62) rotate(1deg)}80%{transform:translateX(-50%) scale(.99,1.06)}100%{transform:translateX(-50%) scale(1,1)}}
.blanket{position:absolute;z-index:2;transform:translate(-50%,-100%)}.blanket::before{content:'';position:absolute;left:-12px;right:-12px;top:-12px;bottom:-12px}.blanket-img{width:100%;height:100%;filter:drop-shadow(0 3px 4px #3a210d55)}
.lights-off{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 74% 62%,#0a0f2a50,#060a1ec4 70%);animation:fade-in 1s ease-out}
.night-say{position:absolute;z-index:3;transform:translate(-50%,-100%);padding:8px 12px;border-radius:14px;background:#fff6e2;color:#5c3d22;font-size:13px;font-weight:700;white-space:nowrap;box-shadow:0 3px 10px #3a210d40;pointer-events:none;animation:fade-in .3s ease-out}
.toss-dish{position:absolute;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(ellipse at 50% 40%,#fffaf0,#ecdcc0 60%,#c9a77c);box-shadow:0 3px 6px #3a210d40;pointer-events:none}
.toss-apple{position:absolute;z-index:3;transform:translate(-50%,-80%)}.toss-apple::before{content:'';position:absolute;left:-20px;right:-20px;top:-20px;bottom:-20px}.toss-img{display:block;width:100%;height:100%}
.toss-fly{position:absolute;z-index:3;pointer-events:none;animation-name:toss-x;animation-timing-function:linear;animation-fill-mode:forwards}
.toss-arc{width:100%;height:100%;animation-name:toss-y;animation-fill-mode:forwards}
.fallen{position:absolute;z-index:3;transform:translate(-50%,-100%)}.fallen::before{content:'';position:absolute;left:-14px;right:-14px;top:-14px;bottom:-14px}
.fallen-img{display:block;width:100%;height:100%;animation:fall-in .75s cubic-bezier(.5,0,.75,0) both;animation-delay:var(--delay)}
.fallen.picked{opacity:0;transform:translate(-50%,-160%);transition:opacity .3s,transform .3s}
.viewfinder{position:absolute;inset:0;z-index:4;pointer-events:none}
.vf-frame{position:absolute;left:0;top:0;border-radius:6px;box-shadow:0 0 0 2000px #1a10082e}
.vf-c{position:absolute;width:22px;height:22px;border:3px solid #fff8ea}.vf-c.tl{left:-3px;top:-3px;border-right:0;border-bottom:0;border-radius:7px 0 0 0}.vf-c.tr{right:-3px;top:-3px;border-left:0;border-bottom:0;border-radius:0 7px 0 0}
.vf-c.bl{left:-3px;bottom:-3px;border-right:0;border-top:0;border-radius:0 0 0 7px}.vf-c.br{right:-3px;bottom:-3px;border-left:0;border-top:0;border-radius:0 0 7px 0}
.vf-tools{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 104px);display:flex;align-items:center;justify-content:center;gap:24px;pointer-events:auto}
.habitat .vf-side{min-width:84px;height:38px;padding:0 12px;border-radius:19px;background:#fff6e2ee;color:#6a4428;font-size:14px;font-weight:800;line-height:38px;box-shadow:0 2px 8px #3a210d40}
.habitat .vf-shutter{width:72px;height:72px;border-radius:50%;background:#fff8ea;box-shadow:0 3px 12px #3a210d66;display:flex;align-items:center;justify-content:center}
.vf-shutter-in{width:56px;height:56px;border-radius:50%;border:4px solid #e08a2a;box-sizing:border-box;background:#fff}.vf-shutter:active .vf-shutter-in{transform:scale(.9)}
.vf-flash{position:absolute;inset:0;background:#fff;animation:vf-flash .32s ease-out forwards}
@keyframes roll{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes woozy{0%,100%{transform:rotate(0)}25%{transform:rotate(-7deg)}75%{transform:rotate(7deg)}}
@keyframes tail-peek{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(9deg)}}
@keyframes ears-peek{0%,30%,100%{transform:translateY(5px)}45%,75%{transform:translateY(0)}}
@keyframes toss-x{from{transform:translateX(0)}to{transform:translateX(var(--dx))}}
@keyframes toss-y{0%{transform:translateY(0) rotate(0);animation-timing-function:cubic-bezier(.25,.6,.45,1)}50%{transform:translateY(var(--up)) rotate(200deg);animation-timing-function:cubic-bezier(.55,0,.75,.4)}100%{transform:translateY(var(--dy)) rotate(400deg)}}
@keyframes fall-in{0%{transform:translateY(var(--from))}80%{transform:translateY(0)}90%{transform:translateY(-12%)}100%{transform:translateY(0)}}
@keyframes vf-flash{from{opacity:.95}to{opacity:0}}
@media(prefers-reduced-motion:reduce){.rolling .pose.on,.woozy .pose.on,.peek-tip-img,.peek-actor,.fallen-img{animation:none}}
/* 11-30 三层小楼 + 螺旋滑梯（12-01 换掉旋转楼梯） */
.habitat.house{background:linear-gradient(#bfe2f3,#e8f3ec 60%)}.habitat.house.dark{background:linear-gradient(#18223f,#2c3558)}
.floor-box{position:absolute;overflow:hidden;background:#d9b98f}.floor-world{position:absolute;top:0}
.slice{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
/* 袋鼠说话时整个提到家具小字上面（话不被小字压住） */
.pet-position.talking{z-index:3}
.stair-seg{position:absolute;pointer-events:none}
.stair-hit{position:absolute;left:0;margin:0;padding:0;border:0;border-radius:0;background:transparent}.stair-hit::after{border:0}
.stair-tag{z-index:3}
.pet-layer{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}.pet-layer>button{pointer-events:auto}
.body-window{transition:transform .25s,opacity .25s}.pet-position.stairs .body-window{transform:scale(.82);transform-origin:50% 100%}
/* 12-06 钻管子：缩小淡掉钻进管口；从出口冒出来时弹一下 */
.pet-position.tube-in .body-window{transform:scale(.4);opacity:0;transform-origin:30% 70%}
.pet-position.tube-out .body-window{animation:tube-pop .45s cubic-bezier(.3,1.5,.5,1)}
@keyframes tube-pop{0%{transform:scale(.45);opacity:.2}60%{transform:scale(.92,.86);opacity:1}100%{transform:scale(.82)}}
.pet-position.in-tub .body-window{transform:scale(.86);transform-origin:50% 100%}
.gacha-prop{z-index:1}
.roof{position:absolute;left:0;top:0;width:100%;pointer-events:none}
.roof-tri{position:absolute;left:0;top:0;width:100%;height:100%;clip-path:polygon(50% 16%,100% 100%,0 100%);background:repeating-linear-gradient(180deg,#0000 0 12px,#4a1d0f30 12px 14px),linear-gradient(100deg,#c8694a,#a24c32 55%,#8a3d27)}
.roof::after{content:'';position:absolute;left:-1%;right:-1%;bottom:0;height:7%;border-radius:3px 3px 0 0;background:linear-gradient(#83472b,#5d2e19);box-shadow:0 3px 5px #2a170955}
.chimney{position:absolute;right:21%;top:27%;width:8%;height:40%;background:linear-gradient(90deg,#b06a46,#83472b);box-shadow:inset 0 7px 0 #5d2e19,inset -3px 0 0 #6d3720}
.attic{position:absolute;left:50%;top:60%;width:13%;height:21%;transform:translate(-50%,-50%);box-sizing:border-box;border-radius:50%;border:4px solid #6b3b20;background:linear-gradient(90deg,#0000 46%,#6b3b20 46% 54%,#0000 54%),linear-gradient(#0000 46%,#6b3b20 46% 54%,#0000 54%),radial-gradient(circle at 38% 32%,#f2fbff,#a9d3ea 70%);box-shadow:0 2px 4px #2a170955}
.dark .attic{background:linear-gradient(90deg,#0000 46%,#4a2814 46% 54%,#0000 54%),linear-gradient(#0000 46%,#4a2814 46% 54%,#0000 54%),radial-gradient(circle,#ffe3a0,#f0b45c 75%);box-shadow:0 0 14px #ffc46a99}
.ground{position:absolute;left:0;width:100%;pointer-events:none;background:linear-gradient(#7fb45a,#5f9443 40%,#4d7c37)}
.dark .ground{filter:brightness(.5)}.dark .roof-tri,.dark .chimney{filter:brightness(.55)}.dark .roof::after{filter:brightness(.6)}
.slab{position:absolute;right:0;pointer-events:none;background:linear-gradient(#8a5a33,#6b4224 70%,#4f301b);box-shadow:0 2px 4px #2a170955}
@media(prefers-reduced-motion:reduce){.body-window{transition:none}}
/* 12-06 喝咖啡：捧在爪子上的杯子（盖住吃苹果那只手），隔一会儿抿一口 */
.sip{animation:sip 2.4s ease-in-out infinite}
@keyframes sip{0%,62%,100%{transform:rotate(0)}70%,88%{transform:translateY(-1.2%) rotate(-3deg) scale(.99,1.02)}}
.cup{position:absolute;left:60%;top:48%;width:36%;height:24%;transform:translate(-50%,-50%);pointer-events:none}
.cup.w-teen{left:60%;top:50%}.cup.w-baby{left:58%;top:56%;width:38%;height:25.4%}
.cup-img{width:100%;height:100%}
.cup-steam{position:absolute;left:42%;bottom:72%;width:16%;height:60%;border-radius:50%;background:radial-gradient(ellipse at 50% 70%,#ffffffd0,#fff0 65%);animation:cup-steam 2.2s ease-out infinite}
@keyframes cup-steam{0%{opacity:0;transform:translateY(20%) scale(.6)}30%{opacity:.85}100%{opacity:0;transform:translateY(-70%) scale(1.4,1.8)}}
/* 泡澡：浴缸前沿盖在袋鼠身前，缸沿一圈泡沫一鼓一鼓 */
.tub-front{position:absolute;pointer-events:none;z-index:5}
.tub-front-img{position:absolute;left:0;top:0;width:100%;height:100%}
.foam{position:absolute;left:-4%;right:-2%;top:-9%;height:26%}
.foam-puff{position:absolute;top:0;width:28%;height:100%;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffffff,#eaf4ff 55%,#cfe2f5);box-shadow:0 1px 2px #6a8bb055;animation:foam 1.6s ease-in-out infinite}
.fp1{left:-2%}.fp2{left:13%;top:-22%;animation-delay:-.3s}.fp3{left:28%;animation-delay:-.6s}.fp4{left:44%;top:-18%;animation-delay:-.9s}.fp5{left:59%;animation-delay:-1.2s}.fp6{left:73%;top:-15%;animation-delay:-.45s}.fp7{left:84%;top:6%;width:22%;animation-delay:-.75s}
@keyframes foam{0%,100%{transform:scale(1)}50%{transform:scale(1.12,1.06) translateY(-6%)}}
.dark .tub-front .foam{filter:brightness(.8)}
/* 叫你把袋鼠拖进浴缸时，浴缸一圈一闪一闪 */
.tub-glow{position:absolute;left:153.8%;top:54%;width:7%;height:16%;border-radius:40%;pointer-events:none;box-shadow:0 0 0 3px #ffe08a,0 0 18px 6px #ffd45ccc;animation:tub-glow 1s ease-in-out infinite}
@keyframes tub-glow{0%,100%{opacity:.35}50%{opacity:1}}
/* 沙发边小圆桌上的咖啡机：煮的时候抖一抖、冒热气 */
.coffee-prop{position:absolute;transform:translate(-50%,-100%);pointer-events:none;filter:drop-shadow(0 2px 2px #4a2a1240)}.coffee-prop.dim{filter:brightness(.74) drop-shadow(0 2px 2px #00000040)}
.coffee-img{width:100%;height:100%}
.coffee-prop.brew .coffee-img{animation:brew .22s linear infinite}
@keyframes brew{0%,100%{transform:translateX(0)}25%{transform:translateX(-1.5%) rotate(-1deg)}75%{transform:translateX(1.5%) rotate(1deg)}}
.brew-steam{position:absolute;left:30%;top:-40%;width:40%;height:50%}
.bs{position:absolute;bottom:0;width:40%;height:60%;border-radius:50%;background:radial-gradient(circle,#ffffffe0,#fff0 70%);animation:cup-steam 1.3s ease-out infinite}.bs1{left:0}.bs2{left:30%;animation-delay:-.45s}.bs3{left:60%;animation-delay:-.9s}
/* 楼上走廊：成长墙（四个小相框，现在这张亮、没长到的是剪影）、称号墙（木牌） */
.grow-wall{position:absolute;pointer-events:none;display:flex;flex-wrap:wrap;align-content:space-around;justify-content:space-around}
.gw-frame{width:45%;height:45%;box-sizing:border-box;border:2px solid #8a5a33;border-radius:4px;background:#fff8ea;box-shadow:1px 2px 3px #3a210d40;display:flex;align-items:flex-end;justify-content:center;overflow:hidden}
.gw-img{width:94%;height:94%}
.gw-frame.now{border-color:#e0a12a;box-shadow:0 0 0 2px #ffd970,0 0 10px #ffcf5acc}
.gw-frame.todo .gw-img{filter:brightness(0) opacity(.28)}
.title-wall{position:absolute;pointer-events:none;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:0 3px;border-radius:6px;border:2px solid #6e4422;
  background:linear-gradient(#c99257,#a8703c);box-shadow:0 2px 4px #3a210d55;color:#fff3dc;font-weight:800;text-align:center;line-height:1.3}
.tw-nail{position:absolute;left:50%;top:-6px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:#5b3a1c}
.tw-text{display:block;width:100%;max-height:100%;overflow:hidden;word-break:break-all;white-space:normal;text-shadow:0 1px 0 #6e4422}
.dark .grow-wall,.dark .title-wall{filter:brightness(.78)}
</style>
