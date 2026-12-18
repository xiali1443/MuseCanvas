<script setup lang="ts">
import { ref } from 'vue'
import Brand from '../../src/theme/Brand.vue'
import Icon from '../../src/theme/Icon.vue'
import { CONCEPT_THUMBNAILS } from '../../src/assets/art/catalog'
const tab = ref<'素材'|'图层'>('素材')
const active = ref(false)
const amount = ref(42)
const text = ref('')
const dialog = ref<HTMLDialogElement|null>(null)
const items = Object.values(CONCEPT_THUMBNAILS)
</script>
<template>
  <main class="probe">
    <header class="probe-head">
      <Brand />
      <span class="mc-tag">设计原语 · 测试页 / 非业务产品</span>
    </header>
    <div class="probe-grid">
      <section class="mc-panel">
        <div class="mc-panel__header"><h2 class="mc-panel__heading">组件与状态</h2><span class="mc-status mc-status--ok"><Icon name="check" :size="14"/> 接入测试</span></div>
        <div class="mc-panel__scroll probe-content">
          <div class="row"><button class="mc-button mc-button--primary" @click="dialog?.showModal()"><Icon name="export"/> 主动作</button><button class="mc-button" data-test="press" :aria-pressed="active" @click="active=!active"><Icon name="layers"/> {{active?'已选择':'未选择'}}</button><button class="mc-button" disabled>不可用</button></div>
          <div class="row"><button class="mc-button mc-button--quiet mc-button--icon" aria-label="预览"><Icon name="play"/></button><button class="mc-button mc-button--quiet mc-button--icon" aria-label="图层"><Icon name="layers"/></button><button class="mc-button mc-button--danger"><Icon name="delete"/> 删除</button></div>
          <div class="mc-tabs" aria-label="状态原语" role="tablist">
            <button v-for="t in ['素材','图层'] as const" :key="t" class="mc-tab" role="tab" :aria-selected="tab===t" @click="tab=t">{{t}}</button>
          </div>
          <label class="mc-field"><span class="mc-field__label">有效输入</span><input v-model="text" type="text" placeholder="输入测试文本" class="mc-input"><span class="mc-field__help">次要说明 · 非真实工程</span></label>
          <label class="mc-field"><span class="mc-field__label">无效输入样式</span><input class="mc-input" value="不支持" aria-invalid="true" aria-describedby="err"><span id="err" class="mc-field__error">请检查输入内容。本页仅为状态检验。</span></label>
          <label class="mc-slider-row"><span class="mc-field__label">响应强度</span><output class="mc-value">{{amount}}%</output><input class="mc-range" type="range" min="0" max="100" v-model.number="amount"></label>
        </div>
        <div class="mc-panel__actions"><button class="mc-button mc-button--primary" @click="dialog?.showModal()">打开测试弹窗</button><span class="mc-tag mc-tag--accent">不包含付费功能</span></div>
      </section>
      <section class="mc-panel">
        <div class="mc-panel__header"><h2 class="mc-panel__heading">静态概念图与真实状态</h2><span class="mc-status mc-status--info">概念而非运行结果</span></div>
        <div class="probe-content">
          <div class="thumbs">
            <article v-for="item in items" :key="item.id" class="mc-gallery-item">
              <div class="mc-artframe mc-artframe--card"><img :src="item.url" :alt="item.alt"><span class="mc-artframe__badge">{{item.label}}</span></div>
              <strong class="mc-gallery-item__title">{{item.title}}</strong><small class="mc-gallery-item__subtitle">{{item.subtitle}}</small>
            </article>
          </div>
          <div class="mc-notice mc-notice--warning"><Icon name="alert"/><div class="mc-notice__body"><strong>警告状态</strong><p>此页面仅为已确认视觉 Token 与原语的技术验证。无业务编辑功能。</p></div></div>
          <div class="mc-empty"><Icon name="folder" :size="26"/><h3 class="mc-empty__title">空状态</h3><p>真实产品中在无项目或素材时提供相应导入入口；不要伪造云端记录。</p></div>
        </div>
      </section>
    </div>
    <dialog ref="dialog" class="mc-modal">
      <div class="mc-modal__header"><strong>原语弹窗</strong><button class="mc-button mc-button--quiet mc-button--icon" aria-label="关闭" @click="dialog?.close()"><Icon name="close"/></button></div>
      <div class="mc-modal__body"><p>可使用 Escape 或取消关闭。真实导出、AI 操作与确认逻辑由应用组件负责。</p></div>
      <div class="mc-modal__footer"><button class="mc-button" @click="dialog?.close()">取消</button><button class="mc-button mc-button--primary" @click="dialog?.close()">确认（样式测试）</button></div>
    </dialog>
  </main>
</template>
<style scoped>
.probe{max-width:1180px;margin:auto;padding:24px 30px}
.probe-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:18px;border-bottom:1px solid var(--mc-line)}
.probe-grid{margin-top:20px;display:grid;grid-template-columns:minmax(310px,.9fr) minmax(0,1.2fr);gap:16px}
.mc-panel{border:1px solid var(--mc-line);border-radius:var(--mc-radius)}
.probe-content{display:grid;min-width:0;align-content:start;gap:16px;padding:16px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.thumbs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
@media(max-width:900px){.probe{padding:16px}.probe-grid{grid-template-columns:1fr}.probe-head{flex-wrap:wrap}.thumbs{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
