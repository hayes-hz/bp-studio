import { defineComponent, ref, computed } from '/vendor/vue.js'
import { navigate } from '../router.js'
import { session, refreshRooms } from '../store.js'
import { api } from '../api.js'
import { Icon, Modal, toast, copyText, fmtAgo } from '../ui.js'
import RoomForm from '../components/room-form.js'

export default defineComponent({
  name: 'RoomsView',
  components: { Icon, Modal, RoomForm },
  setup() {
    const keyword = ref('')
    const formShow = ref(false)
    const editing = ref(null)
    const deleting = ref(null)
    const busy = ref(false)

    const rooms = computed(() => {
      const kw = keyword.value.trim().toLowerCase()
      if (!kw) return session.rooms
      return session.rooms.filter(r =>
        (r.name || '').toLowerCase().includes(kw) ||
        (r.left?.name || '').toLowerCase().includes(kw) ||
        (r.right?.name || '').toLowerCase().includes(kw)
      )
    })

    const atLimit = computed(() => session.rooms.length >= session.limit)

    function openCreate() {
      if (atLimit.value) {
        toast.err(`房间数已达上限（${session.limit} 个），请先删除不用的房间`)
        return
      }
      editing.value = null
      formShow.value = true
    }

    function openEdit(room) {
      editing.value = room
      formShow.value = true
    }

    async function onSaved(payload) {
      busy.value = true
      try {
        if (editing.value) {
          await api.updateRoom(editing.value.id, payload)
          toast.ok('房间已保存')
        } else {
          await api.createRoom(payload)
          toast.ok('房间已创建')
        }
        formShow.value = false
        await refreshRooms()
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    async function confirmDelete() {
      if (!deleting.value) return
      try {
        await api.deleteRoom(deleting.value.id)
        toast.ok('房间已删除')
        deleting.value = null
        await refreshRooms()
      } catch (e) {
        toast.err(e.message)
      }
    }

    function liveUrl(room) {
      return `${location.origin}/live/${room.code}`
    }
    function obsUrl(room) {
      return `${location.origin}/obs/${room.code}`
    }
    function watchUrl(room) {
      return `${location.origin}/watch/${room.code}`
    }

    async function copy(url, label) {
      try {
        await copyText(url)
        toast.ok(`${label}已复制`)
      } catch {
        toast.err('复制失败，请手动选择地址')
      }
    }

    function banText(cfg) {
      return cfg.banCount > 0 ? `${cfg.banCount * 2} Ban` : '无 Ban'
    }

    return {
      keyword, rooms, formShow, editing, deleting, busy, atLimit,
      openCreate, openEdit, onSaved, confirmDelete,
      liveUrl, obsUrl, watchUrl, copy, banText, fmtAgo, session, navigate
    }
  },
  template: `
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">Rooms</div>
        <h1>房间管理</h1>
        <p>每一场比赛对应一个房间，房间地址就是进入直播画面的凭证。</p>
      </div>
      <div class="row">
        <div style="position:relative">
          <input class="input" v-model="keyword" placeholder="搜索房间或战队" style="width:220px;padding-left:32px" />
          <Icon name="eye" :size="14" style="position:absolute;left:11px;top:12px;color:var(--ink-4)" />
        </div>
        <button class="btn btn-primary" @click="openCreate">
          <Icon name="plus" :size="15" /> 新建房间
        </button>
      </div>
    </div>

    <div class="callout" style="margin-bottom:18px" v-if="atLimit">
      <Icon name="alert" :size="15" class="ic" />
      <span>房间数已达上限（{{ session.limit }} 个，含体验房间），请先删除不用的房间。</span>
    </div>

    <div class="col" style="gap:10px" v-if="rooms.length">
      <div v-for="r in rooms" :key="r.id" class="room-row">
        <div style="min-width:0">
          <div class="rname">
            {{ r.name }}
            <span class="tag tag-gold" v-if="r.isDemo">体验房间</span>
            <span class="tag tag-blue" v-if="r.event">{{ r.event.leagueShort }} · {{ r.event.stageName }}</span>
            <span class="tag" v-if="r.online"><span class="dot live"></span>直播中</span>
            <span class="tag">BO{{ r.config.boFormat }}</span>
            <span class="tag">{{ banText(r.config) }}</span>
            <span class="tag" v-if="r.config.globalBp">全局BP</span>
            <span class="tag" v-if="r.config.peakDuel">巅峰对决</span>
          </div>
          <div class="rmeta">
            <span>{{ r.left?.name || '左队' }} <i>vs</i> {{ r.right?.name || '右队' }}</span>
            <span class="mono">{{ r.score.left }} : {{ r.score.right }}</span>
            <span>第 {{ (r.live?.gameIndex || 0) + 1 }} 局</span>
            <span>更新于 {{ fmtAgo(r.updatedAt) }}</span>
          </div>
        </div>
        <div class="room-actions">
          <button class="btn btn-sm btn-ghost" @click="copy(liveUrl(r), '直播地址')" title="带完整背景，适合直接采集">
            <Icon name="copy" :size="13" /> 直播地址
          </button>
          <button class="btn btn-sm btn-ghost" @click="copy(obsUrl(r), 'OBS 链接')" title="透明背景，适合叠加">
            <Icon name="layers" :size="13" /> OBS 链接
          </button>
          <button class="btn btn-sm btn-ghost" @click="copy(watchUrl(r), '观众地址')" title="观众观看页">
            <Icon name="eye" :size="13" /> 观众地址
          </button>
          <button class="btn btn-sm btn-blue" @click="navigate('/director/' + r.code)">
            <Icon name="play" :size="13" /> 导播端
          </button>
          <button class="btn btn-sm btn-ghost" @click="openEdit(r)" title="编辑">
            <Icon name="edit" :size="13" />
          </button>
          <button class="btn btn-sm btn-danger" v-if="!r.isDemo" @click="deleting = r" title="删除">
            <Icon name="trash" :size="13" />
          </button>
        </div>
      </div>
    </div>

    <div class="card" v-else>
      <div class="empty">
        <div class="empty-icon"><Icon name="rooms" :size="24" /></div>
        <div style="font-size:14px;color:var(--ink-2)">{{ keyword ? '没有匹配的房间' : '还没有房间' }}</div>
        <div class="hint">{{ keyword ? '换个关键词试试' : '新建一个房间，填好战队与选手就能开播' }}</div>
        <button class="btn btn-primary btn-sm" style="margin-top:6px" @click="openCreate">
          <Icon name="plus" :size="14" /> 新建房间
        </button>
      </div>
    </div>

    <RoomForm :show="formShow" :room="editing" @close="formShow=false" @saved="onSaved" />

    <Modal :show="!!deleting" title="删除房间" width="440px" @close="deleting=null">
      <p style="color:var(--ink-2);font-size:13.5px;line-height:1.8">
        确认删除 <b class="gold">{{ deleting?.name }}</b>？<br />
        删除后该直播地址立即失效，且无法恢复。
      </p>
      <template #footer>
        <button class="btn btn-ghost" @click="deleting=null">取消</button>
        <button class="btn btn-danger" @click="confirmDelete">确定删除</button>
      </template>
    </Modal>
  </div>`
})
