<script setup lang="ts">
// Mermaid 도식 렌더러.
// config.mts의 markdown-it 설정이 ```mermaid 펜스를 <Mermaid code="..."/>로 바꿔 넣습니다.
// mermaid는 브라우저 DOM이 필요하므로 SSR(빌드) 중에는 원문만 출력하고, 마운트된 뒤에만 불러와 그립니다.
import { onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'

const props = defineProps<{ code: string }>()
const { isDark } = useData()

// 펜스 원문은 HTML 속성에 안전하게 넣기 위해 encodeURIComponent로 인코딩되어 들어옵니다.
const source = decodeURIComponent(props.code)
const svg = ref('')
const error = ref('')
let seq = 0

async function render() {
  try {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      // 다크 모드 전환 시 다시 그려 글자·선 색이 배경에 묻히지 않게 합니다.
      theme: isDark.value ? 'dark' : 'default',
      fontFamily: 'Pretendard, "Noto Sans KR", "Malgun Gothic", sans-serif',
    })
    const id = `mermaid-${Math.random().toString(36).slice(2)}-${seq++}`
    const result = await mermaid.render(id, source)
    svg.value = result.svg
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

onMounted(render)
watch(isDark, render)
</script>

<template>
  <div class="mermaid-diagram">
    <div v-if="svg" class="mermaid-svg" v-html="svg" />
    <pre v-else class="mermaid-source"><code>{{ source }}</code></pre>
    <p v-if="error" class="mermaid-error">도식을 그리지 못했습니다: {{ error }}</p>
  </div>
</template>

<style scoped>
.mermaid-diagram {
  margin: 16px 0;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  overflow-x: auto;
}
.mermaid-svg {
  display: flex;
  justify-content: center;
}
.mermaid-svg :deep(svg) {
  max-width: 100%;
  height: auto;
}
/* mermaid는 본문 밖(임시 요소)에서 글자 크기를 재고 상자를 그립니다.
   .vp-doc p의 넓은 줄간격·여백·keep-all이 라벨에 덧씌워지면 둘째 줄이 잘리므로 원래 값으로 되돌립니다. */
.mermaid-svg :deep(foreignObject p),
.mermaid-svg :deep(foreignObject div),
.mermaid-svg :deep(foreignObject span) {
  margin: 0;
  line-height: inherit;
  word-break: normal;
}
.mermaid-source {
  margin: 0;
  font-size: 13px;
  color: var(--vp-c-text-2);
  white-space: pre-wrap;
}
.mermaid-error {
  color: var(--vp-c-danger-1);
  font-size: 13px;
}
</style>
