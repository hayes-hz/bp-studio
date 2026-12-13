import { defineComponent, ref, computed } from '/vendor/vue.js'
import { Icon } from '../ui.js'
import { HEROES } from '../data/heroes.js'
import { ROLE_ORDER } from '../live-model.js'

export default defineComponent({
  name: 'HeroPicker',
  components: { Icon },
  props: {
    /** 本局已禁用 heroId 集合 */
    banned: { type: Object, default: () => new Set() },
    /** 本方已选 heroId 集合 */
    pickedMine: { type: Object, default: () => new Set() },
    /** 对方已选 heroId 集合 */
    pickedOther: { type: Object, default: () => new Set() },
    /** 全局 BP 被封锁的 heroId 集合 */
    blocked: { type: Object, default: () => new Set() },
    /** 当前预选 heroId */
    cursorId: { type: Number, default: null },
    /** 只允许这些分路（选人时按选手位过滤，可空） */
    roleFilter: { type: String, default: '' },
    disabled: { type: Boolean, default: false }
  },
  emits: ['pick'],
  setup(props, { emit }) {
    const roleTab = ref('')
    const keyword = ref('')

    const list = computed(() => {
      const kw = keyword.value.trim().toLowerCase()
      const role = roleTab.value || props.roleFilter
      return HEROES.filter(h => {
        if (role && !(h.roles || []).includes(role)) return false
        if (kw) {
          return h.name.toLowerCase().includes(kw) || (h.py || '').includes(kw)
        }
        return true
      })
    })

    function state(h) {
      if (props.banned.has(h.id)) return 'banned'
      if (props.pickedMine.has(h.id)) return 'mine'
      if (props.pickedOther.has(h.id)) return 'other'
      if (props.blocked.has(h.id)) return 'blocked'
      return 'free'
    }

    function click(h) {
      if (props.disabled) return
      const st = state(h)
      if (st === 'banned' || st === 'mine' || st === 'other' || st === 'blocked') return
      emit('pick', h)
    }

    return { roleTab, keyword, list, state, click, ROLE_ORDER }
  },
  template: `
  <div class="hp">
    <div class="hp-tools">
      <div class="hp-tabs">
        <button :class="{active: roleTab===''}" @click="roleTab=''">全部</button>
        <button v-for="r in ROLE_ORDER" :key="r" :class="{active: roleTab===r}" @click="roleTab=r">{{ r.slice(0,2) }}</button>
      </div>
      <input class="hp-search" v-model="keyword" placeholder="搜索英雄 / 拼音" />
    </div>

    <div class="hp-grid">
      <div v-for="h in list" :key="h.id"
           class="hp-item" :class="state(h)" @click="click(h)" :title="h.name + ' · ' + h.roles.join('/')">
        <div class="hp-av">
          <img :src="h.img" loading="lazy" alt="" />
          <span v-if="state(h)==='banned'" class="hp-x">✕</span>
          <span v-if="state(h)==='mine'" class="hp-mark mine">选</span>
          <span v-if="state(h)==='other'" class="hp-mark other">敌</span>
          <span v-if="state(h)==='blocked'" class="hp-mark blocked">禁</span>
        </div>
        <div class="hp-nm">{{ h.name }}</div>
      </div>
    </div>

    <div v-if="!list.length" class="empty" style="padding:24px">
      <div class="hint">没有匹配的英雄</div>
    </div>
  </div>`
})
