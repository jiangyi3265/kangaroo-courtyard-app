<template>
  <view class="hc-rewards">
    <view class="hc-rewards__head">
      <text class="hc-rewards__title">播放量奖励</text>
      <text>提交满 7 天后核验</text>
    </view>
    <view class="hc-rewards__grid">
      <view v-for="tier in tiers" :key="tier.playsWan" class="hc-rewards__tier">
        <text>播放破 {{ tier.playsWan }} 万</text>
        <text class="hc-rewards__amount">{{ tier.yuan }}<text class="hc-rewards__unit">元</text></text>
      </view>
    </view>
  </view>
</template>

<script setup>
const tiers = [
  { playsWan: 1, yuan: 50 },
  { playsWan: 2, yuan: 100 },
  { playsWan: 4, yuan: 260 },
  { playsWan: 5, yuan: 300 },
  { playsWan: 8, yuan: 400 },
  { playsWan: 10, yuan: 500 },
  { playsWan: 20, yuan: 700 },
  { playsWan: 30, yuan: 800 },
  { playsWan: 50, yuan: 1000 }
]
</script>

<style scoped>
.hc-rewards {
  margin-bottom: 8px;
  padding: 10px 12px 4px;
  border-radius: 12px;
  background: var(--k-ochre-soft);
  color: var(--k-ink2);
  font-size: 12px;
  line-height: 1.45;
}
.hc-rewards__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 8px;
  padding-bottom: 8px;
}
.hc-rewards__title { color: var(--k-ink); font-size: 15px; font-weight: 600; }
.hc-rewards__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  font-variant-numeric: tabular-nums;
}
.hc-rewards__tier {
  padding: 7px 0;
  text-align: center;
  border-top: 1px solid rgba(138, 90, 28, .15);
}
.hc-rewards__amount {
  display: block;
  color: var(--k-ochre-deep);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
}
.hc-rewards__unit { margin-left: 2px; font-size: 12px; font-weight: 500; }
</style>
