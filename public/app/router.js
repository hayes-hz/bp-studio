/**
 * 极简 history 路由
 */
import { ref, computed } from '/vendor/vue.js'

export const currentPath = ref(location.pathname + location.search)

const ROUTES = [
  { name: 'auth', re: /^\/auth\/?$/ },
  { name: 'console', re: /^\/console\/?$/ },
  { name: 'league', re: /^\/console\/league\/?$/ },
  { name: 'admin', re: /^\/console\/admin\/?$/ },
  { name: 'rooms', re: /^\/console\/rooms\/?$/ },
  { name: 'pricing', re: /^\/console\/pricing\/?$/ },
  { name: 'license', re: /^\/console\/license\/?$/ },
  { name: 'guide', re: /^\/console\/guide\/?$/ },
  { name: 'editor', re: /^\/console\/scene-editor\/?$/ },
  { name: 'director', re: /^\/director\/([A-Za-z0-9_-]+)\/?$/ },
  { name: 'live', re: /^\/live\/([A-Za-z0-9_-]+)\/?$/ },
  { name: 'obs', re: /^\/obs\/([A-Za-z0-9_-]+)\/?$/ },
  { name: 'watch', re: /^\/watch\/([A-Za-z0-9_-]+)\/?$/ }
]

export const route = computed(() => {
  const path = currentPath.value.split('?')[0]
  for (const r of ROUTES) {
    const m = path.match(r.re)
    if (m) return { name: r.name, params: { code: m[1] || '' }, path }
  }
  return { name: 'notfound', params: {}, path }
})

export function navigate(path, { replace = false } = {}) {
  if (path === currentPath.value) return
  if (replace) history.replaceState({}, '', path)
  else history.pushState({}, '', path)
  currentPath.value = location.pathname + location.search
  window.scrollTo(0, 0)
}

let started = false
export function startRouter() {
  if (started) return
  started = true
  window.addEventListener('popstate', () => {
    currentPath.value = location.pathname + location.search
  })
}
