<template>
  <!-- #ifdef MP-WEIXIN -->
  <page-meta :page-style="s === 2 && typeSheet ? 'overflow: hidden' : ''" />
  <!-- page-meta 必须是页面第一个节点。活动类型弹层开着时锁住页面滚动（弹框里的 scroll-view 不能用 catchtouchmove 拦，拦了它自己也滑不动）。
       只在小程序里加：H5 的 page-meta 关弹窗时清不掉这条样式（H5 用 lockPageScroll 锁 body） -->
  <!-- #endif -->
  <view class="k-page staff-surface act">
    <k-topbar :title="s === 2 && editId ? '修改活动' : titles[s - 1]" back custom-back :fab="s !== 2" @back="onBack" />

    <!-- 1 活动列表 -->
    <view v-if="s === 1" class="pad-both">
      <!-- 2026-11-03 主人：简化列表。「筛选」按钮和下面三个下拉是同一件事，去掉；商家只留 4 个页签（本店活动没有「来源」可选，状态就是页签），
           员工留 来源 / 状态 / 排序 三个下拉 -->
      <view class="k-body search-row">
        <view class="search"><k-icon name="search" :size="16" color="muted" :stroke="1.8" /><input v-model="kw" confirm-type="search" placeholder="搜索活动名称、地点、发起人" placeholder-class="k-placeholder" @confirm="loadList" /></view>
      </view>
      <view class="tabs">
        <view v-for="t in listTabs" :key="t" class="tabs__item" :class="{ active: tab === t }" @click="setTab(t)"><text>{{ t }}</text></view>
      </view>
      <view v-if="pills.length" class="pills">
        <view v-for="(p, pi) in pills" :key="pi" class="pill" @click="pickPill(pi)"><text>{{ p }}</text><k-icon name="chevron-down" :size="12" color="muted" :stroke="1.8" /></view>
      </view>
      <view class="list">
        <view v-for="(a, i) in activities" :key="a.activityId" class="item" @click="openDetail(a.activityId)">
          <image class="item__img" :src="a.img" mode="aspectFill" />
          <view class="k-flex1">
            <view class="k-row k-gap8"><view class="tag" :class="`tag--${a.tone}`"><text>{{ a.status }}</text></view><text class="item__title k-ellipsis">{{ a.title }}</text></view>
            <view class="item__meta"><text class="item__src">来 源：{{ a.source || '—' }}</text><view class="vline" /><text class="item__owner">发起人：{{ a.owner || '—' }}</text></view>
            <view class="item__line"><k-icon name="user-round" :size="14" color="muted" :stroke="1.6" /><text>报名 {{ a.count }}</text><text v-if="a.priceText" class="item__price">{{ a.feeKind === 'paid' ? a.priceText + '/人' : a.priceText }}</text></view>
            <view class="item__line"><k-icon name="calendar" :size="14" color="muted" :stroke="1.6" /><text>{{ a.time }}</text></view>
            <view class="item__line k-between"><view class="k-row k-gap6 item__place"><k-icon name="map-pin" :size="14" color="muted" :stroke="1.6" /><text class="k-ellipsis">{{ a.place }}</text></view><view class="audit" :class="`audit--${a.auditTone}`"><text>{{ a.audit }}</text></view></view>
          </view>
        </view>
      </view>
      <view class="act-bar"><k-button block icon="plus" @click="newActivity" :label="createLabel" /></view>
      <k-tabbar mode="staff" active="work" />
    </view>

    <!-- 2 创建活动（2026-10-31 R7 改版，主人：看起来很乱，用的人有年龄大的，要干净成熟）：一组一块通栏白底，样式 form-clean.scss。字段一个没少；活动字段少，不折叠。
         标题、地点没填就地标红（aerr），校验规则和原来一样 -->
    <template v-else-if="s === 2">
      <view class="fc-form">
        <view v-if="canFillActivityText" class="fc-block">
          <text class="fc-group__title">粘贴活动文案</text>
          <view class="fc-field">
            <textarea v-model="activityText" class="fc-area fc-area--short" maxlength="2000" placeholder="例如：海岛徒步，12月6日09:00到12:00，在码头集合，限12人，每人30元" placeholder-class="fc-ph" />
            <button class="paste-action" :disabled="!activityText.trim()" @click="fillActivityText">识别并填入</button>
          </view>
        </view>
        <view class="fc-block">
          <text class="fc-group__title">基本信息</text>
          <view class="fc-field"><text class="fc-label__t">发布内容</text><view class="fc-seg fc-seg--2"><view class="fc-seg__item" :class="{on:productKind==='activity'}" hover-class="k-press" @click="productKind='activity'">社区活动</view><view class="fc-seg__item" :class="{on:productKind==='travel'}" hover-class="k-press" @click="productKind='travel'">旅游产品</view></view><text v-if="productKind==='travel'" class="fc-note">审核通过后展示在旅居页的旅游产品中。介绍里请写明行程、费用包含和退改安排。</text></view>
          <view class="fc-row" hover-class="k-press" @click="typeSheet = true"><text class="fc-row__k">活动类型</text><text class="fc-row__v">{{ type }}</text><k-icon name="chevron-right" :size="18" color="muted" /></view>
          <view class="fc-field">
            <view class="fc-label"><text class="fc-label__t">活动封面</text></view>
            <view class="fc-cover-row"><view class="fc-cover" hover-class="k-press-s" @click="pickCover"><image v-if="cover" class="fc-photo__img" :src="coverImg" mode="aspectFit" /><text v-if="cover" class="fc-photo__tag">封面</text><view v-else class="fc-photo__add"><k-icon name="plus" :size="24" color="ink2" :stroke="1.8" /><text>上传</text></view></view><text class="fc-note">横图、竖图都可以，整张显示不裁剪</text></view>
          </view>
          <!-- 活动介绍（kg_activity.intro，最多 1000 字）：用户在活动详情「活动介绍」里看到，保留换行。2026-11-03 主人：「活动介绍放到活动标题上面」。
               小程序 textarea 是原生层、会盖住底部按钮和弹层：不在输入时换成同样外观的 view，点了才换回输入框。
               不限输入长度（写 1000 的话粘贴超长会被悄悄截掉），超过 1000 字时字数变红，提交前拦下并说明 -->
          <view id="af-intro" class="fc-field">
            <view class="fc-label"><text class="fc-label__t">活动介绍</text></view>
            <textarea v-if="editingIntro" v-model="intro" :maxlength="-1" :placeholder="INTRO_HINT" class="fc-area" placeholder-class="fc-ph" :focus="true" auto-focus @blur="intro = $event.detail.value; editingIntro = false" />
            <view v-else class="fc-area fc-area--idle" hover-class="k-press" @click="editingIntro = true"><text :class="{ 'fc-ph': !intro }">{{ intro || INTRO_HINT }}</text></view>
            <view class="fc-foot fc-foot--end"><text class="fc-count" :class="{ 'k-alert': intro.trim().length > INTRO_MAX }">{{ intro.trim().length }}/{{ INTRO_MAX }}</text></view>
          </view>
          <view id="af-title" class="fc-field">
            <view class="fc-label"><text class="fc-label__t">活动标题</text><text class="fc-req">必填</text><text class="fc-count">{{ title.length }}/30</text></view>
            <input v-model="title" class="fc-input" :class="{ 'fc-input--err': aerr.title }" maxlength="30" placeholder="请输入活动标题" placeholder-class="fc-ph" />
            <text v-if="aerr.title" class="fc-err">{{ aerr.title }}</text>
          </view>
        </view>
        <view class="fc-block">
          <text class="fc-group__title">时间与地点</text>
          <!-- 2026-11-03 主人：「选择时间，同时选择」。点一下出一个滚轮，日期 | 时 | 分一起选；结束时间默认开始后 3 小时，自己改过的就不跟着动 -->
          <view id="af-when" class="fc-row"><text class="fc-row__k">开始时间</text><view class="fc-when"><picker mode="multiSelector" :range="when.cols" :value="whenIndex(start, when.dates)" @change="setWhen('start', $event)"><view class="fc-pick" hover-class="k-press-s"><text class="fc-pick__t">{{ whenLabel(start) }}</text></view></picker></view></view>
          <view class="fc-row"><text class="fc-row__k">结束时间</text><view class="fc-when"><picker mode="multiSelector" :range="when.cols" :value="whenIndex(end, when.dates)" @change="setWhen('end', $event)"><view class="fc-pick" hover-class="k-press-s"><text class="fc-pick__t">{{ endOpen() ? (editBooked ? '未设置' : '未设置（点这里补上）') : whenLabel(end) }}</text></view></picker></view></view>
          <!-- 12-04 第二十一轮：已有人报名的活动，时间是报名人的约定（服务端也拦），选了也不改（见 setWhen）并说清楚；原来没设结束时间的老活动补了结束时间后，可以改回「不设」 -->
          <view v-if="editBooked" class="fc-field"><text class="fc-note">已经有人报名，开始、结束时间不能再改；变更请用「现场通知」告知成员</text></view>
          <view v-else-if="editId && endWasNull && !endUnset" class="fc-field"><text class="fc-note fc-note--link" @click="unsetEnd">这场原来没设结束时间：点这里改回「不设」</text></view>
          <!-- 2026-11-03 主人：活动地点和地图位置合成一行。点了打开微信地图选点，地点名称、地址、地图位置一次填好（报名的人在活动详情点「集合」能导航）；
               选好后再点可以只改名称文字、重新选点或清掉地图位置。网页版没有地图，直接填文字 -->
          <!-- 12-04 主人：换工主理人 / 城市负责人办活动，场地只能下拉选名下已签约、已上架的店（自动带出地址、店家联系人、合同专属价）；
               户外、非固定场地走「特殊场地报备」，平台核准后才能发布。其他身份（店家、小院主理人）照旧在地图上选地点 -->
          <template v-if="venueOn">
            <!-- 旧活动（上线前建的、没有场地类型）：没人报名的要补选场地；已经有人报名的地点锁着，只提示、不让换 -->
            <view :id="venueType ? 'af-venue' : 'af-place'" class="fc-field">
              <view class="fc-label"><text class="fc-label__t">活动场地</text><text class="fc-req">必填</text></view>
              <view v-if="!venueBooked" class="fc-seg fc-seg--2"><view class="fc-seg__item" :class="{ on: venueType === 'store' }" hover-class="k-press" @click="setVenueType('store')"><text>合作店</text></view><view class="fc-seg__item" :class="{ on: venueType === 'special' }" hover-class="k-press" @click="setVenueType('special')"><text>特殊场地报备</text></view></view>
              <text v-if="venueLegacy" class="fc-note">这场是旧活动，已经有人报名，地点「{{ place }}」不能改，其他内容可以照常修改</text>
              <text v-else-if="venueBooked" class="fc-note">已经有人报名，场地不能再换{{ venueType === 'special' ? '，路线和风险预案也不能改' : '，地址按报名时约定的不变' }}；其他内容可以照常修改</text>
              <text v-else-if="!venueType && editId" class="fc-note">这场是旧活动，原地点「{{ place }}」；请补选合作店，或报备特殊场地</text>
              <text v-else-if="!venueType && draftPlaceKept" class="fc-note">草稿里的地点「{{ place }}」先留着；请选合作店（地点会换成门店地址），或报备特殊场地</text>
              <text v-if="!venueType && aerr.place" class="fc-err">{{ aerr.place }}</text>
            </view>
            <!-- 12-04 第十一轮：已经有人报名的旧活动原来没标地图位置，可以补标（地点文字不变），报名的人才能导航 -->
            <view v-if="venueLegacy && meetAddable" class="fc-row" hover-class="k-press" @click="addMeetPoint"><view class="fc-row__copy fc-row__copy--fit"><view class="fc-row__head"><text class="fc-row__k">地图位置</text></view><text class="fc-row__sub">{{ meet ? '已补标，保存后生效；点这里重选或清除' : '原来没标地图位置，可以补标，报名的人好导航' }}</text></view><k-icon name="map-pin" :size="18" color="muted" /></view>
            <template v-if="venueType === 'store'">
              <view id="af-place" class="fc-row" :class="{ 'fc-row--err': aerr.place }" hover-class="k-press" @click="pickVenueStore"><view class="fc-row__copy fc-row__copy--fit"><view class="fc-row__head"><text class="fc-row__k">选择门店</text><text class="fc-req">必填</text></view><text class="fc-row__sub">只能选你名下已签约、已上架的店</text><text v-if="aerr.place" class="fc-err">{{ aerr.place }}</text></view><text class="fc-row__v fc-row__v--full" :class="{ 'fc-row__v--empty': !venueStore && !venueKept }">{{ venueStore ? venueStore.storeName : (venueKept ? (d.organizerName || place || '原合作店') : (venues.length ? '点击选择' : '名下还没有可选的店')) }}</text><k-icon name="chevron-down" :size="16" color="muted" /></view>
              <view v-if="venueStore" class="fc-field venue-card">
                <view class="venue-card__row"><text class="venue-card__k">地址</text><text class="venue-card__v">{{ venueBooked ? (place || '门店还没填地址') : (venueStore.address || '门店还没填地址') }}</text></view>
                <view v-if="venueBooked && venueStore.address && venueStore.address !== place" class="venue-card__row"><text class="venue-card__k">门店现址</text><text class="venue-card__v">{{ venueStore.address }}（本场已有人报名，仍按上面的地址集合）</text></view>
                <view class="venue-card__row"><text class="venue-card__k">店家联系人</text><text class="venue-card__v">{{ [venueStore.contactName, venueStore.contactPhone].filter(Boolean).join(' ') || '门店还没填' }}</text></view>
                <view class="venue-card__row"><text class="venue-card__k">专属价</text><text class="venue-card__v">{{ venueStore.exclusivePrice || '合同里没写' }}</text></view>
                <text class="venue-card__perk">合作店活动：官方抖音转发、公众号推荐、小程序首页曝光，优质活动挂首页</text>
              </view>
              <view v-else-if="venueKept" class="fc-field"><text class="fc-note">这家店已不在你可选的店里（可能合同到期或下架了）；已经有人报名，场地照原样保留，其他内容可以照常修改</text></view>
            </template>
            <template v-else-if="venueType === 'special'">
            <view id="af-place" class="fc-row" :class="{ 'fc-row--err': aerr.place }" hover-class="k-press" @click="pickSpecialPlace"><view class="fc-row__copy fc-row__copy--fit"><view class="fc-row__head"><text class="fc-row__k">活动地点</text><text class="fc-req">必填</text></view><text class="fc-row__sub">{{ meet ? '已标地图位置' : '可在地图上选' }}</text><text v-if="aerr.place" class="fc-err">{{ aerr.place }}</text></view><text class="fc-row__v fc-row__v--full" :class="{ 'fc-row__v--empty': !place }">{{ place || '点击在地图上选' }}</text><k-icon name="map-pin" :size="18" color="muted" /></view>
              <view id="af-special" class="fc-field">
                <view class="fc-label"><text class="fc-label__t">路线与风险预案</text><text class="fc-req">必填</text></view>
                <input v-model="specialRoute" :disabled="venueBooked" class="fc-input" :class="{ 'fc-input--err': aerr.special && !specialRoute.trim() }" maxlength="200" placeholder="路线：在哪集合、经过哪里、到哪结束" placeholder-class="fc-ph" />
                <input v-model="specialRisk" :disabled="venueBooked" class="fc-input fc-gap" :class="{ 'fc-input--err': aerr.special && !specialRisk.trim() }" maxlength="300" placeholder="风险预案：下雨、走散、有人受伤怎么办" placeholder-class="fc-ph" />
                <text v-if="aerr.special" class="fc-err">{{ aerr.special }}</text>
                <text class="fc-note">人数按下面的「招募人数」报备。{{ specialRule }}。提交后要等平台核准才能发布。</text>
              </view>
            </template>
          </template>
          <!-- 场地接口读取中 / 临时出错：不显示旧的地点栏（旧表单不带场地），点这一行重试 -->
          <view v-else-if="venueLoading || venueFail" id="af-place" class="fc-row" :class="{ 'fc-row--err': venueFail }" hover-class="k-press" @click="retryVenues"><view class="fc-row__copy fc-row__copy--fit"><view class="fc-row__head"><text class="fc-row__k">活动场地</text><text class="fc-req">必填</text></view><text class="fc-row__sub">{{ venueFail ? '可选的合作店没读到，点这里重试' : '正在读取可选的合作店…' }}</text></view><text class="fc-row__v fc-row__v--full fc-row__v--empty">{{ venueFail ? '重试' : '读取中' }}</text></view>
          <view v-else id="af-place" class="fc-row" :class="{ 'fc-row--err': aerr.place }" hover-class="k-press" @click="pickLegacyPlace"><view class="fc-row__copy fc-row__copy--fit"><view class="fc-row__head"><text class="fc-row__k">活动地点</text><text class="fc-req">必填</text></view><text class="fc-row__sub">{{ placeLocked ? (meetAddable ? (meet ? '已补标地图位置，地点文字不能改' : '已有人报名，地点文字不能改；点这里补标地图位置') : placeLockedText) : (meet ? '已标地图位置' : '可在地图上选') }}</text><text v-if="aerr.place" class="fc-err">{{ aerr.place }}</text></view><text class="fc-row__v fc-row__v--full" :class="{ 'fc-row__v--empty': !place }">{{ place || '点击在地图上选' }}</text><k-icon name="map-pin" :size="18" color="muted" /></view>
        </view>
        <view class="fc-block">
          <text class="fc-group__title">人数与费用</text>
          <view class="fc-row"><view class="fc-row__copy"><text class="fc-row__k">招募人数</text><text class="fc-row__sub">{{ peopleLocked ? '已有人报名，报备人数不能改' : '最多 50 人' }}</text></view><view class="fc-num"><input v-model="people" :disabled="peopleLocked" class="fc-num__input" type="number" maxlength="2" /><text class="fc-num__unit">人</text></view></view>
          <!-- 2026-11-03 主人：「价格，免费，aa制三种付费方式」。三个大按钮：收费才填每人费用（必填，大于 0）；AA制 = 现场由参加的人平摊，平台不收钱，可填预估人均和分摊什么 -->
          <view id="af-fee" class="fc-field">
            <view class="fc-label"><text class="fc-label__t">费用设置</text></view>
            <view class="fc-seg fc-seg--3"><view v-for="k in FEE_KINDS" :key="k[0]" class="fc-seg__item" :class="{ on: feeKind === k[0] }" hover-class="k-press" @click="feeKind = k[0]"><text>{{ k[1] }}</text></view></view>
            <view v-if="feeKind === 'paid'" class="fc-gap"><view class="fc-money" :class="{ 'fc-money--err': aerr.fee }"><text class="fc-money__sign">¥</text><input v-model="fee" class="fc-money__input" type="digit" maxlength="8" placeholder="每人费用，例如 88" placeholder-class="fc-ph" /><text class="fc-money__unit">元/人</text></view></view>
            <view v-if="feeKind === 'aa'" class="fc-gap"><view class="fc-money" :class="{ 'fc-money--err': aerr.fee }"><text class="fc-money__sign">约 ¥</text><input v-model="aaFee" class="fc-money__input" type="digit" maxlength="8" placeholder="预估人均（选填）" placeholder-class="fc-ph" /><text class="fc-money__unit">元/人</text></view></view>
            <view v-if="feeKind === 'aa'" class="fc-gap"><input v-model="aaNote" class="fc-input" maxlength="40" placeholder="AA 包含什么（选填），例如：门票、拼车油费" placeholder-class="fc-ph" /></view>
            <text v-if="aerr.fee" class="fc-err">{{ aerr.fee }}</text>
            <text v-else class="fc-note">{{ feeHint }}</text>
          </view>
        </view>
      </view>
      <!-- 2026-11-03 主人：简化提交。按钮上面一行一直写着还差什么（和招募表 jobs.vue 一样），点了标红并滚到第一项；都填好了写「可以提交」。
           点「提交发布」不再多问一次「确认提交？」：这一行就是确认 -->
      <view class="fc-bar"><view class="fc-bar__todo" :class="{ 'fc-bar__todo--err': tried && todoKeys.length, 'fc-bar__todo--ok': !todoKeys.length }" hover-class="k-press" @click="showTodo"><text>{{ todoText }}</text></view><view class="fc-bar__btns"><fc-kefu /><view class="fc-btn fc-btn--ghost" hover-class="k-press-s" @click="saveDraft"><text>保存草稿</text></view><view class="fc-btn" hover-class="k-press-s" @click="submit"><text>{{ editId ? '保存修改' : '提交发布' }}</text></view></view></view>
      <fc-sheet v-if="typeSheet" title="活动类型" :options="typeOptions" :value="type" @confirm="confirmType" @cancel="typeSheet = false" />
    </template>

    <!-- 3 报名数据 -->
    <view v-else-if="s === 3" class="k-body pad-both data-body">
      <view class="k-between k-gap10">
        <view class="select select--act" @click="pickActivity"><text class="k-ellipsis">{{ d.title || stat.title }}</text><k-icon name="chevron-down" :size="12" color="muted" :stroke="1.8" /></view>
        <view class="select select--date" @click="pickRange"><text>{{ stat.range || RANGES[range][0] }}</text><k-icon name="calendar" :size="14" color="muted" :stroke="1.6" /></view>
      </view>
      <view class="stats k-mt12">
        <view v-for="st in stats" :key="st.label" class="stat"><text class="stat__label">{{ st.label }}</text><text class="stat__num">{{ st.value }}</text><view class="k-row k-gap2"><text class="k-meta">较昨日</text><k-icon v-if="deltaDir(st.delta)" :name="deltaDir(st.delta) > 0 ? 'arrow-up' : 'arrow-down'" :size="11" :color="deltaDir(st.delta) > 0 ? 'green' : 'alert'" :stroke="2.4" /><text class="stat__delta" :style="deltaStyle(st.delta)">{{ st.delta || '—' }}</text></view></view>
      </view>
      <view class="k-divider k-mt14" />
      <view class="data-card">
      <text class="sec k-mt12">渠道来源</text>
      <view class="k-row k-gap16 k-mt10">
        <view class="donut" :style="{ background: donutBg }"><view class="donut__hole" /></view>
        <view class="k-flex1 legend">
          <view v-for="c in channels" :key="c.name" class="legend__row"><view class="legend__dot" :style="{ background: c.color }" /><text class="legend__name">{{ c.name }}</text><text class="legend__pct">{{ c.pct }}</text><text class="legend__num">{{ c.num }}</text></view>
        </view>
      </view>
      <text class="sec k-mt16">报名趋势</text>
      <view class="k-between k-mt6"><text class="k-meta">单位：人</text><view class="k-row k-gap14"><view class="k-row k-gap5"><view class="legend__dot" style="background:#4E8FC4" /><text class="k-small k-muted">浏览量</text></view><view class="k-row k-gap5"><view class="legend__dot" style="background:var(--k-green)" /><text class="k-small k-muted">报名数</text></view></view></view>
      <view class="chart">
        <view class="chart__y"><text v-for="(v, vi) in yAxis" :key="vi">{{ v }}</text></view>
        <view class="chart__plot">
          <view v-for="g in 5" :key="g" class="chart__grid" :style="{ top: ((g - 1) * 25) + '%' }" />
          <view class="chart__axis" />
          <view v-for="(seg, i) in viewSegs" :key="'v' + i" class="seg seg--blue" :style="seg" />
          <view v-for="(seg, i) in signSegs" :key="'g' + i" class="seg seg--green" :style="seg" />
          <view v-for="(p, i) in viewPts" :key="'vp' + i" class="pt pt--blue" :style="p" />
          <view v-for="(p, i) in signPts" :key="'gp' + i" class="pt pt--green" :style="p" />
        </view>
      </view>
      <view class="chart__x"><text v-for="(x, xi) in xDates" :key="xi">{{ x }}</text></view>
      </view>
      <view class="k-row k-gap10 k-mt16 sums">
        <view class="sum sum--pair">
          <view class="sum__cell"><text class="sum__label">已确认</text><view class="k-row k-gap6 k-baseline"><text class="sum__num">{{ stat.confirmed || 0 }}</text><text class="k-small">人</text></view><text class="k-small k-muted k-mt6">占比 {{ stat.confirmedPct || '0%' }}</text></view>
          <view class="sum__cell sum__cell--line"><text class="sum__label">候补中</text><view class="k-row k-gap6 k-baseline"><text class="sum__num">{{ stat.waitlist || 0 }}</text><text class="k-small">人</text></view><text class="k-small k-muted k-mt6">占比 {{ stat.waitlistPct || '0%' }}</text></view>
        </view>
        <view class="sum"><view class="sum__cell"><text class="sum__label">已取消</text><view class="k-row k-gap6 k-baseline"><text class="sum__num">{{ stat.cancelled || 0 }}</text><text class="k-small">人</text></view><text class="k-small k-muted k-mt6">占比 {{ stat.cancelledPct || '0%' }}</text></view></view>
      </view>
      <view class="act-bar act-bar--two"><k-button type="outline" icon="images" class="btn-export" @click="exportList" label="导出名单" /><k-button class="k-flex1" @click="broadcast()" label="群发提醒" /></view>
      <k-tabbar mode="staff" active="work" />
    </view>

    <!-- 4 活动详情 -->
    <view v-else class="k-body k-pad-bottom">
      <view class="k-row-start k-gap12">
        <image class="d-cover" :src="d.img ? absUrl(d.img) : '/static/media/cover-empty.png'" mode="aspectFill" />
        <view class="k-flex1">
          <view class="tag tag--green" :class="'tag--' + dTone"><text>{{ d.phaseLabel || d.statusLabel }}</text></view>
          <text class="d-title">{{ d.title }}</text>
          <view class="d-line"><k-icon name="calendar" :size="14" color="muted" :stroke="1.6" /><text>{{ d.timeText }}</text></view>
          <view class="d-line"><k-icon name="map-pin" :size="14" color="muted" :stroke="1.6" /><text>{{ d.place }}</text></view>
          <view v-if="d.venueType === 'special'" class="d-line"><k-icon name="flag" :size="14" color="muted" :stroke="1.6" /><text>特殊场地报备：{{ VENUE_STATUS[d.venueStatus] || '待平台核准' }}{{ d.venueNote ? '（' + d.venueNote + '）' : '' }}</text></view>
          <view v-else-if="d.partner" class="d-line"><k-icon name="store" :size="14" color="muted" :stroke="1.6" /><text>合作店活动</text></view>
          <view class="d-line"><k-icon name="map-pin" :size="14" color="muted" :stroke="1.6" /><text>发起人：{{ d.organizerName }}{{ d.status === 'pending' ? (merchantStaff ? '（待审核）' : '（待平台审核）') : '' }}</text></view>
        </view>
      </view>
      <!-- 被驳回：原因只发过一条消息，翻不到就不知道改什么。修改走下面的「修改活动」，保存后重新进入待审核 -->
      <view v-if="d.status === 'rejected' && d.auditReason" class="tips k-mt14">
        <text class="tips__title">驳回原因</text>
        <text class="tips__text">{{ d.auditReason }}</text>
        <text class="tips__text">请点下面的「修改活动」改好后再提交。</text>
      </view>
      <!-- 2026-11-03 主人：简化审核中的详情。待审核 / 被驳回时只给 状态 + 驳回原因 + 「修改活动」「联系客服」两个大按钮；
           6 格、异常天气处理、取消活动流程、底部暂停 / 结束都是审核通过后才用得上，这时不出现。商家、员工一样。
           联系客服：小程序里按钮直接拉起微信客服会话（open-type="contact"，和表单底部的客服方块一样），网页版进客服中心 -->
      <template v-if="underReview">
        <view class="tips k-mt14"><text class="tips__text">{{ reviewTip }}</text></view>
        <view class="rv-btns k-mt12">
          <view v-if="venueApproved" class="rv-btn" hover-class="k-press-s" @click="submitApproved"><k-icon name="send" :size="20" color="white" :stroke="1.8" /><text>提交发布</text></view>
          <view v-else class="rv-btn" hover-class="k-press-s" @click="editActivity"><k-icon name="square-pen" :size="20" color="white" :stroke="1.8" /><text>修改活动</text></view>
          <!-- #ifdef MP-WEIXIN -->
          <button class="rv-btn rv-btn--ghost" open-type="contact" :session-from="kefuFrom" hover-class="k-press-s" aria-label="联系人工客服"><k-icon name="headset" :size="20" color="ink" :stroke="1.8" /><text>联系客服</text></button>
          <!-- #endif -->
          <!-- #ifndef MP-WEIXIN -->
          <view class="rv-btn rv-btn--ghost" hover-class="k-press-s" @click="contactSupport"><k-icon name="headset" :size="20" color="ink" :stroke="1.8" /><text>联系客服</text></view>
          <!-- #endif -->
        </view>
      </template>
      <template v-else>
      <view class="d-stats k-mt14">
        <view v-for="(st, i) in dStats" :key="st.label" class="d-stat" :class="{ line: i > 0 }"><text class="d-stat__label">{{ st.label }}</text><view class="k-row k-baseline"><text class="d-stat__num">{{ st.value }}</text><text v-if="st.sub" class="d-stat__sub">{{ st.sub }}</text></view></view>
      </view>
      <!-- 2026-11-03 主人：相册管理 + 更多设置 合成「修改活动」，活动群聊 + 成员管理 合成「成员与群聊」；8 格变 6 格（3×2），格子做大、字放大，年纪大的人看得清 -->
      <view class="grid k-mt12">
        <view v-for="(g, i) in actions" :key="g.title" class="grid__cell" hover-class="k-press" :class="{ 'grid__cell--r': i % 3 !== 2, 'grid__cell--b': i < actions.length - 3 }" @click="onAction(g)">
          <k-icon :name="g.icon" :size="36" color="ink" :stroke="1.5" />
          <text class="grid__title">{{ g.title }}</text>
          <text class="grid__sub">{{ g.sub }}</text>
        </view>
      </view>
      <view class="weather k-mt12">
        <k-icon name="sun" :size="20" color="ink" :stroke="1.5" />
        <text class="weather__text k-flex1">出发前请查看当地天气预报；\n遇到恶劣天气可一键通知全部成员</text>
        <view class="weather__btn" @click="weatherFlow"><text>异常天气处理</text></view>
      </view>
      <view class="tips k-mt12">
        <text class="tips__title">温馨提示</text>
        <text class="tips__text">{{ cancelTip }}</text>
        <view v-if="canCancel" class="k-between k-mt12" @click="cancelActivity"><text class="tips__link">取消活动流程</text><k-icon name="chevron-right" :size="12" color="muted" :stroke="1.6" /></view>
      </view>
      <k-bottom flat><k-button type="outline" class="btn-pause" @click="togglePause" :label="pauseLabel" /><k-button class="k-flex1" @click="endActivity" label="结束活动" /></k-bottom>
      </template>
    </view>
  </view>
