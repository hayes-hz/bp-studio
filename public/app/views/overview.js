import { defineComponent, computed } from '/vendor/vue.js'
import { navigate } from '../router.js'
import { session } from '../store.js'
import { Icon, copyText, toast, fmtAgo } from '../ui.js'

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 13) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export default defineComponent({
  name: 'OverviewView',
  components: { Icon },
  setup() {
    const rooms = computed(() => session.rooms)
    const liveCount = computed(() => rooms.value.filter(r => r.online).length)
    const playedGames = computed(() =>
      rooms.value.reduce((sum, r) => sum + (r.games || []).filter(g => g.winner).length, 0)
    )
    const teamCount = computed(() => rooms.value.length * 2)
    const recent = computed(() =>
      [...rooms.value].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4)
    )
    const demoRoom = computed(() => rooms.value.find(r => r.isDemo) || rooms.value[0])

    async function copyLive(room) {
      try {
        await copyText(`${location.origin}/live/${room.code}`)
        toast.ok('直播地址已复制')
      } catch { toast.err('复制失败') }
    }

    return { session, greeting, liveCount, playedGames, teamCount, recent, demoRoom, copyLive, navigate, fmtAgo, rooms }
  },
  template: `
  <div>
    <div class="ov-hero">
      <div>
        <div class="eyebrow">Overview</div>
        <h1>{{ greeting() }}，<em>{{ session.user?.teamName || session.user?.username }}</em></h1>
        <p>一切都已就绪。挑一个房间进入导播端，或者先看看使用指南。</p>
      </div>
      <div class="row">
        <button class="btn btn-ghost" @click="navigate('/console/guide')">
          <Icon name="book" :size="14" /> 使用指南
        </button>
        <button class="btn btn-primary" @click="navigate('/console/rooms')">
          <Icon name="rooms" :size="14" /> 房间管理
        </button>
      </div>
    </div>

    <div class="grid g4" style="margin-bottom:20px">
      <div class="stat-card">
        <div class="k">房间</div>
        <div class="v">{{ rooms.length }}<span class="dim" style="font-size:13px;font-weight:500"> / {{ session.limit }}</span></div>
      </div>
      <div class="stat-card">
        <div class="k">正在直播</div>
        <div class="v" :style="{ color: liveCount ? 'var(--gold-bright)' : undefined }">{{ liveCount }}</div>
      </div>
      <div class="stat-card">
        <div class="k">已记录比赛</div>
        <div class="v">{{ playedGames }}</div>
      </div>
      <div class="stat-card">
        <div class="k">参赛战队</div>
        <div class="v">{{ teamCount }}</div>
      </div>
    </div>

    <div class="grid g2" style="align-items:start">
      <div class="card">
        <div class="card-head">
          <h3><span class="dot"></span>快速开始</h3>
        </div>
        <div class="card-body">
          <div class="steps">
            <div class="step-item">
              <div>
                <div class="t">打开导播端</div>
                <div class="d">在房间列表点「导播端」，左侧选场景、中间看预览、右侧操作 BP。</div>
              </div>
            </div>
            <div class="step-item">
              <div>
                <div class="t">复制 OBS 链接</div>
                <div class="d">在 OBS 添加「浏览器」源，粘贴链接，尺寸 1920 × 1080。</div>
              </div>
            </div>
            <div class="step-item">
              <div>
                <div class="t">推送画面</div>
                <div class="d">导播台确认预览后点「推送到直播端」，改动才会出现在直播画面里。</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3><span class="dot"></span>最近房间</h3>
          <button class="btn btn-sm btn-ghost" @click="navigate('/console/rooms')">全部</button>
        </div>
        <div class="card-body" style="padding:8px 10px">
          <div v-if="!recent.length" class="empty" style="padding:32px">
            <div class="hint">还没有房间</div>
          </div>
          <div v-for="r in recent" :key="r.id"
               style="display:flex;align-items:center;gap:12px;padding:11px 10px;border-radius:10px"
               @mouseenter="$event.currentTarget.style.background='rgba(120,160,255,.05)'"
               @mouseleave="$event.currentTarget.style.background='transparent'">
            <div class="grow" style="min-width:0">
              <div style="font-size:13.5px;font-weight:600" class="ellipsis">
                {{ r.name }}
                <span class="tag tag-gold" v-if="r.isDemo" style="margin-left:6px">体验</span>
              </div>
              <div class="hint">{{ r.left?.name }} vs {{ r.right?.name }} · {{ fmtAgo(r.updatedAt) }}</div>
            </div>
            <button class="btn btn-sm btn-ghost" @click="copyLive(r)" title="复制直播地址">
              <Icon name="copy" :size="13" />
            </button>
            <button class="btn btn-sm btn-blue" @click="navigate('/director/' + r.code)">
              <Icon name="play" :size="12" /> 导播
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="card card-accent" style="margin-top:20px">
      <div class="card-body" style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">
        <div style="width:44px;height:44px;border-radius:12px;background:var(--gold-soft);border:1px solid var(--gold-line-strong);display:grid;place-items:center;color:var(--gold-bright);flex:none">
          <Icon name="zap" :size="20" />
        </div>
        <div class="grow" style="min-width:200px">
          <div style="font-weight:650;font-size:14px">直播端与导播端是分开的两个页面</div>
          <div class="hint">直播端放进 OBS 给观众看，导播台由导播在另一个窗口或另一台设备上操作。改动需要手动推送。</div>
        </div>
        <button class="btn btn-sm" v-if="demoRoom" @click="navigate('/live/' + demoRoom.code)">
          <Icon name="monitor" :size="13" /> 打开直播端
        </button>
      </div>
    </div>
  </div>`
})
