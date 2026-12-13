import { defineComponent, ref, computed, onMounted } from '/vendor/vue.js'
import { api } from '../api.js'
import { session } from '../store.js'
import { navigate } from '../router.js'
import { Icon } from '../ui.js'

const FEATURES = [
  { label: '完整 BP 禁选流程', free: true, pro: true },
  { label: '阵容揭晓画面', free: true, pro: true },
  { label: '赛间倒计时与过渡画面', free: true, pro: true },
  { label: '可创建房间数', free: '1 个', pro: '5 个' },
  { label: '同时进行的直播', free: '1 路', pro: '不限' },
  { label: '赛事中心（战队 / 赛程 / 积分榜）', free: true, pro: true },
  { label: '上传队徽与赛事标识', free: false, pro: true },
  { label: '自定义 BP 背景（图片 / 视频）', free: false, pro: true },
  { label: '自定义组件配色', free: false, pro: true },
  { label: '赛后数据、首发阵容等扩展场景', free: false, pro: true },
  { label: '赛事级深度定制', free: false, pro: false }
]

export default defineComponent({
  name: 'PricingView',
  components: { Icon },
  setup() {
    const plans = ref([])
    const term = ref('month')

    onMounted(async () => {
      try { plans.value = await api.plans() } catch { /* ignore */ }
    })

    const money = (cents) => (cents ? (cents / 100).toFixed(0) : '0')
    const licLabel = computed(() => session.user?.license?.tierLabel || '免费版')
    const go = (path) => navigate(path)

    return { plans, term, FEATURES, money, licLabel, go }
  },
  template: `
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Pricing</div>
        <h1>版本与定价</h1>
        <p>授权按版本与时长签发，激活后立即生效。价格用于对照，实际以销售方报价为准。</p>
      </div>
      <span class="tag tag-ok"><Icon name="check" :size="11" /> 当前：{{ licLabel }}</span>
    </div>

    <div class="row" style="gap:10px;margin-bottom:18px">
      <button class="btn btn-primary" @click="go('/console/license')">
        <Icon name="lock" :size="14" /> 去激活授权码
      </button>
    </div>

    <div class="callout" style="margin-bottom:22px">
      <Icon name="alert" :size="15" class="ic" />
      <span>
        授权码由运营方签发，在「我的授权」页激活。新账号默认获得 14 天专业版试用，
        到期后自动降为免费版。房间数上限随授权变化，已有房间不会被删除。
      </span>
    </div>

    <div class="grid g3" style="margin-bottom:26px">
      <div class="price-card">
        <div>
          <div class="p-name">免费版</div>
          <div class="p-desc">适合个人练习与小规模娱乐赛</div>
        </div>
        <div class="p-amount">¥0<small>/ 永久</small></div>
        <ul>
          <li><Icon name="check" :size="14" /> 1 个房间 + 体验房间</li>
          <li><Icon name="check" :size="14" /> 完整 BP 流程</li>
          <li><Icon name="check" :size="14" /> 单路直播输出</li>
          <li class="off"><Icon name="x" :size="14" /> 不支持多场并行</li>
        </ul>
      </div>

      <div class="price-card featured">
        <div>
          <div class="p-name">专业版</div>
          <div class="p-desc">适合校赛、城市联赛的日常转播</div>
        </div>
        <div class="p-amount">¥109<small>/ 月起</small></div>
        <ul>
          <li><Icon name="check" :size="14" /> 5 个房间并行</li>
          <li><Icon name="check" :size="14" /> 不限同时直播路数</li>
          <li><Icon name="check" :size="14" /> 队徽、背景、配色自定义</li>
          <li><Icon name="check" :size="14" /> 场景编辑器全开</li>
        </ul>
      </div>

      <div class="price-card">
        <div>
          <div class="p-name">赛事定制</div>
          <div class="p-desc">需要专属画面与接口对接的正式赛事</div>
        </div>
        <div class="p-amount">面议</div>
        <ul>
          <li><Icon name="check" :size="14" /> 专属视觉与包装</li>
          <li><Icon name="check" :size="14" /> 赛后数据、首发阵容场景</li>
          <li><Icon name="check" :size="14" /> 赛事系统接口对接</li>
          <li><Icon name="check" :size="14" /> 现场保障与培训</li>
        </ul>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3><span class="dot"></span>能力对照</h3></div>
      <div class="card-body" style="padding:0">
        <table class="table">
          <thead>
            <tr>
              <th style="padding-left:20px">功能</th>
              <th style="text-align:center">免费版</th>
              <th style="text-align:center">专业版</th>
              <th style="text-align:center">赛事定制</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in FEATURES" :key="f.label">
              <td style="padding-left:20px">{{ f.label }}</td>
              <td style="text-align:center">
                <span v-if="f.free === true" style="color:var(--gold)"><Icon name="check" :size="15" /></span>
                <span v-else-if="f.free === false" style="color:var(--ink-4)"><Icon name="x" :size="15" /></span>
                <span v-else class="tag">{{ f.free }}</span>
              </td>
              <td style="text-align:center">
                <span v-if="f.pro === true" style="color:var(--gold)"><Icon name="check" :size="15" /></span>
                <span v-else-if="f.pro === false" style="color:var(--ink-4)"><Icon name="x" :size="15" /></span>
                <span v-else class="tag">{{ f.pro }}</span>
              </td>
              <td style="text-align:center">
                <span v-if="f.pro === false" class="tag tag-gold">按需</span>
                <span v-else style="color:var(--gold)"><Icon name="check" :size="15" /></span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:20px" v-if="plans.length">
      <div class="card-head">
        <h3><span class="dot"></span>专业版时长参考</h3>
      </div>
      <div class="card-body" style="padding:0">
        <table class="table">
          <thead>
            <tr><th style="padding-left:20px">时长</th><th>参考价</th><th>折算</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in plans.filter(x => x.priceCents > 0)" :key="p.code">
              <td style="padding-left:20px">{{ p.label.replace('专业版 · ', '') }}</td>
              <td class="mono gold">¥{{ money(p.priceCents) }}</td>
              <td class="dim">约 ¥{{ (p.priceCents / 100 / p.days).toFixed(1) }} / 天</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>`
})