</template>

<script setup>
import { groupChatEnabled } from '@/common/features.js'
// ---------------------------------------------------------------------------
// 活动运营（员工端）接入情况：
//   s=1 活动列表：本店活动（apiStaffActivities），页签 / 来源 / 排序 / 搜索
//   s=2 创建 / 修改：直营门店 = 小院活动（收费走在线支付），其他门店 = 商家活动（收费只能到场支付）；发布前要审核（小院活动平台审，商家活动本城商家服务人或平台审，所以商家看到的文字不写「平台」）
//   s=3 报名数据：浏览 / 报名 / 转化、渠道来源、每日趋势、报名结构（只统计小程序内真实行为）
//   s=4 活动详情：群聊、成员（查看电话留痕且限活动前后 24 小时）、签到、现场通知、退款审批、暂停 / 结束 / 取消
// 页面上没有天气数据来源，原"天气预警"改为如实提示 + 一键通知成员。
// ---------------------------------------------------------------------------
import { ref, computed, watch } from 'vue'
import { onHide, onUnload } from '@dcloudio/uni-app'
import { useScreen, go, back, toast } from '@/common/screen.js'
import {
  apiStaffActivities, apiStaffActivity, apiStaffCreateActivity, apiStaffEditActivity, apiStaffActivityData, apiStaffActivityAction,
  apiStaffActivityBroadcast, apiStaffActivityCheckin
} from '@/common/api.js'
import { ensureSession, hasStaffAccess, currentStaffStoreId, currentStaffStore, merchantStaff, experience } from '@/common/experience.js'
import { fabSessionFrom } from '@/common/support-fab.js'
import { errText, sheet, pickPaged, prompt, confirm, alert, modal, shiftDate, todayCn, copy, pad2 } from '@/common/ui.js'
import { uploadTo, chooseImage, absUrl } from '@/common/upload.js'
import R from '@/common/routes.js'
import { staffCan } from '@/common/staff-perms.js'
import { whenColumns, whenIndex, whenPicked, addHours, whenKey, feeError, feeBody, feeKindOf, yuanText } from '@/common/activity-form.js'
import { parseActivityText, activityTextPreview } from '@/common/activity-text.js'
// 填写屏的底部弹层、操作条上的客服方块、滚到报错、锁背景：staff 分包里的，组件要显式引入，不走全局 easycom
import FcSheet from './components/fc-sheet.vue'
import FcKefu from './components/fc-kefu.vue'
import { scrollToField, lockPageScroll } from './fc-page.js'
import { apiActivityVenues } from './host-api.js'

let booting = true
// 消息 / 待办 / 评价里的「查看活动」直接打开详情（或报名数据）：那一屏的返回回到来源页
let landing = 1
const s = useScreen(4, {
  onLoad: async (q) => {
    // 登录恢复期间员工就点了返回（已经回到列表）：恢复完不再打开通知里的那一场，只读列表
    const backs = backSeq
    await ensureSession()
    booting = false
    if (!hasStaffAccess.value) return
    // 工作台「发布 · 活动」、商家首页「发布活动」（request-view.js 的 ACTIVITY_CREATE_PAGE）：直接进创建屏，返回回来源页
    // 登录恢复期间点过返回：工作台「发布」入口、通知直达都不再打开，只读列表
    if (backs !== backSeq) return loadList()
    if (q?.create) { landing = 2; return newActivity() }
    if (Number(q?.id)) {
      const r = await openDetail(Number(q.id), s.value === 3 ? 3 : 4)
      if (r === 'ok') { landing = s.value; return }
      // 读的时候员工已经自己点了返回、打开了别的活动：不再动页面，也不把那一屏当成直达屏（不然再按返回会直接离开页面）
      if (r === 'stale') return
      // 之前活动打不开（已删除 / 不是本人有权限的门店）时停在一张空白详情上，按钮全都点不动；现在回到活动列表
      if (s.value !== 1) { s.value = 1; return }
    }
    loadList()
  }
})
watch(s, (v) => { if (v === 1) landing = 1; if (!booting && v === 1) loadList() })
// 第 2 屏改已有活动时顶栏显示「修改活动」（模板里按 editId 判断），和底部「保存修改」对上
const titles = ['活动管理', '创建活动', '报名数据', '活动详情']
const fail = (e, d) => toast(errText(e, d))
const DEFAULT_IMG = '/static/media/cover-empty.png'

// ---------------- s=1 列表 ----------------
const kw = ref('')
const TABS = [['全部', 'all'], ['报名中', 'open'], ['进行中', 'ongoing'], ['已结束', 'ended']]
const tabIdx = ref(0)
const data = ref({ rows: [], counts: {} })
const listTabs = computed(() => TABS.map(t => `${t[0]} (${(data.value.counts || {})[t[1]] || 0})`))
const tab = computed(() => listTabs.value[tabIdx.value])
const setTab = (t) => { tabIdx.value = Math.max(0, listTabs.value.indexOf(t)); loadList() }
const SOURCES = [['全部来源', ''], ['小院活动', 'yard'], ['商家活动', 'merchant'], ['用户自发', 'user']]
const SORTS = [['时间排序', 'new'], ['时间正序', 'old'], ['报名人数', 'signed']]
const pf = ref({ source: 0, sort: 0 })
const listLoaded = ref(false)
// 2026-11-03 主人：简化。商家本店活动没有「来源」可选、状态就是上面的页签，所以商家不出下拉（模板按 pills.length 不画这一行）；员工留 来源 / 状态 / 排序 三个
const pills = computed(() => (merchantStaff.value ? [] : [SOURCES[pf.value.source][0], listTabs.value[tabIdx.value].split(' ')[0] === '全部' ? '全部状态' : TABS[tabIdx.value][0], SORTS[pf.value.sort][0]]))
async function pickPill(i) {
  if (i === 1) {
    const j = await sheet(TABS.map(t => t[0]))
    if (j >= 0) { tabIdx.value = j; loadList() }
    return
  }
  const opts = i === 0 ? SOURCES : SORTS
  const j = await sheet(opts.map(o => o[0]))
  if (j < 0) return
  pf.value[i === 0 ? 'source' : 'sort'] = j
  loadList()
}
// 只认最后一次读取：先搜 A 再搜 B、保存前后各读一次时，晚回来的旧结果不能盖掉新的
let listSeq = 0
async function loadList() {
  const my = ++listSeq
  try {
    const r = (await apiStaffActivities({ storeId: currentStaffStoreId(), tab: TABS[tabIdx.value][1], source: SOURCES[pf.value.source][1] || undefined,
      keyword: kw.value || undefined, sort: SORTS[pf.value.sort][1] })).data
    if (my !== listSeq) return
    data.value = r || data.value
    listLoaded.value = true
  } catch (e) {
    if (my === listSeq) fail(e, '活动加载失败')
  }
}
const activities = computed(() => (data.value.rows || []).map((a, i) => ({
  ...a, img: a.img ? absUrl(a.img) : '/static/media/cover-empty.png', source: a.sourceLabel, count: a.countText, time: a.timeText
})))
// 列表为空时没有单独的空态块（加节点会动设计稿结构），就在底部「创建活动」按钮上说清楚：是本店还没有活动，还是筛选后没有
const createLabel = computed(() => {
  if (!listLoaded.value || activities.value.length) return '创建活动'
  return kw.value || tabIdx.value || pf.value.source ? '没有符合条件的活动 · 创建活动' : '暂无活动 · 创建第一个活动'
})

