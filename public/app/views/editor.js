import { defineComponent, ref, reactive, computed, watch, onMounted } from '/vendor/vue.js'
import { session, refreshRooms } from '../store.js'
import { api } from '../api.js'
import { Icon, toast } from '../ui.js'

const DEFAULT_THEME = {
  bgType: 'gradient',
  bgColor: '#faf6ec',
  gradient: {
    angle: 135,
    stops: [
      { pos: 0, color: '#fdfbf5' },
      { pos: 52, color: '#f7f1e3' },
      { pos: 100, color: '#efe7d5' }
    ]
  },
  bgImage: '',
  bgVideo: '',
  overlays: [],
  lineup: { cardBg: '#ffffff', cardBorder: '#c9a227', accent: '#b8860b', text: '#1d1913', dim: 'rgba(29,25,19,.55)' },
  bp: { frame: '#c9a227', panel: 'rgba(255,253,248,.94)', accent: '#b8860b' }
}

const PRESETS = [
  { name: '白金（默认）', theme: DEFAULT_THEME },
  {
    name: '午夜青',
    theme: {
      bgType: 'gradient', bgColor: '#04101a',
      gradient: { angle: 140, stops: [{ pos: 0, color: '#093040' }, { pos: 55, color: '#051a25' }, { pos: 100, color: '#020a10' }] },
      bgImage: '', bgVideo: '', overlays: [],
      lineup: { cardBg: '#06202c', cardBorder: '#4fd6c8', accent: '#6fe6d8', text: '#eafcff', dim: 'rgba(234,252,255,.6)' },
      bp: { frame: '#4fd6c8', panel: 'rgba(4,20,28,.88)', accent: '#6fe6d8' }
    }
  },
  {
    name: '赤曜',
    theme: {
      bgType: 'gradient', bgColor: '#12060a',
      gradient: { angle: 145, stops: [{ pos: 0, color: '#3a1018' }, { pos: 55, color: '#1a0810' }, { pos: 100, color: '#0a0306' }] },
      bgImage: '', bgVideo: '', overlays: [],
      lineup: { cardBg: '#220a12', cardBorder: '#e07a72', accent: '#f0908a', text: '#fff0ee', dim: 'rgba(255,240,238,.6)' },
      bp: { frame: '#e07a72', panel: 'rgba(24,6,12,.88)', accent: '#f0908a' }
    }
  },
  {
    name: '纯黑赛事',
    theme: {
      bgType: 'color', bgColor: '#050505',
      gradient: DEFAULT_THEME.gradient,
      bgImage: '', bgVideo: '', overlays: [],
      lineup: { cardBg: '#0d0d0f', cardBorder: '#ffffff', accent: '#ffffff', text: '#ffffff', dim: 'rgba(255,255,255,.55)' },
      bp: { frame: '#ffffff', panel: 'rgba(8,8,8,.9)', accent: '#ffffff' }
    }
  }
]

function clone(o) { return JSON.parse(JSON.stringify(o)) }

