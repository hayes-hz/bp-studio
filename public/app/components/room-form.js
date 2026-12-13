import { defineComponent, reactive, ref, computed, watch } from '/vendor/vue.js'
import { Icon, Modal, toast } from '../ui.js'
import { ROLE_ORDER } from '../live-model.js'
import { HERO_MAP, HEROES } from '../data/heroes.js'
import { FMVP_SKINS } from '../data/fmvp.js'
import { SPELLS } from '../data/spells.js'
import RosterImport from './roster-import.js'

const BO_LIST = [1, 3, 5, 7]
const POSTER_DURATIONS = [
  { v: 0, label: '不展示' },
  { v: 1500, label: '1.5 秒' },
  { v: 2500, label: '2.5 秒' },
  { v: 3500, label: '3.5 秒' },
  { v: 5000, label: '5 秒' }
]

function emptyPlayers() {
  return ROLE_ORDER.map((role) => ({
    role,
    name: '',
    realName: '',
    desc: '',
    spell: role === '打野' ? 80104 : 80115,
    fmvpSkins: []
  }))
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj))
}

export default defineComponent({
  name: 'RoomForm',
  components: { Icon, Modal, RosterImport },
  props: {
    show: Boolean,
    room: { type: Object, default: null }
  },
  emits: ['close', 'saved'],
  setup(props, { emit }) {
    const tab = ref('basic')
    const busy = ref(false)
    const editing = computed(() => !!props.room)
    const isDemo = computed(() => !!props.room?.isDemo)

    const form = reactive({
      name: '新建房间',
      config: {
        boFormat: 3, banCount: 3, stepSeconds: 30,
        globalBp: false, globalBpMode: 'role', peakDuel: false,
        ruleTitle: '', ruleLine1: '', ruleLine2: '',
        posterDuration: 2500, posterShowName: true, posterFloat: true
      },
      display: {
        showTeamPanel: true, linkShowTeamPanel: false,
        greenScreen: false, posterMode: 'card', showTicker: true, tickerTitle: ''
      },
      left: { name: '', logo: '', players: emptyPlayers() },
      right: { name: '', logo: '', players: emptyPlayers() }
    })

    // 弹窗打开时同步数据
    watch(() => props.show, (v) => {
      if (!v) return
      tab.value = 'basic'
      const src = props.room
      if (src) {
        form.name = src.name || ''
        Object.assign(form.config, clone(src.config || {}))
        Object.assign(form.display, clone(src.display || {}))
        form.left = normalizeTeam(clone(src.left || {}), 'blue')
        form.right = normalizeTeam(clone(src.right || {}), 'red')
      } else {
        form.name = '新建房间'
        form.left = { name: '', logo: '', players: emptyPlayers() }
        form.right = { name: '', logo: '', players: emptyPlayers() }
      }
    })

    function normalizeTeam(t, side) {
      const players = emptyPlayers()
      ;(t.players || []).forEach((p, i) => {
        if (i < 5) players[i] = {
          role: p.role || ROLE_ORDER[i],
          name: p.name || '',
          realName: p.realName || '',
          desc: p.desc || '',
          spell: p.spell || (ROLE_ORDER[i] === '打野' ? 80104 : 80115),
          fmvpSkins: Array.isArray(p.fmvpSkins) ? p.fmvpSkins : []
        }
      })
      return { name: t.name || '', logo: t.logo || '', players }
    }

    /* ---------------- 队徽上传（压缩为 128px 的 dataURL） ---------------- */
    function pickLogo(side, ev) {
      const file = ev.target.files && ev.target.files[0]
      ev.target.value = ''
      if (!file) return
      if (!/^image\//.test(file.type)) { toast.err('请选择图片文件'); return }
      const reader = new FileReader()
      reader.onload = () => {
        const img = new Image()
        img.onload = () => {
          const size = 128
          const canvas = document.createElement('canvas')
          canvas.width = size
          canvas.height = size
          const ctx = canvas.getContext('2d')
          const s = Math.max(size / img.width, size / img.height)
          const w = img.width * s
          const h = img.height * s
          ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
          form[side].logo = canvas.toDataURL('image/webp', 0.9)
        }
        img.src = reader.result
      }
      reader.readAsDataURL(file)
    }

    /* ---------------- FMVP 皮肤 ---------------- */
    const skinPicker = reactive({ show: false, side: 'left', index: 0 })
    function openSkin(side, index) {
      skinPicker.side = side
      skinPicker.index = index
      skinPicker.show = true
    }
    const currentSkins = computed(() => {
      const p = form[skinPicker.side]?.players?.[skinPicker.index]
      return p ? p.fmvpSkins : []
    })
    function toggleSkin(key) {
      const p = form[skinPicker.side]?.players?.[skinPicker.index]
      if (!p) return
      const i = p.fmvpSkins.indexOf(key)
      if (i >= 0) p.fmvpSkins.splice(i, 1)
      else p.fmvpSkins.push(key)
    }

    /* ---------------- 保存 ---------------- */
    function validate() {
      if (!form.name.trim()) return '请填写房间名'
      if (!form.left.name.trim()) return '请填写左侧战队名称'
      if (!form.right.name.trim()) return '请填写右侧战队名称'
      const missing = [...form.left.players, ...form.right.players].some(p => !p.name.trim())
      if (missing) return '请填满十位选手的选手名'
      return ''
    }

    async function save() {
      const err = validate()
      if (err) { toast.err(err); return }
      busy.value = true
      try {
        emit('saved', {
          name: form.name.trim(),
          config: clone(form.config),
          display: clone(form.display),
          left: clone(form.left),
          right: clone(form.right)
        })
      } finally {
        busy.value = false
      }
    }

    /* ---------------- 导入选手名单 ---------------- */
    const roster = reactive({ show: false, side: 'left' })

    function openRoster(side) {
      roster.side = side
      roster.show = true
    }

    function applyRoster(rows) {
      const target = form[roster.side]
      let n = 0
      for (const r of rows) {
        if (!r.name) continue
        const p = target.players.find(x => x.role === r.role)
        if (!p) continue
        p.name = r.name
        p.realName = r.realName || ''
        n += 1
      }
      roster.show = false
      toast(n ? `已导入 ${n} 名选手` : '没有可导入的选手', n ? 'success' : 'error')
    }

    const roleIcon = { 对抗路: 'top', 打野: 'jungle', 中路: 'mid', 发育路: 'farm', 游走: 'roam' }

    return {
      tab, busy, editing, isDemo, form, BO_LIST, POSTER_DURATIONS,
      pickLogo, skinPicker, openSkin, currentSkins, toggleSkin, save,
      skinList: FMVP_SKINS, spells: SPELLS, roleIcon, HERO_MAP,
      roster, openRoster, applyRoster
    }
  },
  template: `
  <Modal :show="show" :title="editing ? '编辑房间' : '新建房间'" width="820px" @close="$emit('close')">
    <div class="segmented" style="margin-bottom:20px">
      <button :class="{active: tab==='basic'}" @click="tab='basic'">基本</button>
      <button :class="{active: tab==='teams'}" @click="tab='teams'">战队与选手</button>
      <button :class="{active: tab==='rules'}" @click="tab='rules'">赛制</button>
      <button :class="{active: tab==='display'}" @click="tab='display'">画面</button>
    </div>

    <!-- ================= 基本 ================= -->
    <div v-show="tab==='basic'" class="col" style="gap:18px">
      <div class="field">
        <label class="label">房间名 <span class="req">*</span></label>
        <input class="input" v-model="form.name" :disabled="isDemo" placeholder="例如：决赛第三场" />
        <div class="hint" v-if="isDemo">体验房间的名称固定，不可修改。</div>
      </div>

      <div class="field">
        <label class="label">赛制</label>
        <div class="segmented">
          <button v-for="bo in BO_LIST" :key="bo" :class="{active: form.config.boFormat===bo}"
                  @click="form.config.boFormat=bo">BO{{ bo }}</button>
        </div>
      </div>

      <div class="field">
        <label class="label">每方禁用位</label>
        <div class="segmented">
          <button v-for="n in [0,1,2,3,4,5]" :key="n" :class="{active: form.config.banCount===n}"
                  @click="form.config.banCount=n">{{ n }}</button>
        </div>
        <div class="hint">
          0 为不设禁用位。1-3 个为单轮交替禁用；4-5 个分两轮，第一轮各禁 2 位。
        </div>
      </div>

      <div class="field">
        <label class="label">每手倒计时</label>
        <div class="row">
          <input type="range" min="10" max="90" step="5" v-model.number="form.config.stepSeconds" style="flex:1;accent-color:#c8a961" />
          <span class="mono gold" style="width:56px;text-align:right">{{ form.config.stepSeconds }} 秒</span>
        </div>
        <div class="hint">倒计时归零只是提示，不会自动推进流程，由导播决定何时锁定。</div>
      </div>

      <div class="row" style="justify-content:space-between;padding:12px 0;border-top:1px solid var(--line)">
        <div>
          <div style="font-size:13px;font-weight:600">全局 BP</div>
          <div class="hint">各队本场已选用过的英雄，在后续对局中不可再次选用（仅对该队生效）。</div>
        </div>
        <label class="switch">
          <input type="checkbox" v-model="form.config.globalBp" />
          <span class="track"></span>
        </label>
      </div>

      <div class="field" v-if="form.config.globalBp">
        <label class="label">全局 BP 下的元流之子</label>
        <select class="select" v-model="form.config.globalBpMode">
          <option value="role">按职业分别计算（用过的职业不影响其他职业）</option>
          <option value="all">合并计算（用过任一职业，五个职业都不可再用）</option>
        </select>
      </div>

      <div class="row" style="justify-content:space-between;padding:12px 0;border-top:1px solid var(--line)">
        <div>
          <div style="font-size:13px;font-weight:600">巅峰对决</div>
          <div class="hint">最后一局不再逐手禁选，由导播直接录入十名选手的英雄与召唤师技能，按分路依次揭晓。</div>
        </div>
        <label class="switch">
          <input type="checkbox" v-model="form.config.peakDuel" />
          <span class="track"></span>
        </label>
      </div>
    </div>

    <!-- ================= 战队 ================= -->
    <div v-show="tab==='teams'" class="col" style="gap:22px">
      <div v-for="side in ['left','right']" :key="side" class="col" style="gap:12px">
        <div class="row" style="gap:14px">
          <div style="position:relative;width:52px;height:52px;flex:none">
            <div v-if="form[side].logo"
                 style="width:52px;height:52px;border-radius:12px;border:1px solid var(--gold-line);overflow:hidden;background:rgba(4,8,16,.6)">
              <img :src="form[side].logo" style="width:100%;height:100%;object-fit:contain" />
            </div>
            <div v-else
                 style="width:52px;height:52px;border-radius:12px;border:1px dashed var(--line-2);display:grid;place-items:center;color:var(--ink-4)">
              <Icon name="image" :size="18" />
            </div>
            <label style="position:absolute;inset:0;cursor:pointer">
              <input type="file" accept="image/*" style="display:none" @change="pickLogo(side, $event)" />
            </label>
          </div>
          <div class="field grow">
            <label class="label">{{ side === 'left' ? '左侧' : '右侧' }}战队名称 <span class="req">*</span></label>
            <input class="input" v-model="form[side].name" :disabled="isDemo" placeholder="战队名" />
          </div>
          <button v-if="form[side].logo" class="btn btn-sm btn-ghost" @click="form[side].logo=''">移除队徽</button>
          <button class="btn btn-sm btn-ghost" :disabled="isDemo" @click="openRoster(side)" title="从名单文本或 CSV 批量导入">
            <Icon name="upload" :size="13" /> 导入名单
          </button>
        </div>

        <div class="col" style="gap:8px">
          <div v-for="(p, i) in form[side].players" :key="i"
               style="display:grid;grid-template-columns:64px minmax(0,1fr) minmax(0,1fr) 90px;gap:8px;align-items:center">
            <span class="tag">{{ p.role }}</span>
            <input class="input" v-model="p.name" :disabled="isDemo" :placeholder="'选手名 ' + (i+1)" />
            <input class="input" v-model="p.realName" :disabled="isDemo" placeholder="真实姓名（选填）" />
            <button class="btn btn-sm btn-ghost" @click="openSkin(side, i)" :title="'配置专属皮肤立绘'">
              <Icon name="spark" :size="13" />
              {{ p.fmvpSkins.length || '' }}
            </button>
          </div>
        </div>
      </div>
      <div class="hint">填好选手名后，可以为选手指定专属皮肤立绘：该选手选出对应英雄时，画面展示的是配置的皮肤。</div>
    </div>

    <!-- ================= 赛制文案 ================= -->
    <div v-show="tab==='rules'" class="col" style="gap:16px">
      <div class="field">
        <label class="label">横条左侧标题</label>
        <input class="input" v-model="form.config.ruleTitle" placeholder="留空则显示 BO 局数" />
      </div>
      <div class="field">
        <label class="label">规则第一行</label>
        <textarea class="textarea" v-model="form.config.ruleLine1" placeholder="留空则依据赛制自动生成" maxlength="60"></textarea>
      </div>
      <div class="field">
        <label class="label">规则第二行</label>
        <textarea class="textarea" v-model="form.config.ruleLine2" placeholder="横条仅容纳两行，每行至多 60 字" maxlength="60"></textarea>
      </div>
      <div class="hint">留空时会自动按「禁用位数量 + 赛制」生成标准 BP 顺序文案。</div>
    </div>

    <!-- ================= 画面 ================= -->
    <div v-show="tab==='display'" class="col" style="gap:14px">
      <div class="row" style="justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)">
        <div>
          <div style="font-size:13px;font-weight:600">直播端显示战队详情</div>
          <div class="hint">画面上下方的战队面板与已选英雄栏。关闭后该区域不显示任何内容。</div>
        </div>
        <label class="switch"><input type="checkbox" v-model="form.display.showTeamPanel" /><span class="track"></span></label>
      </div>

      <div class="row" style="justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)">
        <div>
          <div style="font-size:13px;font-weight:600">链接画面默认显示战队详情</div>
          <div class="hint">链接画面默认不显示上半部分，留给直播软件叠加其他画面。</div>
        </div>
        <label class="switch"><input type="checkbox" v-model="form.display.linkShowTeamPanel" /><span class="track"></span></label>
      </div>

      <div class="row" style="justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)">
        <div>
          <div style="font-size:13px;font-weight:600">直播端使用绿幕背景</div>
          <div class="hint">背景统一换为纯绿色便于抠像；链接画面为透明背景，不受影响。</div>
        </div>
        <label class="switch"><input type="checkbox" v-model="form.display.greenScreen" /><span class="track"></span></label>
      </div>

      <div class="row" style="justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)">
        <div>
          <div style="font-size:13px;font-weight:600">显示中间横条</div>
          <div class="hint">BP 规则与各局已选用英雄。关闭后整条横条不再显示。</div>
        </div>
        <label class="switch"><input type="checkbox" v-model="form.display.showTicker" /><span class="track"></span></label>
      </div>

      <div class="field" v-if="form.display.showTicker">
        <label class="label">横条顶部标语</label>
        <input class="input" v-model="form.display.tickerTitle" placeholder="例如：2026 春季赛 · 季后赛" maxlength="40" />
      </div>

      <div class="field">
        <label class="label">立绘展示方式</label>
        <select class="select" v-model="form.display.posterMode">
          <option value="card">海报卡（推荐，不遮挡 BP 板）</option>
          <option value="full">大幅立绘（会盖住 BP 板，建议只在赛间用）</option>
          <option value="off">不展示立绘</option>
        </select>
        <div class="hint">海报卡只占一侧、不遮挡 BP 板；大幅立绘铺满半屏，会盖住已选英雄，适合赛间镜头。</div>
      </div>

      <div class="field" v-if="form.display.posterMode !== 'off'">
        <label class="label">选定英雄后的立绘展示时长</label>
        <select class="select" v-model.number="form.config.posterDuration">
          <option v-for="d in POSTER_DURATIONS" :key="d.v" :value="d.v">{{ d.label }}</option>
        </select>
        <div class="hint">立绘停留该时长后收回到已选英雄栏；选择「不展示」时英雄直接出现在 BP 板上。</div>
      </div>

      <div class="row" v-if="form.display.posterMode !== 'off'" style="justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)">
        <div style="font-size:13px;font-weight:600">立绘上显示英雄名称</div>
        <label class="switch"><input type="checkbox" v-model="form.config.posterShowName" /><span class="track"></span></label>
      </div>

      <div class="row" v-if="form.display.posterMode !== 'off'" style="justify-content:space-between;padding:10px 0">
        <div style="font-size:13px;font-weight:600">板上英雄缓慢浮动</div>
        <label class="switch"><input type="checkbox" v-model="form.config.posterFloat" /><span class="track"></span></label>
      </div>
    </div>

    <template #footer>
      <button class="btn btn-ghost" @click="$emit('close')">取消</button>
      <button class="btn btn-primary" :disabled="busy" @click="save">{{ editing ? '保存' : '创建' }}</button>
    </template>
  </Modal>

  <RosterImport :show="roster.show" :side="roster.side"
                :team-name="form[roster.side]?.name || ''"
                :players="form[roster.side]?.players || []"
                @close="roster.show=false" @apply="applyRoster" />

  <Modal :show="skinPicker.show" title="专属皮肤立绘" width="640px" @close="skinPicker.show=false">
    <div class="hint" style="margin-bottom:14px">
      勾选该选手可以使用的皮肤。选出对应英雄时会展示该皮肤立绘，可以多选。
    </div>
    <div class="grid g3" style="gap:10px">
      <div v-for="s in skinList" :key="s.key"
           @click="toggleSkin(s.key)"
           style="cursor:pointer;border-radius:10px;overflow:hidden;border:1px solid var(--line);position:relative"
           :style="{ borderColor: currentSkins.includes(s.key) ? 'var(--gold)' : 'var(--line)' }">
        <div style="height:74px;background:#0a1226;overflow:hidden">
          <img :src="s.img" style="width:100%;height:100%;object-fit:cover;object-position:50% 22%" loading="lazy" />
        </div>
        <div style="padding:6px 8px;font-size:11.5px;text-align:center" class="ellipsis">{{ s.label }}</div>
        <div v-if="currentSkins.includes(s.key)"
             style="position:absolute;top:6px;right:6px;width:18px;height:18px;border-radius:50%;background:var(--gold);display:grid;place-items:center;color:#12100a">
          <Icon name="check" :size="12" />
        </div>
      </div>
    </div>
    <template #footer>
      <button class="btn btn-primary" @click="skinPicker.show=false">完成</button>
    </template>
  </Modal>`
})