// ---------------- s=2 创建 / 修改 ----------------
// 2026-11-03 主人：活动类型「只留这四个」。老活动的「手作课程」「讲座沙龙」修改时照常显示、照原样保存，弹层里只给这四个
const types = ['生活体验', '小型聚会', '户外活动', '其他']
const type = ref('生活体验')
// 点了从底部弹层选（和之前一样）
const typeOptions = types.map(t => ({ label: t, value: t }))
const typeSheet = ref(false)
const confirmType = (v) => { typeSheet.value = false; type.value = v }
watch(typeSheet, (open) => lockPageScroll(open))
onHide(() => lockPageScroll(false))
onUnload(() => lockPageScroll(false))
// 离开这个页面（返回来源页、系统返回、切到别的页）：还没发出去的一键「提交发布」作废（approvedSeq，见 submitApproved）
// hideSeq：进了别的页面（成员管理、群聊等），还在等补读的「修改活动」作废（见 editActivity），回来时不在底下突然开表
let hideSeq = 0
onHide(() => { approvedSeq++; hideSeq++ })
onUnload(() => { approvedSeq++; hideSeq++ })
const editId = ref(null)
const title = ref('')
const cover = ref('')
const coverImg = computed(() => (cover.value ? absUrl(cover.value) : '/static/media/cover-empty.png'))
const start = ref({ date: shiftDate(todayCn(), 3), time: '14:00' })
const end = ref({ date: shiftDate(todayCn(), 3), time: '17:00' })
const place = ref('')
const people = ref('20')
// 费用三选一（2026-11-03）：feeKind = free 免费 / paid 收费（fee 每人金额）/ aa AA制（aaFee 预估人均、aaNote 分摊什么，都选填）
const FEE_KINDS = [['free', '免费'], ['paid', '收费'], ['aa', 'AA制']]
const productKind = ref('activity')
const feeKind = ref('free')
const fee = ref('')
const aaFee = ref('')
const aaNote = ref('')
// 收费怎么付按活动来源定（服务端定，改的时候沿用原来的）：直营小院在线付，商家活动到场付给门店、平台不代收
const feeHint = computed(() => {
  if (feeKind.value === 'free') return '报名不用付钱'
  if (feeKind.value === 'aa') return '费用现场由参加的人平摊，报名时不用付钱，平台不收'
  const own = editId.value && d.value.activityId === editId.value ? d.value : null
  // 场地选了合作店（新建，或修改时换到另一家店）：收费方式跟着这家店走（服务端同一条规则）——直营店在线付，其他店到场付给门店
  const pick = venueOn.value && venueType.value === 'store' ? venueStore.value : null
  if (pick && (!own || Number(pick.storeId) !== Number(own.storeId || own.venueStoreId))) return pick.opType === 'direct' ? '报名时在线付款' : '报名的人到场付给门店，平台不代收'
  const mode = own && Number(own.feeFen) > 0 ? own.feeMode : ''
  if (mode === 'online') return '报名时在线付款'
  if (mode || merchantStaff.value) return '报名的人到场付给门店，平台不代收'
  return '直营小院的活动报名时在线付款；商家活动到场付给门店'
})
// 活动介绍：新建、修改都随表单保存（服务端同样限 1000 字、过内容检查），也存进本机草稿
const INTRO_MAX = 1000
const INTRO_HINT = '写写活动流程、亮点、集合方式和注意事项。例如：14:00 在门店一楼集合，老师先示范再一起动手，做好的作品可以带走；请穿方便活动的衣服'
const intro = ref('')
const editingIntro = ref(false)
// 12-04 主人：活动场地。换工主理人（manager）/ 城市负责人（city_lead）且服务器有场地接口时才用：合作店 = 下拉选名下已签约已上架的店；
// 特殊场地 = 户外 / 非固定场地报备（地点、路线、人数、风险预案），平台核准后才能发布，算活动指标、不算合作店活动。
// 老服务器没有场地接口时照旧在地图上选地点（venueOn=false）
const VENUE_STATUS = { pending: '待平台核准', approved: '平台已核准', rejected: '平台没有核准' }
const DEFAULT_SPECIAL_RULE = '户外/非固定场地活动计入活动指标，但不算合作店活动，没有官方抖音转发、公众号推荐、小程序首页曝光、优质活动挂首页'
const venueOn = ref(false)
const venues = ref([])
const specialRule = ref(DEFAULT_SPECIAL_RULE)
const venueType = ref('')
const venueStoreId = ref(0)
const specialRoute = ref('')
const specialRisk = ref('')
// 已经有人报名：场地锁着（服务端也拦：不能换店、不能改报备内容），标题、介绍等照常能改
const editBooked = computed(() => !!editId.value && d.value.activityId === editId.value && Number(d.value.count) > 0)
const venueBooked = computed(() => venueOn.value && editBooked.value)
// 已报名的特殊场地：招募人数 = 报备人数，改了就是改报备，服务端会拒，所以锁住。
// 按活动详情里服务端存的场地类型判断：不看场地接口读没读到（读的时候也锁），也不看是谁在改（店家、小院主理人改同一场也一样）
const peopleLocked = computed(() => editBooked.value && d.value.venueType === 'special')
// 不走场地选择的人（店家、小院主理人）改合作店活动：地点跟着门店走，服务端不按表单改；改已报名的特殊场地活动：地点不能换。
// 都把地点锁住，免得改了以为保存上了
// 已有人报名的活动地点都不能改（服务端同一条规则：已报名的时间、地点、费用不能改），旧活动（没有场地类型）也一样
const placeLocked = computed(() => !venueOn.value && !!editId.value && d.value.activityId === editId.value && (d.value.venueType === 'store' || editBooked.value))
const placeLockedText = computed(() => (d.value.venueType === 'store' ? '合作店活动的地点跟着门店走' : '已有人报名，地点不能再改'))
// 12-04 第十一轮：已有人报名的旧活动（没有场地类型）原来没标地图位置：地点文字锁着，但可以补标地图位置
// （服务端 meetPointKept 允许补标、清除，不许换到另一个点），报名的人才能在详情里导航。批前的版本也能补
const meetAddable = computed(() => editBooked.value && !['store', 'special'].includes(d.value.venueType) && !validPoint(d.value.meetLat, d.value.meetLng))
const pickLegacyPlace = () => (placeLocked.value ? (meetAddable.value ? addMeetPoint() : toast(d.value.venueType === 'store' ? '合作店活动的地点跟着门店走，这里不能改' : '有人报名了，地点不能再改')) : pickPlace())
// 提交的招募人数：锁住时按服务端存的报备人数，不看输入框
const headcount = () => (peopleLocked.value ? Number(d.value.specialPeople || d.value.capacity) || 0 : Number(people.value) || 0)
// 其中没有场地类型的旧活动：严格模式下也照样能改别的内容
const venueLegacy = computed(() => venueBooked.value && !venueType.value)
// 场地接口读取中 / 临时出错（断网、服务器忙）：不能退回旧表单提交——旧表单不带场地，会建出不算合作店、也没有报备的活动；要等读到或点重试。
// 只有老服务器没有这个接口（404）才照旧在地图上选
const venueLoading = ref(false)
const venueFail = ref(false)
const missingApi = (e) => Number(e && e.code) === 404 || Number(e && e.data && e.data.status) === 404
const venueStore = computed(() => venues.value.find(v => Number(v.storeId) === Number(venueStoreId.value)) || null)
// 改已有人报名的合作店活动，原来那家店已不在可选列表（合同到期、下架、换了负责人）：场地照原样保留（服务端同样放行），不逼着重选
const venueKept = computed(() => venueBooked.value && venueType.value === 'store' && !venueStore.value && Number(venueStoreId.value) > 0 && Number(venueStoreId.value) === Number(d.value.venueStoreId))
// 只有最后一次读取能写场地状态：员工换了一场活动、重开了表单，旧的读取晚回来（成功或出错）都不算数。
// 返回 false = 这次已被后来的读取取代，调用方别再动表单
let venueSeq = 0
async function loadVenues() {
  const my = ++venueSeq
  venueFail.value = false
  if (!['manager', 'city_lead'].includes(currentStaffStore.value?.roleCode)) { venueOn.value = false; venueLoading.value = false; return true }
  // 读的时候场地一栏显示「读取中」，不摆上一次读到的店（新开的表还没定场地）
  venueOn.value = false
  venueLoading.value = true
  try {
    const r = (await apiActivityVenues()) || {}
    if (my !== venueSeq) return false
    venues.value = r.stores || []
    specialRule.value = String(r.specialRule || DEFAULT_SPECIAL_RULE).replace(/[。.]$/, '')
    venueOn.value = true
  } catch (e) {
    if (my !== venueSeq) return false
    venueOn.value = false
    venueFail.value = !missingApi(e)
  } finally {
    if (my === venueSeq) venueLoading.value = false
  }
  return true
}
// 场地没读到时点「重试」：读到了，新建的按默认选当前店；修改的、恢复过草稿的保留已选的场地；恢复的草稿没记场地的，保留草稿里的地点、不替人选店
async function retryVenues() {
  if (venueLoading.value) return
  if (!(await loadVenues())) return
  if (venueFail.value) return toast('还是没读到，请检查网络后再试')
  if (!venueOn.value) { venueType.value = ''; return }
  if (!editId.value && !venueType.value) {
    if (draftPlaceKept.value) keepDraftPlace()
    else resetVenue()
  }
}
function applyVenueStore(v) {
  venueStoreId.value = Number(v.storeId) || 0
  // 地点名称 = 店名，坐标 = 门店坐标；服务端还会按门店资料再填一遍
  place.value = String(v.storeName || '').slice(0, 100)
  meet.value = validPoint(v.latitude, v.longitude)
}
function resetVenue() {
  specialRoute.value = ''
  specialRisk.value = ''
  venueStoreId.value = 0
  if (!venueOn.value) { venueType.value = ''; return }
  venueType.value = venues.value.length ? 'store' : 'special'
  const cur = Number(currentStaffStoreId()) || 0
  const hit = venues.value.find(v => Number(v.storeId) === cur) || (venues.value.length === 1 ? venues.value[0] : null)
  if (hit) applyVenueStore(hit)
  else { place.value = ''; meet.value = null }
}
// 恢复的新建草稿没记场地（这一项之前存的老草稿，或存的时候还没选）：不替员工选店——选了店，地点会换成门店地址，户外草稿的集合点就丢了。
// 地点、地图位置照草稿留着，请员工自己选；名下没有可选的店就只能报备特殊场地
const draftPlaceKept = ref(false)
function keepDraftPlace() {
  venueStoreId.value = 0
  venueType.value = venues.value.length ? '' : 'special'
}
async function pickVenueStore() {
  if (venueBooked.value) return toast('有人报名了，场地不能再换')
  if (!venues.value.length) return alert('名下还没有可选的店', '只有由你负责、已签约、已上架的店能选。户外或没有固定场地的活动，请选「特殊场地报备」。')
  const gen = formGen
  const i = await pickPaged(venues.value.map(v => String(v.storeName || '门店')), '选择活动场地')
  if (i < 0 || gen !== formGen) return
  // 选的时候刚有人报名：场地已经锁住、换回了原来的店，这次选择不算
  if (venueBooked.value) return toast('刚有人报名了，场地不能再换')
  applyVenueStore(venues.value[i])
  touchLoc()
}
// 草稿里的场地（12-04）
const venueDraft = () => ({ venueType: venueType.value, venueStoreId: venueStoreId.value, specialRoute: specialRoute.value, specialRisk: specialRisk.value })
const pickSpecialPlace = () => (venueBooked.value ? toast('有人报名了，地点不能再改') : pickPlace())
function setVenueType(t) {
  if (venueType.value === t || venueBooked.value) return
  const prev = venueType.value
  venueType.value = t
  touchLoc()
  if (t === 'store') {
    if (venueStore.value) applyVenueStore(venueStore.value)
    else { place.value = ''; meet.value = null }
  } else if (prev === 'store') {
    // 从合作店换到特殊场地：门店的地点不能当户外地点用，清掉重新选（还没选过场地时，草稿、旧活动里的地点留着）
    place.value = ''
    meet.value = null
  }
}
watch(s, (v) => { if (v !== 2) { editingIntro.value = false; typeSheet.value = false } })
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
// 只改显示（11月4日 周三，跨年 2027年1月4日 周一），存的、提交的还是 yyyy-MM-dd
const dayLabel = (x) => {
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(x.date || ''))
  if (!ymd) return String(x.date || '')
  const year = ymd[1] === String(todayCn()).slice(0, 4) ? '' : ymd[1] + '年'
  return `${year}${Number(ymd[2])}月${Number(ymd[3])}日 ${WEEK[new Date(x.date + 'T00:00:00').getDay()] || ''}`
}
// 开始 / 结束时间的滚轮：今天起一年内的日期 | 时 | 分（5 分钟一格）。显示「11月4日 周三 14:00」
const when = computed(() => whenColumns(todayCn(), 366))
const whenLabel = (x) => `${dayLabel(x)} ${x.time || ''}`.trim()
// 结束时间自己选过（或改的是已有活动）就不跟着开始时间走，除非它不再晚于开始
let endTouched = false
// 修改结束时间空着的老活动（12-04 第二十一轮）：endUnset = 这张表照旧不设结束时间（保存时发空，库里保持 NULL）；
// 员工在滚轮上选了结束时间才算补录，补录后可以点「改回不设」。不能拿「表上显示的和打开时一样」来猜——改了开始以后，
// 员工明确选的结束时间可能正好等于原来的占位
const endUnset = ref(false)
// 这场在服务端现在没设结束时间（显示「改回不设」的入口）
const endWasNull = ref(false)
// 不设结束时间时表上的结束只是占位、和开始一样；不一样了就是员工补录过（多一道保险：别处直接改了结束时间也不会被当成「不设」）
const endOpen = () => endUnset.value && whenText(end.value) === whenText(start.value)
function setStart(value) {
  start.value = value
  // 不设结束时间：表上的结束只是占位，跟着开始走，不因为改了开始就替员工定一个结束时间
  if (endUnset.value) { end.value = { ...value }; return }
  // 原来的时段本身成立（同一分钟内的 09:00:05–09:00:55，表上显示成两个 09:00，见 spanOk）：开始回到原来那一分钟、结束也还是原来的，
  // 就照原样，不替员工把结束推后三小时（12-04 第二十二轮）
  if (editId.value && locBase && locBase.spanOk === true && whenText(value) === locBase.start && whenText(end.value) === locBase.end) return
  if (!endTouched || whenKey(end.value) <= whenKey(value)) end.value = addHours(value, 3)
}
const BOOKED_TIME = '已经有人报名，开始、结束时间不能再改；变更请用「现场通知」告知成员'
const setWhen = (which, e) => {
  const w = whenPicked(e && e.detail && e.detail.value, when.value.dates)
  if (!w.date) return
  if (editBooked.value) return toast(BOOKED_TIME)
  if (which === 'start') return setStart(w)
  // 原来没设结束时间的活动，在滚轮上选回和开始一样的时间（打开时显示的占位）：当成改回「不设」（12-04 第二十一轮）
  if (editId.value && endWasNull.value && whenKey(w) === whenKey(start.value)) return unsetEnd()
  // 原来的时段本身成立（同一分钟内的 09:00:05–09:00:55，见 spanOk）：开始是原来那一分钟、结束也选回原来那一分钟，就是改回原时段，
  // 照原样保存（服务端按库里带秒的原值存），不按「结束要晚于开始」拦（12-04 第二十三轮）
  const backToSpan = !!editId.value && !!locBase && locBase.spanOk === true && whenText(start.value) === locBase.start && whenText(w) === locBase.end
  if (!backToSpan && whenKey(w) <= whenKey(start.value)) return toast('结束时间要晚于开始时间')
  end.value = w
  endTouched = true
  endUnset.value = false
}
function unsetEnd() {
  if (editBooked.value) return toast(BOOKED_TIME)
  endUnset.value = true
  end.value = { ...start.value }
  toast('已改回不设结束时间，保存后生效')
}
const activityText = ref('')
const canFillActivityText = computed(() => s.value === 2 && hasStaffAccess.value && !editId.value && productKind.value === 'activity')
async function fillActivityText() {
  if (!canFillActivityText.value) return
  const store = currentStaffStoreId()
  const owner = experience.account?.id
  const source = activityText.value
  const { values, schedule } = parseActivityText(source, todayCn())
  const fields = { title, place, people, feeKind, fee, aaFee, intro }
  const recognized = {}
  for (const key of Object.keys(fields)) {
    if (values[key] != null) recognized[key] = String(values[key])
  }
  if (recognized.title) recognized.title = recognized.title.slice(0, 30)
  if (recognized.place) recognized.place = recognized.place.slice(0, 100)
  // 选合作店时地点跟着门店走，识别出来的地点不填进去
  if (venueOn.value && venueType.value === 'store') delete recognized.place
  const dates = {}
  for (const key of ['date', 'time', 'endDate', 'endTime']) {
    if (schedule[key]) dates[key] = schedule[key]
  }
  const preview = activityTextPreview(recognized, dates)
  if (!preview) return toast('暂未识别到活动名称、时间或地点，可补充后再试')
  if (!(await confirm('将以下内容填入表单？', preview))) return
  if (!canFillActivityText.value || store !== currentStaffStoreId() || owner !== experience.account?.id || source !== activityText.value) return
  if (recognized.place && recognized.place !== place.value) { meet.value = null; touchLoc() }
  for (const [key, value] of Object.entries(recognized)) fields[key].value = value
  if (dates.date || dates.time) setStart({ date: dates.date || start.value.date, time: dates.time || start.value.time })
  if (dates.endDate || dates.endTime) {
    end.value = { date: dates.endDate || (dates.time ? start.value.date : end.value.date), time: dates.endTime || end.value.time }
    endTouched = true
  }
  toast('已填入，可以继续修改')
}
async function newActivity() {
  formGen++
  editId.value = null
  // 上一场的场地内容先清掉（读场地要等网络，不能让新表带着上一场的路线、预案）
  venueType.value = ''
  venueStoreId.value = 0
  specialRoute.value = ''
  specialRisk.value = ''
  draftPlaceKept.value = false
  activityText.value = ''
  start.value = { date: shiftDate(todayCn(), 3), time: '14:00' }
  end.value = addHours(start.value, 3)
  endTouched = false
  endUnset.value = false
  endWasNull.value = false
  type.value = '生活体验'
  title.value = ''
  cover.value = ''
  place.value = (currentStaffStore.value && currentStaffStore.value.storeName) || ''
  people.value = '20'
  productKind.value = 'activity'
  feeKind.value = 'free'
  fee.value = ''
  aaFee.value = ''
  aaNote.value = ''
  intro.value = ''
  meet.value = null
  hadMeet = false
  addedMeet = null
  locTouched = false
  locBase = null
  editingIntro.value = false
  tried.value = false
  s.value = 2
  const gen = formGen
  // 读场地的时候员工离开了这张表 / 又开了别的表：不再动表单、不弹草稿
  if (!(await loadVenues()) || formGen !== gen || s.value !== 2) return
  resetVenue()
  await offerDraft(null)
}
// 活动地点 = 地图选点（2026-11-03 合成一行）：没填过直接打开地图；填过的先问是重新选点、只改名称文字，还是清掉地图位置
// 地点选择（输入框、菜单、地图）回来时再核对一次：还是同一张表；这期间刚有人报名把地点锁住了，就不写回（服务端也不让改）
function placeStill(gen) {
  if (gen !== formGen) return false
  if (editId.value && (venueBooked.value || placeLocked.value)) { toast('刚有人报名了，地点不能再改'); return false }
  return true
}
async function editPlaceText() {
  const gen = formGen
  // 打开输入框时的场地、地点、地图位置（12-04 第十八轮）：输入期间这一组被刷新成了别处，改的名称是给原来那处的，
  // 不能配到新的地图位置上
  const at = formSpot()
  const v = await prompt('活动地点', { value: place.value, placeholder: '例如：门店一楼手作区' })
  if (v === null || !placeStill(gen)) return
  const now = formSpot()
  if (at.venueType !== now.venueType || Number(at.venueStoreId) !== Number(now.venueStoreId) || at.place !== now.place || !samePoint(at.meet, now.meet))
    return alert('地点刚被改过', `这场活动的地点刚换成了${spotText(now)}，刚才改的名称是给「${at.place || '未填'}」的，没有用上；需要的话请重新改。`)
  place.value = v.trim().slice(0, 100)
  touchLoc()
}
async function pickPlace() {
  let map = false
  // #ifndef H5
  map = true
  // #endif
  if (!map) return editPlaceText()
  if (place.value) {
    const gen = formGen
    const i = await sheet(['在地图上重新选', '只改地点名称', ...(meet.value ? ['清除地图位置'] : [])])
    if (i < 0 || gen !== formGen) return
    if (i === 1) return editPlaceText()
    if (i === 2) { if (placeStill(gen)) { meet.value = null; touchLoc(); toast('已清除地图位置，保存后生效') } return }
    if (i !== 0 || !placeStill(gen)) return
  }
  return pickMeetPoint()
}
// 补标地图位置（见 meetAddable）：只写地图位置，地点文字不动；补过的可以重选或清除
async function addMeetPoint() {
  let map = false
  // #ifndef H5
  map = true
  // #endif
  if (!map) return toast('网页版没有地图，请到小程序里补标地图位置')
  const gen = formGen
  if (meet.value) {
    const i = await sheet(['在地图上重新选', '清除地图位置'])
    if (i < 0 || gen !== formGen || !meetAddable.value) return
    if (i === 1) { meet.value = null; touchLoc(); return toast('已清除地图位置，保存后生效') }
  }
  return pickMeetPoint(true)
}
// 集合点地图位置（选填，V49 meetLat / meetLng）：小程序里用微信地图选点。hadMeet = 修改的这场原来标过点，
// 清除后保存要带上一对 null 服务端才会清；请求里不带这两个键 = 不改（「更换封面」那种整条保存就不带）
const meet = ref(null)
let hadMeet = false
// addedMeet：这张表上用「补标地图位置」（见 meetAddable）给哪个地点补的哪个点（{ latitude, longitude, place }）。
// 草稿里只有它能恢复到已报名的旧活动上——换店、选特殊场地时带进来的门店坐标不算（店名可能和原地点同名，坐标却在别处）；
// 地点文字改过了也不算（给东门补的点不能变成西门的）
let addedMeet = null
// locTouched：员工在这张表上动过场地或地点——选店、换场地类型、地图选点、补标、改地点文字、清除地图位置，或恢复的草稿里动过。
// 没动过时，修改途中刷新读到服务端的场地、地点、地图位置变了，就整组跟着服务端（见 syncLocation）：不会把旧地名、旧点写回去，
// 也不会把新点配上旧地名；动过就留着员工的（已有人报名后按服务端，见 syncLocation、relockVenue）。
// 只看员工有没有操作，不比值：员工在地图上重新确认了同一个点，也算动过
let locTouched = false
const touchLoc = () => { locTouched = true }
// locBase：表上的场地、地点、地图位置、路线、预案、名额各是从服务端哪一版带出来的（路线、预案、名额和它一样就算员工没改过）。
// 修改时作为 seen 带给服务端：这次没改的按库里现在的保存，别人刚改的不会被写回去；两边改得不一样会先问（KgActivityService.mergeSeen）。
// 所以员工改过、服务端也改了的项，刷新时 locBase 不跟着前移（见 syncLocation），保存时才发现得了。草稿里也存一份
let locBase = null
const locOf = (a) => {
  const st = String(a.startTime || '').replace('T', ' '), et = String(a.endTime || a.startTime || '').replace('T', ' ')
  const kind = feeKindOf(a)
  return { venueType: ['store', 'special'].includes(a.venueType) ? a.venueType : '', venueStoreId: Number(a.venueStoreId) || 0,
    place: a.place || '', meet: validPoint(a.meetLat, a.meetLng), specialRoute: a.specialRoute || '', specialRisk: a.specialRisk || '', capacity: Number(a.capacity) || 0,
    // 12-04 第十八轮：表上别的项也记着（和 fillForm 填表同一个写法），没改的保存时按库里现在的，不把别人刚改的标题、时间、费用写回去
    type: a.category || '其他', title: a.title || '', cover: a.img || '', start: `${st.slice(0, 10)} ${st.slice(11, 16)}`, end: `${et.slice(0, 10)} ${et.slice(11, 16)}`,
    // 结束时间空着的老活动：表上先显示成开始时间，带给服务端的「那一版」还是空的（12-04 第十九轮：不然补录结束时间会被当成两边都改了，一直 409）
    endNull: !a.endTime,
    // 原来的时段本身成立（结束晚于开始，按秒比）：同一分钟内的有效时段（09:00:05–09:00:55）表上显示成两个 09:00，没动就照原样保存（12-04 第二十一轮）
    spanOk: !!a.endTime && String(a.endTime).replace('T', ' ').slice(0, 19) > String(a.startTime || '').replace('T', ' ').slice(0, 19),
    productKind: a.productKind === 'travel' ? 'travel' : 'activity', feeKind: kind, fee: yuanText(a.feeFen), aaFee: yuanText(a.aaFen),
    aaNote: kind === 'aa' ? (a.feeIncludes || '') : '', intro: a.intro || '',
    // 表上没有的两项：保存时原样带上这一版（服务端按库里现在的保存），只有开始时间提前到原截止之前、员工确认后才清掉截止
    safetyNote: a.safetyNote || '', deadline: dtText(a.deadline) }
}
const whenText = (x) => `${x.date} ${x.time}`
const whenOf = (v) => ({ date: String(v || '').slice(0, 10), time: String(v || '').slice(11, 16) })
// 金额 → 分（比较用，同 mergeSeen）：12、12.0、12.00 是同一个价；AA 预估人均空的、0 的都算没填；格式不对的原样（和谁都不一样）
const fenText = (v) => {
  const s = String(v == null ? '' : v).trim()
  if (!/^\d+(\.\d+)?$/.test(s)) return s
  const n = Math.round(Number(s) * 100)
  return n > 0 ? String(n) : ''
}
// AA 说明按全文比（12-04 第二十轮，同 mergeSeen）：输入框最多 40 字，没动过的老说明可能更长，删到前 40 字也是员工改了
const feeKey = (o) => [o.feeKind, o.feeKind === 'paid' ? fenText(o.fee) : '', o.feeKind === 'aa' ? fenText(o.aaFee) : '',
  o.feeKind === 'aa' ? String(o.aaNote || '').trim() : ''].join('|')
