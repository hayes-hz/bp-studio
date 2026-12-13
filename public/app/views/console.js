import { defineComponent, computed } from '/vendor/vue.js'
import { route, navigate } from '../router.js'
import { session, logout } from '../store.js'
import { Icon, toast } from '../ui.js'

const NAV = [
  { key: 'console', path: '/console', label: '概览', icon: 'dashboard' },
  { key: 'league', path: '/console/league', label: '赛事中心', icon: 'crown' },
  { key: 'rooms', path: '/console/rooms', label: '房间管理', icon: 'rooms' },
  { key: 'editor', path: '/console/scene-editor', label: '场景编辑器', icon: 'palette' },
  { key: 'license', path: '/console/license', label: '我的授权', icon: 'lock' },
  { key: 'pricing', path: '/console/pricing', label: '版本与定价', icon: 'tag' },
  { key: 'guide', path: '/console/guide', label: '使用指南', icon: 'book' },
  { key: 'admin', path: '/console/admin', label: '平台管理', icon: 'shield', adminOnly: true }
]

export default defineComponent({
  name: 'ConsoleLayout',
  components: { Icon },
  setup() {
    const active = computed(() => route.value.name)
    const isAdmin = computed(() => session.user?.role === 'admin')
    const navItems = computed(() => NAV.filter(n => !n.adminOnly || isAdmin.value))

    const crumb = computed(() => {
      const item = NAV.find(n => n.key === active.value)
      return item ? item.label : '概览'
    })

    const lic = computed(() => session.user?.license || {})
    const licTagClass = computed(() => {
      if (lic.value.source === 'license' || lic.value.source === 'admin') return 'tag-ok'
      if (lic.value.source === 'trial') return 'tag-gold'
      return 'tag-red'
    })
    const licTitle = computed(() => {
      if (!lic.value.expiresAt) return '长期有效'
      const d = new Date(lic.value.expiresAt)
      return `到期 ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    })

    function go(path) {
      navigate(path)
    }

    function doLogout() {
      logout()
      toast('已退出登录')
      navigate('/auth')
    }

    return { NAV, navItems, isAdmin, active, crumb, go, doLogout, session, lic, licTagClass, licTitle }
  },
  template: `
  <div class="console-shell">
    <aside class="sidebar">
      <div class="side-brand">
        <div class="mark">BP</div>
        <div class="t">
          BP Studio
          <div class="s">DIRECTOR</div>
        </div>
      </div>

      <div class="side-group">
        <div class="grp-title">工作台</div>
        <div v-for="n in navItems.filter(x => !x.adminOnly)" :key="n.key"
             class="side-item" :class="{ active: active === n.key }" @click="go(n.path)">
          <Icon :name="n.icon" :size="17" />
          <span class="side-label">{{ n.label }}</span>
        </div>
      </div>

      <div class="side-group" v-if="isAdmin">
        <div class="grp-title">系统</div>
        <div v-for="n in navItems.filter(x => x.adminOnly)" :key="n.key"
             class="side-item" :class="{ active: active === n.key }" @click="go(n.path)">
          <Icon :name="n.icon" :size="17" />
          <span class="side-label">{{ n.label }}</span>
        </div>
      </div>

      <div class="side-foot">
        <div class="side-team">
          <div class="n">{{ session.user?.teamName || session.user?.username || '未登录' }}</div>
          <div>{{ session.rooms.length }} 个房间</div>
        </div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="row" style="gap:10px">
          <span class="dim" style="font-size:12px;letter-spacing:1.4px;text-transform:uppercase">控制台</span>
          <Icon name="chevron" :size="12" style="color:var(--ink-4)" />
          <span style="font-size:13px;font-weight:600">{{ crumb }}</span>
        </div>
        <div class="row" style="gap:10px">
          <span class="tag tag-gold" v-if="isAdmin">
            <Icon name="shield" :size="11" />
            管理员{{ session.user?.title ? ' · ' + session.user.title : '' }}
          </span>
          <span class="tag" :class="licTagClass" v-else @click="go('/console/license')"
                :title="licTitle" style="cursor:pointer">
            <Icon name="crown" :size="11" />
            {{ lic.tierLabel || '免费版' }}
          </span>
          <span class="dim" style="font-size:12px">{{ session.user?.username }}</span>
          <button class="btn btn-sm btn-ghost" @click="doLogout" title="退出登录">
            <Icon name="logout" :size="14" /> 退出
          </button>
        </div>
      </header>

      <main class="page-body">
        <slot></slot>
      </main>
    </div>
  </div>`
})
