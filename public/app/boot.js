import { createApp } from '/vendor/vue.js'
import App from './App.js'
import { startRouter } from './router.js'
import { loadSession } from './store.js'

async function boot() {
  startRouter()
  await loadSession()
  createApp(App).mount('#app')
  const el = document.getElementById('boot')
  if (el) {
    el.classList.add('gone')
    setTimeout(() => el.remove(), 460)
  }
}

boot().catch((err) => {
  console.error(err)
  const el = document.getElementById('boot')
  if (el) {
    el.innerHTML = `<div style="text-align:center;color:#e2575c;font-family:system-ui;padding:24px">
      <div style="font-size:15px;margin-bottom:8px">启动失败</div>
      <div style="font-size:12px;color:#8b9ab5">${String(err && err.message || err)}</div>
    </div>`
  }
})