const feeSay = (o) => (o.feeKind === 'paid' ? '每人 ' + o.fee + ' 元'
  : o.feeKind === 'aa' ? ' AA制' + (fenText(o.aaFee) ? '，预估人均 ' + o.aaFee + ' 元' : '') + (String(o.aaNote || '').trim() ? '，说明「' + String(o.aaNote).trim() + '」' : '') : '免费')
// 表上的这几项（时间、费用各算一组）：val 取比较用的值（o 是 locOf 那个样子），write 把 o 里的填回表上，say 写给员工看改成了什么；
// also = 跟着这一组一起记的「那一版」（不在表上）
const FORM_GROUPS = [
  { label: '标题', keys: ['title'], val: (o) => String(o.title || '').trim(), write: (o) => { title.value = o.title }, say: (o) => `标题改成了「${o.title}」` },
  { label: '类型', keys: ['type'], val: (o) => o.type || '其他', write: (o) => { type.value = o.type }, say: (o) => `类型改成了「${o.type}」` },
  { label: '封面', keys: ['cover'], val: (o) => o.cover || '', write: (o) => { cover.value = o.cover || '' }, say: () => '封面换了' },
  { label: '活动形式', keys: ['productKind'], val: (o) => o.productKind, write: (o) => { productKind.value = o.productKind }, say: (o) => `改成了${o.productKind === 'travel' ? '旅游产品' : '活动'}` },
  // 时间：「没设结束时间」和「同一分钟内设了结束时间」表上都显示成和开始一样，按 endNull 分开比（12-04 第二十二轮：
  // 原先别人把空结束设成 09:00:55，只改介绍会把它写回空；反过来别人清空了，表上还当有结束时间，保存被拦）
  { label: '时间', keys: ['start', 'end'], also: ['endNull', 'spanOk'], val: (o) => `${o.start}|${o.endNull === true ? '' : o.end}`,
    write: (o) => { start.value = whenOf(o.start); end.value = whenOf(o.end); endUnset.value = o.endNull === true },
    say: (o) => (o.endNull === true ? `时间改成了 ${whenLabel(whenOf(o.start))} 开始、不设结束时间` : `时间改成了 ${whenLabel(whenOf(o.start))} 到 ${whenLabel(whenOf(o.end))}`) },
  { label: '费用', keys: ['feeKind', 'fee', 'aaFee', 'aaNote'], val: (o) => feeKey(o),
    write: (o) => { feeKind.value = o.feeKind; fee.value = o.fee; aaFee.value = o.aaFee; aaNote.value = o.aaNote },
    say: (o) => `费用改成了${feeSay(o)}` },
  { label: '介绍', keys: ['intro'], val: (o) => String(o.intro || '').trim(), write: (o) => { intro.value = String(o.intro || '') }, say: () => '介绍改了' }
]
const formAll = () => ({ type: type.value, title: title.value, cover: cover.value, start: whenText(start.value), end: whenText(end.value), endNull: endOpen(), productKind: productKind.value,
  feeKind: feeKind.value, fee: fee.value, aaFee: aaFee.value, aaNote: aaNote.value, intro: intro.value })
const samePoint = (a, b) => (!a && !b) || sameMeet(a, b)
// 场地、地点、地图位置这一组一样吗（venue = 选场地的角色才比场地）。两边都是合作店只比门店编号：地点、坐标由服务端按门店资料填，
// 表上写的是店名（同 mergeSeen；两人都换到同一家店不算改得不一样）
const sameSpot = (x, y, venue) => (venue && x.venueType === 'store' && y.venueType === 'store' ? Number(x.venueStoreId) === Number(y.venueStoreId)
  : (!venue || x.venueType === y.venueType) && x.place === y.place && samePoint(x.meet, y.meet))
const formSpot = () => ({ venueType: venueType.value, venueStoreId: Number(venueStoreId.value) || 0, place: place.value, meet: meet.value })
const locPart = (x) => ({ venueType: x.venueType, venueStoreId: x.venueStoreId, place: x.place, meet: x.meet ? validPoint(x.meet.latitude, x.meet.longitude) : null })
const pointText = (p) => `${Number(six(p.latitude))}, ${Number(six(p.longitude))}`
// 写给员工看的场地、地点：同名的两处要分得清（合作店写店名，标了点的写出坐标）
const spotText = (o) => {
  if (o.venueType === 'store') {
    const v = venues.value.find(x => Number(x.storeId) === Number(o.venueStoreId))
    return `合作店「${v ? v.storeName : (o.place || '编号 ' + o.venueStoreId)}」`
  }
  return `${o.venueType === 'special' ? '特殊场地' : ''}「${o.place || '未填'}」${o.meet ? `（地图位置 ${pointText(o.meet)}）` : ''}`
}
// 表上各项是从服务端哪一版带出来的（locBase），按提交的写法带给服务端（KgActivityService.mergeSeen）；
// picked = 员工在这张表上动过地点（在地图上选回同一个点也算）：别人换了地点要先问，不能悄悄用别人的
const seenOf = (b, picked) => ({ category: b.type, title: String(b.title || '').trim(), cover: b.cover, productKind: b.productKind, startTime: b.start, endTime: b.endNull ? '' : b.end,
  ...feeBody(b.feeKind, b.fee, b.aaFee, b.aaNote), ...(b.feeKind === 'aa' ? { feeIncludes: String(b.aaNote || '').trim() } : {}),
  intro: String(b.intro || '').trim(), safetyNote: b.safetyNote, deadline: b.deadline,
  venueType: b.venueType, venueStoreId: b.venueStoreId, place: b.place, meetLat: b.meet ? b.meet.latitude : null, meetLng: b.meet ? b.meet.longitude : null,
  specialRoute: b.specialRoute, specialRisk: b.specialRisk, capacity: b.capacity, ...(picked ? { locPicked: true } : {}) })
