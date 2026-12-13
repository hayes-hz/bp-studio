import { defineComponent, ref, computed, onMounted } from '/vendor/vue.js'
import { api } from '../api.js'
import { session } from '../store.js'
import { Icon, toast, fmtTime } from '../ui.js'

const TIER_HINT = {
  free: '仅 1 个房间，适合个人试用',
  pro: '5 个房间，适合校赛与城市联赛',
  team: '20 个房间，适合多导播协同的常规赛',
  ent: '100 个房间，含赛事定制与现场支持'
}

export default defineComponent({
  name: 'LicenseView',
  components: { Icon },
  setup() {
    const keyInput = ref('')
    const busy = ref(false)
    const tiers = ref([])
    const trialDays = ref(14)
    const loading = ref(true)

    const lic = computed(() => session.user?.license || {})
    const isAdmin = computed(() => session.user?.role === 'admin')
    const sourceText = computed(() => ({
      admin: '管理员',
      license: '已激活',
      trial: '试用中',
      free: lic.value.expired ? '已过期' : '免费版'
    }[lic.value.source] || '免费版'))

    const badgeClass = computed(() => {
      if (lic.value.source === 'license' || lic.value.source === 'admin') return 'tag-ok'
      if (lic.value.source === 'trial') return 'tag-gold'
      return 'tag-red'
    })

    const expiring = computed(() =>
      lic.value.source !== 'admin' && lic.value.daysLeft !== null && lic.value.daysLeft <= 7
    )

    async function refresh() {
      loading.value = true
      try {
        const r = await api.license()
        tiers.value = r.tiers
        trialDays.value = r.trialDays
        if (session.user) session.user.license = r.license
      } catch (e) {
        toast(e.message, 'err')
      } finally {
        loading.value = false
      }
    }

    async function activate() {
      const key = keyInput.value.trim()
      if (!key) return toast('请填写授权码', 'err')
      busy.value = true
      try {
        const r = await api.activateLicense(key)
        session.user = r.user
        keyInput.value = ''
        toast(`激活成功，有效期延长 ${r.addedDays} 天`, 'ok')
        await refresh()
      } catch (e) {
        toast(e.message, 'err')
      } finally {
        busy.value = false
      }
    }

    onMounted(refresh)

    return {
      session, lic, tiers, trialDays, loading, busy, keyInput,
      sourceText, badgeClass, expiring, activate, refresh, fmtTime, TIER_HINT, isAdmin
    }
  },
  template: `
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">License</div>
        <h1>我的授权</h1>
        <p>授权码决定可用房间数与高级功能，激活后立即生效，无需重启服务。</p>
      </div>
      <span class="tag" :class="badgeClass">
        <Icon :name="lic.source === 'free' ? 'alert' : 'shield'" :size="11" />
        {{ sourceText }}
      </span>
    </div>

    <div class="callout" v-if="expiring" style="margin-bottom:20px">
      <Icon name="alert" :size="15" class="ic" />
      <span>
        授权将在 <b>{{ lic.daysLeft }} 天</b>后到期（{{ fmtTime(lic.expiresAt) }}）。
        到期后账号会自动降为免费版，房间数上限变为 1，超出部分不会被删除但无法新建。
      </span>
    </div>

    <div class="grid g3" style="margin-bottom:22px">
      <div class="stat-card">
        <div class="k">当前版本</div>
        <div class="v">{{ lic.tierLabel || '免费版' }}</div>
        <div class="sub">{{ sourceText }}<span v-if="lic.serial"> · 序列 {{ lic.serial }}</span></div>
      </div>
      <div class="stat-card">
        <div class="k">到期时间</div>
        <div class="v" style="font-size:20px">{{ lic.expiresAt ? fmtTime(lic.expiresAt).slice(0, 10) : '长期有效' }}</div>
        <div class="sub">{{ lic.daysLeft === null ? '不限时长' : '剩余 ' + lic.daysLeft + ' 天' }}</div>
      </div>
      <div class="stat-card">
        <div class="k">房间上限</div>
        <div class="v">{{ lic.rooms === 9999 ? '不限' : lic.rooms }}</div>
        <div class="sub">当前已建 {{ session.rooms.length }} 个</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:22px">
      <div class="card-head">
        <h3><span class="dot"></span>激活授权码</h3>
      </div>
      <div class="card-body">
        <div class="row" style="gap:12px;align-items:flex-end;flex-wrap:wrap">
          <div class="field" style="flex:1;min-width:320px">
            <label class="label">授权码</label>
            <input class="input" v-model="keyInput" spellcheck="false"
                   placeholder="BP2-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXX"
                   @keyup.enter="activate" />
          </div>
          <button class="btn btn-primary" :disabled="busy" @click="activate">
            <Icon name="check" :size="15" /> {{ busy ? '校验中…' : '激活' }}
          </button>
        </div>
        <p class="dim" style="font-size:12.5px;margin-top:14px;line-height:1.7">
          一枚授权码只能绑定一个账号，同一账号激活多枚时有效期累加。
          输入不区分大小写，可带或不带连字符。
        </p>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3><span class="dot"></span>版本对照</h3>
      </div>
      <div class="card-body" style="padding:0">
        <table class="table">
          <thead>
            <tr>
              <th style="padding-left:20px">版本</th>
              <th style="text-align:center">房间上限</th>
              <th>适用场景</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in tiers" :key="t.code">
              <td style="padding-left:20px">
                <b>{{ t.label }}</b>
                <span class="tag tag-ok" style="margin-left:8px" v-if="lic.tier === t.code">当前</span>
              </td>
              <td style="text-align:center" class="mono">{{ t.rooms === 9999 ? '不限' : t.rooms }}</td>
              <td class="dim">{{ TIER_HINT[t.code] || '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="callout" style="margin-top:20px">
      <Icon name="alert" :size="15" class="ic" />
      <span>
        授权码由运营方签发，购买后由销售方提供。新注册账号默认获得
        <b>{{ trialDays }} 天</b>专业版试用；管理员账号不受授权限制。
        若授权码提示校验失败，请先核对是否完整复制（共 29 位字符）。
      </span>
    </div>
  </div>`
})
