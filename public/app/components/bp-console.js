import { defineComponent, computed, watch } from '/vendor/vue.js'
import { Icon, toast } from '../ui.js'
import HeroPicker from './hero-picker.js'
import {
  buildSteps, other, ROLE_ORDER, usedBefore, blockedByGlobal,
  isYuanliu, autoAssign, maxGames, isPeakGame
} from '../live-model.js'
import { HERO_MAP } from '../data/heroes.js'
import { FMVP_BY_KEY } from '../data/fmvp.js'

const MAX_UNDO = 40

function snapshot(room) {
  const g = room.games[room.live.gameIndex]
  return {
    stepIndex: room.live.stepIndex,
    phase: room.live.phase,
    cursor: room.live.cursor ? { ...room.live.cursor } : null,
    bansL: [...(g.bans.left || [])],
    bansR: [...(g.bans.right || [])],
    picksL: [...(g.picks.left || [])],
    picksR: [...(g.picks.right || [])]
  }
}

function restore(room, snap) {
  const g = room.games[room.live.gameIndex]
  g.bans.left = [...snap.bansL]
  g.bans.right = [...snap.bansR]
  g.picks.left = [...snap.picksL]
  g.picks.right = [...snap.picksR]
  room.live.stepIndex = snap.stepIndex
  room.live.phase = snap.phase
  room.live.cursor = snap.cursor
}

