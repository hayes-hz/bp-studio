import { defineComponent, ref, computed, onMounted, onUnmounted, watch, nextTick } from '/vendor/vue.js'
import { route, navigate } from '../router.js'
import { api, connectRoom } from '../api.js'
import { toast, Icon, Modal } from '../ui.js'
import StageScene from '../components/stage-scene.js'
import BpConsole from '../components/bp-console.js'
import RoomForm from '../components/room-form.js'
import { refreshRooms } from '../store.js'
import { HERO_MAP } from '../data/heroes.js'
import { SPELLS, SPELL_MAP } from '../data/spells.js'
import { ROLE_ORDER, isPeakGame } from '../live-model.js'
import HeroPicker from '../components/hero-picker.js'

const SCENES = [
  { key: 'countdown', label: '赛前', icon: 'clock' },
  { key: 'bp', label: 'BP 板', icon: 'sword' },
  { key: 'lineup', label: '阵容', icon: 'users' },
  { key: 'beside', label: '赛间', icon: 'pauseCircle' },
  { key: 'peak', label: '巅峰对决', icon: 'crown' }
]

export default defineComponent({
  name: 'DirectorView',
  components: { StageScene, BpConsole, RoomForm, Icon, Modal, HeroPicker },
  setup() {
    const code = computed(() => route.value.params.code)
    const room = ref(null)
    const loading = ref(true)
    const error = ref('')
    const connected = ref(false)
    const mode = ref('preview') // preview | live
    const previewScene = ref('bp')
    const showForm = ref(false)
    const showMusic = ref(false)
    const pushing = ref(false)
    const dirty = ref(false)

    // 预览缩放
    const stageBox = ref(null)
    const boxW = ref(800)
    const boxH = ref(450)
    let ro = null

    let conn = null
    let pushTimer = null

    /* ---------------- 计算 ---------------- */
    const viewScene = computed(() => (mode.value === 'live' ? (room.value?.live?.scene || 'bp') : previewScene.value))
    const liveScene = computed(() => room.value?.live?.scene || 'bp')

    function frameW() {
      const w = boxW.value
      const h = boxH.value
      return Math.min(w, (h * 16) / 9)
    }
    const frameStyle = computed(() => ({
      width: frameW() + 'px',
      height: (frameW() * 9) / 16 + 'px'
    }))
    const sceneScale = computed(() => frameW() / 1920)

    /* ---------------- 加载 ---------------- */
    onMounted(async () => {
      try {
        const res = await api.roomByCode(code.value)
        room.value = res.room
        previewScene.value = res.room.live?.scene || 'bp'
        document.title = `${res.room.name} · 导播台`
      } catch (e) {
        error.value = e.message || '房间不存在或地址失效'
      } finally {
        loading.value = false
      }

      conn = connectRoom(code.value, (msg) => {
        if (msg.type !== 'state' || !msg.room) return
        // 导播端是写入方：只有在未被本地改动时才接受远端状态
        if (!dirty.value) {
          room.value = msg.room
        }
        connected.value = true
      })
      connected.value = true

      await nextTick()
      observeBox()
      window.addEventListener('resize', measure)
      window.addEventListener('keydown', onKey)
    })

    onUnmounted(() => {
      if (conn) conn.close()
      if (ro) ro.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('keydown', onKey)
      clearTimeout(pushTimer)
      document.title = 'BP Studio · 王者荣耀赛事导播'
    })

    function observeBox() {
      if (!stageBox.value) return
      measure()
      ro = new ResizeObserver(measure)
      ro.observe(stageBox.value)
    }
    function measure() {
      if (!stageBox.value) return
      boxW.value = stageBox.value.clientWidth
      boxH.value = stageBox.value.clientHeight
    }

    /* ---------------- 键盘快捷键 ---------------- */
    function onKey(e) {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return
      if (!room.value) return
      if (e.key === 'Escape') { mode.value = 'preview'; return }
    }

    /* ---------------- 推送 ---------------- */
    function schedulePush(delay = 260) {
      dirty.value = true
      clearTimeout(pushTimer)
      pushTimer = setTimeout(pushNow, delay)
    }

    async function pushNow() {
      if (!room.value) return
      pushing.value = true
      try {
        const r = room.value
        await api.pushState(code.value, {
          live: r.live,
          score: r.score,
          games: r.games,
          config: r.config,
          display: r.display,
          left: r.left,
          right: r.right,
          music: r.music
        })
        dirty.value = false
        connected.value = true
      } catch (e) {
        toast.err(e.message)
      } finally {
        pushing.value = false
      }
    }

    /* ---------------- 场景 ---------------- */
    function selectScene(key) {
      if (key === 'peak' && !room.value?.config?.peakDuel) {
        toast.err('该房间未开启巅峰对决')
        return
      }
      previewScene.value = key
      mode.value = 'preview'
      // BP 场景切换后，操作台立即可用
    }

    function pushScene() {
      if (!room.value) return
      room.value.live.scene = previewScene.value
      pushNow()
      toast.ok('已推送到直播端')
    }

    function setMode(m) {
      mode.value = m
      if (m === 'preview') previewScene.value = liveScene.value
    }

    /* ---------------- 保存房间设置 ---------------- */
    async function onRoomSaved(payload) {
      try {
        await api.updateRoom(room.value.id, payload)
        const res = await api.roomByCode(code.value)
        room.value = res.room
        showForm.value = false
        toast.ok('房间设置已保存')
        await refreshRooms()
      } catch (e) {
        toast.err(e.message)
      }
    }

    /* ---------------- 倒计时 ---------------- */
    const cdNow = ref(Date.now())
    let cdTimer = null
    onMounted(() => { cdTimer = setInterval(() => { cdNow.value = Date.now() }, 300) })
    onUnmounted(() => clearInterval(cdTimer))

    const cdSeconds = computed(() => {
      const c = room.value?.live?.countdown
      if (!c || !c.running || !c.endsAt) return null
      return Math.max(0, Math.ceil((c.endsAt - cdNow.value) / 1000))
    })
    const cdDisplay = computed(() => {
      const s = cdSeconds.value
      if (s === null) return '--:--'
      return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    })

    function startCountdown(secs) {
      if (!room.value) return
      room.value.live.countdown = {
        running: true,
        endsAt: Date.now() + secs * 1000,
        duration: secs,
        title: room.value.live.countdown?.title || ''
      }
      room.value.live.scene = 'countdown'
      previewScene.value = 'countdown'
      schedulePush(0)
    }
    function updateCountdownTitle(v) {
      if (!room.value) return
      room.value.live.countdown = { ...(room.value.live.countdown || {}), title: v }
      schedulePush()
    }
    function stopCountdown() {
      if (!room.value) return
      room.value.live.countdown = {
        running: false,
        endsAt: null,
        duration: 0,
        display: cdDisplay.value !== '--:--' ? cdDisplay.value : '',
        title: room.value.live.countdown?.title || ''
      }
      schedulePush(0)
    }

    /* ---------------- 赛间 ---------------- */
    function updateBeside(field, value) {
      if (!room.value) return
      room.value.live.beside = { ...(room.value.live.beside || {}), [field]: value }
      schedulePush()
    }

    /* ---------------- 巅峰对决 ---------------- */
    const peakPick = ref(null) // { side, slot }
    const peakData = computed(() => {
      const p = room.value?.live?.peak || {}
      return p.entries || {}
    })

    function startPeak() {
      if (!room.value) return
      room.value.live.phase = 'peak'
      room.value.live.peak = { active: true, stage: 0, entries: room.value.live.peak?.entries || {} }
      room.value.live.scene = 'peak'
      previewScene.value = 'peak'
      schedulePush(0)
    }

    function openPeakPick(side, slot) {
      peakPick.value = { side, slot }
    }

    function setPeakHero(hero) {
      if (!peakPick.value || !room.value) return
      const key = `${peakPick.value.side}:${peakPick.value.slot}`
      const cur = { ...(peakData.value[key] || {}) }
      cur.heroId = hero.id
      if (!cur.spell) cur.spell = ROLE_ORDER[peakPick.value.slot] === '打野' ? 80104 : 80115
      room.value.live.peak.entries = { ...peakData.value, [key]: cur }
      peakPick.value = null
      schedulePush()
    }

    function setPeakSpell(key, spellId) {
      const cur = { ...(peakData.value[key] || {}) }
      cur.spell = Number(spellId)
      room.value.live.peak.entries = { ...peakData.value, [key]: cur }
      schedulePush()
    }

    function revealNext() {
      const p = room.value.live.peak
      p.stage = Math.min(5, (p.stage || 0) + 1)
      room.value.live.scene = 'peak'
      previewScene.value = 'peak'
      schedulePush(0)
    }
    function revealPrev() {
      const p = room.value.live.peak
      p.stage = Math.max(0, (p.stage || 0) - 1)
      schedulePush(0)
    }
    function resetReveal() {
      room.value.live.peak.stage = 0
      schedulePush(0)
    }
    function endReveal() {
      room.value.live.phase = 'result'
      schedulePush(0)
    }

    /* ---------------- 音乐 ---------------- */
    const DISABLED = []
    function addTrack() {
      if (!room.value) return
      const url = prompt('填写音频地址（mp3 / wav）或留空后上传文件')
      if (url === null) return
      const list = room.value.music?.tracks || []
      room.value.music = { ...(room.value.music || {}), tracks: [...list, { id: 'tk_' + Date.now(), name: '曲目 ' + (list.length + 1), url }] }
      schedulePush()
    }
    function uploadTrack(ev) {
      const file = ev.target.files && ev.target.files[0]
      ev.target.value = ''
      if (!file || !room.value) return
      if (!/^audio\//.test(file.type)) { toast.err('请选择音频文件'); return }
      if (file.size > 6 * 1024 * 1024) { toast.err('音频请小于 6MB'); return }
      const reader = new FileReader()
      reader.onload = () => {
        const list = room.value.music?.tracks || []
        room.value.music = {
          ...(room.value.music || {}),
          tracks: [...list, { id: 'tk_' + Date.now(), name: file.name.replace(/\.[^.]+$/, ''), url: reader.result }]
        }
        schedulePush()
        toast.ok('已添加曲目')
      }
      reader.readAsDataURL(file)
    }
    function removeTrack(id) {
      const list = (room.value.music?.tracks || []).filter(t => t.id !== id)
      room.value.music = { ...(room.value.music || {}), tracks: list }
      schedulePush()
    }
    function setTrigger(stage, trackId) {
      const triggers = { ...(room.value.music?.triggers || {}) }
      triggers[stage] = trackId
      room.value.music = { ...(room.value.music || {}), triggers }
      schedulePush()
    }
    function setVolume(kind, v) {
      room.value.music = { ...(room.value.music || {}), [kind]: Number(v) }
      schedulePush()
    }

    const musicStages = [
      { key: 'ban1', label: '禁用 · 第一阶段' },
      { key: 'ban2', label: '禁用 · 第二阶段' },
      { key: 'pick1', label: '选择 · 第一阶段' },
      { key: 'pick2', label: '选择 · 第二阶段' },
      { key: 'lineup', label: '本局阵容亮出后' }
    ]

    /* ---------------- 返回 ---------------- */
    function back() {
      navigate('/console/rooms')
    }

    return {
      code, room, loading, error, connected, mode, previewScene, viewScene, liveScene,
      showForm, showMusic, pushing, dirty, stageBox, frameStyle, sceneScale,
      SCENES, selectScene, pushScene, setMode, onRoomSaved, schedulePush,
      cdDisplay, cdSeconds, startCountdown, stopCountdown, updateCountdownTitle,
      updateBeside,
      peakPick, peakData, startPeak, openPeakPick, setPeakHero, setPeakSpell,
      revealNext, revealPrev, resetReveal, endReveal,
      addTrack, uploadTrack, removeTrack, setTrigger, setVolume, musicStages,
      back, HERO_MAP, SPELLS, SPELL_MAP, ROLE_ORDER, isPeakGame
    }
  },
  template: `
  <div v-if="room" class="dir-shell">
    <header class="dir-top">
      <button class="btn btn-sm btn-ghost" @click="back"><Icon name="arrowLeft" :size="15" /></button>
      <div class="grow" style="min-width:0">
        <div class="rname">{{ room.name }}</div>
      </div>
      <span class="tag tag-blue" v-if="room.event">{{ room.event.leagueShort }} · {{ room.event.stageName }}</span>
      <span class="tag tag-gold">BO{{ room.config.boFormat }}</span>
      <span class="tag">第 {{ (room.live.gameIndex||0)+1 }} 局</span>
      <span class="conn" :class="{ off: !connected }"><span class="d"></span>{{ connected ? '已连接' : '连接中' }}</span>

      <div style="margin-left:auto" class="row">
        <button class="btn btn-sm btn-ghost btn-icon" @click="showMusic = true" title="音乐配置"><Icon name="music" :size="15" /></button>
        <button class="btn btn-sm btn-ghost" @click="showForm = true"><Icon name="edit" :size="14" /> 房间设置</button>
        <button class="btn btn-sm btn-ghost btn-icon" @click="navigate('/live/' + room.code)" title="打开直播端"><Icon name="external" :size="14" /></button>
        <button class="btn btn-sm btn-primary" @click="pushScene">
          <Icon name="upload" :size="14" /> 推送到直播端
        </button>
      </div>
    </header>

    <div class="dir-main">
      <!-- 场景 -->
      <aside class="scene-rail">
        <button v-for="s in SCENES" :key="s.key" class="scene-btn"
                :class="{ active: previewScene === s.key }"
                :style="s.key==='peak' && !room.config.peakDuel ? {opacity:.4} : {}"
                @click="selectScene(s.key)">
          <span v-if="liveScene === s.key" class="live-dot"></span>
          <Icon :name="s.icon" :size="18" />
          <span class="sname">{{ s.label }}</span>
        </button>
      </aside>

      <!-- 预览 -->
      <section class="dir-preview">
        <div class="preview-bar">
          <div class="segmented">
            <button :class="{ active: mode==='preview' }" @click="setMode('preview')">预览</button>
            <button :class="{ active: mode==='live' }" @click="setMode('live')">实时</button>
          </div>
          <span class="preview-note" v-if="mode==='preview'">
            <Icon name="eye" :size="13" /> 你正在编辑、尚未推送的画面
          </span>
          <span class="preview-note" v-else>
            <Icon name="monitor" :size="13" /> 直播端此刻的画面
          </span>
          <span class="preview-note warn" v-if="dirty" style="margin-left:auto">
            <Icon name="alert" :size="13" /> 有改动尚未推送
          </span>
          <span class="preview-note" v-else style="margin-left:auto">
            <Icon name="check" :size="13" /> 已同步
          </span>
        </div>

        <div class="preview-stage" ref="stageBox">
          <div class="preview-frame" :class="{ 'live-frame': mode==='live' }" :style="frameStyle">
            <div class="preview-badge" :class="{ live: mode==='live' }">
              <Icon :name="mode==='live' ? 'monitor' : 'eye'" :size="11" />
              {{ mode==='live' ? '实时画面' : '预览' }}
            </div>
            <div style="position:absolute;top:0;left:0;transform-origin:0 0"
                 :style="{ transform: 'scale(' + sceneScale + ')' }">
              <StageScene :room="room" :scene="viewScene" />
            </div>
          </div>
        </div>

        <div class="preview-foot">
          <span class="pf-item"><Icon name="monitor" :size="12" /> 1920 × 1080</span>
          <span class="pf-item">
            <span class="pf-dot" :class="{ off: !connected }"></span>
            {{ connected ? '实时同步' : '连接中' }}
          </span>
          <span class="pf-item" style="margin-left:auto">
            当前场景 · {{ SCENES.find(s => s.key === previewScene)?.label || '—' }}
          </span>
        </div>
      </section>

      <!-- 操作台 -->
      <aside class="console-panel">
        <BpConsole v-if="previewScene==='bp' || previewScene==='peak'" :room="room" @change="schedulePush" />

        <!-- 倒计时 -->
        <template v-if="previewScene==='countdown'">
          <div class="console-head">
            <h3 style="font-size:14px">赛前倒计时</h3>
            <span class="tag" v-if="cdSeconds !== null"><span class="dot live"></span>运行中</span>
          </div>
          <div class="console-scroll">
            <div class="cd-display">
              <div class="v">{{ cdDisplay }}</div>
              <div class="l">倒计时</div>
            </div>
            <div class="cd-quick">
              <button v-for="s in [5,10,30,60,120]" :key="s" @click="startCountdown(s)">{{ s }}s</button>
            </div>
            <div class="row" style="gap:8px">
              <button class="btn grow" @click="stopCountdown" :disabled="cdSeconds===null">
                <Icon name="pause" :size="13" /> 暂停
              </button>
              <button class="btn grow btn-primary" @click="startCountdown(room.live.countdown?.duration || 30)">
                <Icon name="play" :size="13" /> 重新开始
              </button>
            </div>

            <div class="field" style="margin-top:6px">
              <label class="label">倒计时上方文案</label>
              <input class="input" :value="room.live.countdown?.title || ''"
                     @input="updateCountdownTitle($event.target.value)"
                     placeholder="距离比赛开始还有" />
            </div>

            <div class="callout">
              <Icon name="alert" :size="14" class="ic" />
              <span>倒计时是现场操作，点开始后立即显示在直播画面，无需推送。</span>
            </div>
          </div>
        </template>

        <!-- 阵容 -->
        <template v-if="previewScene==='lineup'">
          <div class="console-head">
            <h3 style="font-size:14px">本局阵容</h3>
            <span class="tag tag-gold">{{ room.score.left }} : {{ room.score.right }}</span>
          </div>
          <div class="console-scroll">
            <div class="hint">阵容画面按 BP 结果自动生成，包含五路英雄、选手与召唤师技能。</div>
            <div class="callout">
              <Icon name="alert" :size="14" class="ic" />
              <span>切到阵容场景后点「推送到直播端」，观众才会看到。BP 操作仍会实时生效。</span>
            </div>
            <button class="btn btn-block" @click="pushScene">
              <Icon name="upload" :size="14" /> 推送到直播端
            </button>
          </div>
        </template>

        <!-- 赛间 -->
        <template v-if="previewScene==='beside'">
          <div class="console-head"><h3 style="font-size:14px">赛间画面</h3></div>
          <div class="console-scroll">
            <div class="field">
              <label class="label">顶部局号</label>
              <input class="input" :value="room.live.beside?.num || ''"
                     @input="updateBeside('num', $event.target.value)" placeholder="例如 06" />
            </div>
            <div class="field">
              <label class="label">主标题</label>
              <input class="input" :value="room.live.beside?.title || ''"
                     @input="updateBeside('title', $event.target.value)" placeholder="例如 赛间" />
            </div>
            <div class="field">
              <label class="label">副标题</label>
              <input class="input" :value="room.live.beside?.sub || ''"
                     @input="updateBeside('sub', $event.target.value)" placeholder="选填" />
            </div>
            <button class="btn btn-block btn-primary" style="margin-top:6px" @click="pushScene">
              <Icon name="upload" :size="14" /> 推送到直播端
            </button>
          </div>
        </template>

        <!-- 巅峰对决 -->
        <template v-if="previewScene==='peak'">
          <div class="console-head">
            <h3 style="font-size:14px">巅峰对决</h3>
            <span class="tag tag-gold">已揭晓 {{ room.live.peak?.stage || 0 }}/5</span>
          </div>
          <div class="console-scroll">
            <div class="hint">点位置录入英雄与召唤师技能，再按分路逐一揭晓。</div>

            <div v-for="side in ['left','right']" :key="side">
              <div class="label" style="margin-bottom:6px">
                {{ side === 'left' ? room.left?.name : room.right?.name }}
              </div>
              <div class="col" style="gap:6px">
                <div v-for="(role, i) in ROLE_ORDER" :key="role" class="track-row">
                  <span class="tag" style="min-width:58px;justify-content:center">{{ role }}</span>
                  <img v-if="peakData[side+':'+i]?.heroId"
                       :src="HERO_MAP.get(peakData[side+':'+i].heroId)?.img"
                       style="width:30px;height:30px;border-radius:6px;object-fit:cover" />
                  <span class="grow" style="font-size:12px">
                    {{ peakData[side+':'+i]?.heroId ? HERO_MAP.get(peakData[side+':'+i].heroId)?.name : '未录入' }}
                  </span>
                  <select class="select" style="width:96px;height:28px;font-size:11px"
                          :value="peakData[side+':'+i]?.spell || 80115"
                          @change="setPeakSpell(side+':'+i, $event.target.value)">
                    <option v-for="sp in SPELLS" :key="sp.id" :value="sp.id">{{ sp.name }}</option>
                  </select>
                  <button class="btn btn-sm" @click="openPeakPick(side, i)">选择</button>
                </div>
              </div>
            </div>

            <div class="row" style="gap:6px;margin-top:8px">
              <button class="btn btn-sm grow" @click="revealPrev"><Icon name="undo" :size="12" /> 上一路</button>
              <button class="btn btn-sm grow" @click="resetReveal">重置</button>
              <button class="btn btn-sm grow btn-primary" @click="revealNext">揭晓 <Icon name="chevron" :size="12" /></button>
            </div>
            <button class="btn btn-block" @click="endReveal">结束揭晓</button>
          </div>
        </template>
      </aside>
    </div>

    <!-- 房间编辑 -->
    <RoomForm :show="showForm" :room="room" @close="showForm=false" @saved="onRoomSaved" />

    <!-- 英雄选择（巅峰） -->
    <Modal :show="!!peakPick" title="选择英雄" width="720px" @close="peakPick=null">
      <HeroPicker
        :banned="new Set()"
        :picked-mine="new Set()"
        :picked-other="new Set()"
        :blocked="new Set()"
        @pick="setPeakHero" />
    </Modal>

    <!-- 音乐 -->
    <Modal :show="showMusic" title="音乐配置" width="720px" @close="showMusic=false">
      <div class="col" style="gap:16px">
        <div class="row" style="gap:8px">
          <label class="btn btn-sm" style="cursor:pointer">
            <Icon name="upload" :size="13" /> 上传曲目
            <input type="file" accept="audio/*" style="display:none" @change="uploadTrack" />
          </label>
          <button class="btn btn-sm btn-ghost" @click="addTrack"><Icon name="link" :size="13" /> 添加外链</button>
          <span class="hint" style="margin-left:auto">{{ (room.music?.tracks || []).length }} 首</span>
        </div>

        <div class="col" style="gap:6px" v-if="(room.music?.tracks || []).length">
          <div v-for="t in room.music.tracks" :key="t.id" class="track-row">
            <Icon name="music" :size="14" style="color:var(--gold)" />
            <span class="grow tn">{{ t.name }}</span>
            <button class="btn btn-sm btn-ghost" @click="removeTrack(t.id)"><Icon name="trash" :size="12" /></button>
          </div>
        </div>
        <div v-else class="empty" style="padding:26px">
          <div class="hint">还没有曲目，上传音频后即可按阶段绑定</div>
        </div>

        <hr class="hr" />

        <div v-for="s in musicStages" :key="s.key" class="row">
          <span style="width:132px;font-size:12.5px;color:var(--ink-2)">{{ s.label }}</span>
          <select class="select" style="flex:1"
                  :value="room.music?.triggers?.[s.key] || ''"
                  @change="setTrigger(s.key, $event.target.value)">
            <option value="">不播放</option>
            <option v-for="t in (room.music?.tracks || [])" :key="t.id" :value="t.id">{{ t.name }}</option>
          </select>
        </div>

        <div class="row">
          <span style="width:132px;font-size:12.5px;color:var(--ink-2)">音乐音量</span>
          <input type="range" min="0" max="1" step="0.05" :value="room.music?.musicVolume ?? 0.6"
                 @input="setVolume('musicVolume', $event.target.value)" style="flex:1;accent-color:#c8a961" />
        </div>
        <div class="row">
          <span style="width:132px;font-size:12.5px;color:var(--ink-2)">语音音量</span>
          <input type="range" min="0" max="1" step="0.05" :value="room.music?.voiceVolume ?? 0.8"
                 @input="setVolume('voiceVolume', $event.target.value)" style="flex:1;accent-color:#c8a961" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-primary" @click="showMusic=false">完成</button>
      </template>
    </Modal>
  </div>

  <div v-else-if="loading" style="height:100vh;display:grid;place-items:center">
    <div class="dim">加载中…</div>
  </div>
  <div v-else style="height:100vh;display:grid;place-items:center">
    <div style="text-align:center">
      <div style="font-size:16px;font-weight:600;margin-bottom:8px">{{ error }}</div>
      <button class="btn btn-sm" @click="back">返回房间列表</button>
    </div>
  </div>`
})
