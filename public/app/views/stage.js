import { defineComponent, ref, computed, onMounted, onUnmounted, nextTick, watch } from '/vendor/vue.js'
import { route } from '../router.js'
import { api, connectRoom } from '../api.js'
import { toast, Icon } from '../ui.js'
import { HERO_MAP } from '../data/heroes.js'
import StageScene from '../components/stage-scene.js'

export default defineComponent({
  name: 'StageView',
  components: { StageScene, Icon },
  setup() {
    const mode = computed(() => route.value.name) // live | obs | watch
    const code = computed(() => route.value.params.code)

    const room = ref(null)
    const loading = ref(true)
    const error = ref('')
    const shown = ref(mode.value !== 'live') // live 端需要点击才展示
    const connected = ref(false)
    const stageEl = ref(null)
    const wrapEl = ref(null)
    const scale = ref(1)

    let conn = null
    let ro = null

    /* ---------------- 音频 ---------------- */
    const music = new Audio()
    const voice = new Audio()
    music.preload = 'auto'
    voice.preload = 'auto'
    let currentTrackId = null
    let fadeTimer = null

    function fadeTo(target, ms = 600) {
      clearInterval(fadeTimer)
      const from = music.volume
      const steps = Math.max(1, Math.round(ms / 40))
      let i = 0
      fadeTimer = setInterval(() => {
        i += 1
        const v = from + (target - from) * (i / steps)
        music.volume = Math.min(1, Math.max(0, v))
        if (i >= steps) clearInterval(fadeTimer)
      }, 40)
    }

    function stageKeyOf(r) {
      if (!r) return null
      const live = r.live || {}
      if (live.scene === 'lineup') return 'lineup'
      if (live.scene !== 'bp') return null
      const steps = live.steps || []
      const st = steps[live.stepIndex]
      const round = st?.round || 1
      if (live.phase === 'ban') return round >= 2 ? 'ban2' : 'ban1'
      if (live.phase === 'pick') return round >= 2 ? 'pick2' : 'pick1'
      return null
    }

    function syncMusic() {
      const r = room.value
      if (!r) return
      const key = stageKeyOf(r)
      const tracks = r.music?.tracks || []
      const triggers = r.music?.triggers || {}
      const trackId = key ? triggers[key] : null
      const track = tracks.find(t => t.id === trackId)
      const vol = typeof r.music?.musicVolume === 'number' ? r.music.musicVolume : 0.6

      if (!track || !track.url) {
        if (!music.paused) fadeTo(0, 500)
        setTimeout(() => { if (music.volume <= 0.01) music.pause() }, 520)
        currentTrackId = null
        return
      }
      if (currentTrackId === track.id && !music.paused) {
        music.volume = vol
        return
      }
      currentTrackId = track.id
      music.src = track.url
      music.loop = true
      music.volume = 0
      music.play().then(() => fadeTo(vol, 700)).catch(() => { /* 需要用户交互 */ })
    }

    function playVoice(heroId) {
      const r = room.value
      if (!r) return
      const h = HERO_MAP.get(heroId)
      if (!h || !h.voice) return
      const vol = typeof r.music?.voiceVolume === 'number' ? r.music.voiceVolume : 0.8
      voice.src = h.voice
      voice.volume = vol
      voice.play().catch(() => { /* ignore */ })
    }

    function applyScale() {
      const w = wrapEl.value ? wrapEl.value.clientWidth : window.innerWidth
      const h = window.innerHeight
      // OBS / 直播端按宽度铺满；观众端同样按宽度
      scale.value = w / 1920
      if (stageEl.value) {
        stageEl.value.style.transform = `scale(${scale.value})`
      }
      if (wrapEl.value) {
        wrapEl.value.style.height = `${1080 * scale.value}px`
      }
    }

    onMounted(async () => {
      if (mode.value === 'obs') document.body.classList.add('obs-mode')
      if (mode.value === 'live' || mode.value === 'obs') document.body.classList.add('stage-mode')

      try {
        const res = await api.roomByCode(code.value)
        room.value = res.room
        document.title = `${res.room.name} · BP Studio`
      } catch (e) {
        error.value = e.message || '直播地址已失效'
      } finally {
        loading.value = false
      }

      conn = connectRoom(code.value, (msg) => {
        if (msg.type === 'state' && msg.room) {
          room.value = msg.room
          connected.value = true
        }
      })
      connected.value = true

      await nextTick()
      applyScale()
      window.addEventListener('resize', applyScale)
      if (wrapEl.value) {
        ro = new ResizeObserver(applyScale)
        ro.observe(wrapEl.value)
      }
    })

    onUnmounted(() => {
      if (conn) conn.close()
      try { music.pause(); voice.pause() } catch { /* ignore */ }
      clearInterval(fadeTimer)
      if (ro) ro.disconnect()
      window.removeEventListener('resize', applyScale)
      document.body.classList.remove('obs-mode', 'stage-mode')
      document.title = 'BP Studio · 王者荣耀赛事导播'
    })

    watch(room, () => syncMusic(), { deep: false })
    watch(() => [room.value?.live?.phase, room.value?.live?.stepIndex, room.value?.live?.scene], syncMusic)

    const lastPosterTs = ref(0)
    watch(() => room.value?.live?.poster, (p) => {
      if (!p || !p.ts || p.ts === lastPosterTs.value) return
      lastPosterTs.value = p.ts
      playVoice(p.heroId)
    })

    const scene = computed(() => room.value?.live?.scene || 'countdown')
    const hideTeam = computed(() => {
      if (!room.value) return false
      if (mode.value === 'obs') {
        // OBS 端：默认不显示战队详情，除非房间开启「链接画面显示战队详情」
        return !room.value.display?.linkShowTeamPanel
      }
      return false
    })

    function reveal() {
      shown.value = true
      syncMusic()
    }

    return { mode, code, room, loading, error, shown, connected, stageEl, wrapEl, scale, scene, hideTeam, reveal }
  },
  template: `
  <div class="stage-wrap" ref="wrapEl">
    <template v-if="room">
      <div ref="stageEl" style="position:absolute;top:0;left:0;transform-origin:0 0">
        <StageScene :room="room" :scene="scene" :transparent="mode==='obs'" :hide-team-panel="hideTeam" />
      </div>

      <!-- 直播端遮罩：点击后展示 -->
      <div v-if="mode==='live' && !shown" class="stage-veil" @click="reveal">
        <div class="vicon"><Icon name="play" :size="24" /></div>
        <div class="vtitle">点击以展示直播画面</div>
        <div class="vsub">{{ room.name }} · {{ room.left?.name }} vs {{ room.right?.name }}</div>
      </div>
    </template>

    <div v-else-if="loading" style="position:absolute;inset:0;display:grid;place-items:center;background:#04070e">
      <div style="text-align:center">
        <div class="boot-mark" style="margin:0 auto 16px">BP</div>
        <div class="dim" style="font-size:13px">连接中…</div>
      </div>
    </div>

    <div v-else style="position:absolute;inset:0;display:grid;place-items:center;background:#04070e;padding:24px">
      <div style="text-align:center;max-width:420px">
        <div style="width:56px;height:56px;border-radius:16px;border:1px solid rgba(226,87,92,.4);background:rgba(226,87,92,.1);display:grid;place-items:center;margin:0 auto 16px;color:#ff9c9f">
          <Icon name="alert" :size="24" />
        </div>
        <div style="font-size:16px;font-weight:600;margin-bottom:8px">{{ error }}</div>
        <div class="hint">请确认房间地址是否完整，或该房间是否已被删除。</div>
      </div>
    </div>
  </div>`
})