export default defineComponent({
  name: 'BpConsole',
  components: { Icon, HeroPicker },
  props: { room: { type: Object, required: true } },
  emits: ['change'],
  setup(props, { emit }) {
    const r = computed(() => props.room)
    const live = computed(() => props.room.live)
    const cfg = computed(() => props.room.config)
    const game = computed(() => props.room.games[props.room.live.gameIndex] || null)

    const steps = computed(() => buildSteps(cfg.value, live.value.blueSide || 'left'))
    const step = computed(() => steps.value[live.value.stepIndex] || null)
    const blueSide = computed(() => live.value.blueSide || 'left')

    /* --------- 同步步骤序列到 live（供直播端显示阶段文案） --------- */
    watch([steps], () => {
      props.room.live.steps = steps.value.map(s => ({ kind: s.kind, side: s.side, slot: s.slot, round: s.round }))
      emit('change')
    }, { immediate: true })

    const isPeak = computed(() => live.value.phase === 'peak' || isPeakGame(props.room, live.value.gameIndex))
    const peakActive = computed(() => cfg.value.peakDuel && isPeakGame(props.room, live.value.gameIndex))

    /* --------- 集合 --------- */
    const bannedSet = computed(() => {
      const g = game.value
      const s = new Set()
      for (const side of ['left', 'right']) {
        for (const hid of g?.bans?.[side] || []) if (hid) s.add(hid)
      }
      return s
    })
    const pickedL = computed(() => new Set((game.value?.picks?.left || []).filter(Boolean)))
    const pickedR = computed(() => new Set((game.value?.picks?.right || []).filter(Boolean)))
    const pickedAll = computed(() => new Set([...pickedL.value, ...pickedR.value]))

    const targetSide = computed(() => {
      const c = live.value.cursor
      if (c && c.side) return c.side
      return step.value?.side || blueSide.value
    })

    const blockedMine = computed(() => {
      const out = new Set()
      const gi = live.value.gameIndex
      const base = usedBefore(props.room, gi, targetSide.value)
      for (const hid of base) {
        const h = HERO_MAP.get(hid)
        if (!h) continue
        if (cfg.value.globalBpMode === 'all' && isYuanliu(h)) {
          // 元流之子合并：五个职业全部封锁
          for (const x of HERO_MAP.values()) if (isYuanliu(x)) out.add(x.id)
        } else {
          out.add(hid)
        }
      }
      return out
    })

    /* --------- 快照栈 --------- */
    function pushUndo() {
      if (!Array.isArray(live.value.undo)) live.value.undo = []
      live.value.undo.push(snapshot(props.room))
      if (live.value.undo.length > MAX_UNDO) live.value.undo.shift()
      live.value.redo = []
    }

    /* --------- 开始 BP --------- */
    function startBp() {
      const g = game.value
      g.startedAt = g.startedAt || Date.now()
      live.value.phase = steps.value[0]?.kind === 'ban' ? 'ban' : 'pick'
      live.value.stepIndex = 0
      live.value.cursor = { side: steps.value[0].side, kind: steps.value[0].kind, slot: steps.value[0].slot, heroId: null }
      live.value.scene = 'bp'
      emit('change')
    }

    /* --------- 预选 --------- */
    function pickHero(hero) {
      if (live.value.phase === 'idle' || live.value.phase === 'result' || live.value.phase === 'swap') {
        toast.err('当前不在禁选阶段')
        return
      }
      if (live.value.phase === 'peak') return
      const st = step.value
      if (!st) return
      if (!live.value.cursor) {
        live.value.cursor = { side: st.side, kind: st.kind, slot: st.slot, heroId: null }
      }
      live.value.cursor.heroId = hero.id
      live.value.cursor.kind = st.kind
      live.value.cursor.side = targetSide.value
      live.value.cursor.slot = activeSlot.value
      emit('change')
    }

    const activeSlot = computed({
      get() {
        const st = step.value
        if (!st) return 0
        if (live.value.cursor && typeof live.value.cursor.slot === 'number') return live.value.cursor.slot
        return st.slot
      },
      set(v) {
        if (!live.value.cursor) return
        live.value.cursor.slot = v
      }
    })

    function setSlot(i) {
      if (!live.value.cursor) return
      live.value.cursor.slot = i
      emit('change')
    }

    /* --------- 锁定 --------- */
    function lock() {
      const st = step.value
      const cur = live.value.cursor
      if (!st) return
      const isBan = st.kind === 'ban'
      const heroId = cur?.heroId || null

      if (isBan) {
        if (!heroId) { toast.err('请先选择一个要禁用的英雄，或点击空 Ban'); return }
        pushUndo()
        const arr = game.value.bans[targetSide.value]
        arr[cur?.slot ?? st.slot] = heroId
      } else {
        if (!heroId) { toast.err('请先选择英雄'); return }
        const slot = cur?.slot ?? st.slot
        const arr = game.value.picks[targetSide.value]
        if (arr[slot]) { toast.err('该位置已有英雄'); return }
        if (arr.includes(heroId)) { toast.err('该英雄本方已有位置选用'); return }
        pushUndo()
        arr[slot] = heroId
        // 立绘
        triggerPoster(targetSide.value, heroId)
      }
      advance()
    }

    function emptyBan() {
      const st = step.value
      if (!st || st.kind !== 'ban') return
      pushUndo()
      advance()
    }

    function advance() {
      live.value.cursor = null
      const next = live.value.stepIndex + 1
      const total = steps.value.length
      if (next >= total) {
        // 全部完成 → 交换阶段
        live.value.stepIndex = total
        live.value.phase = 'swap'
      } else {
        live.value.stepIndex = next
        const nx = steps.value[next]
        live.value.phase = nx.kind === 'ban' ? 'ban' : 'pick'
        live.value.cursor = { side: nx.side, kind: nx.kind, slot: nx.slot, heroId: null }
      }
      emit('change')
    }

    /* --------- 立绘 --------- */
    let posterTimer = null
    function triggerPoster(side, heroId) {
      const player = props.room[side]?.players?.[activeSlot.value]
      let skinKey = null
      if (player && Array.isArray(player.fmvpSkins)) {
        for (const key of player.fmvpSkins) {
          const skin = FMVP_BY_KEY.get(key)
          if (skin && skin.heroId === heroId) { skinKey = key; break }
        }
      }
      live.value.poster = { side, heroId, skinKey, ts: Date.now() }
      emit('change')
      clearTimeout(posterTimer)
      const dur = Number(cfg.value.posterDuration) || 0
      if (dur > 0) {
        posterTimer = setTimeout(() => {
          props.room.live.poster = null
          emit('change')
        }, dur)
      }
    }

    /* --------- 撤回 / 重做 --------- */
    function undo() {
      const stack = live.value.undo || []
      if (!stack.length) { toast.err('没有可撤回的操作'); return }
      if (!Array.isArray(live.value.redo)) live.value.redo = []
      live.value.redo.push(snapshot(props.room))
      const snap = stack.pop()
      restore(props.room, snap)
      live.value.poster = null
      emit('change')
    }

    function redo() {
      const stack = live.value.redo || []
      if (!stack.length) { toast.err('没有可重做的操作'); return }
      if (!Array.isArray(live.value.undo)) live.value.undo = []
      live.value.undo.push(snapshot(props.room))
      const snap = stack.pop()
      restore(props.room, snap)
      emit('change')
    }

    function skip() {
      if (!step.value) return
      pushUndo()
      advance()
    }

    function resetGame() {
      const g = game.value
      g.bans = { left: [], right: [] }
      g.picks = { left: [], right: [] }
      g.spells = { left: [], right: [] }
      g.winner = null
      live.value.phase = 'idle'
      live.value.stepIndex = 0
      live.value.cursor = null
      live.value.poster = null
      live.value.undo = []
      live.value.redo = []
      emit('change')
    }

    /* --------- 交换英雄 --------- */
    const swapState = computed(() => live.value.swap || null)
    function enterSwap() {
      live.value.phase = 'swap'
      live.value.swap = { side: 'left', from: null, to: null }
      emit('change')
    }
    function clickSwapPos(side, slot) {
      if (!live.value.swap) live.value.swap = { side, from: null, to: null }
      const sw = live.value.swap
      if (sw.side !== side) { sw.side = side; sw.from = null; sw.to = null }
      if (sw.from === null) sw.from = slot
      else if (sw.from === slot) sw.from = null
      else sw.to = slot
      emit('change')
    }
    function doSwap() {
      const sw = live.value.swap
      if (!sw || sw.from === null || sw.to === null) { toast.err('请选择同一方的两个位置'); return }
      const arr = game.value.picks[sw.side]
      const t = arr[sw.from]
      arr[sw.from] = arr[sw.to]
      arr[sw.to] = t
      sw.from = null
      sw.to = null
      emit('change')
    }
    function autoArrange() {
      const players = ROLE_ORDER
      for (const side of ['left', 'right']) {
        const arr = game.value.picks[side] || []
        const heroes = arr.filter(Boolean)
        if (heroes.length !== 5) { continue }
        const assigned = autoAssign(heroes, players, HERO_MAP)
        game.value.picks[side] = assigned
      }
      emit('change')
      toast.ok('已按分路自动归位')
    }
    function finishSwap() {
      live.value.phase = 'result'
      live.value.swap = null
      emit('change')
    }

    /* --------- 比分 --------- */
    function setWinner(side) {
      const g = game.value
      if (!g) return
      if (g.winner === side) return
      const prev = g.winner
      if (prev) props.room.score[prev] = Math.max(0, (props.room.score[prev] || 0) - 1)
      g.winner = side
      g.finishedAt = Date.now()
      props.room.score[side] = (props.room.score[side] || 0) + 1
      live.value.phase = 'result'
      emit('change')
    }

    const seriesDone = computed(() => {
      const need = Math.ceil(maxGames(props.room) / 2)
      return (props.room.score.left || 0) >= need || (props.room.score.right || 0) >= need
    })

    function nextGame() {
      const nextIndex = props.room.live.gameIndex + 1
      if (nextIndex >= maxGames(props.room)) { toast.err('已经是最后一局'); return }
      if (!props.room.games[nextIndex]) {
        props.room.games.push({
          no: nextIndex + 1, blueSide: 'left',
          bans: { left: [], right: [] },
          picks: { left: [], right: [] },
          spells: { left: [], right: [] },
          winner: null, startedAt: null, finishedAt: null
        })
      }
      props.room.live.gameIndex = nextIndex
      props.room.live.phase = 'idle'
      props.room.live.stepIndex = 0
      props.room.live.cursor = null
      props.room.live.poster = null
      props.room.live.undo = []
      props.room.live.redo = []
      props.room.live.peak = { active: false, stage: 0, entries: {} }
      emit('change')
    }

    function startNewSeries() {
      props.room.score = { left: 0, right: 0 }
      props.room.games = [{
        no: 1, blueSide: 'left',
        bans: { left: [], right: [] },
        picks: { left: [], right: [] },
        spells: { left: [], right: [] },
        winner: null, startedAt: null, finishedAt: null
      }]
      props.room.live.gameIndex = 0
      props.room.live.phase = 'idle'
      props.room.live.stepIndex = 0
      props.room.live.cursor = null
      props.room.live.poster = null
      props.room.live.swap = null
      props.room.live.undo = []
      props.room.live.redo = []
      props.room.live.peak = { active: false, stage: 0, entries: {} }
      emit('change')
      toast.ok('已开始新的一场')
    }

    /* --------- 倒计时 --------- */
    function startTimer() {
      const secs = Number(cfg.value.stepSeconds) || 30
      props.room.live.countdown = { running: true, endsAt: Date.now() + secs * 1000, duration: secs }
      emit('change')
    }
    function stopTimer() {
      props.room.live.countdown = { running: false, endsAt: null, duration: 0 }
      emit('change')
    }

    /* --------- 选边 --------- */
    function setBlue(side) {
      props.room.live.blueSide = side
      emit('change')
    }

    const phaseLabel = computed(() => {
      const p = live.value.phase
      if (p === 'idle') return '未开始'
      if (p === 'ban') return '禁用阶段'
      if (p === 'pick') return '选择阶段'
      if (p === 'swap') return '交换英雄'
      if (p === 'result') return '本局结束'
      if (p === 'peak') return '巅峰对决'
      return p
    })

    const cursorHero = computed(() => {
      const id = live.value.cursor?.heroId
      return id ? HERO_MAP.get(id) : null
    })

    const canLockPick = computed(() => {
      const st = step.value
      if (!st || st.kind !== 'pick') return false
      return !!cursorHero.value
    })

    return {
      r, live, cfg, game, steps, step, blueSide, targetSide, activeSlot,
      bannedSet, pickedL, pickedR, pickedAll, blockedMine,
      isPeak, peakActive, seriesDone, phaseLabel, cursorHero, canLockPick,
      startBp, pickHero, setSlot, lock, emptyBan, undo, redo, skip, resetGame,
      enterSwap, clickSwapPos, doSwap, autoArrange, finishSwap,
      setWinner, nextGame, startNewSeries, startTimer, stopTimer, setBlue,
      ROLE_ORDER, swapState
    }
  },
  template: `
  <div class="console-panel">
    <!-- 状态头 -->
    <div class="bp-head">
      <div class="row" style="justify-content:space-between">
        <div class="row" style="gap:8px">
          <span class="tag tag-gold">第 {{ (live.gameIndex||0)+1 }} 局</span>
          <span class="tag">{{ phaseLabel }}</span>
          <span class="tag" v-if="step && live.phase!=='idle' && live.phase!=='result' && live.phase!=='swap'">
            {{ step.kind === 'ban' ? '禁' : '选' }} {{ live.stepIndex + 1 }}/{{ steps.length }}
          </span>
        </div>
        <div class="mono" style="font-size:15px;font-weight:700">
          <span :style="{color:'var(--gold-bright)'}">{{ r.score.left }}</span>
          <span class="dim" style="margin:0 4px">:</span>
          <span :style="{color:'var(--gold-bright)'}">{{ r.score.right }}</span>
        </div>
      </div>

      <div class="row" style="margin-top:12px;gap:8px">
        <span class="hint" style="margin-right:2px">本局蓝方</span>
        <div class="segmented" style="flex:1">
          <button :class="{active: blueSide==='left'}" @click="setBlue('left')" style="flex:1">
            {{ r.left?.name || '左侧' }}
          </button>
          <button :class="{active: blueSide==='right'}" @click="setBlue('right')" style="flex:1">
            {{ r.right?.name || '右侧' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 未开始 -->
    <div class="bp-body" v-if="live.phase==='idle'">
      <div class="empty" style="padding:30px 12px">
        <div class="empty-icon"><Icon name="sword" :size="22" /></div>
        <div style="font-size:13.5px;color:var(--ink-2)">选定蓝方后开始 BP</div>
        <div class="hint">禁用与选择会实时推送到直播画面（无需手动推送）</div>
        <button class="btn btn-primary" style="margin-top:6px" @click="startBp">
          <Icon name="play" :size="14" /> 开始 BP
        </button>
      </div>
    </div>

    <!-- 进行中 -->
    <template v-else-if="live.phase==='ban' || live.phase==='pick'">
      <div class="bp-opbar">
        <div class="op-side" :class="targetSide">
          {{ targetSide === 'left' ? (r.left?.name || '左侧') : (r.right?.name || '右侧') }}
          <span class="dim" style="font-size:11px">{{ targetSide === blueSide ? '蓝方' : '红方' }}</span>
        </div>
        <div class="op-timer" :class="{ warn: (live.countdown?.running) }" @click="live.countdown?.running ? stopTimer() : startTimer()">
          <Icon :name="live.countdown?.running ? 'pause' : 'clock'" :size="14" />
          {{ live.countdown?.running ? '停止' : '计时' }}
        </div>
      </div>

      <!-- 选人时的位置选择 -->
      <div class="bp-slots" v-if="live.phase==='pick' && step && step.kind==='pick'">
        <button v-for="(role, i) in ROLE_ORDER" :key="role"
                class="slot-btn" :class="{ active: activeSlot===i }" @click="setSlot(i)">
          <span>{{ role }}</span>
          <b>{{ (targetSide==='left' ? r.left : r.right)?.players?.[i]?.name || '—' }}</b>
        </button>
      </div>

      <!-- 预选条 -->
      <div class="bp-cursor">
        <template v-if="cursorHero">
          <img :src="cursorHero.img" style="width:30px;height:30px;border-radius:6px;object-fit:cover" />
          <span style="font-weight:600">{{ cursorHero.name }}</span>
          <span class="tag" style="margin-left:auto">{{ step?.kind === 'ban' ? '待禁用' : '待锁定' }}</span>
        </template>
        <template v-else>
          <span class="hint">{{ step?.kind === 'ban' ? '从下面选一个要禁用的英雄' : '从下面选一个英雄' }}</span>
        </template>
      </div>

      <div class="bp-picker">
        <HeroPicker
          :banned="bannedSet" :picked-mine="targetSide==='left'?pickedL:pickedR"
          :picked-other="targetSide==='left'?pickedR:pickedL" :blocked="blockedMine"
          :cursor-id="live.cursor?.heroId || null"
          @pick="pickHero" />
      </div>

      <div class="bp-actions">
        <button class="btn btn-primary grow" @click="lock" :disabled="!canLockPick && step?.kind==='pick'">
          <Icon name="lock" :size="14" />
          {{ step?.kind === 'ban' ? '锁定禁用' : '锁定' }}
        </button>
        <button class="btn" v-if="step?.kind==='ban'" @click="emptyBan">空 Ban</button>
        <button class="btn btn-icon" @click="undo" title="撤回"><Icon name="undo" :size="15" /></button>
        <button class="btn btn-icon" @click="redo" title="重做"><Icon name="redo" :size="15" /></button>
        <button class="btn btn-icon" @click="skip" title="跳过这一手"><Icon name="chevron" :size="15" /></button>
      </div>
    </template>

    <!-- 交换 -->
    <div class="bp-body" v-else-if="live.phase==='swap'">
      <div class="hint" style="margin-bottom:12px">点同一方的两个位置即可交换。调整期间观众看不到变化，完成后一次性揭晓。</div>
      <div v-for="side in ['left','right']" :key="side" style="margin-bottom:14px">
        <div class="label" style="margin-bottom:6px">{{ side==='left' ? r.left?.name : r.right?.name }}</div>
        <div class="swap-row">
          <button v-for="(role, i) in ROLE_ORDER" :key="role" class="swap-cell"
                  :class="{ sel: live.swap?.side===side && (live.swap?.from===i || live.swap?.to===i) }"
                  @click="clickSwapPos(side, i)">
            <span class="dim" style="font-size:10px">{{ role }}</span>
            <span style="font-size:11px">{{ (side==='left'?r.left:r.right)?.players?.[i]?.name || '—' }}</span>
            <b v-if="game.picks[side]?.[i]" class="gold" style="font-size:11px">
              {{ (game.picks[side][i]) }}
            </b>
          </button>
        </div>
      </div>
      <div class="row" style="gap:8px;margin-top:auto">
        <button class="btn grow" @click="autoArrange">自动归位</button>
        <button class="btn btn-primary grow" @click="doSwap">交换</button>
      </div>
      <button class="btn btn-primary btn-block" style="margin-top:10px" @click="finishSwap">
        <Icon name="check" :size="14" /> 完成交换
      </button>
    </div>

    <!-- 结算 -->
    <div class="bp-body" v-else-if="live.phase==='result'">
      <div class="label" style="margin-bottom:10px">本局胜负</div>
      <div class="row" style="gap:10px">
        <button class="btn grow" :class="{ 'btn-primary': game.winner==='left' }" @click="setWinner('left')">
          {{ r.left?.name || '左侧' }} 胜
        </button>
        <button class="btn grow" :class="{ 'btn-primary': game.winner==='right' }" @click="setWinner('right')">
          {{ r.right?.name || '右侧' }} 胜
        </button>
      </div>

      <div class="hr"></div>

      <div class="row" style="gap:8px">
        <button class="btn grow" @click="nextGame">
          <Icon name="chevron" :size="14" /> 下一局
        </button>
        <button class="btn grow btn-ghost" @click="startNewSeries">开始新的一场</button>
      </div>

      <div class="callout" v-if="seriesDone" style="margin-top:14px">
        <Icon name="crown" :size="15" class="ic" />
        <span>本场已分出胜负：{{ (r.score.left > r.score.right ? r.left?.name : r.right?.name) || '—' }}</span>
      </div>

      <button class="btn btn-block btn-ghost" style="margin-top:14px" @click="resetGame">重置本局 BP</button>
    </div>

    <!-- 巅峰对决 -->
    <div class="bp-body" v-else-if="live.phase==='peak'">
      <div class="hint">巅峰对决由导播直接录入双方十名选手的英雄，再按分路揭晓。</div>
      <slot name="peak"></slot>
    </div>
  </div>`
})
