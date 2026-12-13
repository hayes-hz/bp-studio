import { defineComponent, ref, computed, watch } from '/vendor/vue.js'
import { Icon, Modal, toast } from '../ui.js'
import { parseRoster, ROSTER_SAMPLE, ROLE_ORDER } from '../roster.js'

export default defineComponent({
  name: 'RosterImport',
  components: { Icon, Modal },
  props: {
    show: Boolean,
    side: { type: String, default: 'left' },
    teamName: { type: String, default: '' },
    players: { type: Array, default: () => [] }
  },
  emits: ['close', 'apply'],
  setup(props, { emit }) {
    const text = ref('')
    const showHelp = ref(false)
    const fileName = ref('')

    const result = computed(() => parseRoster(text.value))
    const canApply = computed(() => result.value.filled > 0)

    // 打开时用当前名单预填，方便在原名单上微调
    watch(() => props.show, (v) => {
      if (!v) return
      fileName.value = ''
      const rows = (props.players || []).filter(p => p && p.name)
      text.value = rows.length
        ? rows.map(p => [p.name, p.realName, p.role].filter(Boolean).join(',')).join('\n')
        : ''
    })

    function fillSample() {
      text.value = ROSTER_SAMPLE
      fileName.value = ''
    }

    function clearAll() {
      text.value = ''
      fileName.value = ''
    }

    /** Excel 导出的 CSV 多半是 GBK，先按 UTF-8 严格解，失败再退回 GBK */
    async function readFile(ev) {
      const file = ev.target.files && ev.target.files[0]
      ev.target.value = ''
      if (!file) return
      if (file.size > 512 * 1024) return toast('文件过大（上限 512KB）', 'error')
      try {
        const buf = await file.arrayBuffer()
        let content = ''
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(buf)
        } catch {
          content = new TextDecoder('gbk').decode(buf)
        }
        if (content.charCodeAt(0) === 0xfeff) content = content.slice(1)
        text.value = content.replace(/\r\n/g, '\n')
        fileName.value = file.name
        toast(`已读取 ${file.name}`)
      } catch (e) {
        toast('文件读取失败：' + e.message, 'error')
      }
    }

    function apply() {
      if (!canApply.value) return
      emit('apply', result.value.players)
    }

    return {
      text, showHelp, fileName, result, canApply, ROLE_ORDER,
      fillSample, clearAll, readFile, apply
    }
  },
  template: `
  <Modal :show="show" :title="'导入选手名单 · ' + (side === 'left' ? '左侧' : '右侧') + (teamName ? ' ' + teamName : '')"
         width="720px" @close="$emit('close')">
    <div class="col" style="gap:14px">
      <div class="roster-tip">
        <Icon name="upload" :size="15" />
        <div>
          <b>每行一名选手</b>，列之间用逗号或制表符分开：
          <code>选手ID,真实姓名,分路</code>
          <div style="margin-top:2px">
            只有 ID 也行，会按「对抗路 → 打野 → 中路 → 发育路 → 游走」顺序自动归位。
          </div>
        </div>
      </div>

      <div class="row" style="gap:8px;flex-wrap:wrap">
        <label class="btn btn-sm btn-ghost" style="cursor:pointer">
          <Icon name="upload" :size="13" /> 选择文件
          <input type="file" accept=".csv,.txt,text/csv,text/plain" style="display:none" @change="readFile" />
        </label>
        <button class="btn btn-sm btn-ghost" @click="fillSample"><Icon name="spark" :size="13" /> 填入示例</button>
        <button class="btn btn-sm btn-ghost" @click="clearAll"><Icon name="trash" :size="13" /> 清空</button>
        <button class="btn btn-sm btn-ghost" @click="showHelp = !showHelp">
          <Icon name="book" :size="13" /> {{ showHelp ? '收起写法' : '支持哪些写法' }}
        </button>
        <span v-if="fileName" class="dim" style="font-size:12px;align-self:center">{{ fileName }}</span>
      </div>

      <div v-if="showHelp" class="roster-help">
        <div v-for="h in [
          ['Fly', '只写 ID，顺序归位'],
          ['Fly,彭云飞', 'ID + 真实姓名'],
          ['Fly,彭云飞,对抗路', '完整三列'],
          ['Fly,上单', 'ID + 分路（英文缩写也行）'],
          ['Fly（对抗路）', '分路写在括号里'],
          ['1. Fly 彭云飞 对抗路', '带行首序号、空格分隔']
        ]" :key="h[0]">
          <code>{{ h[0] }}</code><span>{{ h[1] }}</span>
        </div>
        <div class="roster-help-note">
          分路可写：对抗路/上单/边路/top、打野/jug、中路/mid、发育路/射手/adc、游走/辅助/sup。
          以 <code>#</code> 开头的行会被忽略，从 Excel 复制的表格可以直接粘。
        </div>
      </div>

      <div class="field" style="margin:0">
        <label class="label">名单内容</label>
        <textarea class="textarea roster-input" v-model="text"
                  placeholder="Fly,彭云飞,对抗路&#10;小胖,李达亨,打野&#10;青枫,王稳强,中路&#10;一诺,徐必成,发育路&#10;Cat,蒋涛,游走"
                  spellcheck="false"></textarea>
      </div>

      <div class="roster-preview">
        <div class="rp-head">
          <span>解析结果</span>
          <span class="rp-count" :class="{ warn: result.filled < 5 }">{{ result.filled }} / 5</span>
        </div>
        <div class="rp-rows">
          <div v-for="(p, i) in result.players" :key="i" class="rp-row" :class="{ empty: !p.name }">
            <span class="rp-role">{{ p.role }}</span>
            <span class="rp-name">{{ p.name || '—' }}</span>
            <span class="rp-real">{{ p.realName || '' }}</span>
            <span class="tag tag-gold" v-if="p.auto">自动归位</span>
          </div>
          <div v-if="!result.players.length" class="rp-empty">
            还没有内容，粘贴名单或选择一个 .csv / .txt 文件
          </div>
        </div>
        <div v-if="result.warnings.length" class="rp-warn">
          <div v-for="(w, i) in result.warnings" :key="i"><Icon name="alert" :size="11" /> {{ w }}</div>
        </div>
      </div>
    </div>

    <template #footer>
      <button class="btn btn-ghost" @click="$emit('close')">取消</button>
      <button class="btn btn-primary" :disabled="!canApply" @click="apply">
        应用到{{ side === 'left' ? '左侧' : '右侧' }}战队
      </button>
    </template>
  </Modal>`
})
