// 빌드 전에 VitePress가 깨지기 쉬운 마크다운 패턴을 찾아 알려 줍니다.
// 사용: node scripts/check-docs.mjs [파일 또는 폴더 ...]  (인자가 없으면 docs 전체)
// 찾는 것: 펜스 밖의 이중 중괄호·달러+중괄호, 코드 밖의 맨 꺾쇠 태그, 없는 페이지로 가는 내부 링크,
//          임시 자리 표시(＠＠), frontmatter title 누락
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const docsRoot = resolve(new URL('../docs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
// 본문에서 그대로 써도 되는 태그(전역 컴포넌트와 몇 가지 HTML)
const allowedTags = /^<\/?(LessonMeta|PartLessons|CurriculumToc|ProgressChecklist|br|kbd|sup|sub|details|summary)\b/

function walk(p) {
  if (statSync(p).isFile()) return p.endsWith('.md') ? [p] : []
  return readdirSync(p).flatMap((name) =>
    name === '.vitepress' || name === 'node_modules' ? [] : walk(join(p, name)),
  )
}

const targets = process.argv.slice(2).map((a) => resolve(a))
const files = (targets.length ? targets : [docsRoot]).flatMap(walk)
let problems = 0
const report = (file, line, msg) => {
  problems++
  console.log(`${file}:${line}: ${msg}`)
}

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  const head = lines.slice(0, 6).join('\n')
  if (!/^layout: home/m.test(head) && !/^title: .+/m.test(head)) report(file, 1, 'frontmatter title 없음')
  let fence = null
  lines.forEach((raw, i) => {
    const n = i + 1
    const m = raw.match(/^\s*(`{3,}|~{3,})/)
    if (m) {
      if (!fence) fence = m[1]
      else if (raw.trim().startsWith(fence)) fence = null
      return
    }
    if (raw.includes('＠＠')) report(file, n, '임시 자리 표시(＠＠)가 남아 있음')
    if (fence) return
    if (raw.includes('{{')) report(file, n, '펜스 밖 이중 중괄호')
    if (raw.includes('${')) report(file, n, '펜스 밖 달러+중괄호(문자열 템플릿 식)')
    // 인라인 코드를 지운 뒤 맨 꺾쇠 태그를 찾습니다.
    const text = raw.replace(/(`+)[\s\S]*?\1/g, '')
    for (const t of text.matchAll(/<\/?[A-Za-z][^>]*>?/g)) {
      if (!allowedTags.test(t[0])) report(file, n, `코드 밖 꺾쇠: ${t[0].slice(0, 40)}`)
    }
    // 내부 링크 확인
    for (const l of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      let href = l[1]
      if (/^(https?:|mailto:|#)/.test(href)) continue
      href = href.split('#')[0]
      if (!href) continue
      let target
      if (href.startsWith('/')) target = join(docsRoot, href)
      else target = resolve(dirname(file), href)
      const ok = href.endsWith('/')
        ? existsSync(join(target, 'index.md'))
        : existsSync(target + '.md') || existsSync(target) || existsSync(join(target, 'index.md'))
      if (!ok) report(file, n, `없는 페이지 링크: ${l[1]}`)
    }
  })
  if (fence) report(file, lines.length, '닫히지 않은 코드 펜스')
}
console.log(problems ? `문제 ${problems}건` : `문제 없음 (${files.length}개 파일)`)
process.exit(problems ? 1 : 0)