// 坐标按 6 位小数比（库里存 6 位：地图给的 26.00000024 存进去就是 26.000000，同 mergeSeen）。
// 十进制四舍五入，和服务端 BigDecimal HALF_UP 一样（12-04 第十九轮：toFixed 按二进制，26.0000005 会舍成 26.000000，服务端是 26.000001）。
// 坐标整数部分最多 3 位，乘出来的整数不超过 9 位，用普通数字算是准的
// 科学计数法（4.9999999e-7）按字面展开成定点写法，不先舍一次（12-04 第二十轮：toFixed(12) 会先把 4.9999999e-7 进成 5e-7）
function plainDigits(s) {
  const e = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/i.exec(s)
  if (!e) return s
  const digits = e[2] + (e[3] || ''), exp = Number(e[4])
  if (exp >= 0) return e[1] + (digits.length > exp + 1 ? digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1) : digits.padEnd(exp + 1, '0'))
  return `${e[1]}0.${'0'.repeat(-exp - 1)}${digits}`
}
function six(v) {
  const x = Number(v)
  if (!Number.isFinite(x)) return String(x)
  // 用最短写法（和发给服务端的 JSON 里的字一样）；极小的数会写成科学计数法（4e-7），换成定点写法
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(plainDigits(String(x)))
  if (!m) return x.toFixed(6)
  const frac = (m[3] || '').padEnd(7, '0')
  const n = Number(m[2] + frac.slice(0, 6)) + (Number(frac[6]) >= 5 ? 1 : 0)
  const s = String(n).padStart(7, '0')
  return `${n === 0 ? '' : m[1]}${s.slice(0, -6)}.${s.slice(-6)}`
}
const sameMeet = (a, b) => !!a && !!b && six(a.latitude) === six(b.latitude) && six(a.longitude) === six(b.longitude)
const addedHere = () => !!addedMeet && sameMeet(meet.value, addedMeet) && addedMeet.place === place.value
const validPoint = (lat, lng) => {
  if (lat == null || lng == null || String(lat).trim() === '' || String(lng).trim() === '') return null
  const latitude = Number(lat), longitude = Number(lng)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) return null
  return { latitude, longitude }
}
// 地图选点：地点名称 + 地址一起填进「活动地点」（「你带我的（平潭县xx路12号）」），坐标存成集合点。
// 地图打不开、没给位置权限时可以先直接写文字，地图位置以后再补
async function pickMeetPoint(keepText) {
  const gen = formGen
  // 打开地图时的地点：地图开着的时候这场的地点被刷新成了别处，选回来的位置是给原来那个地点选的。
  // 场地也记下：地图开着的时候特殊场地被换成了合作店（或换了店），这次选的位置不再适用（12-04 第十八轮）
  const at = place.value
  const atSpot = formSpot()
  // 打开地图时表上的地点是从哪一版带出来的：地图开着的时候被刷新成了别人刚改的地点（同一类场地），选回来的点按打开时那一版核对，
  // 保存时服务端会先问——不替员工确认覆盖别人刚改的地点（12-04 第十九轮）
  const atBase = locBase ? locPart(locBase) : null
  try {
    const r = await new Promise((resolve, reject) => uni.chooseLocation({ ...(meet.value || {}), success: resolve, fail: reject }))
    const p = validPoint(r.latitude, r.longitude)
    if (!p) return alert('没有选到有效位置', '请重新在地图上搜索、确认集合点。')
    // 补标（keepText）：回来时还是这张表、这场还能补才写，只写地图位置
    if (keepText ? (gen !== formGen || !meetAddable.value) : !placeStill(gen)) return
    if (atSpot.venueType !== venueType.value || Number(atSpot.venueStoreId) !== Number(venueStoreId.value))
      return alert('场地刚被改过', `这场活动的场地刚换成了${spotText(formSpot())}，刚才在地图上选的位置没有用上；需要的话请重新选。`)
    const name = String(r.name || '').trim(), addr = String(r.address || '').trim()
    const text = name && addr && !addr.includes(name) ? `${name}（${addr}）` : (name || addr)
    // 补标只写点、不写地点文字（地图没给名称时也一样）：这期间地点变了，就不能把这个点记到新地点上
    if ((keepText || !text) && place.value !== at)
      return alert('地点刚被改过', `这场活动的地点刚换成「${place.value || '未填'}」，刚才的位置是给「${at || '未填'}」选的，没有用上；需要的话请重新${keepText ? '补标' : '在地图上选'}。`)
    const moved = !keepText && !sameSpot(atSpot, formSpot(), venueOn.value || venueFail.value || venueLoading.value)
    const nowPlace = place.value
    meet.value = p
    touchLoc()
    if (keepText) { addedMeet = { ...p, place: place.value }; return toast('已补标地图位置（地点文字不变），保存后生效') }
    if (text) place.value = text.slice(0, 100)
    if (moved && atBase && locBase) {
      locBase = { ...locBase, ...atBase }
      return toast(`地点刚被别人改成「${nowPlace || '未填'}」；表上用的是你刚选的，保存时会请你确认`)
    }
    toast('已选好地点，保存后生效')
  } catch (error) {
    const msg = String(error?.errMsg || '')
    if (/cancel/i.test(msg)) return
    const denied = /auth deny|auth denied|authorize|permission/i.test(msg)
    if (keepText) return alert(denied ? '需要位置授权' : '地图暂时无法打开', denied ? '可以去设置里允许使用位置信息后再补标；不补标也能照常保存。' : '请稍后再试；不补标也能照常保存，报名的人会复制地点去搜索。')
    const r = await modal(denied ? '需要位置授权' : '地图暂时无法打开', denied ? '可以去设置里允许使用位置信息，也可以先直接写地点名称。' : '可以先直接写地点名称，报名的人会复制地点去搜索。',
      { confirmText: '手写地点', cancelText: denied ? '去设置' : '取消' })
    if (r.confirm) return editPlaceText()
    if (denied && r.cancel) uni.openSetting({ fail: () => {} })
  }
}
async function pickCover() {
  const gen = formGen
  const path = await chooseImage()
  if (!path || gen !== formGen) return
  try {
    const url = (await uploadTo('/app/upload/image', path)).data.url
    // 上传途中员工换到了别的活动的表：这张图不放进那张表
    if (gen !== formGen) return
    cover.value = url
  } catch (e) {
    if (gen === formGen) fail(e, '图片上传失败')
  }
}
// 草稿只存本机一份，记着是「新建」还是「修改哪场活动」：点「创建活动」时恢复新建草稿，再次修改同一场活动时恢复那场的草稿。
// 原先只存不读（新建时表单直接清空），「保存草稿」等于没保存
const DRAFT = 'kangaroo:staff-activity-draft'
// draftNow 读不到（存储出错）会抛错；readDraft 出错当没有。要覆盖、删除本机草稿前用 draftNow：读失败不能当成「没有草稿」（12-04 第二十三轮）
const draftNow = () => {
  const v = uni.getStorageSync(DRAFT)
  return v && typeof v === 'object' && v.start && v.end ? v : null
}
const readDraft = () => {
  try {
    return draftNow()
  } catch (e) {
    return null
  }
}
const DRAFT_READ_FAIL = '没能读到本机草稿，这次没有保存，请再点一次「保存草稿」'
// 删掉了返回 true；删除出错返回 false（草稿还在）
const dropDraft = () => { try { uni.removeStorageSync(DRAFT); return true } catch (e) { return false } }
const draftName = (dr) => (dr.title ? `「${dr.title}」` : '（未填标题）')
// 草稿里的结束时间是不是「不设」：新草稿记着 endUnset。老草稿（第二十一轮之前存的）没记，修改的草稿结束和开始显示成同一分钟时（12-04 第二十二、二十三轮）：
// - 草稿记的那一版明确写了有没有结束（locBase.endNull）：按它——没设就是占位；设了就是同一分钟内的有效时段（09:00:05–09:00:55），不能当成不设清空；
// - 那一版也没记：起止和现在表上显示的一样，就照现在的（不动正式时段）；不一样（开始改过，占位跟着开始走）才是「不设」
function draftEndNull(dr, forId, drBase) {
  if (typeof dr.endUnset === 'boolean') return dr.endUnset
  if (!forId || whenText(dr.end) !== whenText(dr.start)) return false
  if (drBase && typeof drBase.endNull === 'boolean') return drBase.endNull
  if (whenText(dr.start) === whenText(start.value) && whenText(dr.end) === whenText(end.value)) return endOpen()
  return true
}
const DRAFT_ASK_FAIL = '没能显示选择框，草稿还在；请返回后重新点「修改活动」再恢复'
// 选择框没显示出来、员工还没处理的那份草稿：这张表上的「提交」「保存草稿」都不能把它悄悄删掉、盖掉（12-04 第二十一轮；
// 第二十二轮：第一个「恢复草稿」框没显示出来也算，新建的草稿也一样）
let heldDraft = null
const holdDraft = (gen, dr, forId) => {
  heldDraft = { gen, json: JSON.stringify(dr) }
  toast(forId ? DRAFT_ASK_FAIL : '没能显示选择框，草稿还在；请返回后重新点「创建活动」再恢复')
}
const heldHere = (json) => !!heldDraft && heldDraft.gen === formGen && heldDraft.json === json
// 这张表恢复过、或自己存下的那一份草稿（12-04 第二十二轮）：保存活动成功后只清这一份，「保存草稿」盖它也不用再问。
// 别的页面另存的、打开时没能问的、选择框没显示出来没处理的，都不是这张表的——发请求时本机草稿和回执时一样，也不能证明员工看过它
let ownDraft = null
const ownHere = (gen, json) => !!ownDraft && ownDraft.gen === gen && ownDraft.json === json
async function offerDraft(forId) {
  const dr = readDraft()
  if (!dr || (dr.editId || null) !== (forId || null)) return
  const gen = formGen
  const r = await modal('恢复草稿', `本机有一份${forId ? '这场活动的修改' : '未提交的'}草稿${draftName(dr)}${dr.savedAt ? '（保存于 ' + dr.savedAt + '）' : ''}。恢复后可继续编辑；丢弃会删除这份草稿。`,
    { confirmText: '恢复草稿', cancelText: '丢弃草稿' })
  if (r.cancel) {
    // 只丢员工当时看到的那一份（12-04 第二十轮）：弹窗开着的时候员工去改了别的活动、又存了新草稿，这个旧弹窗不能把新草稿删掉
    const now = readDraft()
    if (now && JSON.stringify(now) === JSON.stringify(dr)) toast(dropDraft() ? '已丢弃草稿' : `草稿没能删除，还在本机；需要的话请返回后重新点「${forId ? '修改活动' : '创建活动'}」再选丢弃`)
    return
  }
  if (gen !== formGen) return
  // 第一个选择框也可能没显示出来（系统弹窗失败，回来的既不是恢复也不是丢弃）：员工没选，草稿留着（12-04 第二十二轮）
  if (!r.confirm) return holdDraft(gen, dr, forId)
  // 已有人报名的活动（场地模式）：地点、地图位置、场地、报备人数都按服务端的约定，不用草稿里的（不然保存时会换店、改报备，被服务端拒绝）
  const venueMode = () => venueOn.value || venueFail.value
  // 合作店名单没读到（venueFail）时 placeLocked 会把合作店活动当成「地点跟着门店走」锁住，那是给不能选场地的人的；
  // 能选场地的人名单读失败也照样按场地模式恢复（12-04 第二十轮：原先连「草稿里的场地和现在不一样」都不问，重试后草稿路线丢了）
  const lockPlace = () => placeLocked.value && !venueFail.value
  let keepVenue = editBooked.value && venueMode()
  const lockedBefore = keepVenue || lockPlace()
  const keepFirst = keepVenue
  // 修改的草稿：场地、地点、地图位置在草稿里没动过（locTouched 为 false）就不恢复，用服务端现在的——存草稿之后别人改了地点、
  // 清了地图位置，恢复草稿不能把旧的写回去。老草稿没记这一项：和现在的不一样就问员工用哪个
  let useLoc = !forId || dr.locTouched === true
  // 老草稿里选了「用现在的」：草稿里的路线、预案是配草稿那个地点的，也不用
  let routeFromDraft = true
  const drPoint = dr.meet ? validPoint(dr.meet.latitude, dr.meet.longitude) : null
  const drType = ['store', 'special'].includes(dr.venueType) ? dr.venueType : ''
  const drStore = drType === 'store' ? Number(dr.venueStoreId) || 0 : 0
  // 草稿也记了场地（12-04 起）：只换了合作店（同名、都没标点）也算不一样——两家店的联系人、合同价、资源归属都不同
  const venueDiff = venueMode() && dr.venueType !== undefined
    && (drType !== venueType.value || (drType === 'store' && drStore !== Number(venueStoreId.value)))
  // 选择框里给员工看的「现在」是哪一版（场地、地点、地图位置、路线、预案）：等员工选的时候刷新又换了，选「用草稿的」也按这一版核对，
  // 保存时服务端会先问（12-04 第二十轮跨场地框；第二十一轮老草稿的地点框也一样）
  let planShown = null
  const showBase = () => (locBase ? Object.fromEntries(PLAN_KEYS.map(k => [k, locBase[k]])) : null)
  if (forId && dr.locTouched === undefined && !lockedBefore
    && (String(dr.place || '') !== place.value || (dr.meet !== undefined && !samePoint(drPoint, meet.value)) || venueDiff)) {
    // 同名的两处要分得清：合作店写店名和地址，标了点的写出坐标
    const storeLabel = (id) => { const v = venues.value.find(x => Number(x.storeId) === Number(id)); return v ? [v.storeName, v.address].filter(Boolean).join('，') : '编号 ' + id }
    const spot = (pl, pt, type, store, known) => `「${pl || '未填'}」${type === 'store' ? '（合作店：' + storeLabel(store) + '）' : type === 'special' ? '（特殊场地）' : ''}`
      + (!known ? '（草稿没记地图位置）' : pt ? `（地图位置 ${pointText(pt)}）` : '（没标地图位置）')
    planShown = showBase()
    const pick = await modal('草稿里的地点和现在不一样', `草稿里是${spot(dr.place, drPoint, venueDiff ? drType : '', drStore, dr.meet !== undefined)}，这场活动现在是${spot(place.value, meet.value, venueDiff ? venueType.value : '', venueStoreId.value, true)}，可能是存草稿之后有人改过。用草稿里的吗？`,
      { confirmText: '用草稿的', cancelText: '用现在的' })
    if (gen !== formGen) return
    // 选择框没显示出来（系统弹窗失败）：员工没选，不能替他定；草稿留着，下次再恢复（12-04 第二十轮）
    if (!pick.confirm && !pick.cancel) return holdDraft(gen, dr, forId)
    useLoc = !!pick.confirm
    routeFromDraft = useLoc
    // 等员工选的时候刚有人报名：场地、地点已锁回本场的约定（见 relockVenue），草稿里的不能再用
    keepVenue = editBooked.value && venueMode()
  }
  // 修改的新草稿（记了 locBase）、场地模式：草稿、草稿带出来的那一版、现在，任何两个之间换了场地类型或合作店——场地、地点、地图位置、
  // 路线、预案按一整套（同 syncLocation、mergeSeen）。草稿里这一套没动过：整套用现在的（草稿里的路线不藏进表里）；
  // 动过、现在又不一样：两套都写出来问员工，选哪套就整套用哪套（12-04 第十九轮：原先只恢复了半套，路线丢了，或特殊场地路线空着发不出去）
  let planPick = ''
  let planLate = false
  const drPlan = { venueType: drType, venueStoreId: drStore, place: String(dr.place || ''), meet: drPoint, specialRoute: String(dr.specialRoute || ''), specialRisk: String(dr.specialRisk || '') }
  if (forId && dr.locBase && dr.locTouched !== undefined && dr.venueType !== undefined && venueMode() && !lockedBefore) {
    const nowPlan = { ...formSpot(), specialRoute: specialRoute.value, specialRisk: specialRisk.value }
    if (kindOf(drPlan) !== kindOf(nowPlan) || kindOf(dr.locBase) !== kindOf(nowPlan)) {
      const drChanged = dr.locTouched === true || !samePlan(planOf(drPlan), planOf(dr.locBase))
      if (!drChanged || samePlan(planOf(drPlan), planOf(nowPlan))) planPick = 'now'
      else {
        const planText = (o) => spotText(o) + (o.venueType === 'special' ? `，路线「${o.specialRoute || '未填'}」，风险预案「${o.specialRisk || '未填'}」` : '')
        planShown = showBase()
        const pick = await modal('草稿里的场地和现在不一样', `草稿里是${planText(drPlan)}；这场活动现在是${planText(nowPlan)}，可能是存草稿之后有人改过。用草稿里的这一整套吗？`,
          { confirmText: '用草稿的', cancelText: '用现在的' })
        if (gen !== formGen) return
        if (!pick.confirm && !pick.cancel) return holdDraft(gen, dr, forId)
        // 等员工选的时候刚有人报名：场地已锁回本场的约定，草稿里的不能再用
        keepVenue = editBooked.value && venueMode()
        planLate = !!pick.confirm && keepVenue
        planPick = pick.confirm && !keepVenue ? 'draft' : 'now'
      }
    }
  }
  if (planPick) { useLoc = false; routeFromDraft = false }
  const locked = keepVenue || lockPlace()
  const lockedNow = (useLoc && !!forId && locked && !lockedBefore) || planLate
  const restoreLoc = useLoc && !locked
  // 修改的草稿记着它是从服务端哪一版改的（locBase）：恢复的项按那一版核对，期间别人改过会在保存时先问（见 mergeSeen）
  const drBase = forId && dr.locBase ? dr.locBase : null
  // 标题、类型、封面、时间、费用、介绍（12-04 第十八轮）：草稿记了带出来的那一版的，草稿里没改过的项用服务端现在的，
  // 改过的才恢复（并按那一版核对，期间别人也改了，保存时先问）；老草稿、新建的草稿没记，照旧都恢复。
  // 老草稿只有金额（0 = 免费）；新草稿记着选的哪一种。早先存的草稿没有介绍这一项：保留从详情带出来的介绍，新建时为空
  const drKind = ['free', 'paid', 'aa'].includes(dr.feeKind) ? dr.feeKind : (Number(dr.fee) > 0 ? 'paid' : 'free')
  const drForm = { type: dr.type, title: String(dr.title || ''), cover: dr.cover || '', start: whenText(dr.start), end: whenText(dr.end),
    productKind: dr.productKind === 'travel' ? 'travel' : 'activity', feeKind: drKind, fee: Number(dr.fee) > 0 ? String(dr.fee) : '',
    aaFee: String(dr.aaFee || ''), aaNote: String(dr.aaNote || ''), intro: dr.intro,
    endNull: draftEndNull(dr, forId, drBase) }
  const kept = []
  // 已有人报名：开始、结束时间是报名人的约定（服务端也拦，表上也改不了），草稿里的时间不恢复，说清楚（12-04 第二十二轮）
  let timeSkipped = false
  for (const g of FORM_GROUPS) {
    if ((g.label === '类型' && !types.includes(dr.type)) || (g.label === '介绍' && dr.intro == null)) continue
    const known = !!drBase && g.keys.every(k => drBase[k] !== undefined)
    if (known && g.val(drForm) === g.val(drBase)) continue
    if (g.label === '时间' && editBooked.value) { timeSkipped = g.val(drForm) !== g.val(formAll()); continue }
    // 修改的老草稿没记这一项是从哪一版带出来的（第十八轮之前存的）：和现在的不一样就用现在的，并说清楚——可能是存草稿之后别人改的，
    // 悄悄换回草稿里的会把别人刚定的标题、价格盖回去（12-04 第十九轮）。介绍照旧恢复（草稿多半就是为它存的）
    if (forId && !known && g.label !== '介绍' && g.val(drForm) !== g.val(formAll())) { kept.push(g.label); continue }
    g.write(drForm)
    if (known && locBase) {
      const was = {}
      for (const k of [...g.keys, ...(g.also || [])]) if (drBase[k] !== undefined) was[k] = drBase[k]
      locBase = { ...locBase, ...was }
    }
  }
  endTouched = true
  // 老草稿只记了地点文字、没记地图位置：用草稿里的地点时，现在的点是另一个地点的，不能配上去
  let meetDropped = false
  if (restoreLoc) {
    if (dr.meet === undefined && String(dr.place || '') !== place.value && meet.value) { meet.value = null; addedMeet = null; meetDropped = true }
    place.value = dr.place || ''
  }
  // 名额：草稿里没改过（和草稿记的那一版一样）就用服务端现在的。
  // 修改的老草稿没记名额是从哪一版带出来的（第十七轮之前存的）：和现在的不一样时用现在的（可能是存草稿之后有人改过，
  // 特殊场地的报备人数还可能已经核准，悄悄换回草稿里的会退回待核准），并告诉员工（12-04 第十八轮）
  const peopleBase = drBase && drBase.capacity !== undefined ? String(drBase.capacity) : null
  let peopleKept = false
  if (!peopleLocked.value && (peopleBase === null || String(dr.people) !== peopleBase)) {
    if (forId && peopleBase === null) peopleKept = dr.people != null && String(dr.people) !== String(people.value)
    else {
      people.value = String(dr.people || '20')
      if (peopleBase !== null && locBase) locBase = { ...locBase, capacity: Number(drBase.capacity) || 0 }
    }
  }
  // 地图位置同理：老草稿没有这一项，保留详情带出来的点
  // 草稿里的点是补标的（meetAdded）：恢复后照样记着，之后只改介绍再存草稿、报名人数清零后又有人报名，也还能恢复
  if (dr.meet !== undefined && restoreLoc) {
    meet.value = drPoint
    addedMeet = dr.meetAdded === true && meet.value ? { ...meet.value, place: place.value } : null
  }
  if (restoreLoc) {
    touchLoc()
    if (drBase && locBase) locBase = { ...locBase, ...locPart(drBase) }
    // 老草稿（没记那一版）选了「用草稿的」：按选择框里给员工看的那一版核对，期间又换了地点或场地，保存时服务端会先问
    else if (planShown && locBase) locBase = { ...locBase, ...planShown }
  }
  // 已报名旧活动补标的地图位置（见 meetAddable、addedMeet）：草稿里的点是用「补标」补的、地点文字和现在的一样、服务端还没有坐标，就恢复；
  // 换店、选特殊场地时带进来的门店坐标不恢复（同名的另一家店会把报名的人导航到别处）；期间已经有人标过就以服务端的为准。
  // 草稿里有点、却说不清是不是补标的（老草稿、换店带进来的）：不带上，并告诉员工需要的话重新补标
  let meetSkipped = false
  // 草稿里明确没动过（locTouched 为 false）的点是当时服务端的，不是补的，不提示
  if (dr.meet && dr.locTouched !== false && locked && meetAddable.value && String(dr.place || '') === place.value) {
    if (dr.meetAdded === true) {
      meet.value = drPoint
      addedMeet = meet.value ? { ...meet.value, place: place.value } : null
      if (meet.value) touchLoc()
    } else meetSkipped = true
  }
  // 员工选了草稿里的那一整套场地：场地、地点、地图位置、路线、预案都用草稿的。locBase 不动——员工是看过现在那一套才选的，
  // 保存时按现在这一版核对（之后又有人改，服务端会再问）
  if (planPick === 'draft' && !(editBooked.value && venueMode()) && !lockPlace()) {
    if (planShown && locBase) locBase = { ...locBase, ...planShown }
    venueType.value = drPlan.venueType
    venueStoreId.value = drPlan.venueStoreId
    place.value = drPlan.place
    meet.value = drPlan.meet
    addedMeet = null
    specialRoute.value = drPlan.specialRoute
    specialRisk.value = drPlan.specialRisk
    touchLoc()
  }
  // 场地（12-04）：新建草稿没记场地（老草稿，或存的时候还没选）——不替人选店，地点、地图位置照草稿留着（见 keepDraftPlace）；
  // 修改的草稿没有这一项时保留当前选择
  if (!forId && !['store', 'special'].includes(dr.venueType)) {
    draftPlaceKept.value = true
    if (venueOn.value) keepDraftPlace()
  } else if (venueMode() && dr.venueType !== undefined && !keepVenue) {
    if (restoreLoc) {
      venueType.value = drType || venueType.value
      venueStoreId.value = Number(dr.venueStoreId) || 0
    }
    // 路线、预案：修改的草稿里改过（和草稿记的那一版不一样；老草稿算改过）才用草稿里的，没改过就用服务端现在的
    if (routeFromDraft) {
      for (const [box, k] of [[specialRoute, 'specialRoute'], [specialRisk, 'specialRisk']]) {
        if (drBase && String(dr[k] || '') === String(drBase[k] || '')) continue
        box.value = String(dr[k] || '')
        if (drBase && locBase) locBase = { ...locBase, [k]: String(drBase[k] || '') }
      }
    }
  }
  // 恢复开始前场地、地点就已锁着（已有人报名，或地点跟着合作店走）：草稿里的场地、地点、路线没有用上，也说清楚（12-04 第二十一轮）
  const lockedSkip = !!forId && lockedBefore && dr.locTouched !== false
    && (String(dr.place || '') !== place.value || (!!drType && kindOf(drPlan) !== kindOf(formSpot()))
      || (dr.specialRoute !== undefined && String(dr.specialRoute || '') !== specialRoute.value) || (dr.specialRisk !== undefined && String(dr.specialRisk || '') !== specialRisk.value))
  // 只改了路线、风险预案（没动地点，locTouched 为 false）的草稿：已有人报名后路线按本场的约定，草稿里改的也没有用上（12-04 第二十二轮）
  const routeLost = (box, k) => dr[k] !== undefined && String(dr[k] || '') !== box.value && (!drBase || String(dr[k] || '') !== String(drBase[k] || ''))
  const routeSkipped = !!forId && !lockedSkip && keepFirst && dr.locTouched === false
    ? [routeLost(specialRoute, 'specialRoute') && '路线', routeLost(specialRisk, 'specialRisk') && '风险预案'].filter(Boolean) : []
  // 没恢复的、换掉的都说清楚（12-04 第二十轮：原先只说第一条，老草稿标题用了现在的却只提地图位置）
  const notes = [
    lockedSkip && (keepFirst ? '这场已有人报名，场地、地点和路线按本场原来的约定，草稿里的没有用上'
      : `${placeLockedText.value}，草稿里的地点${dr.specialRoute || dr.specialRisk ? '和路线' : ''}没有用上`),
    routeSkipped.length && `这场已有人报名，路线和风险预案按本场原来的约定，草稿里改的${routeSkipped.join('和')}没有用上`,
    lockedNow && '刚有人报名了，场地和地点按本场原来的约定（草稿里的地点没有用上）',
    timeSkipped && '这场已有人报名，开始、结束时间按本场原来的约定，草稿里的时间没有用上',
    meetDropped && '草稿里的地点没记地图位置，原来的地图位置已去掉，需要的话请重新在地图上选',
    meetSkipped && '草稿里的地图位置说不清是不是给这个地点补的，没有带上，需要的话请重新补标',
    kept.length ? `草稿里的${kept.join('、')}${peopleKept ? `、名额（${dr.people} 人）` : ''}和现在不一样，可能是存草稿之后有人改过，用的是现在的，需要的话请自己改`
      : peopleKept && `草稿里的名额（${dr.people} 人）和现在（${people.value} 人）不一样，可能是存草稿之后有人改过，用的是现在的，需要的话请自己改`
  ].filter(Boolean)
  // 这张表恢复的是这一份：之后保存活动成功才清它（本机草稿期间被别处换了就不清，见 ownDraft）
  ownDraft = { gen, json: JSON.stringify(dr) }
  if (notes.length > 1) alert('已恢复草稿', notes.join('；'))
  toast(notes.length ? `已恢复草稿；${notes.join('；')}` : '已恢复草稿')
}
async function saveDraft() {
  // 场地还在读：读完会先问要不要恢复本机已有的草稿，这时存会把那份草稿悄悄盖掉
  if (venueLoading.value) return toast('可选的合作店还在读取，请稍等再存草稿')
  const gen = formGen
  const sentId = editId.value || null
  const backs = backSeq
  let prev
  try { prev = draftNow() } catch (e) { return toast(DRAFT_READ_FAIL) }
  const prevJson = JSON.stringify(prev || null)
  const held = heldHere(prevJson)
  // 同一场的草稿、却不是这张表恢复过或存下的（别的页面另存的，或打开时没能问）：也先问，不悄悄盖掉（12-04 第二十二轮）
  const foreign = !!prev && !held && (prev.editId || null) === sentId && !ownHere(gen, prevJson)
  if (prev && (held || foreign || (prev.editId || null) !== sentId)) {
    const ok = await confirm('保存草稿', held ? `本机那份草稿${draftName(prev)}还没恢复（刚才没能显示选择框），保存会用这张表的内容覆盖它。继续保存？`
      : foreign ? `本机已有一份${sentId ? '这场活动的' : '未提交的'}草稿${draftName(prev)}，这张表没有恢复过它（可能是在别处存的），保存会覆盖它。继续保存？`
        : `本机只能存一份草稿，已有的草稿${draftName(prev)}会被覆盖。继续保存？`)
    if (!ok) return
    // 确认框开着的时候换了表、回了详情（12-04 第二十二轮：回详情不换表）、或本机草稿又被别处改了：不按旧的确认覆盖（12-04 第二十一轮）
    if (gen !== formGen || s.value !== 2 || backs !== backSeq || (editId.value || null) !== sentId) return toast('已离开修改页，刚才的草稿没有保存')
    let again
    try { again = draftNow() } catch (e) { return toast(DRAFT_READ_FAIL) }
    if (JSON.stringify(again || null) !== prevJson) return toast('本机草稿刚有变化，这次没有保存，请再点一次「保存草稿」')
  }
  const n = new Date()
  try {
    // 括起来写：几条老检查按「…locTouched, locBase })」核对草稿存了哪些项
    const written = ({ ...venueDraft(), editId: editId.value || null, savedAt: `${pad2(n.getMonth() + 1)}-${pad2(n.getDate())} ${pad2(n.getHours())}:${pad2(n.getMinutes())}`,
      type: type.value, title: title.value, cover: cover.value, start: { ...start.value }, end: { ...end.value }, endUnset: endOpen(), place: place.value, people: people.value, fee: fee.value,
      productKind: productKind.value, feeKind: feeKind.value, aaFee: aaFee.value, aaNote: aaNote.value, intro: intro.value, meet: meet.value, meetAdded: addedHere(), locTouched, locBase })
    uni.setStorageSync(DRAFT, written)
    if (heldDraft && heldDraft.gen === gen) heldDraft = null
    // 记下这张表存的是哪一份：按读回来的记；读回来出错（12-04 第二十三轮）就按写进去的内容记（存储按 JSON 存，读回来是同一个样子）
    let mine
    try { mine = draftNow() } catch (e) { mine = JSON.parse(JSON.stringify(written)) }
    ownDraft = { gen, json: JSON.stringify(mine || null) }
    toast(editId.value ? '草稿已存本机，再次修改本活动时可恢复' : '草稿已存本机，下次创建活动时可恢复')
  } catch (e) {
    toast('草稿保存失败')
  }
}
const dtText = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '')
// 写请求进行中：网络慢时连点会重复创建活动、重复群发、重复审批退款
let busy = false
// 上一次保存（或群发、审批）还在路上：新的保存、修改、一键提交都先停下并说清楚，不能悄悄没反应
const BUSY_TIP = '上一个操作还没完成，请稍后再点'
const BUSY_SUBMIT = '上一个操作还没完成，这次没有提交，请稍后再点'
// 操作已经确认过了，却碰上上一个还没完成：明确说这次没执行，不能悄悄丢掉
const BUSY_SKIP = '上一个操作还没完成，这次没有执行，请稍后再点'
const once = async (fn) => {
  if (busy) return toast(BUSY_SKIP)
  busy = true
  try { return await fn() } finally { busy = false }
}
// 就地提示：点过提交才标红（和招募表同一个做法）。规则和 submit 里的几条一样，没改
const tried = ref(false)
const formErrors = () => {
  const e = {}
  if (!title.value.trim()) e.title = '请填写活动标题'
  if (!place.value) e.place = '请填写活动地点'
  if (intro.value.trim().length > INTRO_MAX) e.intro = `活动介绍最多 ${INTRO_MAX} 字`
  const feeErr = feeError(feeKind.value, fee.value, aaFee.value)
  if (feeErr) e.fee = feeErr
  if (!keepNullEnd() && !keepSpan() && whenKey(end.value) <= whenKey(start.value)) e.time = '结束时间要晚于开始时间'
  if (venueLoading.value) e.place = '可选的合作店还在读取，请稍等'
  if (venueFail.value) e.place = '可选的合作店没读到，请点「活动场地」重试'
  if (venueOn.value && !venueType.value && !venueLegacy.value) e.place = '请选择活动场地：合作店或特殊场地报备'
  if (venueOn.value && venueType.value === 'store' && !venueStore.value && !venueKept.value) e.place = venues.value.length ? '请选择合作店' : '名下没有可选的店，请改用特殊场地报备'
  if (venueOn.value && venueType.value === 'special' && (!specialRoute.value.trim() || !specialRisk.value.trim())) e.special = '特殊场地要写清路线和风险预案'
  return e
}
const aerr = computed(() => (tried.value ? formErrors() : {}))
// 2026-11-03 主人：简化提交。底部操作条上面一行不等点提交，一直写着还差哪几项（同 jobs.vue 的 todoText）；点了标红、滚到第一项。
// 都填好了写「可以提交」，点「提交发布」直接保存，不再弹「确认提交？」（原来也没有弹，这里只是把「还差什么」这一行补上）
const TODO_NAMES = { title: '活动标题', place: '活动地点', special: '路线与风险预案', intro: '活动介绍（太长了）', fee: '费用', time: '结束时间' }
const TODO_FIELDS = { title: '#af-title', place: '#af-place', special: '#af-special', intro: '#af-intro', fee: '#af-fee', time: '#af-when' }
const todoKeys = computed(() => { const e = formErrors(); return Object.keys(TODO_NAMES).filter(k => e[k]) })
const todoText = computed(() => (todoKeys.value.length ? '还差：' + todoKeys.value.map(k => TODO_NAMES[k]).join('、') + '（点这里去填）' : '必填的都填好了，可以提交'))
function showTodo() {
  if (!todoKeys.value.length) return
  tried.value = true
  scrollToField(TODO_FIELDS[todoKeys.value[0]])
}
// 结束时间空着的老活动、员工没有补录结束时间（或点了「改回不设」）：照旧空着保存，不拦（12-04 第二十轮：已报名的连介绍都改不了——
// 显示成开始时间过不了「结束要晚于开始」，补一个结束时间又被报名锁拒绝）。第二十一轮：按 endUnset 判断，不按表上显示的字猜
const keepNullEnd = () => !!editId.value && endOpen()
// 时间都没动、原来的时段本身成立：照原样保存（服务端按库里带秒的原值存，见 keepStored），不按表上只到分钟的显示拦（12-04 第二十一轮）
const keepSpan = () => !!editId.value && !!locBase && locBase.spanOk === true && !endUnset.value
  && whenText(start.value) === locBase.start && whenText(end.value) === locBase.end