export default defineComponent({
  name: 'EditorView',
  components: { Icon },
  setup() {
    const roomId = ref('')
    const theme = reactive(clone(DEFAULT_THEME))
    const saving = ref(false)
    const tab = ref('bg')

    const rooms = computed(() => session.rooms)
    const room = computed(() => session.rooms.find(r => r.id === roomId.value) || null)

    onMounted(async () => {
      if (!session.rooms.length) await refreshRooms()
      roomId.value = session.rooms[0]?.id || ''
    })

    watch(roomId, () => {
      const r = room.value
      if (!r) return
      const t = { ...clone(DEFAULT_THEME), ...clone(r.theme || {}) }
      Object.assign(theme, t)
    }, { immediate: true })

    watch(() => room.value?.theme, (t) => {
      if (!t) return
      Object.assign(theme, { ...clone(DEFAULT_THEME), ...clone(t) })
    })

    /* ---------- 背景 ---------- */
    function addStop() {
      theme.gradient.stops.push({ pos: 100, color: '#e0b455' })
    }
    function removeStop(i) {
      if (theme.gradient.stops.length <= 2) { toast.err('至少保留两个色标'); return }
      theme.gradient.stops.splice(i, 1)
    }
    function applyPreset(p) {
      Object.assign(theme, clone(p.theme))
      toast.ok(`已应用预设：${p.name}`)
    }

    function uploadImage(ev, target) {
      const file = ev.target.files && ev.target.files[0]
      ev.target.value = ''
      if (!file) return
      if (!/^image\//.test(file.type)) { toast.err('请选择图片'); return }
      if (file.size > 6 * 1024 * 1024) { toast.err('图片请小于 6MB'); return }
      const reader = new FileReader()
      reader.onload = () => {
        const img = new Image()
        img.onload = () => {
          const max = 1920
          const s = Math.min(1, max / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(img.width * s)
          canvas.height = Math.round(img.height * s)
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
          const url = canvas.toDataURL('image/webp', 0.86)
          if (target === 'bg') theme.bgImage = url
          else theme.overlays.push({ id: 'ov_' + Date.now(), type: 'image', url, layer: 'above', opacity: 1, visible: true })
        }
        img.src = reader.result
      }
      reader.readAsDataURL(file)
    }

    function uploadVideo(ev, target) {
      const file = ev.target.files && ev.target.files[0]
      ev.target.value = ''
      if (!file) return
      if (file.size > 8 * 1024 * 1024) { toast.err('视频请小于 8MB，或直接填写外链地址'); return }
      const reader = new FileReader()
      reader.onload = () => {
        if (target === 'bg') theme.bgVideo = reader.result
        else theme.overlays.push({ id: 'ov_' + Date.now(), type: 'video', url: reader.result, layer: 'above', opacity: 1, visible: true })
      }
      reader.readAsDataURL(file)
    }

    function removeOverlay(id) {
      theme.overlays = theme.overlays.filter(o => o.id !== id)
    }

    /* ---------- 预览样式 ---------- */
    const previewStyle = computed(() => {
      const t = theme
      if (t.bgType === 'image' && t.bgImage) {
        return { backgroundImage: `url(${t.bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
      }
      if (t.bgType === 'video') return { background: '#000' }
      if (t.bgType === 'color') return { background: t.bgColor }
      const stops = [...(t.gradient.stops || [])]
        .sort((a, b) => a.pos - b.pos)
        .map(s => `${s.color} ${s.pos}%`)
        .join(', ')
      return { background: `linear-gradient(${t.gradient.angle}deg, ${stops})` }
    })

    const gradientCss = computed(() => {
      const stops = [...(theme.gradient.stops || [])].sort((a, b) => a.pos - b.pos).map(s => `${s.color} ${s.pos}%`).join(', ')
      return `linear-gradient(${theme.gradient.angle}deg, ${stops})`
    })

    /* ---------- 保存 ---------- */
    async function save() {
      if (!room.value) { toast.err('请先选择房间'); return }
      saving.value = true
      try {
        await api.updateRoom(room.value.id, { theme: clone(theme) })
        toast.ok('场景已保存')
        await refreshRooms()
      } catch (e) {
        toast.err(e.message)
      } finally {
        saving.value = false
      }
    }

    function resetToDefault() {
      Object.assign(theme, clone(DEFAULT_THEME))
      toast('已恢复默认场景')
    }

    return {
      rooms, roomId, room, theme, tab, saving, PRESETS,
      previewStyle, gradientCss,
      addStop, removeStop, applyPreset, uploadImage, uploadVideo, removeOverlay,
      save, resetToDefault
    }
  },
  template: `
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Scene Editor</div>
        <h1>场景编辑器</h1>
        <p>调整直播画面的背景与配色，改动只影响所选房间。</p>
      </div>
      <div class="row">
        <select class="select" v-model="roomId" style="width:200px">
          <option v-for="r in rooms" :key="r.id" :value="r.id">{{ r.name }}</option>
        </select>
        <button class="btn btn-ghost" @click="resetToDefault">恢复默认</button>
        <button class="btn btn-primary" :disabled="saving || !room" @click="save">
          <Icon name="check" :size="14" /> 保存
        </button>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:20px;align-items:start">
      <!-- 预览 -->
      <div class="card">
        <div class="card-head">
          <h3><span class="dot"></span>画面预览</h3>
          <span class="hint">{{ room ? room.name : '未选择房间' }}</span>
        </div>
        <div class="card-body">
          <div style="position:relative;width:100%;aspect-ratio:16/9;border-radius:12px;overflow:hidden;border:1px solid var(--line)" :style="previewStyle">
            <video v-if="theme.bgType==='video' && theme.bgVideo" :src="theme.bgVideo" autoplay muted loop playsinline
                   style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>

            <!-- 素材层：内容之下 -->
            <template v-for="o in theme.overlays.filter(x=>x.layer==='below' && x.visible)" :key="o.id">
              <img v-if="o.type==='image'" :src="o.url" :style="{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',opacity:o.opacity}" />
              <video v-else :src="o.url" autoplay muted loop playsinline :style="{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',opacity:o.opacity}" />
            </template>

            <!-- 占位 BP 板 -->
            <div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:space-between;padding:5%">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <div style="display:flex;align-items:center;gap:10px">
                  <div style="width:34px;height:34px;border-radius:8px;background:rgba(184,134,11,.14);border:1px solid" :style="{borderColor: theme.bp.frame}"></div>
                  <div :style="{fontSize:'13px', color: theme.lineup.text, opacity:.85}">左侧战队</div>
                </div>
                <div :style="{fontSize:'20px', fontWeight:800, color: theme.lineup.accent, letterSpacing:'1px'}">1 : 0</div>
                <div style="display:flex;align-items:center;gap:10px">
                  <div :style="{fontSize:'13px', color: theme.lineup.text, opacity:.85}">右侧战队</div>
                  <div style="width:34px;height:34px;border-radius:8px;background:rgba(184,134,11,.14);border:1px solid" :style="{borderColor: theme.bp.frame}"></div>
                </div>
              </div>
              <div style="display:flex;gap:8px;justify-content:center">
                <div v-for="i in 5" :key="'l'+i" style="width:52px;height:52px;border-radius:8px"
                     :style="{background:theme.lineup.cardBg,border:'1px solid '+theme.lineup.cardBorder}"></div>
                <div style="width:60px"></div>
                <div v-for="i in 5" :key="'r'+i" style="width:52px;height:52px;border-radius:8px"
                     :style="{background:theme.lineup.cardBg,border:'1px solid '+theme.lineup.cardBorder}"></div>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:11px" :style="{color:theme.lineup.dim}">
                <span>BP 规则第一行</span><span :style="{color:theme.lineup.accent}">BO3</span><span>BP 规则第二行</span>
              </div>
            </div>

            <!-- 素材层：内容之上 -->
            <template v-for="o in theme.overlays.filter(x=>x.layer==='above' && x.visible)" :key="o.id">
              <img v-if="o.type==='image'" :src="o.url" :style="{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',opacity:o.opacity}" />
              <video v-else :src="o.url" autoplay muted loop playsinline :style="{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',opacity:o.opacity}" />
            </template>
          </div>

          <div class="hint" style="margin-top:12px">
            这是取景示意。完整效果请打开该房间的
            <b class="gold" v-if="room">/live/{{ room.code }}</b> 查看。
          </div>

          <div style="margin-top:16px">
            <div class="label" style="margin-bottom:8px">配色预设</div>
            <div class="row wrap" style="gap:8px">
              <button v-for="p in PRESETS" :key="p.name" class="btn btn-sm btn-ghost" @click="applyPreset(p)">{{ p.name }}</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 设置 -->
      <div class="card">
        <div class="card-head" style="padding:14px 16px">
          <div class="segmented">
            <button :class="{active: tab==='bg'}" @click="tab='bg'">背景</button>
            <button :class="{active: tab==='layer'}" @click="tab='layer'">素材</button>
            <button :class="{active: tab==='color'}" @click="tab='color'">配色</button>
          </div>
        </div>

        <div class="card-body" style="max-height:640px;overflow:auto">
          <!-- 背景 -->
          <div v-if="tab==='bg'" class="col" style="gap:16px">
            <div class="field">
              <label class="label">背景类型</label>
              <div class="segmented">
                <button :class="{active: theme.bgType==='color'}" @click="theme.bgType='color'">纯色</button>
                <button :class="{active: theme.bgType==='gradient'}" @click="theme.bgType='gradient'">渐变</button>
                <button :class="{active: theme.bgType==='image'}" @click="theme.bgType='image'">图片</button>
                <button :class="{active: theme.bgType==='video'}" @click="theme.bgType='video'">视频</button>
              </div>
            </div>

            <div class="field" v-if="theme.bgType==='color'">
              <label class="label">背景颜色</label>
              <div class="row">
                <input type="color" v-model="theme.bgColor" style="width:46px;height:36px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                <input class="input mono" v-model="theme.bgColor" style="flex:1" />
              </div>
            </div>

            <div v-if="theme.bgType==='gradient'" class="col" style="gap:12px">
              <div style="height:40px;border-radius:10px;border:1px solid var(--line-2)" :style="{ background: gradientCss }"></div>
              <div class="field">
                <label class="label">角度 <span class="gold mono">{{ theme.gradient.angle }}°</span></label>
                <input type="range" min="0" max="360" v-model.number="theme.gradient.angle" style="accent-color:#e0b455" />
              </div>
              <div class="col" style="gap:8px">
                <div class="row" v-for="(s, i) in theme.gradient.stops" :key="i">
                  <input type="color" v-model="s.color" style="width:36px;height:30px;border-radius:6px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                  <input class="input mono" v-model="s.color" style="width:96px" />
                  <input type="range" min="0" max="100" v-model.number="s.pos" style="flex:1;accent-color:#e0b455" />
                  <span class="mono dim" style="width:38px;text-align:right">{{ s.pos }}%</span>
                  <button class="btn btn-sm btn-ghost" @click="removeStop(i)"><Icon name="x" :size="12" /></button>
                </div>
                <button class="btn btn-sm btn-ghost" @click="addStop"><Icon name="plus" :size="12" /> 加色标</button>
              </div>
            </div>

            <div class="field" v-if="theme.bgType==='image'">
              <label class="label">背景图片</label>
              <label class="btn btn-sm" style="cursor:pointer">
                <Icon name="upload" :size="13" /> 上传背景图片
                <input type="file" accept="image/*" style="display:none" @change="uploadImage($event, 'bg')" />
              </label>
              <div class="hint" v-if="theme.bgImage">已上传</div>
            </div>

            <div class="field" v-if="theme.bgType==='video'">
              <label class="label">背景视频（自动循环）</label>
              <label class="btn btn-sm" style="cursor:pointer">
                <Icon name="upload" :size="13" /> 上传视频
                <input type="file" accept="video/*" style="display:none" @change="uploadVideo($event, 'bg')" />
              </label>
              <div class="hint" v-if="theme.bgVideo">已上传</div>
            </div>
          </div>

          <!-- 素材 -->
          <div v-if="tab==='layer'" class="col" style="gap:12px">
            <div class="hint">素材会叠在画面上。放在「内容之下」会被 BP 板盖住，适合做底纹；「内容之上」适合放台标、角标。</div>
            <div class="row" style="gap:8px">
              <label class="btn btn-sm" style="cursor:pointer">
                <Icon name="image" :size="13" /> 加图片
                <input type="file" accept="image/*" style="display:none" @change="uploadImage($event, 'overlay')" />
              </label>
              <label class="btn btn-sm" style="cursor:pointer">
                <Icon name="layers" :size="13" /> 加视频
                <input type="file" accept="video/*" style="display:none" @change="uploadVideo($event, 'overlay')" />
              </label>
            </div>

            <div v-if="!theme.overlays.length" class="empty" style="padding:28px 10px">
              <div class="hint">还没有素材</div>
            </div>

            <div v-for="o in theme.overlays" :key="o.id"
                 style="border:1px solid var(--line);border-radius:10px;padding:10px">
              <div class="row" style="justify-content:space-between;margin-bottom:8px">
                <span class="tag">{{ o.type === 'image' ? '图片' : '视频' }}</span>
                <button class="btn btn-sm btn-ghost" @click="removeOverlay(o.id)"><Icon name="trash" :size="12" /></button>
              </div>
              <div class="row" style="gap:8px;margin-bottom:8px">
                <select class="select" v-model="o.layer" style="width:120px">
                  <option value="below">内容之下</option>
                  <option value="above">内容之上</option>
                </select>
                <label class="switch" style="margin-left:auto">
                  <input type="checkbox" v-model="o.visible" /><span class="track"></span>
                </label>
              </div>
              <div class="row" style="gap:8px">
                <span class="hint" style="width:36px">透明</span>
                <input type="range" min="0" max="1" step="0.05" v-model.number="o.opacity" style="flex:1;accent-color:#e0b455" />
                <span class="mono dim" style="width:34px;text-align:right">{{ Math.round(o.opacity * 100) }}%</span>
              </div>
            </div>
          </div>

          <!-- 配色 -->
          <div v-if="tab==='color'" class="col" style="gap:16px">
            <div class="field">
              <label class="label">BP 板描边 / 高光</label>
              <div class="row">
                <input type="color" v-model="theme.bp.frame" style="width:46px;height:34px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                <input class="input mono" v-model="theme.bp.frame" style="flex:1" />
              </div>
            </div>
            <div class="field">
              <label class="label">BP 板底色（可含透明度）</label>
              <input class="input mono" v-model="theme.bp.panel" />
            </div>
            <div class="field">
              <label class="label">阵容卡底色</label>
              <div class="row">
                <input type="color" v-model="theme.lineup.cardBg" style="width:46px;height:34px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                <input class="input mono" v-model="theme.lineup.cardBg" style="flex:1" />
              </div>
            </div>
            <div class="field">
              <label class="label">阵容卡描边</label>
              <div class="row">
                <input type="color" v-model="theme.lineup.cardBorder" style="width:46px;height:34px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                <input class="input mono" v-model="theme.lineup.cardBorder" style="flex:1" />
              </div>
            </div>
            <div class="field">
              <label class="label">强调色（比分、标题）</label>
              <div class="row">
                <input type="color" v-model="theme.lineup.accent" style="width:46px;height:34px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                <input class="input mono" v-model="theme.lineup.accent" style="flex:1" />
              </div>
            </div>
            <div class="field">
              <label class="label">文字主色</label>
              <div class="row">
                <input type="color" v-model="theme.lineup.text" style="width:46px;height:34px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
                <input class="input mono" v-model="theme.lineup.text" style="flex:1" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>`
})
