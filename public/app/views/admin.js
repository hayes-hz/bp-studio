import { defineComponent, ref, computed, onMounted } from '/vendor/vue.js'
import { api } from '../api.js'
import { session } from '../store.js'
import { Icon, toast, Modal, fmtAgo, copyText } from '../ui.js'
import { navigate } from '../router.js'

const SCENE_LABEL = {
  bp: 'BP 板',
  lineup: '阵容',
  countdown: '倒计时',
  intermission: '赛间',
  peak: '巅峰对决'
}

export default defineComponent({
  name: 'AdminView',
  components: { Icon, Modal },
  setup() {
    const tab = ref(['users', 'rooms', 'leagues', 'licenses'].includes(new URLSearchParams(location.search).get('tab'))
      ? new URLSearchParams(location.search).get('tab')
      : 'users')
    const loading = ref(true)
    const busy = ref(false)
    const stats = ref(null)
    const users = ref([])
    const rooms = ref([])
    const leagues = ref([])
    const licenses = ref({ users: [], summary: {}, keys: [] })
    const keyword = ref('')
    let searchTimer = null

    const me = computed(() => session.user || {})
    const isAdmin = computed(() => me.value.role === 'admin')

    async function loadAll() {
      loading.value = true
      try {
        const [s, u, r, l, lic] = await Promise.all([
          api.adminStats(),
          api.adminUsers(keyword.value),
          api.adminRooms(),
          api.adminLeagues(),
          api.adminLicenses()
        ])
        stats.value = s
        users.value = u.users
        rooms.value = r.rooms
        leagues.value = l.leagues
        licenses.value = lic
      } catch (e) {
        toast(e.message, 'error')
      } finally {
        loading.value = false
      }
    }

    function onSearch() {
      clearTimeout(searchTimer)
      searchTimer = setTimeout(async () => {
        try {
          const u = await api.adminUsers(keyword.value)
          users.value = u.users
        } catch (e) { toast(e.message, 'error') }
      }, 260)
    }

    /* ---------------- 新建账号 ---------------- */
    const createDlg = ref({ show: false, username: '', password: '', title: '', teamName: '', role: 'user' })

    function openCreate() {
      createDlg.value = { show: true, username: '', password: '', title: '', teamName: '', role: 'user' }
    }

    async function submitCreate() {
      const d = createDlg.value
      if (!d.username.trim()) return toast('请填写用户名', 'error')
      if (String(d.password).length < 4) return toast('密码至少 4 位', 'error')
      busy.value = true
      try {
        await api.adminCreateUser({
          username: d.username.trim(),
          password: d.password,
          title: d.title.trim(),
          teamName: d.teamName.trim(),
          role: d.role
        })
        toast('账号已创建')
        createDlg.value.show = false
        await loadAll()
      } catch (e) {
        toast(e.message, 'error')
      } finally {
        busy.value = false
      }
    }

    /* ---------------- 重置密码 ---------------- */
    const pwdDlg = ref({ show: false, user: null, password: '' })

    function openPwd(u) {
      pwdDlg.value = { show: true, user: u, password: '' }
    }

    async function submitPwd() {
      const d = pwdDlg.value
      if (String(d.password).length < 4) return toast('密码至少 4 位', 'error')
      busy.value = true
      try {
        await api.adminUpdateUser(d.user.id, { password: d.password })
        toast(`${d.user.username} 的密码已重置`)
        pwdDlg.value.show = false
      } catch (e) {
        toast(e.message, 'error')
      } finally {
        busy.value = false
      }
    }

    /* ---------------- 启停 / 角色 ---------------- */
    async function toggleDisabled(u) {
      try {
        await api.adminUpdateUser(u.id, { disabled: !u.disabled })
        toast(u.disabled ? `${u.username} 已启用` : `${u.username} 已停用`)
        await loadAll()
      } catch (e) { toast(e.message, 'error') }
    }

    async function toggleRole(u) {
      const next = u.role === 'admin' ? 'user' : 'admin'
      try {
        await api.adminUpdateUser(u.id, { role: next })
        toast(next === 'admin' ? `${u.username} 已设为管理员` : `${u.username} 已降为普通账号`)
        await loadAll()
      } catch (e) { toast(e.message, 'error') }
    }

    /* ---------------- 删除 ---------------- */
    const delDlg = ref({ show: false, user: null })

    function openDelete(u) {
      delDlg.value = { show: true, user: u }
    }

    async function submitDelete() {
      const u = delDlg.value.user
      busy.value = true
      try {
        await api.adminDeleteUser(u.id)
        toast(`${u.username} 已删除`)
        delDlg.value.show = false
        await loadAll()
      } catch (e) {
        toast(e.message, 'error')
      } finally {
        busy.value = false
      }
    }

    function copyAdminList() {
      const list = users.value
        .filter(u => u.role === 'admin')
        .map(u => `${u.username}\t${u.title || '—'}`)
        .join('\n')
      copyText(list).then(() => toast('管理员账号已复制')).catch(() => toast('复制失败', 'error'))
    }

    /* ---------------- 授权 ---------------- */
    const grantDlg = ref({ show: false, user: null, tier: 'pro', days: 30, seats: '', key: '' })

    function openGrant(row) {
      grantDlg.value = { show: true, user: row, tier: 'pro', days: 30, seats: '', key: '' }
    }

    async function submitGrant() {
      const d = grantDlg.value
      if (!d.user) return
      busy.value = true
      try {
        const r = await api.adminGrantLicense(d.user.id, {
          action: 'grant',
          tier: d.tier,
          days: Number(d.days) || 30,
          seats: d.seats ? Number(d.seats) : undefined
        })
        grantDlg.value.key = r.key
        toast(`已为 ${d.user.username} 开通 ${r.license.tierLabel}`)
        await loadAll()
      } catch (e) {
        toast(e.message, 'error')
      } finally {
        busy.value = false
      }
    }

    async function revokeLicense(row) {
      busy.value = true
      try {
        await api.adminRevokeLicense(row.id)
        toast(`${row.username} 的授权已撤销`)
        await loadAll()
      } catch (e) {
        toast(e.message, 'error')
      } finally {
        busy.value = false
      }
    }

    function copyKey(text) {
      copyText(text).then(() => toast('授权码已复制')).catch(() => toast('复制失败', 'error'))
    }

    const licTagClass = (lic) => {
      if (lic.source === 'license' || lic.source === 'admin') return 'tag-ok'
      if (lic.source === 'trial') return 'tag-gold'
      return 'tag-red'
    }

    function fmtDate(ts) {
      if (!ts) return '长期'
      const d = new Date(ts)
      const p = (n) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    }

    function openDirector(code) {
      window.open(`/director/${code}`, '_blank')
    }
    function openLive(code) {
      window.open(`/live/${code}`, '_blank')
    }

    const sceneLabel = (s) => SCENE_LABEL[s] || s || '—'

    onMounted(() => {
      if (!isAdmin.value) {
        toast('该页面仅限管理员', 'error')
        navigate('/console', { replace: true })
        return
      }
      loadAll()
    })

    return {
      tab, loading, busy, stats, users, rooms, leagues, licenses, keyword, me, isAdmin,
      createDlg, pwdDlg, delDlg, grantDlg,
      openCreate, submitCreate, openPwd, submitPwd,
      toggleDisabled, toggleRole, openDelete, submitDelete,
      openGrant, submitGrant, revokeLicense, copyKey, licTagClass, fmtDate,
      onSearch, loadAll, copyAdminList, openDirector, openLive, sceneLabel, fmtAgo
    }
  },
  template: `
  <div class="admin-page">
    <div class="admin-hero">
      <div class="ah-left">
        <div class="eyebrow">Admin Console</div>
        <h1>平台管理</h1>
        <p>账号、房间、赛事的全局视角。当前登录：<b>{{ me.username }}</b>{{ me.title ? ' · ' + me.title : '' }}</p>
      </div>
      <div class="ah-actions">
        <button class="btn btn-ghost btn-sm" @click="loadAll"><Icon name="refresh" :size="13" /> 刷新</button>
        <button class="btn btn-primary btn-sm" @click="openCreate"><Icon name="plus" :size="13" /> 新建账号</button>
      </div>
    </div>

    <div class="grid g6 admin-stats">
      <div class="card stat-card" v-for="s in [
        { k: 'ACCOUNTS', v: stats?.users, l: '账号总数' },
        { k: 'ADMINS', v: stats?.admins, l: '管理员' },
        { k: 'ROOMS', v: stats?.rooms, l: '房间' },
        { k: 'ONLINE', v: stats?.online, l: '直播中' },
        { k: 'LEAGUES', v: stats?.leagues, l: '赛事' },
        { k: 'MATCHES', v: stats?.doneMatches, l: '已完赛场次' }
      ]" :key="s.k">
        <div class="k">{{ s.k }}</div>
        <div class="v">{{ s.v ?? '—' }}</div>
        <div class="sub">{{ s.l }}</div>
      </div>
    </div>

    <div class="segmented admin-tabs">
      <button :class="{active: tab==='users'}" @click="tab='users'">账号管理</button>
      <button :class="{active: tab==='rooms'}" @click="tab='rooms'">全部房间</button>
      <button :class="{active: tab==='leagues'}" @click="tab='leagues'">全部赛事</button>
      <button :class="{active: tab==='licenses'}" @click="tab='licenses'">授权管理</button>
    </div>

    <!-- ================= 账号 ================= -->
    <div v-if="tab==='users'" class="admin-panel">
      <div class="ap-bar">
        <div class="search">
          <Icon name="users" :size="14" style="color:var(--ink-4)" />
          <input class="input" v-model="keyword" @input="onSearch" placeholder="搜账号、战队或岗位" />
        </div>
        <div class="ap-hint">共 {{ users.length }} 个账号 · 管理员 {{ users.filter(u=>u.role==='admin').length }} 个</div>
        <button class="btn btn-sm btn-ghost" @click="copyAdminList">复制管理员清单</button>
      </div>

      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>账号</th>
              <th>岗位</th>
              <th>所属</th>
              <th>角色</th>
              <th class="num">房间</th>
              <th class="num">赛事</th>
              <th class="num">登录</th>
              <th>最后登录</th>
              <th>状态</th>
              <th style="text-align:right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in users" :key="u.id" :class="{ dimrow: u.disabled }">
              <td>
                <div class="au-name">
                  <span class="au-ava" :class="{ adm: u.role==='admin' }">{{ u.username.slice(0,2).toUpperCase() }}</span>
                  <span>{{ u.username }}</span>
                  <span class="tag tag-gold" v-if="u.id===me.id">当前</span>
                </div>
              </td>
              <td class="dim">{{ u.title || '—' }}</td>
              <td class="dim ellip" style="max-width:200px">{{ u.teamName || '—' }}</td>
              <td>
                <span class="tag" :class="u.role==='admin' ? 'tag-gold' : 'tag-blue'">
                  {{ u.role === 'admin' ? '管理员' : '普通' }}
                </span>
              </td>
              <td class="num">{{ u.roomCount }}</td>
              <td class="num">{{ u.leagueCount }}</td>
              <td class="num">{{ u.loginCount }}</td>
              <td class="dim">{{ u.lastLoginAt ? fmtAgo(u.lastLoginAt) : '从未登录' }}</td>
              <td>
                <span class="dot-tag" :class="u.disabled ? 'off' : 'on'">
                  {{ u.disabled ? '已停用' : '正常' }}
                </span>
              </td>
              <td>
                <div class="au-ops">
                  <button class="btn btn-xs btn-ghost" v-if="u.id!==me.id" @click="toggleRole(u)">
                    {{ u.role === 'admin' ? '降为普通' : '设为管理员' }}
                  </button>
                  <button class="btn btn-xs btn-ghost" v-if="u.id!==me.id" @click="toggleDisabled(u)">
                    {{ u.disabled ? '启用' : '停用' }}
                  </button>
                  <button class="btn btn-xs btn-ghost" @click="openPwd(u)" title="重置密码">
                    <Icon name="lock" :size="12" />
                  </button>
                  <button class="btn btn-xs btn-ghost danger" v-if="u.id!==me.id" @click="openDelete(u)" title="删除账号">
                    <Icon name="trash" :size="12" />
                  </button>
                </div>
              </td>
            </tr>
            <tr v-if="!users.length && !loading">
              <td colspan="10" class="empty">没有匹配的账号</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ================= 房间 ================= -->
    <div v-if="tab==='rooms'" class="admin-panel">
      <div class="ap-bar">
        <div class="ap-hint">共 {{ rooms.length }} 个房间 · 直播中 {{ rooms.filter(r=>r.online).length }} 个</div>
      </div>
      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>房间</th>
              <th>所属账号</th>
              <th>赛事</th>
              <th class="num">赛制</th>
              <th>当前场景</th>
              <th class="num">比分</th>
              <th>状态</th>
              <th style="text-align:right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rooms" :key="r.id">
              <td>
                <div class="au-name">
                  <span>{{ r.name }}</span>
                  <span class="tag tag-gold" v-if="r.isDemo">体验</span>
                </div>
                <div class="mono dim" style="font-size:11px;margin-top:2px">{{ r.code }}</div>
              </td>
              <td class="dim">{{ r.ownerName }}</td>
              <td class="dim ellip" style="max-width:190px">
                <template v-if="r.event">{{ r.event.leagueShort }} · {{ r.event.stageName }}</template>
                <template v-else>—</template>
              </td>
              <td class="num">BO{{ r.bo }}</td>
              <td class="dim">{{ sceneLabel(r.scene) }}</td>
              <td class="num">{{ r.score?.left }} : {{ r.score?.right }}</td>
              <td>
                <span class="dot-tag" :class="r.online ? 'on' : 'off'">{{ r.online ? '有人观看' : '空闲' }}</span>
              </td>
              <td>
                <div class="au-ops">
                  <button class="btn btn-xs btn-ghost" @click="openDirector(r.code)"><Icon name="monitor" :size="12" /> 导播</button>
                  <button class="btn btn-xs btn-ghost" @click="openLive(r.code)"><Icon name="external" :size="12" /> 直播</button>
                </div>
              </td>
            </tr>
            <tr v-if="!rooms.length && !loading">
              <td colspan="8" class="empty">还没有任何房间</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ================= 赛事 ================= -->
    <div v-if="tab==='leagues'" class="admin-panel">
      <div class="ap-bar">
        <div class="ap-hint">共 {{ leagues.length }} 个赛事</div>
      </div>
      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>赛事</th>
              <th>赛季 / 城市</th>
              <th>所属账号</th>
              <th class="num">战队</th>
              <th class="num">场次</th>
              <th>进度</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in leagues" :key="l.id">
              <td>
                <div style="font-weight:600">{{ l.name }}</div>
                <div class="dim" style="font-size:11px;margin-top:2px">{{ l.shortName }}</div>
              </td>
              <td class="dim">{{ l.season || '—' }} · {{ l.city || '—' }}</td>
              <td class="dim">{{ l.ownerName }}</td>
              <td class="num">{{ l.teams }}</td>
              <td class="num">{{ l.done }} / {{ l.matches }}</td>
              <td>
                <div class="prog">
                  <div class="prog-bar"><i :style="{ width: (l.matches ? Math.round(l.done / l.matches * 100) : 0) + '%' }"></i></div>
                  <span class="mono">{{ l.matches ? Math.round(l.done / l.matches * 100) : 0 }}%</span>
                </div>
              </td>
            </tr>
            <tr v-if="!leagues.length && !loading">
              <td colspan="6" class="empty">还没有任何赛事</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ================= 授权 ================= -->
    <div v-if="tab==='licenses'" class="admin-panel">
      <div class="ap-bar">
        <div class="ap-hint">
          共 {{ licenses.summary.total || 0 }} 个账号 · 已付费 {{ licenses.summary.paid || 0 }} ·
          试用中 {{ licenses.summary.trial || 0 }} · 免费 {{ licenses.summary.free || 0 }} ·
          <b>7 天内到期 {{ licenses.summary.expiring || 0 }}</b>
        </div>
        <button class="btn btn-sm btn-ghost" @click="loadAll"><Icon name="refresh" :size="13" /> 刷新</button>
      </div>

      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>账号</th>
              <th>版本</th>
              <th>来源</th>
              <th>到期</th>
              <th class="num">剩余</th>
              <th class="num">房间上限</th>
              <th style="text-align:right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in licenses.users" :key="r.id">
              <td>
                <div class="au-name">
                  <span class="au-ava" :class="{ adm: r.role==='admin' }">{{ r.username.slice(0,2).toUpperCase() }}</span>
                  <span>{{ r.username }}</span>
                </div>
              </td>
              <td>
                <span class="tag" :class="licTagClass(r.license)">{{ r.license.tierLabel }}</span>
              </td>
              <td class="dim">
                {{ {admin:'管理员', license:'已付费', trial:'试用', free:'免费'}[r.license.source] || '免费' }}
              </td>
              <td class="dim">{{ fmtDate(r.license.expiresAt) }}</td>
              <td class="num">
                <span :class="{ gold: r.license.daysLeft !== null && r.license.daysLeft <= 7 }">
                  {{ r.license.daysLeft === null ? '—' : r.license.daysLeft + ' 天' }}
                </span>
              </td>
              <td class="num mono">{{ r.license.rooms === 9999 ? '不限' : r.license.rooms }}</td>
              <td>
                <div class="au-ops">
                  <button class="btn btn-xs btn-ghost" @click="openGrant(r)">
                    <Icon name="plus" :size="12" /> 开通 / 续期
                  </button>
                  <button class="btn btn-xs btn-ghost danger" v-if="r.license.source==='license'"
                          @click="revokeLicense(r)">撤销</button>
                </div>
              </td>
            </tr>
            <tr v-if="!licenses.users.length && !loading">
              <td colspan="7" class="empty">还没有账号</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="ap-bar" style="margin-top:18px">
        <div class="ap-hint">最近签发的授权码（共 {{ licenses.keys.length }} 条）</div>
      </div>
      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>授权码</th>
              <th>账号</th>
              <th>版本</th>
              <th>签发时间</th>
              <th>到期</th>
              <th style="text-align:right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="k in licenses.keys" :key="k.key">
              <td class="mono" style="font-size:11.5px">{{ k.key }}</td>
              <td class="dim">{{ (licenses.users.find(u => u.id === k.userId) || {}).username || '—' }}</td>
              <td class="dim">{{ {pro:'专业版', team:'团队版', ent:'赛事定制版', free:'免费版'}[k.tier] || k.tier }}</td>
              <td class="dim">{{ fmtDate(k.activatedAt) }}</td>
              <td class="dim">{{ fmtDate(k.expiresAt) }}</td>
              <td>
                <div class="au-ops">
                  <button class="btn btn-xs btn-ghost" @click="copyKey(k.key)"><Icon name="copy" :size="12" /> 复制</button>
                </div>
              </td>
            </tr>
            <tr v-if="!licenses.keys.length && !loading">
              <td colspan="6" class="empty">还没有签发过授权码</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ================= 开通授权 ================= -->
    <Modal :show="grantDlg.show" title="开通 / 续期授权" width="520px" @close="grantDlg.show=false">
      <div class="hint" style="margin-bottom:12px">
        为 <b>{{ grantDlg.user?.username }}</b> 签发授权码并立即绑定。
        若该账号已有有效授权，天数将在原到期时间上累加。
      </div>
      <div class="field">
        <label class="label">版本</label>
        <select class="select" v-model="grantDlg.tier">
          <option value="pro">专业版 · 5 个房间</option>
          <option value="team">团队版 · 20 个房间</option>
          <option value="ent">赛事定制版 · 100 个房间</option>
        </select>
      </div>
      <div class="field">
        <label class="label">有效期（天）</label>
        <input class="input" type="number" min="1" max="3650" v-model="grantDlg.days" />
      </div>
      <div class="field">
        <label class="label">房间上限覆盖（可选）</label>
        <input class="input" type="number" min="1" max="255" v-model="grantDlg.seats" placeholder="留空则用版本默认值" />
      </div>
      <div class="field" v-if="grantDlg.key">
        <label class="label">已签发授权码</label>
        <div class="row" style="gap:8px">
          <input class="input mono" :value="grantDlg.key" readonly style="font-size:12px" />
          <button class="btn btn-sm btn-ghost" @click="copyKey(grantDlg.key)"><Icon name="copy" :size="13" /></button>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-ghost" @click="grantDlg.show=false">关闭</button>
        <button class="btn btn-primary" :disabled="busy" @click="submitGrant">
          {{ busy ? '签发中…' : '签发并绑定' }}
        </button>
      </template>
    </Modal>

    <!-- ================= 新建账号 ================= -->
    <Modal :show="createDlg.show" title="新建账号" width="520px" @close="createDlg.show=false">
      <div class="field">
        <label class="label">用户名</label>
        <input class="input" v-model="createDlg.username" placeholder="例如 admin06 或 zhangsan" />
      </div>
      <div class="field">
        <label class="label">初始密码</label>
        <input class="input" v-model="createDlg.password" placeholder="至少 4 位" />
      </div>
      <div class="field">
        <label class="label">岗位（可选）</label>
        <input class="input" v-model="createDlg.title" placeholder="例如 导播主管 / 裁判长" maxlength="20" />
      </div>
      <div class="field">
        <label class="label">所属（可选）</label>
        <input class="input" v-model="createDlg.teamName" placeholder="例如 联赛组委会" maxlength="40" />
      </div>
      <div class="field">
        <label class="label">角色</label>
        <select class="select" v-model="createDlg.role">
          <option value="user">普通账号（只能管理自己的房间与赛事）</option>
          <option value="admin">管理员（可查看并接管全平台）</option>
        </select>
      </div>
      <template #footer>
        <button class="btn btn-ghost" @click="createDlg.show=false">取消</button>
        <button class="btn btn-primary" :disabled="busy" @click="submitCreate">创建</button>
      </template>
    </Modal>

    <!-- ================= 重置密码 ================= -->
    <Modal :show="pwdDlg.show" title="重置密码" width="440px" @close="pwdDlg.show=false">
      <div class="hint" style="margin-bottom:12px">为 {{ pwdDlg.user?.username }} 设置新密码，旧密码立即失效。</div>
      <div class="field">
        <label class="label">新密码</label>
        <input class="input" v-model="pwdDlg.password" placeholder="至少 4 位" />
      </div>
      <template #footer>
        <button class="btn btn-ghost" @click="pwdDlg.show=false">取消</button>
        <button class="btn btn-primary" :disabled="busy" @click="submitPwd">确认重置</button>
      </template>
    </Modal>

    <!-- ================= 删除确认 ================= -->
    <Modal :show="delDlg.show" title="删除账号" width="460px" @close="delDlg.show=false">
      <div class="danger-box">
        <Icon name="alert" :size="16" />
        <div>
          <b>将删除 {{ delDlg.user?.username }}</b>
          <div>该账号名下的 <b>{{ delDlg.user?.roomCount }}</b> 个房间与
            <b>{{ delDlg.user?.leagueCount }}</b> 个赛事会一并删除，且无法恢复。</div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-ghost" @click="delDlg.show=false">取消</button>
        <button class="btn btn-danger" :disabled="busy" @click="submitDelete">确认删除</button>
      </template>
    </Modal>
  </div>`
})