async function submit() {
  if (busy) return toast(BUSY_SUBMIT)
  tried.value = true
  if (!title.value.trim()) { scrollToField('#af-title'); return toast('请填写活动标题') }
  const venueErr = formErrors()
  if (venueErr.place) { scrollToField('#af-place'); return toast(venueErr.place) }
  if (venueErr.special) { scrollToField('#af-special'); return toast(venueErr.special) }
  const introText = intro.value.trim()
  if (introText.length > INTRO_MAX) return toast(`活动介绍最多 ${INTRO_MAX} 字，现在 ${introText.length} 字，请删减后再提交`)
  const feeErr = feeError(feeKind.value, fee.value, aaFee.value)
  if (feeErr) { scrollToField('#af-fee'); return toast(feeErr) }
  // 员工改的地点被合作店接管了、还没确实告诉过他：先说清楚，看过再点保存
  if (editId.value && dropNote.gen === formGen && dropNote.list.length) {
    // 只清这张表、这个弹窗里列出的那几条（弹窗晚回时可能已经换了表，或又多了新的，见 ackDropped）
    const g = formGen, shownDrop = [...dropNote.list]
    const told = await alert('你改的地点没有用上', `${shownDrop.join('；')}。表上已经是门店的地点，看一下再点保存。`)
    if (!(told && typeof told === 'object' && told.confirm === false)) ackDropped(g, shownDrop)
    return
  }
  const nullEnd = keepNullEnd()
  if (!nullEnd && !keepSpan() && whenKey(end.value) <= whenKey(start.value)) return toast('结束时间要晚于开始时间')
  // 费用：feeKind（免费 / 收费 / AA制）+ feeYuan；AA 再带预估人均、分摊说明（服务端：免费、AA 一律不建支付单）
  const payload = {
    productKind: productKind.value, category: type.value, title: title.value.trim(), cover: cover.value, place: place.value, capacity: headcount(),
    startTime: `${start.value.date} ${start.value.time}`, endTime: nullEnd ? '' : `${end.value.date} ${end.value.time}`,
    ...feeBody(feeKind.value, fee.value, aaFee.value, aaNote.value), intro: introText
  }
  // 修改：表上的场地、地点、路线、名额是从哪一版带出来的，和表上的值同一刻记下（后面的确认框期间刷新会改 locBase）。
  // 服务端据此只保存这次真改了的，别人刚改的不会被写回去（见 locBase、KgActivityService.mergeSeen）
  if (editId.value && locBase) payload.seen = seenOf(locBase, locTouched)
  // AA 说明按表上的全文带（12-04 第二十一轮）：输入框最多 40 字，员工在框里改过就不会超过 40 字；超过的一定是从服务端带出来、员工没动过的老说明，
  // feeBody 截到 40 字等于替他删了后半段（冲突确认后基线换成了别人的说明，也不能据此当成员工改过）
  if (feeKind.value === 'aa') payload.feeIncludes = String(aaNote.value || '').trim()
  // 地图位置：选了点就带上；修改时原来有点、现在清掉了，带一对 null；都没有就不带（服务端保持不变）
  if (meet.value || hadMeet) Object.assign(payload, { meetLat: meet.value ? meet.value.latitude : null, meetLng: meet.value ? meet.value.longitude : null })
  // 场地（12-04）：合作店带门店编号（服务端核对是不是名下的店、按门店资料填地点）；特殊场地带路线、人数、风险预案，等平台核准
  if (venueOn.value && venueType.value === 'store') Object.assign(payload, { venueType: 'store', venueStoreId: venueStoreId.value })
  if (venueOn.value && venueType.value === 'special') Object.assign(payload, { venueType: 'special', specialRoute: specialRoute.value.trim(), specialPeople: headcount(), specialRisk: specialRisk.value.trim() })
  // 记下发请求时是哪张表、哪一场：确认框开着、保存途中员工可能已经去改别的活动
  const gen = formGen
  const sentId = editId.value || null
  const hides = hideSeq
  // 本机草稿是哪一份：和表上的内容（payload）同一刻记下。下面的截止确认框开着、保存途中员工可能又存了草稿，那份没提交，不能清（12-04 第二十三轮）
  const sentDraft = JSON.stringify(readDraft() || null)
  // 恢复时选择框没显示出来、还没处理的那份草稿：保存成功也留着，员工重新点「修改活动」还能恢复（12-04 第二十一轮）
  const keepHeld = heldHere(sentDraft)
  if (editId.value && d.value.activityId === editId.value) {
    // 表单里没有安全说明、报名截止：带上表上带出来的那一版原样保存（和 seen 里的一样，服务端按库里现在的保存，期间后台刚改的不会被写回去），
    // 不能因为表单没展示就把后台填的内容清空（介绍已在表单里，按表单保存）
    const a = locBase || locOf(d.value)
    payload.safetyNote = a.safetyNote || ''
    payload.deadline = a.deadline || ''
    // 开始时间提前到了原报名截止之前：原截止已经不成立，经员工确认后改成「开始前都可报名」。
    // 只在员工这次改了开始时间时问（12-04 第十九轮）：没改开始的，库里的截止本来就早于开始——表上只到分钟，同一分钟内的截止不能误判
    if (payload.deadline && payload.startTime !== a.start && payload.deadline >= payload.startTime) {
      if (!(await confirm('报名截止时间', `原报名截止时间 ${payload.deadline} 不早于新的开始时间，保存后改为「开始前都可报名」。继续保存？`))) return
      // 确认框开着的时候员工去改了别的活动（或回了列表）：这张旧表不再提交，不然会把这一场的内容交给另一场
      if (gen !== formGen || s.value !== 2 || (editId.value || null) !== sentId) return
      payload.deadline = ''
    }
  }
  await once(async () => {
    try {
      const putTick = ++detailTick
      const res = sentId ? await apiStaffEditActivity(sentId, payload) : await apiStaffCreateActivity(currentStaffStoreId(), payload)
      // 草稿只清发请求时就在的那一份（同一场、内容没变）、而且是这张表恢复过或存下的（12-04 第二十二轮，见 ownDraft）；
      // 保存途中新存的草稿（别的活动、或这场的新改动）、别的页面另存的、没处理的，都留着
      const dr = readDraft()
      if (dr && (dr.editId || null) === sentId && JSON.stringify(dr) === sentDraft && !keepHeld && ownHere(gen, sentDraft)) dropDraft()
      toast((res.data.message || '已保存') + (keepHeld ? `；本机那份没恢复的草稿还留着，需要的话重新点「${sentId ? '修改活动' : '创建活动'}」恢复` : ''))
      // 还停在这张表上才跳到保存后的详情；已经回到这一场的详情（或报名数据）就把详情换成保存后的内容，免得再次修改时带回旧字；
      // 已经去看、去改别的活动了就不打断，只提示保存好了
      // 回执的编号（见 detailTick）：保存发出之后、回执到达之前发出的读取说不准新旧，回来时要再读一次。
      // 保存途中页面上已经换上过一份保存发出之后读到的内容（mixed，那时可能已经有了新的报名）：回执不盖掉它
      // （不然刚显示的报名人数又变回 0、场地又能换了），补读一次以补读为准；补读回来前不开修改表（见 settle）
      const rt = ++detailTick
      const mixed = !!sentId && d.value.activityId === sentId && shownTick > putTick
      if (sentId) lastSaved = { id: sentId, putTick, tick: rt }
      const here = gen === formGen && s.value === 2
      const same = !!sentId && s.value !== 2 && d.value.activityId === sentId
      if (here || (same && !mixed)) showDetail(res.data, rt)
      if (here) s.value = 4
      else if (same && s.value === 3) loadData()
      else if (s.value === 1) loadList()
      if (mixed && (here || same)) settle(sentId)
    } catch (e) {
      // 别人刚改过这场活动，和这次改的不一样（服务端 mergeSeen 的 409）：读回最新的，表上留着员工改的；
      // 按读回来的这一版列出两边都改了的项（不照搬服务端那句话：那句之后可能又有人改过，表上「带出来的那一版」已前移到读回来的这一版，
      // 见 syncLocation 的 ack），员工看过再点一次保存就按他的；之后又有人改，服务端会再问一次。
      // 已经离开这张表（返回、去看别的活动）就不弹框打断，只提示那次没保存；没读到最新的（断网）不前移，说清楚、下次保存再读
      const msg = String((e && e.message) || '')
      if (sentId && /刚被别人改/.test(msg)) {
        const here = () => gen === formGen && editId.value === sentId && s.value === 2
        const left = '刚才那次修改没有保存：那场活动刚被别人改过，请重新打开再改'
        if (!here()) return toast(left)
        lastClash = null
        lastDropped = []
        // 先读回来、不前移；员工真的看到了下面这个弹窗，才把「带出来的那一版」推进到这一版（12-04 第十九轮）。
        // 弹窗没显示出来（系统弹窗失败）、保存途中页面被切到后台过、弹窗期间又换上了更新的一版：都不前移，再点保存服务端会再问一次
        const got = await refreshDetail(sentId, false, true)
        if (!here()) return toast(left)
        if (got === 'ok' && lastClash) {
          const shown = d.value
          const shownDrop = [...lastDropped]
          const r = await alert('别人刚改过这场活动', clashText(lastClash, lastDropped))
          const ok = !(r && typeof r === 'object' && r.confirm === false)
          if (ok && hides === hideSeq && here() && d.value === shown) { syncLocation(shown, true, true); ackDropped(gen, shownDrop) }
          return
        }
        return alert('别人刚改过这场活动', '这场活动刚被别人改过，但刚才没能读到最新的内容（可能是网络不好）。表上还是你改的；请检查网络后再点保存，会先读到最新的内容再请你确认。')
      }
      fail(e, '保存失败')
    }
  })
}

// ---------------- s=3 报名数据 ----------------
const stat = ref({ stats: [], channels: [], dates: [], views: [], signs: [] })
const RANGES = [['近7天', 6], ['近15天', 14], ['近30天', 29]]
const range = ref(1)
// 只认最后一次读取、且还是页面上这一场：A、B 来回切或改了时间段，晚回来的旧数字不能顶掉新的（顶掉了标题、人数是 A，群发却发给 B）。
// 换了一场先清空上一场的数字，读到之前不把 A 的数字和 B 的按钮摆在一起
const EMPTY_STAT = () => ({ stats: [], channels: [], dates: [], views: [], signs: [] })
let statSeq = 0
let statFor = 0
async function loadData() {
  const id = d.value.activityId
  if (!id) return
  const my = ++statSeq
  if (statFor !== id) { stat.value = EMPTY_STAT(); statFor = id }
  try {
    const r = (await apiStaffActivityData(id, shiftDate(todayCn(), -RANGES[range.value][1]), todayCn())).data
    if (my !== statSeq || d.value.activityId !== id) return
    stat.value = r || stat.value
  } catch (e) {
    if (my === statSeq && d.value.activityId === id) fail(e, '数据加载失败')
  }
}
async function pickActivity() {
  // 等列表、等选的时候员工离开了看板（返回详情、进了修改）：这次选择作废，不在别的屏弹菜单、不跳走
  const backs = backSeq
  const here = () => s.value === 3 && backs === backSeq
  // 从消息直接进详情再进报名数据时列表还没取过，之前这里直接提示「本店还没有活动」
  if (!listLoaded.value) await loadList()
  if (!here()) return
  const rows = data.value.rows || []
  if (!rows.length) return toast(listLoaded.value ? '本店还没有活动' : '活动列表加载失败，请稍后重试')
  const i = await pickPaged(rows.map(r => r.title), '选择活动')
  if (i >= 0 && here()) openDetail(rows[i].activityId, 3)
}
async function pickRange() {
  const i = await sheet(RANGES.map(r => r[0]))
  if (i >= 0) { range.value = i; loadData() }
}
const stats = computed(() => stat.value.stats || [])
// 「较昨日」按服务端给的变化值（+12% / -5% / +3 / 持平）定方向：涨绿色向上、跌红色向下，持平或没有对比值不画箭头。原先一律绿色向上
const deltaDir = (v) => {
  const t = String(v || '').trim()
  if (!t || t === '持平' || /^[+-]?0+(\.0+)?%?$/.test(t)) return 0
  return t.startsWith('-') ? -1 : (t.startsWith('+') ? 1 : 0)
}
const deltaStyle = (v) => (deltaDir(v) > 0 ? '' : { color: deltaDir(v) < 0 ? 'var(--k-alert)' : 'var(--k-muted)' })
// 渠道来源：时间段内没有浏览时图例只留一行「暂无浏览」，环形图画成灰环
const channels = computed(() => ((stat.value.channels || []).length ? stat.value.channels : [{ name: '暂无浏览', pct: '', num: '', color: '#DADADA' }]))
// 环形图按各渠道真实浏览量画（原先是样式里写死的一组比例，和右边的数字对不上）
const donutBg = computed(() => {
  const rows = (stat.value.channels || []).filter(c => Number(c.num) > 0)
  const total = rows.reduce((sum, c) => sum + Number(c.num), 0)
  if (!total) return '#DADADA'
  let acc = 0
  return `conic-gradient(${rows.map(c => {
    const from = acc
    acc += Number(c.num) * 100 / total
    return `${c.color} ${from.toFixed(1)}% ${acc.toFixed(1)}%`
  }).join(', ')})`
})
// 折线图宽度按屏宽算（和数据看板的 sparkW 一样）：画布 = 屏宽 − 页边距 32 − Y 轴 20 − 间距 8，再留 4px 给最右边的圆点。
// 之前写死 296，320 宽的手机上最后几个点伸出屏幕、整页能左右拖；390 宽时右边又空出一截。
// 高度和样式里 .data-body .chart__plot 的 90px 一致：之前按 112 算，0 值的点画在横轴下面 22px、压在日期上
let winW = 390
try { winW = uni.getSystemInfoSync().windowWidth || 390 } catch (e) { winW = 390 }
const W = Math.max(200, winW - 64), H = 90
const yMax = computed(() => {
  const m = Math.max(4, ...(stat.value.views || []), ...(stat.value.signs || []))
  return Math.ceil(m / 4) * 4
})
const yAxis = computed(() => [4, 3, 2, 1, 0].map(k => yMax.value * k / 4))
const toXY = (arr) => arr.map((v, i) => [arr.length > 1 ? i * (W / (arr.length - 1)) : 0, H - (v / yMax.value) * H])
const segsOf = (arr) => {
  const pts = toXY(arr); const out = []
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]
    out.push({ left: x0 + 'px', top: y0 + 'px', width: Math.hypot(x1 - x0, y1 - y0) + 'px', transform: `rotate(${Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI}deg)` })
  }
  return out
}
const ptsOf = (arr) => toXY(arr).map(([x, y]) => ({ left: (x - 3) + 'px', top: (y - 3) + 'px' }))
const viewSegs = computed(() => segsOf(stat.value.views || []))
const signSegs = computed(() => segsOf(stat.value.signs || []))
const viewPts = computed(() => ptsOf(stat.value.views || []))
const signPts = computed(() => ptsOf(stat.value.signs || []))
const xDates = computed(() => {
  const ds = stat.value.dates || []
  if (ds.length <= 5) return ds
  return [0, 1, 2, 3, 4].map(k => ds[Math.round(k * (ds.length - 1) / 4)])
})
async function exportList() {
  try {
    const m = (await apiStaffActivity(d.value.activityId)).data
    const lines = ['昵称,状态,手机号（已打码）,签到']
    ;[...(m.confirmed || []), ...(m.waiting || [])].forEach(x => lines.push([x.name, x.tag, x.phone, x.checkedIn ? '是' : '否'].join(',')))
    copy(lines.join('\n'), `已复制 ${lines.length - 1} 人的名单，可粘贴到表格`)
  } catch (e) {
    fail(e, '导出失败')
  }
}

