import { defineComponent, computed, watch } from '/vendor/vue.js'
import { route, navigate } from './router.js'
import { session } from './store.js'
import { ToastHost } from './ui.js'

import AuthView from './views/auth.js'
import ConsoleLayout from './views/console.js'
import AdminView from './views/admin.js'
import LeagueView from './views/league.js'
import RoomsView from './views/rooms.js'
import OverviewView from './views/overview.js'
import PricingView from './views/pricing.js'
import LicenseView from './views/license.js'
import GuideView from './views/guide.js'
import EditorView from './views/editor.js'
import DirectorView from './views/director.js'
import StageView from './views/stage.js'

const PUBLIC_ROUTES = new Set(['auth', 'live', 'obs', 'watch'])

const MAP = {
  auth: AuthView,
  console: OverviewView,
  admin: AdminView,
  league: LeagueView,
  rooms: RoomsView,
  pricing: PricingView,
  license: LicenseView,
  guide: GuideView,
  editor: EditorView,
  director: DirectorView,
  live: StageView,
  obs: StageView,
  watch: StageView
}

export default defineComponent({
  name: 'App',
  components: { ToastHost, ConsoleLayout },
  setup() {
    const view = computed(() => {
      const name = route.value.name
      if (name === 'notfound') return AuthView
      if (name === 'console' && !PUBLIC_ROUTES.has(name)) return OverviewView
      return MAP[name] || AuthView
    })

    const isConsolePage = computed(() =>
      ['console', 'admin', 'league', 'rooms', 'pricing', 'license', 'guide', 'editor'].includes(route.value.name)
    )

    // 路由守卫
    watch(
      () => [route.value.name, session.loaded],
      () => {
        const name = route.value.name
        if (!session.loaded) return
        if (name === 'auth' && session.user) {
          navigate('/console', { replace: true })
          return
        }
        if (!PUBLIC_ROUTES.has(name) && name !== 'notfound' && !session.user) {
          navigate('/auth', { replace: true })
          return
        }
        // 管理员页面：非管理员直接回到概览
        if (name === 'admin' && session.user?.role !== 'admin') {
          navigate('/console', { replace: true })
        }
      },
      { immediate: true }
    )

    return { route, view, isConsolePage }
  },
  template: `
    <ConsoleLayout v-if="isConsolePage">
      <component :is="view" :key="route.name" />
    </ConsoleLayout>
    <component v-else :is="view" :key="route.name + ':' + route.params.code" />
    <ToastHost />
  `
})
