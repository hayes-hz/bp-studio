import { defineComponent, ref, computed } from '/vendor/vue.js'
import { navigate } from '../router.js'
import { login, register, session } from '../store.js'
import { toast, Icon } from '../ui.js'

export default defineComponent({
  name: 'AuthView',
  components: { Icon },
  setup() {
    const mode = ref('login')
    const username = ref('')
    const password = ref('')
    const teamName = ref('')
    const busy = ref(false)
    const error = ref('')

    const isRegister = computed(() => mode.value === 'register')
    const canSubmit = computed(() =>
      username.value.trim().length >= 2 && password.value.length >= 4 && (!isRegister.value || true)
    )

    function switchMode(m) {
      mode.value = m
      error.value = ''
    }

    async function submit() {
      if (busy.value) return
      error.value = ''
      if (username.value.trim().length < 2) { error.value = '请输入用户名（至少 2 个字符）'; return }
      if (password.value.length < 4) { error.value = '请输入密码（至少 4 位）'; return }
      busy.value = true
      try {
        if (isRegister.value) {
          await register(username.value.trim(), password.value, teamName.value.trim())
          toast.ok('账号已创建，欢迎加入')
        } else {
          await login(username.value.trim(), password.value)
          if (session.user?.mustChange) {
            toast('检测到初始密码，请尽快在「平台管理 → 账号管理」中修改', 'err', 6000)
          } else {
            toast.ok('登录成功')
          }
        }
        navigate('/console')
      } catch (e) {
        error.value = e.message || '操作失败'
      } finally {
        busy.value = false
      }
    }

    const FEATURES = [
      { icon: 'sword', t: '完整禁选流程', d: '预选 → 锁定两步，支持空 Ban、撤回与重做' },
      { icon: 'monitor', t: 'OBS 即插即用', d: '浏览器源贴链接，1920×1080 直接采集' },
      { icon: 'zap', t: '多端实时同步', d: '导播操作即时上屏，断线自动重连' },
      { icon: 'crown', t: '巅峰对决场景', d: '十人录入，按分路逐路揭晓' }
    ]

    return { mode, username, password, teamName, busy, error, isRegister, canSubmit, switchMode, submit, FEATURES }
  },
  template: `
  <div class="auth-page">
    <div class="auth-visual">
      <div class="auth-brand">
        <div class="mark">BP</div>
        <div>
          <div class="name">BP Studio</div>
          <div class="sub">Tournament Director</div>
        </div>
      </div>

      <div class="auth-hero">
        <div class="auth-kicker">Tournament Director System</div>
        <h1>把一场比赛，<br><em>播成一场赛事。</em></h1>
        <p>
          为校园赛、城市联赛与俱乐部自办赛准备的 BP 导播工具。
          禁选流程、阵容揭晓、赛间画面全部在一块浏览器里完成 ——
          打开 OBS 贴一条链接，就能直接上播。
        </p>
      </div>

      <div class="auth-features">
        <div class="af" v-for="f in FEATURES" :key="f.t">
          <div class="af-ico"><Icon :name="f.icon" :size="16" /></div>
          <div>
            <b>{{ f.t }}</b>
            <span>{{ f.d }}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="auth-form-side">
      <div class="auth-card">
        <div class="title">{{ isRegister ? '创建账号' : '登录控制台' }}</div>
        <div class="desc">
          {{ isRegister ? '注册后即可获得一间体验房间，战队与选手已预填。' : '使用你的用户名与密码继续。' }}
        </div>

        <div class="auth-switch">
          <button :class="{ active: !isRegister }" @click="switchMode('login')">登录</button>
          <button :class="{ active: isRegister }" @click="switchMode('register')">注册</button>
        </div>

        <form class="col" style="gap:16px" @submit.prevent="submit">
          <div class="field">
            <label class="label">用户名 <span class="req">*</span></label>
            <input class="input" v-model="username" autocomplete="username" placeholder="2-20 个字符" />
          </div>

          <div class="field">
            <label class="label">密码 <span class="req">*</span></label>
            <input class="input" type="password" v-model="password"
                   :autocomplete="isRegister ? 'new-password' : 'current-password'" placeholder="至少 4 位" />
          </div>

          <div class="field" v-if="isRegister">
            <label class="label">团队名称</label>
            <input class="input" v-model="teamName" placeholder="选填，用于控制台显示" />
          </div>

          <div v-if="error" class="callout" style="border-color:rgba(226,87,92,.5);background:rgba(226,87,92,.1);margin:0">
            <Icon name="alert" :size="15" class="ic" style="color:#e2575c" />
            <span>{{ error }}</span>
          </div>

          <button class="btn btn-primary btn-lg btn-block" type="submit" :disabled="busy">
            <Icon v-if="busy" name="refresh" :size="15" />
            {{ busy ? '处理中…' : (isRegister ? '注册并进入' : '登录') }}
          </button>
        </form>

        <div class="hint" style="margin-top:18px;text-align:center">
          {{ isRegister ? '注册即表示同意在本地部署范围内使用本系统' : '忘记密码请联系系统管理员重置' }}
        </div>
      </div>
    </div>
  </div>`
})