// ---------------- s=4 详情 ----------------
const d = ref({ confirmed: [], waiting: [], refunds: [] })
// 只认最后一次打开：先点 A 再点 B，A 晚回来不能把 B 换掉（也就不会打断在 B 上点的「提交发布」）。
// 还要记下是从哪一屏、哪张表点的：回来时员工已经返回、换了屏，或者新开了表在填，就不再跳过去
// （不然刚写的字被关掉，确认框里的操作落到另一场上）
let detailSeq = 0
// 点了返回：还在路上的「打开」都作废（在报名数据里选了 B 又返回 A、再进 A 的看板，B 晚回来不能把看板切成 B）
let backSeq = 0
// 详情的先后：每发一次详情读取、收到一次保存回执，编号（detailTick）加一；页面上记着当前这份是哪一号（shownTick）。
// 同一场的读取乱序回来只认后发出的（连续两人签到，先发的刷新晚到不能把已签到人数改回去）。
// 保存发出之后、回执到达之前发出的读取，读到的可能是保存前、也可能是保存后的内容：回来时先不信它，马上再读一次（这时保存已经落地）。
// 这样晚到的旧快照不会把刚存的标题改回去，晚到的回执也不会把保存后新增的报名盖掉
let detailTick = 0
let shownTick = 0
let lastSaved = null
function judge(id, t) {
  if (lastSaved && lastSaved.id === id && t > lastSaved.putTick && t < lastSaved.tick) return 'recheck'
  return d.value.activityId === id && t < shownTick ? 'skip' : 'show'
}
function showDetail(data, t) {
  d.value = data
  shownTick = t
  // 换上的是保存回执、或回执之后发出的读取：这一场已经核实了（见 unsure）
  if (unsure && unsure === data.activityId && !(lastSaved && lastSaved.id === unsure && t < lastSaved.tick)) unsure = 0
}
// 返回 'ok' = 打开了；'stale' = 员工已经去了别处，这次作废；'fail' = 打不开
async function openDetail(id, screen) {
  const my = ++detailSeq
  const from = s.value, gen = formGen, backs = backSeq
  const live = () => my === detailSeq && s.value === from && formGen === gen && backs === backSeq
  let t = ++detailTick
  try {
    let data = (await apiStaffActivity(id)).data
    if (!live()) return 'stale'
    let how = judge(id, t)
    // 说不准新旧（recheck），页面上又不是这一场：先不打开，等再读一次（不能先摆出可能是保存前的内容——员工这时点「修改」会把旧标题带进表单）
    if (how === 'recheck' && d.value.activityId !== id) {
      t = ++detailTick
      data = (await apiStaffActivity(id)).data
      if (!live()) return 'stale'
      how = judge(id, t)
    }
    // 页面上已经是这一场（保存回执）：先留着它，随后在后台再读一次，以那次为准
    if (how === 'show' || d.value.activityId !== id) showDetail(data, t)
    s.value = screen || 4
    if (s.value === 3) loadData()
    if (how === 'recheck') settle(id)
    return 'ok'
  } catch (e) {
    if (!live()) return 'stale'
    fail(e, '活动不存在或没有权限')
    return 'fail'
  }
}
// 操作（暂停、结束、签到）之后在后台刷新那一场：不切屏，不打断员工后来点开的别的活动，也不动正在填的表；
// 页面上还是这一场才换上新内容（在修改页上也换，返回详情时状态是新的）
// 返回 'ok' = 页面上这一场已是最新（换上了，或已有更晚发出的）；'gone' = 页面已经不是这一场；'fail' = 读取失败
// ack = 员工已经知道这场刚被别人改过（保存被 409 之后读回来的），见 syncLocation
async function refreshDetail(id, ack, quiet) {
  const seq = detailSeq
  const live = () => seq === detailSeq && d.value.activityId === id
  const t = ++detailTick
  try {
    const data = (await apiStaffActivity(id)).data
    if (!live()) return 'gone'
    const how = judge(id, t)
    if (how === 'recheck') return refreshDetail(id, ack, quiet)
    if (how === 'skip') {
      // 已经换上了更晚发出的读取：按页面上那份核对（换上它的时候已经提示过，这里不再提示；保存被拦时要靠它列出冲突）
      if (s.value === 2 && editId.value === id) syncLocation(d.value, ack, true)
      return 'ok'
    }
    const editing = s.value === 2 && editId.value === id
    const wasBooked = editing && editBooked.value
    showDetail(data, t)
    if (editing && !wasBooked && editBooked.value) {
      relockVenue(data)
      // 刚有人报名：场地按约定换回以后，标题、费用等别的项照样三方核对（12-04 第十九轮：原先这里只换场地，别人刚改的标题、费用表上还是旧的，
      // 只改介绍却发出了新标题、新价格）。提示以「刚有人报名」那句为准
      syncLocation(data, ack, true)
    } else if (editing) syncLocation(data, ack, quiet)
    if (s.value === 3) loadData()
    return 'ok'
  } catch (e) {
    if (live() && s.value === 4) fail(e, '活动刷新失败，请返回列表再打开')
    return live() ? 'fail' : 'gone'
  }
}
// 页面上这一场的内容还说不准（保存回执和读取交叉了，见 judge）：记成 unsure，补读一次；补读成功换上新内容才算核实（showDetail 清掉）。
// 没核实之前不开修改表（editActivity 先补读、等它）：不然员工开表可能带进保存前的旧标题，或把刚报名的人数当成 0、场地又能换了。
// 补读失败也还是没核实，下次点「修改」再读一次
let unsure = 0
let settling = null
let editWaiting = null
const WAIT_TIP = '正在核对这场活动的最新内容，请稍等'
function settle(id) {
  unsure = id
  const mark = { id, p: refreshDetail(id) }
  settling = mark
  mark.p.then(() => { if (settling === mark) settling = null })
  return mark.p
}
// 修改途中刷新读到这场活动的最新内容（刚有人报名的那一下见 relockVenue），表上每一项三方比较（员工表上的、locBase、服务端最新的）：
// - 员工没改过的项（和 locBase 一样）跟着服务端；员工改过、服务端没变或改得一样的留着员工的；
// - 员工改过、服务端也改得不一样：表上留着员工的，locBase 不前移，保存时服务端会先问（见 mergeSeen）。
// 场地、地点、地图位置算一组（员工没动过 locTouched 就整组跟着服务端；已有人报名就按服务端：场地、地点不能再换，
// 服务端没有点时只留员工给这个地点补的点）；任何一边换了场地类型或合作店时，连同路线、风险预案算一整套。
// 路线、预案有人报名后锁着，按服务端；名额锁着（已报名的特殊场地）也按服务端，表上一起换上。
// ack = 员工已经看过这次冲突（保存被 409 之后读回来的）：locBase 整个前移到最新的一版，再点保存就按员工改的。
// 返回两边都改了、又改得不一样的项（写给员工看的话），也记在 lastClash
let lastClash = null
// 店家、小院主理人不能选场地：别人把这场换成了合作店，表上改的地点用不上了（不是「再点保存就按你的」，单独说）
let lastDropped = []
// 还没真正告诉员工的「你改的地点没用上」（toast 可能没看到、弹窗可能没显示出来）：这张表下次点保存先说清楚再保存（12-04 第二十轮）
let dropNote = { gen: -1, list: [] }
const noteDropped = (list) => {
  if (dropNote.gen !== formGen) dropNote = { gen: formGen, list: [] }
  for (const x of list) if (!dropNote.list.includes(x)) dropNote.list.push(x)
}
// 说明确实显示过：只清这张表、弹窗里列出的那几条；弹窗晚回时已经换了表、或期间又多了新的，新的留着（12-04 第二十一轮）
const ackDropped = (gen, shown) => {
  if (dropNote.gen !== gen) return
  dropNote = { gen, list: dropNote.list.filter(x => !shown.includes(x)) }
}
const clashText = (clash, dropped) => {
  const gone = dropped.length ? `${clash.length ? '另外，' : ''}${dropped.join('；')}。` : ''
  if (clash.length) return `这场活动刚被别人改过：${clash.join('；')}。表上还是你改的：要用你改的，再点一次保存；要用别人改的，请改回来再保存。${gone}`
  return dropped.length ? `这场活动刚被别人改过：${dropped.join('；')}。表上已换成最新的内容，你改的其他内容还在；看一下再点保存。`
    : '这场活动刚被别人改过，表上已换成最新的内容，你改的还在；看一下再点保存。'
}
// 场地方案：场地、地点、地图位置，加上特殊场地的路线、风险预案（合作店、普通场地没有这两项）
const PLAN_KEYS = ['venueType', 'venueStoreId', 'place', 'meet', 'specialRoute', 'specialRisk']
const planOf = (o) => ({ ...locPart(o), route: o.venueType === 'special' ? String(o.specialRoute || '') : '', risk: o.venueType === 'special' ? String(o.specialRisk || '') : '' })
const samePlan = (x, y) => sameSpot(x, y, true) && x.route === y.route && x.risk === y.risk
const kindOf = (o) => `${o.venueType || ''}|${o.venueType === 'store' ? Number(o.venueStoreId) || 0 : 0}`
// quiet = 不弹提示（刚有人报名换回约定时那句提示为准；保存被拦时由弹窗说）
function syncLocation(a, ack, quiet) {
  const srv = locOf(a)
  const base = locBase || srv
  const venue = venueOn.value || venueFail.value || venueLoading.value
  const was = { venueType: venueType.value, venueStoreId: venueStoreId.value, place: place.value, meet: meet.value, route: specialRoute.value, risk: specialRisk.value, people: people.value }
  const next = { ...base }
  const clash = [], labels = [], adopted = [], dropped = []
  const conflict = (label, say) => { clash.push(say); if (!labels.includes(label)) labels.push(label) }
  const take = (keys) => { for (const k of keys) next[k] = srv[k] }
  const mine = { ...formSpot(), specialRoute: specialRoute.value, specialRisk: specialRisk.value }
  if (venue && !editBooked.value && (kindOf(mine) !== kindOf(base) || kindOf(srv) !== kindOf(base))) {
    // 任何一边换了场地类型或合作店（12-04 第十八轮）：整套比较、整套采用（同 mergeSeen）。员工没动过就整套换成服务端的；
    // 动过、服务端也换了：表上留着员工那一整套（特殊场地的地点、路线、预案都在），不拿合作店的地点配特殊场地的路线，也不清掉员工的路线
    const changed = locTouched || !samePlan(planOf(mine), planOf(base))
    if (!changed) {
      venueType.value = srv.venueType
      venueStoreId.value = srv.venueStoreId
      place.value = srv.place
      meet.value = srv.meet
      addedMeet = null
      specialRoute.value = srv.specialRoute
      specialRisk.value = srv.specialRisk
      take(PLAN_KEYS)
    } else if (samePlan(planOf(mine), planOf(srv))) take(PLAN_KEYS)
    else {
      if (!samePlan(planOf(srv), planOf(base))) conflict('场地', `场地改成了${spotText(srv)}（表上的场地、地点、路线和风险预案还是你的一整套，再点保存会整套用你的）`)
      if (ack) take(PLAN_KEYS)
    }
  } else {
    if (!venue && srv.venueType === 'store') {
      // 店家、小院主理人不能选场地：别人把这场换成了合作店，地点跟着门店走（服务端按门店资料填），表上改的地点再保存也存不上——
      // 换成门店的地点，说清楚员工改的那个没用上（12-04 第十九轮：原先提示「再点一次保存就按你的」，保存成功了地点却是门店的）
      if (locTouched && !sameSpot(formSpot(), srv, false)) dropped.push(`场地换成了合作店「${srv.place || '门店地址'}」，地点跟着门店走，你改的地点「${place.value || '未填'}」没有用上`)
      place.value = srv.place
      meet.value = srv.meet
      addedMeet = null
      locTouched = false
      Object.assign(next, locPart(srv))
    } else if (!locTouched || editBooked.value) {
      if (venue) { venueType.value = srv.venueType; venueStoreId.value = srv.venueStoreId }
      place.value = srv.place
      // 已有人报名、服务端还没有点：员工给这个地点补的点留着。补的点被正式点取代了，就不再算员工动过（之后跟着服务端走）
      const kept = locTouched && !srv.meet && addedHere()
      if (!kept) { meet.value = srv.meet; addedMeet = null }
      locTouched = kept
      Object.assign(next, locPart(srv))
    } else if (sameSpot(formSpot(), srv, venue)) Object.assign(next, locPart(srv))
    else {
      if (!sameSpot(srv, base, venue)) conflict('地点', `地点改成了${spotText(srv)}`)
      if (ack) Object.assign(next, locPart(srv))
    }
    for (const [r, k, name] of [[specialRoute, 'specialRoute', '路线'], [specialRisk, 'specialRisk', '风险预案']]) {
      if (venueBooked.value || r.value === base[k]) { r.value = srv[k]; next[k] = srv[k] }
      else if (r.value === srv[k]) next[k] = srv[k]
      else {
        if (srv[k] !== base[k]) conflict('路线或风险预案', `${name}改成了「${srv[k]}」`)
        if (ack) next[k] = srv[k]
      }
    }
  }
  // 名额：锁着时（已报名的特殊场地）提交按服务端的报备人数（见 headcount），表上也换成它——不然报名清零、解锁以后，
  // 表上还是打开时的旧人数，只改介绍也会把新核准的人数改回去（12-04 第十八轮）
  if (peopleLocked.value || String(people.value) === String(base.capacity)) { if (srv.capacity) people.value = String(srv.capacity); next.capacity = srv.capacity }
  else if (String(people.value) === String(srv.capacity)) next.capacity = srv.capacity
  else {
    if (srv.capacity !== base.capacity) conflict('名额', `名额改成了 ${srv.capacity} 人`)
    if (ack) next.capacity = srv.capacity
  }
  // 标题、类型、封面、活动形式、时间、费用、介绍（12-04 第十八轮）：同样三方比较
  const form = formAll()
  for (const g of FORM_GROUPS) {
    const f = g.val(form), b0 = g.val(base), s0 = g.val(srv)
    // 已有人报名：时间表上改不了（见 setWhen），总按服务端的（12-04 第二十二轮）
    if (g.label === '时间' && editBooked.value) {
      if (f !== s0) { g.write(srv); adopted.push(g.label) }
      take([...g.keys, ...g.also])
      continue
    }
    if (f === b0) { if (s0 !== b0) { g.write(srv); adopted.push(g.label) } }
    else if (f !== s0 && s0 !== b0) { conflict(g.label, g.say(srv)); if (!ack) continue }
    take([...g.keys, ...(g.also || [])])
  }
  // 表上没有的两项（安全说明、报名截止）：总按最新的一版（保存时原样带上，见 submit）。
  // 别人刚设的截止不早于表上的开始时间（员工把开始提前了）：说清楚，保存时会问要不要改成「开始前都可报名」（12-04 第十九轮）
  if (srv.deadline && srv.deadline !== base.deadline && whenText(start.value) !== srv.start && srv.deadline >= whenText(start.value)) conflict('报名截止', `报名截止改成了 ${srv.deadline}，不早于表上的开始时间（保存时会请你确认）`)
  take(['safetyNote', 'deadline'])
  locBase = next
  endWasNull.value = srv.endNull
  hadMeet = !!srv.meet
  lastClash = clash
  lastDropped = dropped
  if (dropped.length) noteDropped(dropped)
  if (ack || quiet) return clash
  const tip = dropped.length ? `${dropped[0]}；你改的其他内容还在` : was.venueType !== venueType.value || was.venueStoreId !== venueStoreId.value || was.place !== place.value
    ? '这场活动的场地或地点刚被改过，表上已换成最新的；你改的其他内容还在'
    : !samePoint(was.meet, meet.value)
      ? (!meet.value ? '这场活动的地图位置刚被清除了，表上也已去掉；需要的话可以重新补标'
        : !base.meet && editBooked.value ? '这场活动刚标好了地图位置，已换成这个位置（有人报名后不能再换）；你改的其他内容还在'
          : '这场活动的地图位置刚被改过，表上已换成新的位置；你改的其他内容还在')
      : labels.length ? `这场活动的${labels.join('、')}刚被别人改过，和你改的不一样；表上还是你改的，保存时会请你确认`
        : was.route !== specialRoute.value || was.risk !== specialRisk.value ? '这场活动的路线或风险预案刚被改过，表上已换成最新的；你改的其他内容还在'
          : was.people !== people.value ? `这场活动的名额刚被改成 ${people.value} 人，表上已换成最新的；你改的其他内容还在`
            : adopted.length ? `这场活动的${adopted.join('、')}刚被改过，表上已换成最新的；你改的其他内容还在` : ''
  if (tip) toast(tip)
  return clash
}
// 修改途中刚有人报名：从这一刻起场地不能再换（服务端也拦）。表上的场地、地点、报备内容换回本场原来的约定，
// 标题等别的改动留着，并说清楚。不然表上锁住的是员工刚试选的另一家店，保存会被服务端拒绝
function relockVenue(a) {
  // 开始、结束时间也是报名人的约定（服务端也拦，滚轮也锁了）：换回本场的。原先表上留着刚改的时间，滚轮又改不回来，只能一直被拒（12-04 第二十二轮）
  const srvTime = locOf(a)
  const timeMoved = whenText(start.value) !== srvTime.start || (srvTime.endNull ? !endOpen() : endOpen() || whenText(end.value) !== srvTime.end)
  start.value = whenOf(srvTime.start)
  end.value = whenOf(srvTime.end)
  endUnset.value = srvTime.endNull
  endWasNull.value = srvTime.endNull
  if (locBase) locBase = { ...locBase, start: srvTime.start, end: srvTime.end, endNull: srvTime.endNull, spanOk: srvTime.spanOk }
  // 换工主理人 / 城市负责人：场地读取中、读取失败（重试前）也按场地模式换回，不然重试读到后锁住的还是草稿里的另一家店
  const venue = venueOn.value || venueFail.value || venueLoading.value
  const spot = true // 已有人报名的活动地点都不能改：地点、地图位置一律换回约定
  if (venue) {
    venueType.value = ['store', 'special'].includes(a.venueType) ? a.venueType : ''
    venueStoreId.value = Number(a.venueStoreId) || 0
    specialRoute.value = a.specialRoute || ''
    specialRisk.value = a.specialRisk || ''
  }
  if (spot) {
    const server = validPoint(a.meetLat, a.meetLng)
    // 员工给这个原地点补的点（同一场旧活动、地点文字没变、服务端还没有点）：有人报名后也允许补标，留着
    const keep = !server && !['store', 'special'].includes(a.venueType) && addedHere() && addedMeet.place === (a.place || '') ? meet.value : null
    place.value = a.place || ''
    meet.value = server || keep
    hadMeet = !!server
    if (!keep) addedMeet = null
    // 换回约定以后，表上只有给这个地点补的点算员工动过的
    locTouched = !!keep
    // 场地、地点、地图位置（以及锁住的路线、预案、报备人数）按这一版核对；没锁的名额照旧按员工改的那一版
    const srv = locOf(a)
    locBase = { ...(locBase || srv), ...locPart(srv), ...(venue ? { specialRoute: srv.specialRoute, specialRisk: srv.specialRisk } : {}), ...(peopleLocked.value ? { capacity: srv.capacity } : {}),
      safetyNote: srv.safetyNote, deadline: srv.deadline }
  }
  if (peopleLocked.value) people.value = String(headcount())
  if (spot || peopleLocked.value) toast(`刚有人报名了，${timeMoved ? '场地、地点和时间' : '场地和地点'}已换回本场原来的约定（有人报名后不能再换）；你改的其他内容还在`)
}
const dStats = computed(() => [
  { label: '报名', value: String(d.value.count || 0), sub: '/' + (d.value.capacity || 0) },
  { label: '已签到', value: String(d.value.checkedIn || 0) },
  { label: '候补', value: String(d.value.waitlist || 0) },
  { label: '评价', value: String(d.value.reviews || 0) }
])
const dTone = computed(() => ({ open: 'green', ongoing: 'ochre', pending: 'ochre', paused: 'ochre' }[d.value.phase] || 'gray'))
// 2026-11-03 主人：简化审核中的详情。待审核 / 被驳回只留 状态 + 驳回原因 + 修改活动 + 联系客服；审核通过（open / paused / 进行中 / 结束）才出 6 格和暂停 / 结束
const underReview = computed(() => d.value.status === 'pending' || d.value.status === 'rejected' || d.value.status === 'draft')
// 12-04 特殊场地报备：先等总部核准场地（活动是草稿），核准后再提交一次才进活动审核 / 发布
const venueApproved = computed(() => d.value.status === 'draft' && d.value.venueStatus === 'approved')
const reviewTip = computed(() => (d.value.status === 'draft'
  ? (d.value.venueStatus === 'approved' ? '特殊场地已核准，点「提交发布」就会进入活动审核。'
    : (d.value.venueStatus === 'rejected' ? `特殊场地没有核准${d.value.venueNote ? '：' + d.value.venueNote : ''}。请点「修改活动」改用合作店或改好报备内容，再提交。`
      : '特殊场地正在等总部核准，核准后会通知你，再点「提交发布」。'))
  : d.value.status === 'rejected'
  ? (d.value.auditReason ? '改好后重新提交，会再次进入审核。' : '活动被驳回了，请点「修改活动」改好后再提交，会再次进入审核。')
  : (merchantStaff.value ? '活动正在审核中，通过后这里会出现成员、签到、通知等管理功能。' : '活动正在等平台审核，通过后这里会出现成员、签到、通知等管理功能。')))
