import { defineComponent, computed, ref, onMounted, onUnmounted } from '/vendor/vue.js'
import { Icon } from '../ui.js'
import { HERO_MAP } from '../data/heroes.js'
import { SPELL_MAP } from '../data/spells.js'
import { FMVP_BY_KEY } from '../data/fmvp.js'
import { ROLE_ORDER, ruleLines, ruleTitle, maxGames, buildSteps } from '../live-model.js'

const ROLE_ICON = {
  对抗路: 'sword',
  打野: 'flame',
  中路: 'spark',
  发育路: 'target',
  游走: 'compass'
}

/** 取景样式：按英雄的 focus/zoom 参数做等比放大裁切 */
function focusStyle(hero, variant, extra = 1) {
  if (!hero) return {}
  const f = (hero.f && hero.f[variant]) || hero.f?.bp || [50, 50, 100]
  const fx = f[0] ?? 50
  const fy = f[1] ?? 50
  const zoom = f[2] ?? 100
  const scale = Math.max(1, (zoom / 100)) * extra
  return {
    objectFit: 'cover',
    objectPosition: `${fx}% ${fy}%`,
    transform: `scale(${scale.toFixed(3)})`,
    transformOrigin: `${fx}% ${fy}%`
  }
}

function pad2(n) {
  return String(Math.max(0, n)).padStart(2, '0')
}

