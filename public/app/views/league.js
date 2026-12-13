import { defineComponent, ref, reactive, computed, onMounted, watch } from '/vendor/vue.js'
import { navigate } from '../router.js'
import { api } from '../api.js'
import { Icon, Modal, toast, fmtTime, copyText } from '../ui.js'
import { ROLE_ORDER } from '../live-model.js'
import RosterImport from '../components/roster-import.js'

function fmtDate(ts) {
  if (!ts) return '待定'
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function toLocalInput(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export default defineComponent({
  name: 'LeagueView',
  components: { Icon, Modal, RosterImport },
  setup() {
    const list = ref([])
    const league = ref(null)
    const currentId = ref('')
    const tab = ref(new URLSearchParams(location.search).get('tab') || 'teams')
    const stageId = ref('st_group')
    const loading = ref(true)
    const busy = ref(false)

    const lgEdit = reactive({ show: false, form: {} })
    const teamEdit = reactive({ show: false, id: '', form: {} })

    /* ---------------- 导入选手名单 ---------------- */
    const roster = reactive({ show: false })

    function openRoster() {
      if (!teamEdit.form.players) return
      roster.show = true
    }

    function applyRoster(rows) {
      let n = 0
      for (const r of rows) {
        if (!r.name) continue
        const p = (teamEdit.form.players || []).find(x => x.role === r.role)
        if (!p) continue
        p.name = r.name
        p.realName = r.realName || ''
        n += 1
      }
      roster.show = false
      toast(n ? `已导入 ${n} 名选手` : '没有可导入的选手', n ? 'success' : 'error')
    }
    const matchEdit = reactive({ show: false, id: '', form: {} })

    /* ---------------- 加载 ---------------- */
    onMounted(loadList)

    async function loadList() {
      loading.value = true
      try {
        const r = await api.leagues()
        list.value = r.leagues
        if (r.leagues.length) {
          currentId.value = r.leagues[0].id
          await loadLeague()
        }
      } catch (e) {
        toast.err(e.message)
      } finally {
        loading.value = false
      }
    }

    async function loadLeague() {
      if (!currentId.value) { league.value = null; return }
      const r = await api.league(currentId.value)
      league.value = r.league
      if (!league.value.stages.some(s => s.id === stageId.value)) {
        stageId.value = league.value.stages[0]?.id || 'st_group'
      }
    }

    watch(currentId, loadLeague)

    /* ---------------- 新建 ---------------- */
    async function createDemo() {
      busy.value = true
      try {
        const r = await api.createLeague({ demo: true })
        toast.ok('已生成示例联赛（8 支战队 + 单循环赛程）')
        await loadList()
        currentId.value = r.league.id
        await loadLeague()
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    async function createBlank() {
      busy.value = true
      try {
        const r = await api.createLeague({})
        await loadList()
        currentId.value = r.league.id
        await loadLeague()
        openLeagueEdit()
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    /* ---------------- 联赛信息 ---------------- */
    function openLeagueEdit() {
      const l = league.value
      if (!l) return
      lgEdit.form = {
        name: l.name, shortName: l.shortName, season: l.season,
        city: l.city, organizer: l.organizer, primary: l.primary
      }
      lgEdit.show = true
    }

    async function saveLeague() {
      busy.value = true
      try {
        await api.updateLeague(league.value.id, lgEdit.form)
        await loadLeague()
        lgEdit.show = false
        toast.ok('赛事信息已保存')
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    /* ---------------- 战队 ---------------- */
    function emptyPlayers() {
      return ROLE_ORDER.map((role) => ({ role, name: '', realName: '', desc: '', spell: role === '打野' ? 80104 : 80115, fmvpSkins: [] }))
    }

    function openTeam(team) {
      if (team) {
        teamEdit.id = team.id
        teamEdit.form = JSON.parse(JSON.stringify({
          name: team.name, shortName: team.shortName, logo: team.logo, coach: team.coach,
          players: team.players
        }))
      } else {
        teamEdit.id = ''
        teamEdit.form = { name: '', shortName: '', logo: '', coach: '', players: emptyPlayers() }
      }
      teamEdit.show = true
    }

    async function saveTeam() {
      const f = teamEdit.form
      if (!f.name.trim()) { toast.err('请填写战队名称'); return }
      busy.value = true
      try {
        if (teamEdit.id) await api.updateTeam(league.value.id, teamEdit.id, f)
        else await api.addTeam(league.value.id, f)
        await loadLeague()
        teamEdit.show = false
        toast.ok('战队已保存')
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    async function removeTeam(team) {
      if (!confirm(`删除战队「${team.name}」？相关场次也会一并移除。`)) return
      try {
        await api.deleteTeam(league.value.id, team.id)
        await loadLeague()
        toast.ok('已删除')
      } catch (e) {
        toast.err(e.message)
      }
    }

    function pickLogo(ev) {
      const file = ev.target.files && ev.target.files[0]
      ev.target.value = ''
      if (!file) return
      if (!/^image\//.test(file.type)) { toast.err('请选择图片'); return }
      const reader = new FileReader()
      reader.onload = () => {
        const img = new Image()
        img.onload = () => {
          const size = 128
          const c = document.createElement('canvas')
          c.width = size; c.height = size
          const ctx = c.getContext('2d')
          const s = Math.max(size / img.width, size / img.height)
          ctx.drawImage(img, (size - img.width * s) / 2, (size - img.height * s) / 2, img.width * s, img.height * s)
          teamEdit.form.logo = c.toDataURL('image/webp', 0.9)
        }
        img.src = reader.result
      }
      reader.readAsDataURL(file)
    }

    /* ---------------- 赛程 ---------------- */
    const teamsMap = computed(() => {
      const m = new Map()
      for (const t of league.value?.teams || []) m.set(t.id, t)
      return m
    })

    const stageMatches = computed(() => {
      const all = league.value?.matches || []
      return all.filter(m => m.stageId === stageId.value)
        .sort((a, b) => a.round - b.round || a.index - b.index)
    })

    const groupedMatches = computed(() => {
      const groups = new Map()
      for (const m of stageMatches.value) {
        if (!groups.has(m.round)) groups.set(m.round, [])
        groups.get(m.round).push(m)
      }
      return [...groups.entries()].map(([round, items]) => ({ round, items }))
    })

    function nameOf(id) {
      return teamsMap.value.get(id)?.name || '待定'
    }
    function shortOf(id) {
      return teamsMap.value.get(id)?.shortName || 'TBD'
    }
    function logoOf(id) {
      return teamsMap.value.get(id)?.logo || ''
    }

    async function genSchedule(type) {
      if (!league.value) return
      const label = type === 'bracket' ? '淘汰赛对阵' : '单循环赛程'
      if (!confirm(`按当前 ${league.value.teams.length} 支战队重新生成「${label}」？该赛段未建房的旧场次会被清空。`)) return
      busy.value = true
      try {
        const r = await api.genSchedule(league.value.id, {
          stageId: stageId.value, type, boFormat: currentStage.value?.boFormat || 3
        })
        await loadLeague()
        toast.ok(`已生成 ${r.created} 场${label}`)
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    async function openMatchRoom(m) {
      if (!m.leftId || !m.rightId) { toast.err('请先确定双方战队'); return }
      busy.value = true
      try {
        const r = await api.matchRoom(league.value.id, m.id)
        await loadLeague()
        if (r.exists) toast('该场次已有房间，正在打开导播台')
        else toast.ok('房间已创建')
        navigate('/director/' + r.room.code)
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    function openMatchEdit(m) {
      matchEdit.id = m.id
      matchEdit.form = {
        stageId: m.stageId, round: m.round, leftId: m.leftId, rightId: m.rightId,
        boFormat: m.boFormat, scheduledAt: toLocalInput(m.scheduledAt),
        scoreLeft: m.scoreLeft, scoreRight: m.scoreRight, status: m.status
      }
      matchEdit.show = true
    }

    async function saveMatch() {
      const f = matchEdit.form
      busy.value = true
      try {
        await api.updateMatch(league.value.id, matchEdit.id, {
          ...f,
          scheduledAt: f.scheduledAt ? new Date(f.scheduledAt).getTime() : null
        })
        await loadLeague()
        matchEdit.show = false
        toast.ok('场次已更新')
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    async function addMatch() {
      busy.value = true
      try {
        await api.addMatch(league.value.id, { stageId: stageId.value, round: 1 })
        await loadLeague()
        toast.ok('已添加一场手动对阵')
      } catch (e) {
        toast.err(e.message)
      } finally {
        busy.value = false
      }
    }

    /* ---------------- 统计 ---------------- */
    const currentStage = computed(() => league.value?.stages.find(s => s.id === stageId.value))
    const doneCount = computed(() => (league.value?.matches || []).filter(m => m.status === 'done').length)
    const liveCount = computed(() => (league.value?.matches || []).filter(m => m.status === 'live').length)

    const statusText = { pending: '待开始', live: '进行中', done: '已完赛' }

    return {
      list, league, currentId, tab, stageId, loading, busy,
      lgEdit, teamEdit, matchEdit,
      loadList, createDemo, createBlank, loadLeague,
      openLeagueEdit, saveLeague,
      openTeam, saveTeam, removeTeam, pickLogo,
      roster, openRoster, applyRoster,
      stageMatches, groupedMatches, teamsMap, nameOf, shortOf, logoOf,
      genSchedule, openMatchRoom, openMatchEdit, saveMatch, addMatch,
      currentStage, doneCount, liveCount, statusText, fmtDate, ROLE_ORDER, navigate
    }
  },
  template: `
  <div>
    <div class="page-head">
      <div>
        <div class="eyebrow">League</div>
        <h1>赛事中心</h1>
        <p>建立赛事、维护战队、排定赛程，一键从对阵生成导播房间。</p>
      </div>
      <div class="row">
        <select class="select" v-if="list.length" v-model="currentId" style="width:220px">
          <option v-for="l in list" :key="l.id" :value="l.id">{{ l.season }} {{ l.name }}</option>
        </select>
        <button class="btn btn-ghost btn-sm" @click="createBlank" :disabled="busy">
          <Icon name="plus" :size="13" /> 空白赛事
        </button>
        <button class="btn btn-primary btn-sm" @click="createDemo" :disabled="busy">
          <Icon name="spark" :size="13" /> 一键生成示例
        </button>
      </div>
    </div>

    <!-- 无联赛 -->
    <div class="card" v-if="!loading && !league">
      <div class="empty" style="padding:64px 24px">
        <div class="empty-icon"><Icon name="crown" :size="26" /></div>
        <div style="font-size:15px;color:var(--ink)">还没有建立赛事</div>
        <div class="hint" style="max-width:420px">
          点「一键生成示例」会创建一套完整的 8 队单循环赛事，含战队、选手与 28 场对阵，可以直接开播。
        </div>
        <div class="row" style="margin-top:8px">
          <button class="btn btn-primary" @click="createDemo" :disabled="busy">生成示例赛事</button>
          <button class="btn btn-ghost" @click="createBlank" :disabled="busy">从空白开始</button>
        </div>
      </div>
    </div>

    <template v-if="league">
      <!-- 品牌卡 -->
      <div class="lg-hero">
        <div class="lg-logo" :style="{ borderColor: league.primary }">
          <img v-if="league.logo" :src="league.logo" alt="" />
          <span v-else>{{ league.shortName.slice(0, 2) }}</span>
        </div>
        <div class="lg-title">
          <div class="lg-season">{{ league.season }} 赛季 · {{ league.city }}</div>
          <h2>{{ league.name }}</h2>
          <div class="lg-org">{{ league.organizer || '主办方待填写' }}</div>
        </div>
        <div class="lg-stats">
          <div><b>{{ league.teams.length }}</b><span>战队</span></div>
          <div><b>{{ league.matches.length }}</b><span>场次</span></div>
          <div><b>{{ doneCount }}</b><span>已完赛</span></div>
          <div><b :style="{ color: liveCount ? 'var(--gold-bright)' : undefined }">{{ liveCount }}</b><span>进行中</span></div>
        </div>
        <button class="btn btn-sm btn-ghost" @click="openLeagueEdit"><Icon name="edit" :size="13" /> 编辑</button>
      </div>

      <!-- Tabs -->
      <div class="segmented" style="margin-bottom:18px">
        <button :class="{active: tab==='teams'}" @click="tab='teams'">战队 {{ league.teams.length }}</button>
        <button :class="{active: tab==='schedule'}" @click="tab='schedule'">赛程 {{ league.matches.length }}</button>
        <button :class="{active: tab==='standings'}" @click="tab='standings'">积分榜</button>
      </div>

      <!-- ============ 战队 ============ -->
      <div v-if="tab==='teams'">
        <div class="grid g4">
          <div class="team-card" v-for="t in league.teams" :key="t.id">
            <div class="tc-head">
              <div class="tc-logo">
                <img v-if="t.logo" :src="t.logo" alt="" />
                <span v-else>{{ t.shortName.slice(0, 2) }}</span>
              </div>
              <div class="grow" style="min-width:0">
                <div class="tc-name ellipsis">{{ t.name }}</div>
                <div class="tc-short">{{ t.shortName }}<span v-if="t.coach"> · 教练 {{ t.coach }}</span></div>
              </div>
              <button class="btn btn-sm btn-ghost btn-icon" @click="openTeam(t)"><Icon name="edit" :size="12" /></button>
            </div>
            <div class="tc-players">
              <div v-for="(p, i) in t.players" :key="i" class="tc-p">
                <span class="tc-role">{{ p.role.slice(0, 2) }}</span>
                <span class="ellipsis">{{ p.name || '—' }}</span>
              </div>
            </div>
          </div>

          <button class="team-add" @click="openTeam(null)" v-if="league.teams.length < 32">
            <Icon name="plus" :size="20" />
            <span>添加战队</span>
          </button>
        </div>
      </div>

      <!-- ============ 赛程 ============ -->
      <div v-if="tab==='schedule'">
        <div class="row" style="margin-bottom:14px;flex-wrap:wrap;gap:8px">
          <div class="segmented">
            <button v-for="s in league.stages" :key="s.id"
                    :class="{active: stageId===s.id}" @click="stageId=s.id">{{ s.name }}</button>
          </div>
          <span class="tag">BO{{ currentStage?.boFormat || 3 }}</span>
          <span class="tag">{{ stageMatches.length }} 场</span>
          <div style="margin-left:auto" class="row">
            <button class="btn btn-sm btn-ghost" @click="addMatch" :disabled="busy">
              <Icon name="plus" :size="12" /> 手动加一场
            </button>
            <button class="btn btn-sm" @click="genSchedule('robin')" :disabled="busy">生成循环赛程</button>
            <button class="btn btn-sm" @click="genSchedule('bracket')" :disabled="busy">生成淘汰对阵</button>
          </div>
        </div>

        <div class="card" v-if="!stageMatches.length">
          <div class="empty" style="padding:48px">
            <div class="hint">该赛段还没有场次，点「生成循环赛程」按当前战队自动排期。</div>
          </div>
        </div>

        <div v-for="g in groupedMatches" :key="g.round" class="mt-group">
          <div class="mt-round">第 {{ g.round }} 轮</div>
          <div class="mt-list">
            <div v-for="m in g.items" :key="m.id" class="mt-row">
              <div class="mt-time">{{ fmtDate(m.scheduledAt) }}</div>

              <div class="mt-side left">
                <span class="ellipsis">{{ nameOf(m.leftId) }}</span>
                <div class="mt-logo">
                  <img v-if="logoOf(m.leftId)" :src="logoOf(m.leftId)" alt="" />
                  <span v-else>{{ shortOf(m.leftId).slice(0,1) }}</span>
                </div>
              </div>

              <div class="mt-score">
                <b :class="{ win: m.scoreLeft > m.scoreRight }">{{ m.scoreLeft }}</b>
                <span>:</span>
                <b :class="{ win: m.scoreRight > m.scoreLeft }">{{ m.scoreRight }}</b>
              </div>

              <div class="mt-side right">
                <div class="mt-logo">
                  <img v-if="logoOf(m.rightId)" :src="logoOf(m.rightId)" alt="" />
                  <span v-else>{{ shortOf(m.rightId).slice(0,1) }}</span>
                </div>
                <span class="ellipsis">{{ nameOf(m.rightId) }}</span>
              </div>

              <div class="mt-tags">
                <span class="tag" :class="{ 'tag-gold': m.status==='live', 'tag-ok': m.status==='done' }">
                  {{ statusText[m.status] }}
                </span>
                <span class="tag">BO{{ m.boFormat }}</span>
              </div>

              <div class="mt-actions">
                <button class="btn btn-sm btn-ghost btn-icon" @click="openMatchEdit(m)" title="编辑场次">
                  <Icon name="edit" :size="12" />
                </button>
                <button class="btn btn-sm btn-blue" @click="openMatchRoom(m)" :disabled="!m.leftId || !m.rightId">
                  <Icon name="play" :size="12" /> {{ m.roomId ? '去导播' : '开播' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ============ 积分榜 ============ -->
      <div v-if="tab==='standings'" class="card">
        <div class="card-head">
          <h3><span class="dot"></span>总积分榜</h3>
          <span class="hint">按积分 → 净胜局 → 胜场排序</span>
        </div>
        <div class="card-body" style="padding:0">
          <table class="table">
            <thead>
              <tr>
                <th style="width:50px;padding-left:20px">#</th>
                <th>战队</th>
                <th style="text-align:center">场次</th>
                <th style="text-align:center">胜</th>
                <th style="text-align:center">负</th>
                <th style="text-align:center">胜局</th>
                <th style="text-align:center">负局</th>
                <th style="text-align:center">净胜</th>
                <th style="text-align:center">积分</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in league.standings" :key="row.teamId">
                <td style="padding-left:20px">
                  <span class="rank" :class="{ top3: row.rank <= 3 }">{{ row.rank }}</span>
                </td>
                <td>
                  <div class="row" style="gap:9px">
                    <div class="mt-logo sm">
                      <img v-if="row.logo" :src="row.logo" alt="" />
                      <span v-else>{{ row.shortName.slice(0,1) }}</span>
                    </div>
                    <span style="font-weight:600">{{ row.name }}</span>
                  </div>
                </td>
                <td class="tnum" style="text-align:center">{{ row.played }}</td>
                <td class="tnum" style="text-align:center;color:var(--gold-bright)">{{ row.win }}</td>
                <td class="tnum" style="text-align:center;color:var(--ink-3)">{{ row.loss }}</td>
                <td class="tnum" style="text-align:center">{{ row.gw }}</td>
                <td class="tnum" style="text-align:center">{{ row.gl }}</td>
                <td class="tnum" style="text-align:center" :style="{ color: row.diff > 0 ? 'var(--ok)' : (row.diff < 0 ? 'var(--red)' : undefined) }">
                  {{ row.diff > 0 ? '+' + row.diff : row.diff }}
                </td>
                <td class="tnum" style="text-align:center;font-weight:700;font-size:15px">{{ row.points }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ============ 弹窗：赛事信息 ============ -->
    <Modal :show="lgEdit.show" title="赛事信息" width="600px" @close="lgEdit.show=false">
      <div class="col" style="gap:16px">
        <div class="field">
          <label class="label">赛事全称</label>
          <input class="input" v-model="lgEdit.form.name" placeholder="例如：南宁市大学生电竞联赛" />
        </div>
        <div class="grid g2" style="gap:14px">
          <div class="field">
            <label class="label">简称（画面用）</label>
            <input class="input" v-model="lgEdit.form.shortName" placeholder="例如：南宁市电竞联赛" />
          </div>
          <div class="field">
            <label class="label">赛季</label>
            <input class="input" v-model="lgEdit.form.season" placeholder="2026" />
          </div>
          <div class="field">
            <label class="label">城市</label>
            <input class="input" v-model="lgEdit.form.city" placeholder="南宁市" />
          </div>
          <div class="field">
            <label class="label">主题色</label>
            <div class="row">
              <input type="color" v-model="lgEdit.form.primary" style="width:46px;height:34px;border-radius:8px;border:1px solid var(--line-2);background:transparent;cursor:pointer" />
              <input class="input mono" v-model="lgEdit.form.primary" style="flex:1" />
            </div>
          </div>
        </div>
        <div class="field">
          <label class="label">主办 / 承办</label>
          <input class="input" v-model="lgEdit.form.organizer" placeholder="例如：南宁市大学生电子竞技协会" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-ghost" @click="lgEdit.show=false">取消</button>
        <button class="btn btn-primary" @click="saveLeague" :disabled="busy">保存</button>
      </template>
    </Modal>

    <!-- ============ 弹窗：战队 ============ -->
    <Modal :show="teamEdit.show" :title="teamEdit.id ? '编辑战队' : '添加战队'" width="680px" @close="teamEdit.show=false">
      <div class="col" style="gap:16px">
        <div class="row" style="gap:14px">
          <div style="position:relative;width:56px;height:56px;flex:none">
            <div class="mt-logo" style="width:56px;height:56px;border-radius:12px">
              <img v-if="teamEdit.form.logo" :src="teamEdit.form.logo" alt="" />
              <span v-else>{{ (teamEdit.form.shortName || '队').slice(0,1) }}</span>
            </div>
            <label style="position:absolute;inset:0;cursor:pointer">
              <input type="file" accept="image/*" style="display:none" @change="pickLogo" />
            </label>
          </div>
          <div class="field grow">
            <label class="label">战队名称 <span class="req">*</span></label>
            <input class="input" v-model="teamEdit.form.name" placeholder="例如：翔安战队" />
          </div>
          <div class="field" style="width:110px">
            <label class="label">简称</label>
            <input class="input" v-model="teamEdit.form.shortName" placeholder="翔安" />
          </div>
        </div>

        <div class="field">
          <label class="label">教练</label>
          <input class="input" v-model="teamEdit.form.coach" placeholder="选填" />
        </div>

        <div class="field">
          <div class="row" style="justify-content:space-between;align-items:center">
            <label class="label" style="margin:0">首发五人</label>
            <button class="btn btn-sm btn-ghost" @click="openRoster"><Icon name="upload" :size="13" /> 导入名单</button>
          </div>
          <div class="col" style="gap:8px">
            <div v-for="(p, i) in teamEdit.form.players" :key="i"
                 style="display:grid;grid-template-columns:64px minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:center">
              <span class="tag">{{ p.role }}</span>
              <input class="input" v-model="p.name" :placeholder="'ID ' + (i+1)" />
              <input class="input" v-model="p.realName" placeholder="真实姓名（选填）" />
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-danger" v-if="teamEdit.id" @click="removeTeam({id: teamEdit.id, name: teamEdit.form.name}); teamEdit.show=false">删除</button>
        <div class="grow"></div>
        <button class="btn btn-ghost" @click="teamEdit.show=false">取消</button>
        <button class="btn btn-primary" @click="saveTeam" :disabled="busy">保存</button>
      </template>
    </Modal>

    <RosterImport :show="roster.show" side="left"
                  :team-name="teamEdit.form.name || ''"
                  :players="teamEdit.form.players || []"
                  @close="roster.show=false" @apply="applyRoster" />

    <!-- ============ 弹窗：场次 ============ -->
    <Modal :show="matchEdit.show" title="编辑场次" width="620px" @close="matchEdit.show=false">
      <div class="col" style="gap:14px">
        <div class="grid g2" style="gap:14px">
          <div class="field">
            <label class="label">赛段</label>
            <select class="select" v-model="matchEdit.form.stageId">
              <option v-for="s in league.stages" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>
          <div class="field">
            <label class="label">轮次</label>
            <input class="input tnum" type="number" min="1" v-model.number="matchEdit.form.round" />
          </div>
          <div class="field">
            <label class="label">左侧战队</label>
            <select class="select" v-model="matchEdit.form.leftId">
              <option value="">待定</option>
              <option v-for="t in league.teams" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
          </div>
          <div class="field">
            <label class="label">右侧战队</label>
            <select class="select" v-model="matchEdit.form.rightId">
              <option value="">待定</option>
              <option v-for="t in league.teams" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
          </div>
          <div class="field">
            <label class="label">赛制</label>
            <select class="select" v-model.number="matchEdit.form.boFormat">
              <option :value="1">BO1</option>
              <option :value="3">BO3</option>
              <option :value="5">BO5</option>
              <option :value="7">BO7</option>
            </select>
          </div>
          <div class="field">
            <label class="label">开赛时间</label>
            <input class="input" type="datetime-local" v-model="matchEdit.form.scheduledAt" />
          </div>
          <div class="field">
            <label class="label">左侧比分</label>
            <input class="input tnum" type="number" min="0" v-model.number="matchEdit.form.scoreLeft" />
          </div>
          <div class="field">
            <label class="label">右侧比分</label>
            <input class="input tnum" type="number" min="0" v-model.number="matchEdit.form.scoreRight" />
          </div>
        </div>
        <div class="field">
          <label class="label">状态</label>
          <div class="segmented">
            <button :class="{active: matchEdit.form.status==='pending'}" @click="matchEdit.form.status='pending'">待开始</button>
            <button :class="{active: matchEdit.form.status==='live'}" @click="matchEdit.form.status='live'">进行中</button>
            <button :class="{active: matchEdit.form.status==='done'}" @click="matchEdit.form.status='done'">已完赛</button>
          </div>
        </div>
        <div class="hint">比分与状态会随导播台的记分自动回写；这里手动修改用于补录或修正。</div>
      </div>
      <template #footer>
        <button class="btn btn-ghost" @click="matchEdit.show=false">取消</button>
        <button class="btn btn-primary" @click="saveMatch" :disabled="busy">保存</button>
      </template>
    </Modal>
  </div>`
})