// 联系客服：小程序按钮 open-type="contact" 直接拉起微信客服（session-from 格式同 fc-kefu），网页版去客服中心
// 2026-11-03 集成：网页版的人工客服入口和 components/fc-kefu.vue 一样直接写客服中心路径（「问问题」才用 k-ai-sheet 弹层；ai-sheet 测试守着页面不再经 routes 跳整页客服）
const kefuFrom = computed(() => fabSessionFrom(experience.account && experience.account.id))
const contactSupport = () => go('/pages/notice/support')
// 场地核准后的「提交发布」：先重新读一遍详情，用总部核准时服务端存的内容直接保存一次（服务端这时按正常流程进审核 / 发布）；有要改的会停在表单上标红。
// 本机还存着这场的修改草稿时不直接提交（恢复的草稿会被立刻发出去，改过报备内容还会退回待核准）：打开修改页让人先选恢复还是丢弃，看过再点「保存修改」
// 每次等请求回来都核对这次操作还算数：没再点一次、还停在详情页、页面上还是这一场。
// 读的时候员工可能回到列表打开了另一场（详情换成了别的），旧请求回来不能把页面切回去、更不能替那一场提交
let approvedSeq = 0
async function submitApproved() {
  if (busy) return toast(BUSY_SUBMIT)
  const id = d.value.activityId
  const op = ++approvedSeq
  // 按活动编号核对，不按详情对象：同一场的后台刷新换上一份新内容，不算员工离开了（原先这样会悄悄不提交）
  const live = () => op === approvedSeq && s.value === 4 && d.value.activityId === id
  const t = ++detailTick
  let fresh
  try {
    fresh = (await apiStaffActivity(id)).data
  } catch (e) {
    if (live()) fail(e, '活动读取失败，请重试')
    return
  }
  if (!live()) return
  if (judge(id, t) === 'show') showDetail(fresh, t)
  if (!venueApproved.value) return toast('场地状态有变化，请看页面上的提示')
  const dr = readDraft()
  if (dr && (dr.editId || null) === id) return editActivity()
  // 先停在详情页读完场地，再带出表单、马上提交。不能先摆出表单再等场地：等的时候员工改了字，读完会把改到一半的内容直接发出去
  if (!(await loadVenues()) || !live()) return
  if (venueFail.value) return toast('可选的合作店没读到，请稍后再点「提交发布」')
  if (busy) return toast(BUSY_SUBMIT)
  fillForm(d.value)
  if (!venueOn.value) venueType.value = ''
  await submit()
}
// 取消活动与服务端同一条规则：要有「活动管理·审核」权限；已有报名或收费的活动要有资金权限（归谁由服务端判，这里只读 canPay）。
// 详情接口按活动所属门店给了 canAudit，优先用它；没有时按当前门店的权限表
const canAuditAct = computed(() => (d.value.canAudit != null ? !!d.value.canAudit : staffCan('activities', 'audit')))
const canPayAct = computed(() => d.value.canPay != null ? !!d.value.canPay : staffCan('activities', 'pay'))
const canCancel = computed(() => canAuditAct.value && (canPayAct.value || (!(Number(d.value.feeFen) > 0) && !(Number(d.value.count) > 0))))
const cancelTip = computed(() => {
  if (canCancel.value) return '如遇突发情况，可快速发起通知或取消流程，保障成员安全。'
  return canAuditAct.value ? '如遇突发情况，可快速发起现场通知；取消已有报名或收费的活动需要活动支付权限。'
    : '如遇突发情况，可快速发起现场通知；取消活动需要活动审核权限。'
})
// 操作绑定点按钮时页面上的那一场：确认、填原因的时候详情被换成了别的活动，就不执行，说清楚
const MOVED_TIP = '页面上的活动已经换了，这次没有执行，请重新操作'
async function doAction(action, tip, needReason) {
  // 上一个操作还没完成：先说清楚，不弹确认框（原先确认后悄悄丢掉）
  if (busy) return toast(BUSY_TIP)
  const id = d.value.activityId
  if (tip && !(await confirm('活动操作', tip))) return
  let reason
  if (needReason) {
    reason = await prompt('原因', { placeholder: '会通知所有报名的人' })
    if (reason === null) return
    if (!reason) return toast('请填写原因')
  }
  if (d.value.activityId !== id) return toast(MOVED_TIP)
  await once(async () => {
    try {
      toast((await apiStaffActivityAction(id, action, reason)).msg)
      refreshDetail(id)
    } catch (e) {
      fail(e, '操作失败')
    }
  })
}
async function broadcast(preset) {
  if (busy) return toast(BUSY_TIP)
  const id = d.value.activityId
  const text = await prompt('现场通知', { value: preset || '', placeholder: '会发到活动群并逐个通知已确认成员' })
  if (!text) return
  if (d.value.activityId !== id) return toast(MOVED_TIP)
  await once(async () => {
    try {
      toast((await apiStaffActivityBroadcast(id, text)).msg)
    } catch (e) {
      fail(e, '发送失败')
    }
  })
}
// 2026-11-03 主人：「活动群聊」「成员管理」合到一起 —— 单独一页，最上面大按钮进活动群，下面是成员名单（私信 / 电话）和退款审批
const openMembers = () => go('/pages/staff/activity-members?id=' + d.value.activityId)
async function checkinMenu() {
  const id = d.value.activityId
  const i = await sheet(['输入参与者的签到码', '出示签到二维码'])
  if (i >= 0 && d.value.activityId !== id) return toast(MOVED_TIP)
  if (i === 0) {
    if (busy) return toast(BUSY_TIP)
    const code = await prompt('签到', { placeholder: '参与者出示的 6 位签到码' })
    if (!code) return
    if (d.value.activityId !== id) return toast(MOVED_TIP)
    await once(async () => {
      try {
        toast((await apiStaffActivityCheckin(id, code)).msg)
        refreshDetail(id)
      } catch (e) {
        fail(e, '签到失败')
      }
    })
  }
  // 2026-11-03 主人：「出示二维码失效，生成失败」。改成单独一页：微信小程序码按当前版本生成，生成不出来就给普通二维码 + 6 位活动签到码，现场不会卡住
  if (i === 1) go('/pages/community/activity-checkin?mode=staff&id=' + d.value.activityId + '&title=' + encodeURIComponent(d.value.title || ''))
}
// 「修改活动」：带出详情，再问本机草稿要不要恢复（恢复了就停在修改页，看过再保存）
async function editActivity() {
  // 上一次保存还在路上：详情可能还是保存前的，这时开表、再保存会把刚改的字改回去
  if (busy) return toast(BUSY_TIP)
  // 这一场还没核实（见 unsure）：先补读（上次补读失败的这次再读），读回来再开表。
  // 等的时候员工离开了这一屏、换了一场、进了别的页面（成员管理等）就不开；同一场等的时候再点只提示，不重复开表；别的场照常开
  const id = d.value.activityId
  if (unsure && unsure === id) {
    // 同一场已经在等：这次点击接着等同一次读取，按这次点击算（切到后台、返回列表再开回来又点了一下，读回来照常开表）
    const here = () => ({ hides: hideSeq, from: s.value, backs: backSeq })
    if (editWaiting && editWaiting.id === id) { Object.assign(editWaiting, here()); return toast(WAIT_TIP) }
    const wait = { id, ...here() }
    if (!settling || settling.id !== id) settle(id)
    toast(WAIT_TIP)
    editWaiting = wait
    try { while (settling && settling.id === id) await settling.p } finally { if (editWaiting === wait) editWaiting = null }
    if (s.value !== wait.from || d.value.activityId !== id || wait.backs !== backSeq || wait.hides !== hideSeq) return
    if (unsure === id) return toast('活动刷新失败，请稍后再点「修改活动」，或返回列表再打开')
    if (busy) return toast(BUSY_TIP)
  }
  const gen = await fillEdit()
  // 读场地的时候员工离开了这张表、或者又开了别的表：不弹草稿
  if (gen && gen === formGen && s.value === 2) await offerDraft(editId.value)
}
// 返回这张表的编号（formGen）；读场地期间表被换掉了返回 0
async function fillEdit() {
  fillForm(d.value)
  const gen = formGen
  if (!(await loadVenues()) || gen !== formGen) return 0
  if (!venueOn.value && !venueFail.value) venueType.value = ''
  return gen
}
// 把详情带进修改表单（同步，不等任何请求）。每开一次表（新建、修改）formGen 加一：保存、读场地的响应回来时据此判断还是不是这张表
let formGen = 0
function fillForm(a) {
  formGen++
  editId.value = a.activityId
  type.value = a.category || '其他'
  title.value = a.title
  cover.value = a.img || ''
  const st = String(a.startTime || '').replace('T', ' ')
  const et = String(a.endTime || a.startTime || '').replace('T', ' ')
  start.value = { date: st.slice(0, 10), time: st.slice(11, 16) }
  end.value = { date: et.slice(0, 10), time: et.slice(11, 16) }
  endUnset.value = !a.endTime
  endWasNull.value = !a.endTime
  place.value = a.place || ''
  meet.value = validPoint(a.meetLat, a.meetLng)
  hadMeet = !!meet.value
  addedMeet = null
  locTouched = false
  locBase = locOf(a)
  people.value = String(a.capacity || 20)
  productKind.value = a.productKind === 'travel' ? 'travel' : 'activity'
  feeKind.value = feeKindOf(a)
  fee.value = yuanText(a.feeFen)
  aaFee.value = yuanText(a.aaFen)
  aaNote.value = feeKind.value === 'aa' ? (a.feeIncludes || '') : ''
  endTouched = true
  intro.value = a.intro || ''
  editingIntro.value = false
  tried.value = false
  venueType.value = ['store', 'special'].includes(a.venueType) ? a.venueType : ''
  venueStoreId.value = Number(a.venueStoreId) || 0
  specialRoute.value = a.specialRoute || ''
  specialRisk.value = a.specialRisk || ''
  draftPlaceKept.value = false
  s.value = 2
}
// 2026-11-03 主人：合并成 6 格。「修改活动」打开整张修改表（封面也在里面换），原来「相册管理」只能换封面、没有别的相册功能，所以没丢东西
const actions = computed(() => [
  { icon: 'users-round', title: groupChatEnabled.value ? '成员与群聊' : '成员管理', sub: groupChatEnabled.value ? (canPayAct.value ? '名单、进群、退款' : '名单、进群') : (canPayAct.value ? '名单、退款' : '成员名单'), run: openMembers },
  { icon: 'scan-qr-code', title: '签到管理', sub: '签到码 / 二维码', run: checkinMenu },
  { icon: 'volume-2', title: '现场通知', sub: '发送通知', run: () => broadcast() },
  { icon: 'square-pen', title: '修改活动', sub: '封面、时间、介绍', run: editActivity },
  { icon: 'message-square-text', title: '评价收集', sub: '回收评价', run: () => go(R.staffReviews) },
  { icon: 'chart-pie', title: '数据看板', sub: '活动数据', run: () => { s.value = 3; loadData() } }
])
const onAction = (g) => g.run()
async function weatherFlow() {
  const id = d.value.activityId
  // 「取消活动」与详情底部的取消入口同一条权限规则，没权限的角色不出现这一项
  const i = await sheet(['通知成员：活动改期', '通知成员：注意防雨 / 防晒', ...(canCancel.value ? ['取消活动（全员通知）'] : [])])
  if (i >= 0 && d.value.activityId !== id) return toast(MOVED_TIP)
  if (i === 0) broadcast('因天气原因，活动改期，新时间稍后在群里通知，请留意。')
  if (i === 1) broadcast('出发前请查看天气预报，注意防雨 / 防晒，穿防滑鞋。')
  if (i === 2) doAction('cancel', '取消后会通知所有报名的人，在线支付的报名费转为退款待审批。确认取消？', true)
}
const pauseLabel = computed(() => (d.value.status === 'paused' || d.value.status === 'closed' ? '恢复报名' : '暂停报名'))
const togglePause = () => (d.value.status === 'paused' || d.value.status === 'closed'
  ? doAction('resume', '恢复接受报名？') : doAction('pause', '暂停后可随时恢复。确认暂停报名？'))
const endActivity = () => doAction('end', '确认活动已结束？结束后不能恢复。')
const cancelActivity = () => doAction('cancel', '取消后会通知所有报名的人，在线支付的报名费转为退款待审批。确认取消？', true)
// 之前除列表外一律回列表：从详情「修改活动」「数据看板」进去的修改页 / 报名数据，返回丢了刚才的详情。
// 现在这两屏回详情；直接打开的那一屏（landing）回来源页
const onBack = () => {
  approvedSeq++ // 点了返回：还没发出去的一键「提交发布」作废
  backSeq++ // 还在路上的「打开活动」也作废
  if (typeSheet.value) { typeSheet.value = false; return }
  if (s.value === 1 || s.value === landing) return back()
  if (d.value.activityId && (s.value === 3 || (s.value === 2 && editId.value === d.value.activityId))) s.value = 4
  else s.value = 1
}
</script>

<style scoped lang="scss">
/* 创建活动（s=2）的样式在 ./form-clean.scss，和招募、新增房源、线上任务发布共用 */
@import './form-clean.scss';
.paste-action { margin: 8px 0 0 auto; padding: 0 16px; border-radius: 8px; background: var(--k-red-soft); color: var(--k-red-deep); font-size: 14px; line-height: 44px; }
.paste-action::after { border: 0; }
/* 2026-11-17 改版「小而精」（活动列表、报名数据、活动详情）：浅灰底、页边距 12；活动一条一张白卡（12 圆角、不描边），状态和审核结果是浅底小标签；
   搜索框、下拉都是白色胶囊；数字格、天气条、提示都是白卡。详情里的 6 格（112 高、字 17）和审核中的两个大按钮（52 高）是 2026-11-03 给年纪大的人定的，没动 */
.act :deep(.k-button) { border-radius: 999px; }
.act > .k-body { padding-left: 12px; padding-right: 12px; }
.pad-both { padding-bottom: calc(150px + var(--k-safe-bottom)); }
/* 底栏 2026-11-17 起是 50 高：操作条贴着它，中间不留缝；下边多留 10，让开底栏中间凸起来的「发布」圆钮（凸出 16） */
.act-bar { position: fixed; left: 0; right: 0; bottom: calc(50px + var(--k-safe-bottom)); z-index: 49; padding: 8px 12px 18px; background: var(--k-paper); display: flex; gap: 10px; }
/* 11-18 词典「底部操作条」：白底 + 顶上一条发丝线 */
.act-bar::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1px; background: var(--k-line); transform: scaleY(.5); }

.sec { display: block; font-family: var(--k-sans); font-weight: 700; font-size: 15px; line-height: 22px; }
.k-mt6 { margin-top: 6px; } .k-mt10 { margin-top: 10px; } .k-mt14 { margin-top: 14px; }
.k-gap2 { gap: 2px; } .k-gap5 { gap: 5px; } .k-gap14 { gap: 14px; }
.k-baseline { align-items: baseline; }

/* s1 */
.search-row { display: flex; align-items: center; gap: 10px; padding: 8px 12px 4px; }
.search { flex: 1; display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border-radius: 999px; background: var(--k-paper); }
.search input { flex: 1; min-width: 0; font-size: 13px; height: 34px; }
.tabs { display: flex; align-items: center; padding: 0 12px; }
/* 11-18 词典「页签」：行高 40、14 号，未选灰 400、选中墨色 600，下面 16×3 的暖棕短条 */
.tabs__item { position: relative; flex: 1; height: 40px; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 400; color: var(--k-muted); }
.tabs__item.active { color: var(--k-ink); font-weight: 600; }
.tabs__item.active::after { content: ""; position: absolute; left: 50%; bottom: 4px; width: 16px; height: 3px; margin-left: -8px; background: var(--k-red); border-radius: 2px; }
.pills { display: flex; gap: 6px; padding: 4px 12px 2px; }
.pill { display: flex; align-items: center; gap: 4px; height: 28px; padding: 0 12px; border-radius: 999px; background: var(--k-paper); font-size: 12px; color: var(--k-ink2); }
.list { padding: 0 12px; }
.item { display: flex; gap: 10px; margin-top: 8px; padding: 10px; border-radius: 12px; background: var(--k-paper); }
.item__img { width: 60px; height: 84px; border-radius: 8px; flex: 0 0 auto; background: var(--k-paper2); }
.tag { display: inline-flex; align-items: center; height: 17px; padding: 0 5px; border-radius: 4px; background: #F5F1EB; color: var(--k-ink2); font-size: 10px; font-weight: 500; flex: 0 0 auto; }
.tag--green { background: var(--k-green-soft); color: var(--k-green); }
.tag--ochre { background: var(--k-ochre-soft); color: var(--k-ochre-deep); }
.tag--gray { background: #F5F1EB; color: var(--k-muted); }
.item__title { font-family: var(--k-sans); font-weight: 600; font-size: 14px; line-height: 20px; flex: 1; min-width: 0; }
.item__meta { display: flex; align-items: center; gap: 8px; margin-top: 3px; font-size: 11px; color: var(--k-muted); }
.vline { width: 1px; height: 10px; background: var(--k-line2); }
.item__line { display: flex; align-items: center; gap: 5px; margin-top: 4px; font-size: 12px; line-height: 17px; color: var(--k-ink2); }
.item__price { margin-left: 12px; font-weight: 600; color: var(--k-red-deep); }
.item__src { flex-shrink: 0; }
.item__owner, .item__place { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.item__place { flex: 1; margin-right: 8px; }
.audit { flex-shrink: 0; height: 17px; padding: 0 5px; display: flex; align-items: center; border-radius: 4px; font-size: 10px; font-weight: 500; }
.audit--green { color: var(--k-green); background: var(--k-green-soft); }
.audit--ochre { color: var(--k-ochre-deep); background: var(--k-ochre-soft); }
.audit--gray { color: var(--k-muted); background: #F5F1EB; }

/* s2 */
.fc-count.k-alert { color: var(--k-alert); }
/* 2026-11-03 简化：底部「还差什么」一行（同 jobs.vue）；这一行可能折两行，表单底部多留 20 */
.fc-bar__todo { display: flex; align-items: center; justify-content: center; min-height: 44px; margin-top: -8px; padding: 0 4px; font-size: 14px; line-height: 20px; text-align: center; color: var(--k-red-deep); }
.fc-bar__todo--err { color: var(--k-alert); }
.fc-bar__todo--ok { color: var(--k-muted); }
.fc-form { padding-bottom: calc(128px + var(--k-safe-bottom)); }

/* s3 */
.select { display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 999px; background: var(--k-paper); font-size: 12px; color: var(--k-ink2); }
.select--date { flex: 0 0 auto; }
.select--act { flex: 1; min-width: 0; }
.stats { display: flex; gap: 8px; }
.stat { flex: 1; min-width: 0; padding: 12px 10px 10px; border-radius: 12px; background: var(--k-paper); display: flex; flex-direction: column; gap: 5px; }
.stat__label { font-size: 11px; color: var(--k-muted); }
.stat__num { font-family: var(--k-sans); font-weight: 700; font-size: 18px; line-height: 1.1; font-variant-numeric: tabular-nums; }
.stat__delta { font-size: 11px; color: var(--k-green); }
.donut { width: 90px; height: 90px; border-radius: 50%; flex: 0 0 auto; background: conic-gradient(#4E8FC4 0 42%, #73B3DA 42% 67%, #9ED0E4 67% 85%, #B9B9B9 85% 95%, #DADADA 95% 100%); display: flex; align-items: center; justify-content: center; }
.donut__hole { width: 54px; height: 54px; border-radius: 50%; background: var(--k-paper); }
.legend { padding-left: 8px; display: flex; flex-direction: column; gap: 3px; }
.legend__row { display: flex; align-items: center; gap: 8px; font-size: 13px; height: 18px; }
.legend__dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
.legend__name { width: 76px; }
.legend__pct { width: 40px; text-align: center; }
.legend__num { flex: 1; text-align: right; }
.chart { display: flex; gap: 8px; margin-top: 12px; height: 112px; }
.chart__y { width: 20px; display: flex; flex-direction: column; justify-content: space-between; text-align: right; font-size: 12px; color: var(--k-muted); line-height: 1; margin-top: -6px; margin-bottom: -6px; }
.chart__plot { position: relative; flex: 1; min-width: 0; height: 112px; }
.chart__grid { position: absolute; left: 0; right: 0; height: 0; border-top: 1px dashed var(--k-line2); }
.chart__axis { position: absolute; left: 0; top: 0; bottom: 0; width: 1px; background: var(--k-line2); }
.seg { position: absolute; height: 2px; transform-origin: 0 50%; border-radius: 1px; }
.seg--blue { background: #4E8FC4; }
.seg--green { background: var(--k-green); }
.pt { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: var(--k-paper); border: 1.5px solid; }
.pt--blue { border-color: #4E8FC4; }
.pt--green { border-color: var(--k-green); }
.chart__x { display: flex; justify-content: space-between; padding-left: 20px; margin-top: 8px; font-size: 12px; color: var(--k-muted); }
.sums { align-items: stretch; }
.sum { flex: 1; min-width: 0; border-radius: 12px; background: var(--k-paper); display: flex; }
.sum--pair { flex: 2; }
.sum__cell { flex: 1; min-width: 0; padding: 14px 16px; display: flex; flex-direction: column; }
.sum__cell--line { border-left: 1px solid var(--k-line); }
.sum__label { font-family: var(--k-sans); font-weight: 600; font-size: 13px; margin-bottom: 6px; }
.sum__num { font-family: var(--k-sans); font-weight: 700; font-size: 18px; line-height: 1; font-variant-numeric: tabular-nums; }
.btn-export { flex: 0 0 auto; }

/* s4 */
.d-cover { width: 92px; height: 108px; border-radius: 8px; flex: 0 0 auto; }
.d-title { display: block; font-family: var(--k-sans); font-weight: 700; font-size: 16px; line-height: 22px; margin-top: 6px; }
.d-line { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 13px; color: var(--k-ink2); }
.d-stats { display: flex; border-radius: 12px; background: var(--k-paper); }
.d-stat { flex: 1; min-width: 0; height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
.d-stat.line { border-left: 1px solid var(--k-line); }
.d-stat__label { font-size: 11px; color: var(--k-muted); }
.d-stat__num { font-family: var(--k-sans); font-weight: 700; font-size: 18px; line-height: 1.1; }
.d-stat__sub { font-size: 11px; color: var(--k-muted); margin-left: 1px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); border-radius: 12px; background: var(--k-paper); overflow: hidden; }
.grid__cell { height: 112px; padding: 0 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; }
.grid__cell--r { border-right: 1px solid var(--k-line); }
.grid__cell--b { border-bottom: 1px solid var(--k-line); }
.grid__title { font-family: var(--k-sans); font-weight: 600; font-size: 17px; margin-top: 6px; }
.grid__sub { font-size: 13px; color: var(--k-muted); }
.weather { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 12px; background: var(--k-paper); }
.weather__text { font-size: 13px; line-height: 1.6; color: var(--k-ink2); white-space: pre-line; }
.weather__btn { height: 28px; padding: 0 12px; display: flex; align-items: center; border: 1px solid var(--k-red-line); border-radius: 999px; color: var(--k-red-deep); font-size: 12px; font-weight: 500; flex: 0 0 auto; }
.tips { padding: 12px; border-radius: 12px; background: var(--k-paper); }
.tips__title { display: block; font-family: var(--k-sans); font-weight: 600; font-size: 14px; }
.tips__text { display: block; margin-top: 6px; font-size: 13px; color: var(--k-muted); line-height: 1.6; }
.tips__text:first-child { margin-top: 0; }
.fc-note--link { color: var(--k-red-deep); font-weight: 600; }
.tips__link { font-family: var(--k-sans); font-weight: 600; font-size: 13px; color: var(--k-red-deep); }
.btn-pause { width: 134px; }
/* 2026-11-03 简化：审核中的详情只有「修改活动」「联系客服」两个大按钮（52 高，老年用户点得准）；小程序 button 要去掉自带的边和内距 */
.rv-btns { display: flex; gap: 12px; }
.rv-btn { flex: 1; min-width: 0; height: 52px; margin: 0; padding: 0; border-radius: 12px; background: var(--k-red-deep); color: var(--k-paper); display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 17px; font-weight: 600; line-height: 1; }
.rv-btn::after { border: 0; }
.rv-btn--ghost { background: var(--k-paper2); color: var(--k-ink); }
.data-body .stat{padding:8px}.data-body .donut{width:78px;height:78px}.data-body .donut__hole{width:47px;height:47px}.data-body .chart{height:90px;margin-top:8px}.data-body .chart__plot{height:90px}.data-body .chart__x{margin-top:5px}.data-body .k-mt16{margin-top:8px}.data-body .sum__cell{padding:9px 12px}.data-body .act-bar{padding-top:8px}
/* 11-18：「渠道来源」「报名趋势」两段收进一张白卡（上面的数字格、下面的汇总也是白卡，页面层次不再断开）；中间那条通栏分隔线不再画，卡与卡间距 8 */
.data-body .k-divider { height: 0; margin-top: 0; background: transparent; }
.data-card { margin-top: 8px; padding: 12px; border-radius: 12px; background: var(--k-paper); }
.data-card > .sec:first-child { margin-top: 0; }
/* 折线图的画布宽度是脚本按「屏宽 − 64」算的（页边距 12×2 + Y 轴 20 + 间距 8 + 右边留 4）：卡片左右各多了 12 的内边距，
   图和日期行左右各往外让 8，画布宽度和原来一样，最右边的点不会伸出去 */
.data-card .chart, .data-card .chart__x { margin-left: -8px; margin-right: -8px; }
/* 「发布内容」这一栏的名字没套 fc-label，和下面的分段选项贴在一起：补上和其他栏一样的 10 间距（字号不变） */
.fc-field > .fc-label__t { display: block; margin-bottom: 10px; }
/* 12-04 合作店场地：选好门店后带出的地址、联系人、专属价 */
.venue-card { padding-top: 0; }
.venue-card__row { display: flex; gap: 12px; padding: 3px 0; font-size: 14px; line-height: 22px; }
.venue-card__k { flex: 0 0 72px; color: var(--k-muted); }
.venue-card__v { flex: 1; min-width: 0; color: var(--k-ink); overflow-wrap: anywhere; }
.venue-card__perk { display: block; margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-green-soft); color: var(--k-green); font-size: 12px; line-height: 18px; }
</style>