export default defineComponent({
  name: 'StageScene',
  components: { Icon },
  props: {
    room: { type: Object, required: true },
    scene: { type: String, default: 'bp' },
    /** 仅预览时用：把某一手作为预选高亮 */
    cursor: { type: Object, default: null },
    /** OBS 端：透明背景 */
    transparent: { type: Boolean, default: false },
    /** 链接画面：默认不显示战队详情 */
    hideTeamPanel: { type: Boolean, default: false }
  },
  setup(props) {
    // 本地时钟：驱动倒计时重算
    const now = ref(Date.now())
    let timer = null
    onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 500) })
    onUnmounted(() => { if (timer) clearInterval(timer) })

    const cfg = computed(() => props.room.config || {})
    const theme = computed(() => props.room.theme || {})
    const live = computed(() => props.room.live || {})
    const event = computed(() => props.room.event || null)

    const gameIndex = computed(() => Math.min(live.value.gameIndex || 0, (props.room.games || []).length - 1))
    const game = computed(() => (props.room.games || [])[gameIndex.value] || null)
    const blueSide = computed(() => live.value.blueSide || 'left')

    const leftTeam = computed(() => props.room.left || { players: [] })
    const rightTeam = computed(() => props.room.right || { players: [] })

    const picks = computed(() => (side) => {
      const arr = (game.value?.picks?.[side] || []).slice()
      while (arr.length < 5) arr.push(null)
      return arr.slice(0, 5).map(hid => (hid ? HERO_MAP.get(hid) : null))
    })
    const bans = computed(() => (side) => {
      const arr = game.value?.bans?.[side] || []
      const n = Math.max(0, Math.min(5, Number(cfg.value.banCount) || 0))
      return Array.from({ length: n }, (_, i) => (arr[i] ? HERO_MAP.get(arr[i]) : null))
    })

    const posterMode = computed(() => {
      const m = props.room.display?.posterMode
      return m === 'full' || m === 'off' ? m : 'card'
    })
    const hasPoster = computed(() => !!live.value.poster)
    const poster = computed(() => {
      const p = live.value.poster
      if (!p) return null
      const hero = HERO_MAP.get(p.heroId)
      if (!hero) return null
      const skin = p.skinKey ? FMVP_BY_KEY.get(p.skinKey) : null
      return {
        side: p.side || 'left',
        hero,
        img: skin ? skin.img : hero.full,
        name: hero.name,
        skinName: skin ? skin.name : '',
        style: skin
          ? { objectFit: 'cover', objectPosition: `${skin.mvpF[0]}% ${skin.mvpF[1]}%`, transform: `scale(${(skin.mvpF[2] / 100).toFixed(3)})`, transformOrigin: `${skin.mvpF[0]}% ${skin.mvpF[1]}%` }
          : focusStyle(hero, 'mvp')
      }
    })

    /* ---------------- 背景 ---------------- */
    const stageStyle = computed(() => {
      const t = theme.value
      const lineup = t.lineup || {}
      const bp = t.bp || {}
      return {
        '--st-gold': lineup.accent || '#c8a961',
        '--st-frame': bp.frame || '#c8a961',
        '--st-panel': bp.panel || 'rgba(9,16,34,.86)'
      }
    })

    const bgStyle = computed(() => {
      const t = theme.value
      if (t.bgType === 'image' && t.bgImage) {
        return { backgroundImage: `url(${t.bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
      }
      if (t.bgType === 'color') return { background: t.bgColor || '#0a1024' }
      if (t.bgType === 'video') return { background: '#000' }
      const stops = [...(t.gradient?.stops || [])]
        .sort((a, b) => a.pos - b.pos)
        .map(s => `${s.color} ${s.pos}%`)
        .join(', ')
      return { background: `linear-gradient(${t.gradient?.angle ?? 135}deg, ${stops || '#101d3d, #05080f'})` }
    })

    const overlaysBelow = computed(() => (theme.value.overlays || []).filter(o => o.layer === 'below' && o.visible))
    const overlaysAbove = computed(() => (theme.value.overlays || []).filter(o => o.layer === 'above' && o.visible))

    /* ---------------- 文案 ---------------- */
    const rules = computed(() => {
      const line1 = (cfg.value.ruleLine1 || '').trim()
      const line2 = (cfg.value.ruleLine2 || '').trim()
      if (line1 || line2) return [line1, line2].filter(Boolean)
      return ruleLines(cfg.value).filter(Boolean)
    })
    const tickerTitle = computed(() => ruleTitle(props.room))

    const roundText = computed(() => `第 ${pad2(gameIndex.value + 1)} 局`)
    const allSteps = computed(() => {
      const s = live.value.steps
      if (Array.isArray(s) && s.length) return s
      return buildSteps(cfg.value, blueSide.value)
    })

    const phaseText = computed(() => {
      const phase = live.value.phase
      const steps = allSteps.value || []
      const idx = live.value.stepIndex || 0
      if (phase === 'ban') {
        const bans = steps.filter(s => s.kind === 'ban')
        const cur = steps.slice(0, idx + 1).filter(s => s.kind === 'ban').length
        return `禁用阶段 ${cur}/${bans.length}`
      }
      if (phase === 'pick') {
        const picksTotal = steps.filter(s => s.kind === 'pick').length || 10
        const cur = steps.slice(0, idx + 1).filter(s => s.kind === 'pick').length
        return `选择阶段 ${cur}/${picksTotal}`
      }
      if (phase === 'swap') return '交换英雄'
      if (phase === 'peak') return '巅峰对决'
      if (phase === 'result') return '本局结束'
      return '准备中'
    })

    const showTeamPanel = computed(() => {
      const d = props.room.display || {}
      if (props.hideTeamPanel) return false
      return d.showTeamPanel !== false
    })
    const showTicker = computed(() => (props.room.display || {}).showTicker !== false)
    const tickerTop = computed(() => (props.room.display || {}).tickerTitle || '')

    const secondsLeft = computed(() => {
      const c = live.value.countdown || {}
      if (!c.running || !c.endsAt) return null
      return Math.max(0, Math.ceil((c.endsAt - now.value) / 1000))
    })
    const timerValue = computed(() => secondsLeft.value)
    const countdownDisplay = computed(() => {
      const s = secondsLeft.value
      if (s === null) {
        const fixed = live.value.countdown?.display
        return fixed || '00:00'
      }
      const m = Math.floor(s / 60)
      const sec = s % 60
      return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    })

    const usedStrip = computed(() => {
      // 本场此前各局已选用的英雄（全局 BP 时有意义）
      const g = (props.room.games || []).slice(0, gameIndex.value)
      const out = []
      for (const gg of g) {
        for (const side of ['left', 'right']) {
          for (const hid of gg.picks?.[side] || []) {
            if (hid) out.push(HERO_MAP.get(hid))
          }
        }
      }
      return out.filter(Boolean).slice(0, 12)
    })

    /* ---------------- 阵容 ---------------- */
    const lineupRows = computed(() => (side) => {
      const team = side === 'left' ? leftTeam.value : rightTeam.value
      const heroes = picks.value(side)
      const spells = game.value?.spells?.[side] || []
      return ROLE_ORDER.map((role, i) => {
        const player = (team.players || [])[ROLE_ORDER.indexOf(role)] || {}
        const hero = heroes[i]
        const spellId = spells[i] || player.spell || 80115
        return {
          role,
          playerName: player.name || '—',
          realName: player.realName || '',
          hero,
          spell: SPELL_MAP.get(spellId) || SPELL_MAP.get(80115)
        }
      })
    })

    /* ---------------- 巅峰对决 ---------------- */
    const peakStage = computed(() => live.value.peak?.stage ?? 0)
    const peakData = computed(() => {
      const p = live.value.peak || {}
      const entries = p.entries || {}
      return ROLE_ORDER.map((role, i) => {
        const l = entries['left:' + i] || null
        const r = entries['right:' + i] || null
        return {
          role,
          left: l ? { hero: HERO_MAP.get(l.heroId), spell: SPELL_MAP.get(l.spell) } : null,
          right: r ? { hero: HERO_MAP.get(r.heroId), spell: SPELL_MAP.get(r.spell) } : null,
          revealed: i < peakStage.value
        }
      })
    })

    const scoreLeft = computed(() => props.room.score?.left || 0)
    const scoreRight = computed(() => props.room.score?.right || 0)
    const blueLabel = computed(() => (blueSide.value === 'left' ? '蓝方' : '红方'))

    const totalRounds = computed(() => maxGames(props.room))

    function sideTag(side) {
      return side === blueSide.value ? '蓝方' : '红方'
    }

    function slotPlayer(side, slot) {
      const team = side === 'left' ? leftTeam.value : rightTeam.value
      return (team.players || [])[slot] || {}
    }

    function isCursor(side, slot, kind) {
      const c = props.cursor
      return !!c && c.side === side && c.kind === kind && c.slot === slot
    }

    function banCursor(side, slot) {
      const c = props.cursor
      return !!c && c.side === side && c.kind === 'ban' && c.slot === slot
    }

    function teamInitial(name) {
      const t = (name || '').trim()
      return t ? t.slice(0, 1) : '队'
    }

    return {
      cfg, theme, live, event, game, gameIndex, blueSide, leftTeam, rightTeam,
      picks, bans, poster, hasPoster, posterMode, stageStyle, bgStyle, overlaysBelow, overlaysAbove,
      rules, tickerTitle, roundText, phaseText, showTeamPanel, showTicker, tickerTop,
      timerValue, countdownDisplay, usedStrip, lineupRows, peakData, peakStage,
      scoreLeft, scoreRight, blueLabel, totalRounds,
      sideTag, slotPlayer, isCursor, banCursor, teamInitial,
      focusStyle, ROLE_ICON, HERO_MAP, SPELL_MAP, ROLE_ORDER
    }
  },
  template: `
  <div class="stage" :class="{ 'stage-green': room.display?.greenScreen }" :style="stageStyle">
    <!-- 背景 -->
    <template v-if="!transparent">
      <div class="stage-bg" :style="bgStyle"></div>
      <video v-if="theme.bgType==='video' && theme.bgVideo" class="stage-bg-video" :src="theme.bgVideo" autoplay muted loop playsinline></video>
      <div class="stage-vignette"></div>
      <div class="stage-grid"></div>
    </template>

    <!-- 素材层：内容之下 -->
    <div class="stage-overlay-layer" v-if="overlaysBelow.length" style="z-index:2">
      <template v-for="o in overlaysBelow" :key="o.id">
        <img v-if="o.type==='image'" :src="o.url" :style="{opacity:o.opacity}" />
        <video v-else :src="o.url" autoplay muted loop playsinline :style="{opacity:o.opacity}" />
      </template>
    </div>

    <!-- ========== BP 场景 ========== -->
    <template v-if="scene==='bp'">
      <div class="bp-top" v-if="showTeamPanel">
        <div class="bp-team left">
          <div class="logo">
            <img v-if="leftTeam.logo" :src="leftTeam.logo" alt="" />
            <div v-else class="ph">{{ teamInitial(leftTeam.name) }}</div>
          </div>
          <div class="tinfo">
            <div class="tname">{{ leftTeam.name || '左侧战队' }}</div>
            <div class="tsub"><span :class="blueSide==='left' ? 'blue':'red'">{{ sideTag('left') }}</span></div>
          </div>
          <div class="score">{{ scoreLeft }}</div>
        </div>

        <div class="bp-center">
          <div class="bp-event" v-if="event">
            <span class="ev-dot"></span>
            <span>{{ event.season }} {{ event.leagueShort }}</span>
            <span class="ev-sep" v-if="event.stageName">·</span>
            <span v-if="event.stageName">{{ event.stageName }}</span>
            <span class="ev-sep" v-if="event.round">·</span>
            <span v-if="event.round">第 {{ event.round }} 轮</span>
            <span class="ev-dot"></span>
          </div>
          <div class="bp-round">{{ roundText }} / BO{{ totalRounds }}<span v-if="event && event.matchNo"> · 第 {{ event.matchNo }} 场</span></div>
          <div class="bp-phase">{{ phaseText }}</div>
        </div>

        <div class="bp-team right">
          <div class="logo">
            <img v-if="rightTeam.logo" :src="rightTeam.logo" alt="" />
            <div v-else class="ph">{{ teamInitial(rightTeam.name) }}</div>
          </div>
          <div class="tinfo">
            <div class="tname">{{ rightTeam.name || '右侧战队' }}</div>
            <div class="tsub"><span :class="blueSide==='right' ? 'blue':'red'">{{ sideTag('right') }}</span></div>
          </div>
          <div class="score">{{ scoreRight }}</div>
        </div>
      </div>

      <div class="bp-bans" v-if="parseInt(cfg.banCount) > 0">
        <div class="bans-side left">
          <span class="bans-label">BAN</span>
          <div v-for="(h, i) in bans('left')" :key="'bl'+i" class="ban-slot" :data-ban="i + 1"
               :class="{ filled: !!h, cursor: banCursor('left', i) }">
            <img v-if="h" :src="h.img" alt="" />
            <div v-else class="empty-mark">·</div>
          </div>
        </div>
        <div class="bans-side right">
          <span class="bans-label">BAN</span>
          <div v-for="(h, i) in bans('right')" :key="'br'+i" class="ban-slot" :data-ban="i + 1"
               :class="{ filled: !!h, cursor: banCursor('right', i) }">
            <img v-if="h" :src="h.img" alt="" />
            <div v-else class="empty-mark">·</div>
          </div>
        </div>
      </div>

      <div class="bp-main">
        <div class="pick-row left">
          <div v-for="(h, i) in picks('left')" :key="'pl'+i" class="pick-slot" :data-floor="i + 1"
               :class="{ filled: !!h, active: isCursor('left', i, 'pick') }">
            <template v-if="h">
              <img class="hero-img" :class="{ float: cfg.posterFloat }" :src="h.full" :style="focusStyle(h, 'bp')" alt="" />
              <div class="fade"></div>
              <div class="slot-foot">
                <div class="p-role">
                  <Icon :name="ROLE_ICON[ROLE_ORDER[i]]" :size="15" class="role-ico" />
                  {{ ROLE_ORDER[i] }}
                </div>
                <div class="p-name">{{ slotPlayer('left', i).name || '—' }}</div>
                <div class="p-hero">{{ h.name }}</div>
              </div>
            </template>
            <div v-else class="p-empty">
              <Icon :name="ROLE_ICON[ROLE_ORDER[i]]" :size="34" :stroke="1.2" class="role-ico" style="opacity:.5" />
              <div class="rn">{{ ROLE_ORDER[i] }}</div>
              <div class="p-player">{{ slotPlayer('left', i).name || '' }}</div>
            </div>
          </div>
        </div>

        <div class="bp-vs">
          <div class="vline"></div>
          <span>VS</span>
          <div class="vline"></div>
        </div>

        <div class="pick-row right">
          <div v-for="(h, i) in picks('right')" :key="'pr'+i" class="pick-slot" :data-floor="i + 1"
               :class="{ filled: !!h, active: isCursor('right', i, 'pick') }">
            <template v-if="h">
              <img class="hero-img" :class="{ float: cfg.posterFloat }" :src="h.full" :style="focusStyle(h, 'bp')" alt="" />
              <div class="fade"></div>
              <div class="slot-foot">
                <div class="p-role">
                  <Icon :name="ROLE_ICON[ROLE_ORDER[i]]" :size="15" class="role-ico" />
                  {{ ROLE_ORDER[i] }}
                </div>
                <div class="p-name">{{ slotPlayer('right', i).name || '—' }}</div>
                <div class="p-hero">{{ h.name }}</div>
              </div>
            </template>
            <div v-else class="p-empty">
              <Icon :name="ROLE_ICON[ROLE_ORDER[i]]" :size="34" :stroke="1.2" class="role-ico" style="opacity:.5" />
              <div class="rn">{{ ROLE_ORDER[i] }}</div>
              <div class="p-player">{{ slotPlayer('right', i).name || '' }}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="bp-ticker" v-if="showTicker">
        <div class="t-title">
          <span class="t-live"><i></i>LIVE</span>
          <span class="t-event" v-if="event">{{ event.leagueShort }}</span>
          <span class="t-bo">{{ tickerTitle }}</span>
        </div>
        <div class="used-strip" v-if="usedStrip.length">
          <div class="us-label">已用</div>
          <div class="us-icons">
            <div class="u" v-for="(h, i) in usedStrip" :key="'u'+i"><img :src="h.img" alt="" /></div>
          </div>
        </div>
        <div class="t-body">
          <div class="t-line" v-for="(l, i) in rules" :key="i">{{ l }}</div>
        </div>
        <div class="t-timer" :class="{ warn: timerValue !== null && timerValue <= 5 }">
          <div class="tv">{{ timerValue === null ? '--' : timerValue }}</div>
          <div class="tl">{{ timerValue === null ? '倒计时' : '秒' }}</div>
        </div>
      </div>
    </template>

    <!-- ========== 阵容画面 ========== -->
    <div class="lu-wrap" v-else-if="scene==='lineup'">
      <div class="lu-head">
        <div class="title">本 局 阵 容</div>
      </div>
      <div class="lu-body">
        <div class="lu-card">
          <div class="lu-card-head">
            <div class="logo">
              <img v-if="leftTeam.logo" :src="leftTeam.logo" alt="" />
              <div v-else class="ph">{{ teamInitial(leftTeam.name) }}</div>
            </div>
            <div class="nm">{{ leftTeam.name || '左侧战队' }}</div>
            <div class="sc">{{ scoreLeft }}</div>
          </div>
          <div class="lu-heroes">
            <div class="lu-hero-row" :class="{ empty: !r.hero }" v-for="r in lineupRows('left')" :key="'ll'+r.role">
              <div class="portrait">
                <img v-if="r.hero" :src="r.hero.full" :style="focusStyle(r.hero, 'lu')" alt="" />
              </div>
              <div class="hinfo">
                <div class="hname">{{ r.hero ? r.hero.name : '未选择' }}</div>
                <div class="hrole">
                  <Icon :name="ROLE_ICON[r.role]" :size="13" class="role-ico" />
                  {{ r.role }}
                </div>
              </div>
              <div class="pinfo">
                <div class="pname">{{ r.playerName }}</div>
                <div class="preal" v-if="r.realName">{{ r.realName }}</div>
                <div class="spell"><img v-if="r.spell" :src="r.spell.img" alt="" /></div>
              </div>
            </div>
          </div>
        </div>

        <div class="lu-vs">
          <div class="line"></div>
          <div class="big">VS</div>
          <div class="line"></div>
        </div>

        <div class="lu-card">
          <div class="lu-card-head">
            <div class="logo">
              <img v-if="rightTeam.logo" :src="rightTeam.logo" alt="" />
              <div v-else class="ph">{{ teamInitial(rightTeam.name) }}</div>
            </div>
            <div class="nm">{{ rightTeam.name || '右侧战队' }}</div>
            <div class="sc">{{ scoreRight }}</div>
          </div>
          <div class="lu-heroes">
            <div class="lu-hero-row" :class="{ empty: !r.hero }" v-for="r in lineupRows('right')" :key="'lr'+r.role">
              <div class="portrait">
                <img v-if="r.hero" :src="r.hero.full" :style="focusStyle(r.hero, 'lu')" alt="" />
              </div>
              <div class="hinfo">
                <div class="hname">{{ r.hero ? r.hero.name : '未选择' }}</div>
                <div class="hrole">
                  <Icon :name="ROLE_ICON[r.role]" :size="13" class="role-ico" />
                  {{ r.role }}
                </div>
              </div>
              <div class="pinfo">
                <div class="pname">{{ r.playerName }}</div>
                <div class="preal" v-if="r.realName">{{ r.realName }}</div>
                <div class="spell"><img v-if="r.spell" :src="r.spell.img" alt="" /></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ========== 倒计时 ========== -->
    <div class="scene-center" v-else-if="scene==='countdown'">
      <div class="kicker">{{ live.countdown?.title || '距 离 比 赛 开 始' }}</div>
      <div class="countdown-big">{{ countdownDisplay }}</div>
      <div class="vs-line">
        <div class="t">{{ leftTeam.name || '左侧战队' }}</div>
        <div class="vs">VS</div>
        <div class="t">{{ rightTeam.name || '右侧战队' }}</div>
      </div>
    </div>

    <!-- ========== 赛间 / 过渡 ========== -->
    <div class="scene-center" v-else-if="scene==='beside'">
      <div class="scene-num" v-if="live.beside?.num">{{ live.beside.num }}</div>
      <div class="scene-huge">{{ live.beside?.title || '赛 间' }}</div>
      <div class="scene-underline"></div>
      <div class="countdown-sub" v-if="live.beside?.sub">{{ live.beside.sub }}</div>
    </div>

    <!-- ========== 巅峰对决 ========== -->
    <div class="peak-wrap" v-else-if="scene==='peak'">
      <div class="peak-head">
        <div class="peak-title">巅 峰 对 决</div>
        <div class="bp-round">{{ roundText }}</div>
      </div>
      <div class="peak-lanes">
        <div class="peak-lane" v-for="(p, i) in peakData" :key="'pk'+p.role">
          <div class="lane-title" :class="{ on: p.revealed }">
            <Icon :name="ROLE_ICON[p.role]" :size="15" />
            {{ p.role }}
          </div>
          <div class="peak-card side-left" :class="{ reveal: p.revealed }">
            <template v-if="p.revealed && p.left && p.left.hero">
              <img :src="p.left.hero.full" :style="focusStyle(p.left.hero, 'pk')" alt="" />
              <div class="fade"></div>
              <div class="sp" v-if="p.left.spell"><img :src="p.left.spell.img" alt="" /></div>
              <div class="nm">{{ p.left.hero.name }}</div>
            </template>
          </div>
          <div class="peak-card side-right" :class="{ reveal: p.revealed }">
            <template v-if="p.revealed && p.right && p.right.hero">
              <img :src="p.right.hero.full" :style="focusStyle(p.right.hero, 'pk')" alt="" />
              <div class="fade"></div>
              <div class="sp" v-if="p.right.spell"><img :src="p.right.spell.img" alt="" /></div>
              <div class="nm">{{ p.right.hero.name }}</div>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- ========== 立绘层 ========== -->
    <div class="poster-layer" :class="'pm-' + posterMode" v-if="hasPoster && poster && posterMode !== 'off' && (cfg.posterDuration > 0)">
      <div class="poster" :class="[poster.side, { out: poster.out }]">
        <img class="poster-img" :src="poster.img" :style="poster.style" alt="" />
        <div class="poster-fade"></div>
        <div class="poster-sub" v-if="poster.skinName">{{ poster.skinName }}</div>
        <div class="poster-name" v-if="cfg.posterShowName !== false">{{ poster.name }}</div>
      </div>
    </div>

    <!-- 素材层：内容之上 -->
    <div class="stage-overlay-layer" v-if="overlaysAbove.length" style="z-index:25">
      <template v-for="o in overlaysAbove" :key="o.id">
        <img v-if="o.type==='image'" :src="o.url" :style="{opacity:o.opacity}" />
        <video v-else :src="o.url" autoplay muted loop playsinline :style="{opacity:o.opacity}" />
      </template>
    </div>

    <div class="stage-watermark" v-if="!transparent">BP STUDIO</div>
  </div>`
})
