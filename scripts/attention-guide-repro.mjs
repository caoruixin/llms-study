// Browser regression for the Attention tab's Guide | Lab split (#/architecture?tab=attention). Chromium only,
// no login, no writes.
//
//   node scripts/attention-guide-repro.mjs [baseUrl] [--shots <dir>] [--headed]
//   ATTENTION_BASE=https://llm-pro.cn node scripts/attention-guide-repro.mjs
//
// Every number checked on screen is compared with the app's own pure modules, loaded here through Vite's SSR
// loader (no second copy of the arithmetic in this script): `buildLesson(LESSON_FIXTURE)` for chapter 1,
// cacheCost.ts for chapter 2, lessonVariants.ts / familyStats.ts / familyModels.ts for chapter 3. The Lab's own
// behaviour is covered by scripts/attention-lab-repro.mjs; this script only checks that links still reach it.
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const args = process.argv.slice(2)
const flag = name => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1] }
const base = (args.find(a => /^https?:/.test(a)) ?? process.env.ATTENTION_BASE ?? 'http://localhost:5173').replace(/\/$/, '')
const shots = flag('--shots')
if (shots) mkdirSync(shots, { recursive: true })

// ── The lesson's own numbers ─────────────────────────────────────────────────────────────────────────────────
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const loader = await createServer({ root, configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
const { LESSON_FIXTURE, buildLesson, dotTerms, projectTerms, argmax, formatNumber, formatTrimmed, formatVector } = await loader.ssrLoadModule('/src/lib/attention/lesson.ts')
const { LESSON_STEP_COPY, LESSON_STEP_HEADINGS, LESSON_CHAPTER_COPY } = await loader.ssrLoadModule('/src/data/attentionLesson.ts')
const { LESSON_CHAPTERS, atStep, clampLessonState, lessonPath } = await loader.ssrLoadModule('/src/lib/attention/lessonSteps.ts')
const cost = await loader.ssrLoadModule('/src/lib/attention/cacheCost.ts')
const variants = await loader.ssrLoadModule('/src/lib/attention/lessonVariants.ts')
const { LESSON_FAMILIES, FAMILY_BASES, FAMILY_LAB_STAGE, familyHref, familyLabFrame, familyOf, familyStep, familyTableRows, explainTarget } = await loader.ssrLoadModule('/src/lib/attention/families.ts')
const { evolutionReturn } = await loader.ssrLoadModule('/src/lib/architectureUrl.ts')
const { allMechanismStats, sortStats, statsOf, decayOf } = await loader.ssrLoadModule('/src/lib/attention/familyStats.ts')
const { modelsUsing } = await loader.ssrLoadModule('/src/lib/attention/familyModels.ts')
const { ARCHITECTURE_MODELS } = await loader.ssrLoadModule('/src/data/architectureModels.ts')
const { COST_LEVERS, CACHE_STEP_COPY } = await loader.ssrLoadModule('/src/data/attentionLesson2.ts')
const { FAMILY_COPY } = await loader.ssrLoadModule('/src/data/attentionFamilies.ts')
const { ATTENTION_THEORY } = await loader.ssrLoadModule('/src/data/attentionTheory.ts')
const { MECHANISMS, TERMS } = await loader.ssrLoadModule('/src/data/architectureTerms.ts')
const { STORY_BEATS } = await loader.ssrLoadModule('/src/data/evolutionStoryline.ts')
const { EMPTY_STAGES } = await loader.ssrLoadModule('/src/data/attentionCaptions.ts')
const { labHref } = await loader.ssrLoadModule('/src/lib/attention/routeState.ts')
const { formatBytes } = await loader.ssrLoadModule('/src/lib/attention/format.ts')
await loader.close()
const lesson = buildLesson(LESSON_FIXTURE)
const TOKENS = LESSON_FIXTURE.tokens
const N = TOKENS.length
const STEPS = LESSON_CHAPTERS[0].steps
const H0 = lesson.heads[0]
const DEFAULT_Q = LESSON_FIXTURE.showcaseQuery + 1
const CHAPTER2 = LESSON_CHAPTERS[1].steps, CHAPTER3 = LESSON_CHAPTERS[2].steps
const headingOf = id => LESSON_STEP_COPY[id] ?? LESSON_STEP_HEADINGS[id]
/** The hash a router path renders as in an `href`. */
const hash = path => `#${path}`
const state = raw => clampLessonState(raw)
/** A stepper button at the end of its range: `aria-disabled`, still focusable (never the `disabled` attribute). */
const atEnd = locator => locator.evaluate(el => el.getAttribute('aria-disabled') === 'true' && !el.disabled)
/** WCAG contrast of an element's text against the nearest opaque background behind it. */
const contrastOf = locator => locator.evaluate(el => {
  const parse = value => {
    const m = value.match(/^rgba?\(([^)]+)\)$/) ?? value.match(/^color\(srgb ([^)]+)\)$/)
    if (!m) return null
    const parts = m[1].replace(/[,/]/g, ' ').trim().split(/\s+/).map(Number)
    const scale = value.startsWith('color(') ? 255 : 1
    return { r: parts[0] * scale, g: parts[1] * scale, b: parts[2] * scale, a: parts[3] ?? 1 }
  }
  const lum = ({ r, g, b }) => { const c = [r, g, b].map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
  const fg = parse(getComputedStyle(el).color)
  let bg = { r: 255, g: 255, b: 255, a: 1 }
  for (let node = el; node; node = node.parentElement) { const colour = parse(getComputedStyle(node).backgroundColor); if (colour && colour.a >= 0.99) { bg = colour; break } }
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
})

const results = []
const t = id => `[data-testid="${id}"]`
// URL-driven state is committed by React Router inside a transition, so the DOM can trail an action by a few
// frames. Assertions therefore take a thunk and poll it; a plain value is compared once.
async function poll(read, ok, describe) {
  const deadline = Date.now() + 5000
  for (;;) {
    const value = await read()
    if (ok(value)) return value
    if (Date.now() > deadline) throw new Error(describe(value))
    await new Promise(r => setTimeout(r, 40))
  }
}
async function check(condition, message) {
  if (typeof condition !== 'function') { if (!condition) throw new Error(message); return }
  await poll(condition, Boolean, () => message)
}
async function eq(actual, expected, what) {
  const describe = value => `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`
  if (typeof actual !== 'function') { if (actual !== expected) throw new Error(describe(actual)); return }
  await poll(actual, value => value === expected, describe)
}
const near = (a, b) => Math.abs(a - b) < 1e-9
function same(actual, expected, what) {
  if (actual.length !== expected.length || actual.some((value, i) => !(near(value, expected[i]) || (value === expected[i])))) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}
async function step(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}`) }
  catch (error) { results.push({ name, ok: false, error: String(error.message ?? error).split('\n')[0] }); console.log(`FAIL  ${name}\n      ${String(error.message ?? error).split('\n')[0]}`) }
}

async function open(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference', ...options })
  const page = await context.newPage()
  const errors = []
  const heavy = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/401|Failed to load resource|WebGL|GPU stall/.test(m.text())) errors.push(m.text()) })
  // Anything that belongs to the Lab or three.js. In Guide mode none of it may be fetched.
  page.on('request', r => { if (/three|TraceScene|AttentionLab|OrbitControls|sceneGraph/i.test(new URL(r.url()).pathname)) heavy.push(new URL(r.url()).pathname) })
  await page.route('**/api/app/auth/me', r => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthenticated"}' }))
  const goto = async query => {
    // A hash-only navigation does not reload the app, so go through about:blank to get a clean mount each time.
    await page.goto('about:blank')
    await page.goto(`${base}/#/architecture?${query}`)
    await page.waitForSelector(t('attn-root'))
  }
  const params = () => new URLSearchParams(page.url().split('?')[1] ?? '')
  const query = () => page.url().split('?')[1] ?? ''
  // Measured against the layout viewport (`clientWidth`): under mobile emulation `innerWidth` grows with the
  // content, so `scrollWidth - innerWidth` alone reads 0 on a page that does overflow.
  const overflow = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth))
  // Screenshots are taken once (not again for the reduced-motion repeat) and cropped to the tab's own root; a
  // full-page capture is used for the crop so the sticky header and the mobile tab bar do not cover the content.
  const shot = async (name, selector = t('attn-root')) => {
    if (!shots || options.reducedMotion === 'reduce' && !options.isMobile) return
    const chrome = await page.addStyleTag({ content: 'header.sticky, nav.fixed { visibility: hidden !important }' })
    const clip = await page.locator(selector).evaluate(el => { const r = el.getBoundingClientRect(); return { x: Math.max(0, r.left + window.scrollX), y: r.top + window.scrollY, width: Math.min(r.width, window.innerWidth), height: r.height } })
    await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true, clip })
    await chrome.evaluate(el => el.remove())
  }
  const mode = () => page.locator(t('attn-root')).getAttribute('data-mode')
  const guide = name => page.locator(t('attn-guide')).getAttribute(name)
  /** `data-value` of every cell whose `data-name` starts with a prefix, in document order. */
  const values = prefix => page.evaluate(p => [...document.querySelectorAll(`[data-testid="attn-figure"] [data-name^="${p}"]`)].map(el => Number(el.dataset.value)), prefix)
  const texts = prefix => page.evaluate(p => [...document.querySelectorAll(`[data-testid="attn-figure"] [data-name^="${p}"]`)].map(el => el.firstChild?.textContent?.trim() ?? ''), prefix)
  return { context, page, errors, heavy, goto, params, query, overflow, shot, mode, guide, values, texts }
}

/** Smallest computed font size of any element that directly holds visible text inside a root. */
const smallestText = (page, rootSelector) => page.evaluate(sel => {
  let min = { size: 99, text: '' }
  for (const el of document.querySelectorAll(`${sel} *`)) {
    if (el.closest('svg')) continue
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    if (!own || !el.getClientRects().length) continue
    const style = getComputedStyle(el)
    if (style.clipPath !== 'none') continue
    const size = parseFloat(style.fontSize)
    if (size < min.size) min = { size, text: `${el.tagName}.${el.className}: ${el.textContent.trim().slice(0, 30)}` }
  }
  return min
}, rootSelector)
/** Interactive controls inside a root that are smaller than 40px in either direction. */
const smallTargets = (page, rootSelector) => page.evaluate(sel => [...document.querySelectorAll(`${sel} button, ${sel} a[href], ${sel} summary, ${sel} select, ${sel} input`)]
  // Inline text controls (the dotted-underline Concept buttons inside a sentence) are text links, not tap targets.
  .filter(el => el.getClientRects().length && !el.classList.contains('arch-term'))
  .map(el => ({ el, r: el.getBoundingClientRect() }))
  .filter(({ r }) => r.height < 39.5 || r.width < 39.5)
  .map(({ el, r }) => `${el.className || el.tagName}: ${el.textContent.trim().slice(0, 20)} (${Math.round(r.width)}×${Math.round(r.height)})`)
  .slice(0, 6), rootSelector)

// ── Per-step checks: what is on screen equals the lesson's numbers for query token `q` (1-based) ─────────────
function stepChecks(ctx) {
  const { page, values, texts, params } = ctx
  const fig = selector => page.locator(`${t('attn-figure')} ${selector}`)
  const num = async (locator, name) => Number(await locator.getAttribute(name))

  return {
    async tokens(q) {
      same(await values('x:'), LESSON_FIXTURE.dimensions.flatMap((_, d) => TOKENS.map((_, j) => LESSON_FIXTURE.embeddings[j][d])), 'token vectors')
      await eq(JSON.stringify(await texts('x:')), JSON.stringify(LESSON_FIXTURE.dimensions.flatMap((_, d) => TOKENS.map((_, j) => formatNumber(LESSON_FIXTURE.embeddings[j][d])))), 'token vector text')
      await eq(() => fig(`${t('attn-token')}[aria-pressed="true"]`).getAttribute('data-token'), String(q), 'query token chip')
      await check(async () => (await fig(t('attn-token-note')).innerText()).includes(formatVector(LESSON_FIXTURE.embeddings[q - 1])), 'the reading line shows the query vector')
    },
    async qkv(q) {
      const row = H0.rows[q - 1]
      same(await values('q:'), row.q, 'q of the query token')
      same(await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-fig-roles"] [data-name^="k:"]')].map(el => Number(el.dataset.value))), H0.keys[q - 1], 'k of the query token')
      same(await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-fig-roles"] [data-name^="v:"]')].map(el => Number(el.dataset.value))), H0.values[q - 1], 'v of the query token')
      const all = prefix => page.evaluate(p => [...document.querySelectorAll(`[data-testid="attn-fig-kv"] [data-name^="${p}"]`)].map(el => Number(el.dataset.value)), prefix)
      same(await all('k:'), LESSON_FIXTURE.dimensions.flatMap((_, d) => TOKENS.map((_, j) => H0.keys[j][d])), 'K of every token')
      same(await all('v:'), LESSON_FIXTURE.dimensions.flatMap((_, d) => TOKENS.map((_, j) => H0.values[j][d])), 'V of every token')
      // Try it: each projection, worked out row by row.
      for (const [id, matrix, expected] of [['q', H0.fixture.wq, row.q], ['k', H0.fixture.wk, H0.keys[q - 1]], ['v', H0.fixture.wv, H0.values[q - 1]]]) {
        await fig(`${t('attn-projection-toggle')}[data-matrix="${id}"]`).click()
        await eq(() => fig(t('attn-projection')).getAttribute('data-matrix'), id, `projection ${id} opens`)
        const sums = await fig(t('attn-projection-row')).evaluateAll(rows => rows.map(el => Number(el.dataset.value)))
        same(sums, expected, `worked rows of W_${id}`)
        same(sums, projectTerms(matrix, LESSON_FIXTURE.embeddings[q - 1]).map(r => r.sum), `projectTerms of W_${id}`)
        const cells = await fig(`${t('attn-projection')} .arch-attn-matrix td`).allInnerTexts()
        await eq(JSON.stringify(cells), JSON.stringify(matrix.flat().map(v => formatTrimmed(v, 0, 1))), `matrix W_${id}`)
      }
      await fig(`${t('attn-projection-toggle')}[data-matrix="v"]`).click()
      await eq(() => fig(t('attn-projection')).count(), 0, 'the projection closes again')
    },
    async score(q) {
      const row = H0.rows[q - 1]
      if (await fig(t('attn-reveal')).count()) await fig(t('attn-reveal')).click()
      await eq(() => fig(t('attn-guess')).count(), 0, 'scores are revealed')
      same(await values('q:'), row.q, 'q column')
      const scores = await fig(t('attn-score')).allInnerTexts()
      await eq(JSON.stringify(scores), JSON.stringify(row.raw.map(v => formatTrimmed(v))), 'score row text')
      same(await fig('.arch-attn-score-row td.is-button').evaluateAll(cells => cells.map(el => Number(el.dataset.value))), row.raw, 'score row values')
      for (let j = 0; j < N; j++) {
        await fig(`${t('attn-score')}[data-token="${j + 1}"]`).click()
        await eq(() => fig(t('attn-arithmetic')).getAttribute('data-token'), String(j + 1), 'arithmetic follows the tapped cell')
        const expected = dotTerms(row.q, H0.keys[j])
        await check(near(await num(fig(t('attn-arithmetic')), 'data-sum'), row.raw[j]), `sum for ${TOKENS[j]}`)
        same(await fig(t('attn-term')).evaluateAll(terms => terms.map(el => Number(el.dataset.product))), expected.terms.map(term => term.product), `products for ${TOKENS[j]}`)
        await check((await fig('.arch-attn-equation').innerText()).trim().endsWith(`= ${formatTrimmed(row.raw[j])}`), `equation for ${TOKENS[j]} ends with its score`)
      }
      await check((await fig(t('attn-score-top')).innerText()).includes(TOKENS[argmax(row.raw)]), 'the top score is named')
    },
    async mask(q) {
      const row = H0.rows[q - 1]
      same(await values('raw:'), row.raw, 'raw scores')
      const masked = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-figure"] [data-name^="masked:"]')].map(el => el.dataset.value))
      await eq(JSON.stringify(masked.map(Number)), JSON.stringify(row.raw.map((v, j) => (j < q ? v : -Infinity))), 'masked scores')
      await eq(() => fig('.arch-attn-cell.is-masked').count(), N - q, 'hatched cells')
      await eq(() => fig(`${t('attn-token')}[data-future="true"]`).count(), N - q, 'future tokens are marked')
      for (const cell of await fig('.arch-attn-cell.is-masked').all()) await check((await cell.innerText()).includes('−∞'), 'a masked cell reads −∞')
      await eq(() => fig(t('attn-mask-summary')).getAttribute('data-visible'), String(q), 'summary: visible')
      await eq(() => fig(t('attn-mask-summary')).getAttribute('data-blocked'), String(N - q), 'summary: blocked')
      await eq(JSON.stringify(await fig(t('attn-triangle-row')).evaluateAll(rows => rows.map(el => [Number(el.dataset.visible), el.querySelectorAll('i[data-state="visible"]').length, el.querySelectorAll('i[data-state="blocked"]').length]))), JSON.stringify(TOKENS.map((_, r) => [r + 1, r + 1, N - r - 1])), 'the triangle for all six positions')
      await eq(() => fig(`${t('attn-triangle-row')}[data-current="true"]`).getAttribute('data-visible'), String(q), 'the current row of the triangle')
    },
    async weights(q) {
      const row = H0.rows[q - 1]
      const read = () => fig(t('attn-weight')).evaluateAll(cells => cells.map(el => Number(el.dataset.value)))
      await fig(`${t('attn-sharpness')}[data-mode="scaled"]`).click()
      same(await read(), row.weights, 'weights')
      await eq(JSON.stringify(await fig(`${t('attn-weight')} b`).allInnerTexts()), JSON.stringify(row.weights.map(w => formatNumber(w, 2))), 'weights text')
      same(await values('scaled:'), row.scaled, 'scaled scores')
      await check(near(await num(fig(t('attn-weight-sum')), 'data-sum'), 1), 'the weights sum to 1')
      await check((await fig(t('attn-weight-sum')).innerText()).includes('= 1.00'), 'the sum is printed')
      await eq(() => fig(`${t('attn-weight')}[data-mark="peak"]`).getAttribute('data-token'), String(argmax(row.weights) + 1), 'the peak is marked')
      // The "words looking at each other" picture: one arc per visible token, thicker for a larger weight.
      const arcs = await fig('.arch-attn-arc').evaluateAll(paths => paths.map(el => ({ token: Number(el.dataset.token), weight: Number(el.dataset.weight), width: parseFloat(getComputedStyle(el).strokeWidth) })))
      await eq(arcs.length, q, 'arcs')
      same(arcs.map(a => a.weight), row.weights.slice(0, q), 'arc weights')
      const byWeight = [...arcs].sort((a, b) => a.weight - b.weight)
      await check(byWeight.every((a, i) => i === 0 || a.width >= byWeight[i - 1].width - 1e-6), 'arc thickness follows the weight')
      await check((await fig(t('attn-arcs')).getAttribute('aria-label')).includes(`${TOKENS[argmax(row.weights)]} ${formatNumber(Math.max(...row.weights), 2)}`), 'the arcs have a text summary')
      // Try it: without the ÷√d the same scores give a sharper distribution.
      await fig(`${t('attn-sharpness')}[data-mode="unscaled"]`).click()
      await eq(() => fig(t('attn-sharpness-result')).getAttribute('data-mode'), 'unscaled', 'sharpness toggle')
      same(await read(), row.unscaledWeights, 'unscaled weights')
      await check(near(await num(fig(t('attn-sharpness-result')), 'data-scaled-peak'), Math.max(...row.weights)) && near(await num(fig(t('attn-sharpness-result')), 'data-unscaled-peak'), Math.max(...row.unscaledWeights)), 'peaks with and without scaling')
      if (q > 1) await check(Math.max(...row.unscaledWeights) > Math.max(...row.weights), 'no scaling is sharper')
      await fig(`${t('attn-sharpness')}[data-mode="scaled"]`).click()
      same(await read(), row.weights, 'weights after switching back')
    },
    async output(q) {
      const row = H0.rows[q - 1]
      same(await fig(t('attn-output')).evaluateAll(cells => cells.map(el => Number(el.dataset.value))), row.output, 'output vector')
      await eq(JSON.stringify(await fig(t('attn-output')).allInnerTexts()), JSON.stringify(row.output.map(v => formatNumber(v, 2))), 'output text')
      await eq(JSON.stringify(await fig(t('attn-contribution-pick')).allInnerTexts()), JSON.stringify(row.weights.map(w => formatNumber(w, 2))), 'weight row')
      await eq(() => fig(`${t('attn-contribution-pick')}:disabled`).count(), N - q, 'future tokens cannot contribute')
      for (let j = 0; j < q; j++) {
        await fig(`${t('attn-contribution-pick')}[data-token="${j + 1}"]`).click()
        await eq(() => fig(t('attn-contribution')).getAttribute('data-token'), String(j + 1), 'contribution follows the tapped token')
        await check(near(await num(fig(t('attn-contribution')), 'data-weight'), row.weights[j]), `weight of ${TOKENS[j]}`)
        const line = await fig(`${t('attn-contribution')} .arch-attn-equation`).innerText()
        await check(line.includes(formatVector(H0.values[j])) && line.includes(formatVector(row.contributions[j], 2)), `contribution of ${TOKENS[j]}: ${line}`)
        await eq(() => fig(`.arch-attn-stack i[data-selected="true"]`).count(), row.contributions[j].filter(v => v > 0).length, 'its segments are highlighted')
      }
      // The stacked bars are the contributions: each segment's share of the bar matches weight × v.
      const scale = Math.max(1, ...row.output)
      const bars = await fig('.arch-attn-stack').evaluateAll(stacks => stacks.map(bar => [...bar.querySelectorAll('i')].map(i => [Number(i.dataset.token), Number(i.dataset.value), parseFloat(i.style.width)])))
      await eq(bars.length, row.output.length, 'one bar per dimension')
      bars.forEach((segments, d) => {
        same(segments.map(([, value]) => value), row.contributions.filter((c, j) => j < q && c[d] > 0).map(c => c[d]), `segments of dim ${d}`)
        for (const [token, value, width] of segments) if (Math.abs(width - (value / scale) * 100) > 0.01) throw new Error(`stack width of ${TOKENS[token - 1]} in dim ${d}: ${width}%`)
      })
    },
    async heads(q, h) {
      for (const head of lesson.heads) {
        const weights = head.rows[q - 1].weights
        same(await values(`w:${head.index}:`), weights, `weights of H${head.index}`)
        await eq(() => fig(`${t('attn-head-row')}[data-head="${head.index}"]`).getAttribute('data-peak'), String(argmax(weights) + 1), `peak of H${head.index}`)
        await check((await fig(`${t('attn-head')}[data-head="${head.index}"]`).innerText()).includes(head.fixture.intent), `intent label of H${head.index}`)
      }
      await eq(() => fig(`${t('attn-head')}[aria-pressed="true"]`).getAttribute('data-head'), String(h), 'the inspected head')
      await eq(() => fig(t('attn-head-detail')).getAttribute('data-head'), String(h), 'head detail')
      const row = lesson.heads[h].rows[q - 1]
      await eq(() => fig(t('attn-head-output')).innerText(), formatVector(row.output, 2), 'head output')
      await check((await fig(t('attn-head-detail')).innerText()).includes(formatVector(row.q)), 'head q')
      const merge = lesson.merges[q - 1]
      same(await values('concat:'), merge.concat, 'Concat (16 numbers)')
      same(await fig(t('attn-final')).evaluateAll(cells => cells.map(el => Number(el.dataset.value))), merge.output, 'Wᴼ · Concat')
      await eq(JSON.stringify(await fig(t('attn-final')).allInnerTexts()), JSON.stringify(merge.output.map(v => formatNumber(v, 2))), 'final output text')
      await eq(() => fig(`${t('attn-recap')} li`).count(), 7, 'recap lines')
      await eq(() => fig(t('attn-open-lab')).getAttribute('href'), '#/architecture?tab=attention&mode=lab&mechanism=mha&trace=2&frame=45', 'the Lab link opens a non-trivial frame')
      await eq(() => fig(t('attn-next-chapter')).getAttribute('href'), hash(lessonPath(state({ lesson: 2, step: 1, q, h }))), 'the end of chapter 1 links to chapter 2')
      await eq(() => fig(t('attn-next-chapter')).getAttribute('aria-disabled'), null, 'and it is a real link, not a placeholder')
      await check(params().get('h') === (h === 0 ? null : String(h)), `h in the URL (${params().get('h')})`)
    },
  }
}


// ── Chapters 2 and 3: what is on screen equals the pure modules, and every Try it works ───────────────────────
const GROUPS = { mha: 4, gqa: 2, mqa: 1 }
const IT = TOKENS.indexOf('它') + 1, CAT = TOKENS.indexOf('小猫') + 1
function chapterChecks(ctx) {
  const { page, values, params, guide } = ctx
  const fig = selector => page.locator(`${t('attn-figure')} ${selector}`)
  const attr = (selector, name) => fig(selector).getAttribute(name)
  const number = async (selector, name) => Number(await attr(selector, name))
  const text = selector => fig(selector).innerText()
  const cells = (testId, state) => fig(`${t(testId)} i[data-state="${state}"]`).count()
  /** The rows of a storage table against familyStats, in the given order. */
  const statsRows = async (testId, expected, current) => {
    const rows = await fig(`${t(testId)} ${t('attn-stats-row')}`).evaluateAll(trs => trs.map(tr => ({ ...tr.dataset })))
    await eq(JSON.stringify(rows.map(row => row.mechanism)), JSON.stringify(expected.map(row => row.id)), `${testId}: mechanisms, in order`)
    rows.forEach((row, i) => {
      const stats = expected[i]
      const reads = stats.reads.kind === 'entries' ? stats.reads.perHead.join(' ') : stats.reads.kind
      const shown = [row.family, row.growthKind, Number(row.bytesPerToken), Number(row.elementsPerToken), Number(row.storedBytes), Number(row.storedElements), row.reads]
      const wanted = [stats.family, stats.growth.kind, stats.growth.bytesPerToken, stats.growth.elementsPerToken, stats.stored.bytes, stats.stored.elements, reads]
      if (JSON.stringify(shown) !== JSON.stringify(wanted)) throw new Error(`${testId} ${stats.id}: shown ${JSON.stringify(shown)}, familyStats says ${JSON.stringify(wanted)}`)
    })
    // The cell text carries the same numbers a reader sees.
    for (const stats of expected) {
      const line = await fig(`${t(testId)} ${t('attn-stats-row')}[data-mechanism="${stats.id}"]`).innerText()
      if (stats.growth.kind === 'per-token') await check(line.includes(formatBytes(stats.growth.bytesPerToken)), `${stats.id}: bytes per token in "${line}"`)
      else await check(line.includes(formatBytes(stats.stored.bytes)) && (stats.growth.kind === 'fixed-state' ? line.includes('Fixed state, no per-token growth') : line.includes('window is full')), `${stats.id}: "${line}"`)
      if (stats.reads.kind === 'entries') await check(line.includes(String(stats.reads.max)), `${stats.id}: reads in "${line}"`)
    }
    if (current) await eq(() => attr(`${t(testId)} ${t('attn-stats-row')}[data-current="true"]`, 'data-mechanism'), current, `${testId}: current row`)
    await check(async () => (await text(`${t(testId)} ${t('attn-stats-note')}`)).includes('Lab teaching fixture') && (await text(`${t(testId)} ${t('attn-stats-note')}`)).includes('不是任何真实模型的数字'), 'the table is labelled as the Lab\'s teaching fixture')
  }
  /** Everything every family step shares: the four lines, the mechanisms with their links, the storage table. */
  const family = async (id, m, from) => {
    const item = LESSON_FAMILIES.find(entry => entry.id === id), copy = FAMILY_COPY[id]
    await eq(() => guide('data-mechanism'), m, 'selected mechanism')
    await eq(() => attr(t('attn-numbers-tag'), 'data-kind'), item.numbers, 'recomputed or structure only')
    await eq(JSON.stringify(await fig(`${t('attn-diff-line')} dd`).allInnerTexts()), JSON.stringify([copy.same, copy.changes, copy.saves, copy.costs]), 'Same / Changes / Saves / Costs')
    await eq(JSON.stringify(await fig(t('attn-diff-line')).evaluateAll(lines => lines.map(el => el.dataset.kind))), JSON.stringify(['same', 'changes', 'saves', 'costs']), 'the four lines, in order')
    await eq(JSON.stringify(await fig(t('attn-mech')).evaluateAll(items => items.map(el => el.dataset.mechanism))), JSON.stringify(item.mechanisms), 'one line per mechanism of the family')
    await eq(() => attr(`${t('attn-mech')}[data-current="true"]`, 'data-mechanism'), m, 'the selected mechanism is marked')
    for (const mechanism of item.mechanisms) {
      const line = fig(`${t('attn-mech')}[data-mechanism="${mechanism}"]`)
      await check(async () => (await line.innerText()).includes(copy.mechanisms[mechanism]), `${mechanism}: its own line`)
      await eq(() => line.locator(`${t('arch-term')}[data-term-id="${mechanism}"]`).count(), 1, `${mechanism}: a Term popover on its name`)
      await eq(() => line.locator(t('attn-open-lab')).getAttribute('href'), hash(labHref(mechanism, { frame: familyLabFrame(mechanism), from })), `${mechanism}: Open in the Lab`)
      const users = modelsUsing(mechanism, ARCHITECTURE_MODELS)
      await eq(JSON.stringify(await line.locator(t('attn-used-by-model')).evaluateAll(links => links.map(el => [el.dataset.modelId, el.dataset.classified === 'true', el.getAttribute('href')]))), JSON.stringify(users.map(user => [user.id, user.classified, `#/architecture?tab=evolution&model=${user.id}`])), `${mechanism}: where models use it`)
      for (const user of users) await check(async () => (await line.locator(`${t('attn-used-by-model')}[data-model-id="${user.id}"]`).innerText()).includes(user.name) && (await line.locator(`${t('attn-used-by-model')}[data-model-id="${user.id}"]`).innerText()).includes('classified') === user.classified, `${user.id}: name and "classified" only where the catalog says so`)
      if (users.length === 0) await check(async () => (await line.locator(t('attn-used-by')).innerText()).includes('目录里的模型没有把它列为'), `${mechanism}: says no catalog model lists it`)
    }
    // The family table: MHA, then each member — a sparse member preceded by the cache it is built on.
    await statsRows('attn-family-stats', familyTableRows(id).map(statsOf), m)
    const bases = [...new Set(item.mechanisms.flatMap(mechanism => (FAMILY_BASES[mechanism] ? [FAMILY_BASES[mechanism]] : [])))]
    await eq(JSON.stringify(await fig(`${t('attn-family-stats')} ${t('attn-stats-row')}[data-base-of]`).evaluateAll(rows => rows.map(tr => [tr.dataset.mechanism, tr.dataset.baseOf]))), JSON.stringify(bases.map(base => [base, item.mechanisms.filter(mechanism => FAMILY_BASES[mechanism] === base).join(' ')])), 'base rows are marked "base of …"')
    if (id === 'sparse') {
      // Copy and table are true at once: sparse reading saves no storage against its base; every row is
      // "the base's cache + an Indexer K", and that is why it is smaller than MHA.
      await check(async () => (await text(t('attn-base-note'))).includes('稀疏读取本身不省存储') && (await text(t('attn-base-note'))).includes('底座缓存本来就小'), 'the note next to the table')
      const lines = await fig(t('attn-base-line')).evaluateAll(items => items.map(el => ({ ...el.dataset, text: el.textContent.replace(/\s+/g, ' ').trim() })))
      await eq(lines.length, item.mechanisms.length, 'one decomposition per sparse mechanism')
      for (const line of lines) {
        const own = statsOf(line.mechanism).growth.bytesPerToken, under = statsOf(FAMILY_BASES[line.mechanism]).growth.bytesPerToken
        if (line.base !== FAMILY_BASES[line.mechanism] || Number(line.ownBytes) !== own || Number(line.baseBytes) !== under || Number(line.indexBytes) !== own - under) throw new Error(`${line.mechanism}: decomposition ${JSON.stringify(line)}`)
        await check(own > under && own < statsOf('mha').growth.bytesPerToken, `${line.mechanism}: more than its base, less than MHA`)
        await check(line.text.includes(`${TERMS[line.mechanism].short} ${formatBytes(own)} = ${TERMS[line.base].short} ${formatBytes(under)} + Indexer K`) && line.text.endsWith(formatBytes(own - under)), `${line.mechanism}: "${line.text}"`)
      }
      await check(async () => (await text(`${t('attn-diff-line')}[data-kind="costs"]`)).includes('和它自己的底座比'), 'Costs names the yardstick')
    } else await eq(() => fig(t('attn-base-note')).count(), 0, 'no base note outside the sparse family')
    if (id === 'window') {
      const swa = statsOf('swa')
      await eq(() => attr(t('attn-window-table-note'), 'data-kv-sets'), String(swa.kvSets), 'the Lab\'s SWA K/V sets')
      await check(async () => (await text(t('attn-window-table-note'))).includes(`用 ${swa.kvSets} 组 K/V`) && (await text(t('attn-window-table-note'))).includes(`= ${formatBytes(swa.stored.bytes)}`), 'the window note explains the 96 B against the four-row picture')
    }
  }

  return {
    family,
    statsRows,
    // ── Chapter 2 ──
    async generate(q) {
      same(await values('gw:'), H0.rows[q - 1].weights, 'weights of the current token')
      await eq(() => fig('[data-need="k"]').count(), q, 'K needed')
      await eq(() => fig('[data-need="v"]').count(), q, 'V needed')
      await eq(() => fig('[data-need="q"]').count(), 1, 'exactly one Q')
      await eq(() => attr('[data-need="q"]', 'data-name'), `need-q:${q}`, 'the Q is the current token\'s')
      await eq(() => attr(t('attn-gen-summary'), 'data-needed'), String(q), 'summary')
      await eq(() => attr(t('attn-written'), 'data-count'), String(q), 'written so far')
      await check(async () => (await text(t('attn-gen-summary'))).includes(`needs ${q} K and ${q} V`), 'summary text')
      await eq(() => fig(`${t('attn-token')}[data-future="true"]`).count(), N - q, 'tokens not written yet are hatched')
    },
    async recompute(q) {
      for (const cached of [true, false]) {
        await fig(`${t('attn-cache-mode')}[data-mode="${cached ? 'cache' : 'none'}"]`).click()
        await eq(() => attr(t('attn-recompute-total'), 'data-mode'), cached ? 'cache' : 'none', 'cache mode')
        await eq(() => attr(`${t('attn-cache-mode')}[aria-pressed="true"]`, 'data-mode'), cached ? 'cache' : 'none', 'pressed option')
        const grid = await fig(t('attn-recompute-row')).evaluateAll(rows => rows.map(row => ({ computed: Number(row.dataset.computed), pending: row.dataset.pending === 'true', cells: [...row.querySelectorAll('.arch-attn-kv')].map(cell => cell.dataset.state) })))
        await eq(grid.length, N, 'one row per generation step')
        grid.forEach((row, r) => {
          const expected = TOKENS.map((_, j) => cost.kvCellState(r, j, cached))
          if (JSON.stringify(row.cells) !== JSON.stringify(expected)) throw new Error(`${cached ? 'cache' : 'no cache'}, step ${r + 1}: cells ${row.cells}, expected ${expected}`)
          if (row.computed !== expected.filter(cell => cell === 'computed').length) throw new Error(`step ${r + 1}: computed count ${row.computed}`)
          if (row.pending !== r > q - 1) throw new Error(`step ${r + 1}: pending ${row.pending}`)
        })
      }
      const counts = cost.projectionCounts(q)
      await eq(() => attr(t('attn-recompute-total'), 'data-without'), String(counts.without), 'total without a cache')
      await eq(() => attr(t('attn-recompute-total'), 'data-with'), String(counts.with), 'total with a cache')
      await check(async () => (await text(t('attn-recompute-total'))).includes(`= ${counts.without}`) && (await text(t('attn-recompute-total'))).includes(`with cache ${counts.with}`), 'totals are printed')
      const rows = await fig(`${t('attn-recompute-table')} tbody tr`).evaluateAll(trs => trs.map(tr => [Number(tr.dataset.n), Number(tr.dataset.without), Number(tr.dataset.with)]))
      await eq(JSON.stringify(rows), JSON.stringify(cost.RECOMPUTE_LENGTHS.map(n => [n, cost.triangular(n), n])), 'longer sequences')
      await eq(() => attr(t('attn-cache-valid'), 'data-key'), JSON.stringify(H0.keys[0]), 'the key shown as unchanged is the lesson\'s')
      await check(async () => (await text(t('attn-cache-valid'))).includes(formatVector(H0.keys[0])) && (await text(t('attn-cache-valid'))).includes(formatVector(H0.values[0])), 'key and value text')
    },
    async prefill(_q, prompt) {
      await eq(() => guide('data-number'), String(prompt), 'prompt length')
      await eq(JSON.stringify(await fig(t('attn-prefill-row')).evaluateAll(rows => rows.map(row => [row.dataset.phase, row.querySelectorAll('i[data-state="visible"]').length]))), JSON.stringify(TOKENS.map((_, r) => [r < prompt ? 'prefill' : 'decode', r + 1])), 'triangle rows by phase')
      await eq(JSON.stringify(await fig(`${t('attn-prefill-cache')} [data-phase]`).evaluateAll(entries => entries.map(el => el.dataset.phase))), JSON.stringify(TOKENS.map((_, j) => (j < prompt ? 'prefill' : 'decode'))), 'cache entries by phase')
      await eq(() => attr(t('attn-prefill-summary'), 'data-prompt'), String(prompt), 'summary: prompt')
      await eq(() => attr(t('attn-prefill-summary'), 'data-decode'), String(N - prompt), 'summary: decode steps')
      await eq(() => attr(t('attn-prefill-summary'), 'data-prefill-scores'), String(cost.triangular(prompt)), 'summary: scores in the prefill pass')
      await check(async () => (await text(t('attn-prefill-summary'))).includes(`Prefill: ${prompt} tokens in one pass`) && (await text(t('attn-prefill-summary'))).includes(`Decode: ${N - prompt} steps`), 'summary text')
      // Decode order as the Lab shows it: the new token's K/V are written first, then read — itself included.
      await check(async () => (await page.locator(t('attn-explanation')).innerText()).includes('先把新 token 的 K/V 追加进缓存，再用它的 Q 去读缓存里全部的 K/V（包括它自己的）'), 'decode order in the explanation')
    },
    async cost() {
      const config = cost.EXAMPLE_CACHE_CONFIG, perToken = cost.kvBytesPerToken(config)
      await eq(() => attr(t('attn-cost-example'), 'data-elements'), String(cost.kvElementsPerToken(config)), 'numbers per token')
      await eq(() => attr(t('attn-cost-example'), 'data-bytes-per-token'), String(perToken), 'bytes per token')
      await check(async () => (await text(t('attn-cost-example'))).includes('Theoretical estimate') && (await text(t('attn-cost-example'))).includes('不是照某个模型的配置写的') && (await text(t('attn-cost-example'))).includes(formatBytes(perToken)), 'labelled as an estimate on an example configuration')
      for (const [exponent, requests] of [[20, 256], [10, 16], [cost.CONTEXT_EXPONENTS.default, 1]]) {
        await fig(t('attn-cost-slider')).fill(String(exponent))
        await fig(t('attn-cost-concurrency')).selectOption(String(requests))
        const context = 2 ** exponent, bytes = cost.kvCacheBytes(config, context, requests)
        await eq(() => attr(t('attn-cost-result'), 'data-bytes'), String(bytes), `size at 2^${exponent} tokens × ${requests}`)
        await check(async () => (await text(t('attn-cost-result'))).includes(`= ${formatBytes(bytes)}`) && (await text(t('attn-cost-result'))).includes(context.toLocaleString('en-US')), 'the size is printed')
        const grid = await fig(t('attn-cost-cell')).evaluateAll(tds => tds.map(td => [Number(td.dataset.context), Number(td.dataset.concurrency), Number(td.dataset.bytes), td.dataset.current === 'true', td.textContent.trim()]))
        await eq(grid.length, 3 * cost.CONCURRENCY_CHOICES.length, 'context × concurrency cells')
        for (const [length, concurrency, shown, current, label] of grid) {
          const expected = cost.kvCacheBytes(config, length, concurrency)
          if (shown !== expected || label !== formatBytes(expected)) throw new Error(`cell ${length} × ${concurrency}: ${shown} "${label}", expected ${expected}`)
          if (current !== (length === context && concurrency === requests)) throw new Error(`cell ${length} × ${concurrency}: current marker`)
        }
      }
      const held = cost.kvElementsPerToken(cost.LESSON_CACHE_CONFIG) * N
      await eq(() => attr(t('attn-cost-lesson'), 'data-elements'), String(held), 'the lesson\'s own cache')
      await check(async () => (await text(t('attn-cost-lesson'))).includes(`= ${held} 个数`), 'the lesson\'s own cache, in words')
    },
    async levers(q) {
      await eq(JSON.stringify(await fig(t('attn-lever')).evaluateAll(buttons => buttons.map(el => el.dataset.lever))), JSON.stringify(COST_LEVERS.map(lever => lever.id)), 'one button per factor')
      for (const lever of [...COST_LEVERS].reverse()) {
        await fig(`${t('attn-lever')}[data-lever="${lever.id}"]`).click()
        await eq(() => attr(t('attn-lever-panel'), 'data-lever'), lever.id, 'the panel follows the factor')
        await eq(() => attr(t('attn-lever-panel'), 'data-kind'), lever.kind, `${lever.id}: storage or compute`)
        await eq(() => attr(t('attn-lever-panel'), 'data-families'), lever.families.join(' '), `${lever.id}: families`)
        await eq(() => fig(`${t('attn-lever')}[aria-pressed="true"]`).count(), 1, 'one factor selected')
        await check(async () => (await text(t('attn-lever-panel'))).includes(lever.line), `${lever.id}: explanation`)
        await eq(JSON.stringify(await fig(t('attn-lever-family')).evaluateAll(links => links.map(el => [el.dataset.family, el.getAttribute('href')]))), JSON.stringify(lever.families.map(id => [id, hash(lessonPath(state({ lesson: 3, step: familyStep(id), q })))])), `${lever.id}: links to its families`)
      }
      await check(async () => (await text(`${t('attn-lever-panel')}`)).includes('Storage'), 'ends on a storage factor')
      await fig(`${t('attn-lever')}[data-lever="reads"]`).click()
      await check(async () => (await text(t('attn-lever-panel'))).includes('Compute') && (await text(t('attn-lever-panel'))).includes('不是存储'), 'reading less is labelled compute, not storage')
      await eq(() => fig(`${t('attn-recap')} li`).count(), CHAPTER2.length, 'recap lines')
      await eq(() => attr(t('attn-next-chapter'), 'href'), hash(lessonPath(state({ lesson: 3, step: 1, q }))), 'Next chapter link')
    },
    // ── Chapter 3 ──
    async overview(q) {
      for (const head of lesson.heads) same(await values(`bw:${head.index}:`), head.rows[q - 1].weights, `baseline weights of H${head.index}`)
      await eq(() => attr(t('attn-grid-before'), 'data-rows'), String(lesson.heads.length), 'baseline cache rows')
      await eq(() => cells('attn-grid-before', 'kv'), lesson.heads.length * q, 'baseline cache cells')
      await eq(JSON.stringify(await fig(t('attn-family-card')).evaluateAll(cards => cards.map(el => [el.dataset.family, el.getAttribute('href')]))), JSON.stringify(LESSON_FAMILIES.map(item => [item.id, hash(lessonPath(state({ lesson: 3, step: familyStep(item.id), q })))])), 'family map')
      for (const item of LESSON_FAMILIES) await check(async () => { const card = await text(`${t('attn-family-card')}[data-family="${item.id}"]`); return card.includes(LESSON_STEP_HEADINGS[item.id].title) && card.includes(FAMILY_COPY[item.id].change) && item.mechanisms.every(id => card.includes(TERMS[id].short)) }, `${item.id}: card`)
      // The six-family map is the first thing in the picture, above the chapter-1 grid and the weights table.
      await check(() => fig(t('attn-family-map')).evaluate(map => { const before = document.querySelector('[data-testid="attn-figure"] [data-testid="attn-grid-before"]'), table = document.querySelector('[data-testid="attn-fig-baseline"]'); return Boolean(map.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(map.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING) }), 'the family map comes first')
      // The 13-row table sits behind a disclosure: open where there is room, closed on a phone; choosing an order opens it.
      const wide = await page.evaluate(() => window.matchMedia('(min-width: 701px)').matches)
      if (!ctx.overviewSeen) { ctx.overviewSeen = true; await eq(() => fig(t('attn-stats-disclosure')).evaluate(el => el.open), wide, `the table starts ${wide ? 'open' : 'closed'} at this width`) }
      await check(async () => (await fig(`${t('attn-stats-disclosure')} > summary`).innerText()).includes('All 13 mechanisms'), 'disclosure label')
      for (const sort of ['growth', 'reads', 'family']) {
        await fig(`${t('attn-stats-sort')}[data-sort="${sort}"]`).click()
        await eq(() => fig(t('attn-stats-disclosure')).evaluate(el => el.open), true, 'choosing an order opens the table')
        await eq(() => attr(`${t('attn-stats-sort')}[aria-pressed="true"]`, 'data-sort'), sort, 'sort option')
        await statsRows('attn-stats-all', sortStats(allMechanismStats(), sort))
      }
      await eq(() => fig(`${t('attn-stats-all')} ${t('attn-stats-row')}`).count(), MECHANISMS.length, '13 rows')
      await check(async () => (await text(`${t('attn-stats-all')} ${t('attn-stats-note')}`)).includes('CSA2'), 'the four-layer note for CSA2')
    },
    async share(q, m) {
      const shared = variants.sharedKvLesson(LESSON_FIXTURE, GROUPS[m])
      for (const head of shared.lesson.heads) {
        same(await values(`sw:${head.index}:`), head.rows[q - 1].weights, `${m}: weights of H${head.index}`)
        await eq(() => attr(`${t('attn-share-row')}[data-head="${head.index}"]`, 'data-group'), String(shared.groupOfHead[head.index]), `${m}: group of H${head.index}`)
        await eq(() => attr(`${t('attn-share-row')}[data-head="${head.index}"]`, 'data-peak'), String(argmax(head.rows[q - 1].weights) + 1), `${m}: peak of H${head.index}`)
      }
      await eq(() => attr(t('attn-grid-after'), 'data-rows'), String(GROUPS[m]), `${m}: cache rows after`)
      await eq(() => attr(t('attn-grid-before'), 'data-rows'), '4', 'cache rows before')
      await eq(() => attr(t('attn-share-summary'), 'data-stored'), String(shared.storedPerToken), `${m}: numbers stored per token`)
      await eq(() => attr(t('attn-share-summary'), 'data-groups'), String(GROUPS[m]), `${m}: groups`)
      await check(async () => (await text(t('attn-share-summary'))).includes(`32 → ${shared.storedPerToken}`) && (await text(t('attn-share-summary'))).includes('weight rows: 4'), `${m}: summary text`)
      if (q > 1) await eq(() => attr(t('attn-share-summary'), 'data-distinct'), '4', `${m}: four different rows of weights`)
    },
    async latent(q) {
      await eq(() => attr(t('attn-grid-after'), 'data-rows'), '1', 'one cache row')
      await eq(() => cells('attn-grid-after', 'latent'), q, 'one latent per token')
      await eq(() => attr(t('attn-latent-count'), 'data-before'), String(statsOf('mha').growth.elementsPerToken), 'numbers per token before')
      await eq(() => attr(t('attn-latent-count'), 'data-after'), String(statsOf('mla').growth.elementsPerToken), 'numbers per token after')
      for (const stage of ['score', 'aggregate', 'store']) {
        await fig(`${t('attn-latent-stage')}[data-stage="${stage}"]`).click()
        await eq(() => attr(t('attn-latent-panel'), 'data-stage'), stage, 'read path stage')
        await eq(() => fig('.arch-attn-path li[data-active]').count(), 1, 'one stage lit')
      }
      await eq(() => fig('[data-name^="sw:"], [data-name^="ww:"], [data-name^="sk:"]').count(), 0, 'no recomputed weights in a structure-only family')
    },
    async window(q, size) {
      const row = variants.restrictedRow(H0, q - 1, variants.windowKeep(N, q - 1, size))
      await eq(() => guide('data-number'), String(size), 'window size')
      same(await values('wf:'), H0.rows[q - 1].weights, 'full weights')
      same(await values('ww:'), row.weights, `W=${size}: windowed weights`)
      await check(near((await values('ww:')).reduce((a, b) => a + b, 0), 1), 'the windowed weights sum to 1')
      await eq(() => attr(t('attn-window-summary'), 'data-dropped'), row.dropped.map(j => j + 1).join(' '), `W=${size}: dropped tokens`)
      await check(near(await number(t('attn-window-summary'), 'data-lost'), row.lostWeight), `W=${size}: lost weight`)
      await eq(() => cells('attn-grid-after', 'ghost'), row.dropped.length * lesson.heads.length, `W=${size}: evicted cells`)
      await eq(() => fig('.arch-attn-cell.is-dropped').count(), row.dropped.length, `W=${size}: × cells`)
      await check(async () => (await text(t('attn-window-output'))).includes(formatVector(row.output, 2)) && (await text(t('attn-window-output'))).includes(formatVector(H0.rows[q - 1].output, 2)), `W=${size}: output before and after`)
      await eq(() => attr(t('attn-window-summary'), 'data-peak-lost'), String(row.dropped.includes(argmax(H0.rows[q - 1].weights))), `W=${size}: whether the top token was lost`)
    },
    async sparse(q, requested, m) {
      const k = Math.min(requested, q)
      const keep = variants.topKKeep(H0.rows[q - 1].scaled, q - 1, k)
      const row = variants.restrictedRow(H0, q - 1, keep)
      await eq(() => guide('data-number'), String(requested), 'k')
      same(await values('sf:'), H0.rows[q - 1].weights, 'full weights')
      same(await values('sk:'), row.weights, `k=${k}: top-k weights`)
      same((await values('is:')).slice(0, q), H0.rows[q - 1].scaled.slice(0, q), 'index scores (the toy uses H0\'s scores)')
      await eq(() => attr(t('attn-sparse-summary'), 'data-k'), String(k), 'effective k')
      await eq(() => attr(t('attn-sparse-summary'), 'data-selected'), keep.flatMap((kept, j) => (kept ? [j + 1] : [])).join(' '), `k=${k}: selected tokens`)
      await check(near(await number(t('attn-sparse-summary'), 'data-lost'), row.lostWeight), `k=${k}: lost weight`)
      // Nothing is evicted: every visible token is still stored, only k columns are read.
      await eq(() => fig(`${t('attn-grid-after')} i[data-state="kv"]`).count(), k * lesson.heads.length, `k=${k}: cells read`)
      await eq(() => cells('attn-grid-after', 'unread'), (q - k) * lesson.heads.length, `k=${k}: cells stored but not read`)
      await eq(() => cells('attn-grid-after', 'pick'), k, `k=${k}: indexer ticks`)
      await check(async () => (await text(t('attn-sparse-output'))).includes(formatVector(row.output, 2)), `k=${k}: output`)
      await eq(() => attr(t('attn-sparse-unit'), 'data-mechanism'), m, 'selection unit of the selected mechanism')
      const picks = m === 'dsa' ? q : m === 'qsa' ? variants.blockLayout(q, variants.LAB_BLOCKS.qsa).blocks.length : variants.chunked(q, variants.LAB_BLOCKS.msa).length - 1
      await eq(() => cells('attn-grid-unit', 'pick'), picks, `${m}: candidates`)
    },
    async summaries(q, m) {
      if (m === 'csa2') {
        await eq(() => attr(t('attn-layers-count'), 'data-layers'), '4', 'four layers')
        await eq(() => attr(t('attn-grid-after'), 'data-rows'), '5', 'one Global KV row and four window rows')
        await eq(() => attr(t('attn-grid-before'), 'data-rows'), '4', 'four per-layer caches before')
        await check(async () => (await text(t('attn-layers-count'))).includes('L1 Full · L2 Reindex · L3 Reuse · L4 Reuse'), 'layer modes')
        return
      }
      const layout = variants.summaryLayout(q, variants.LAB_BLOCKS[m], variants.LAB_BLOCKS.window)
      await eq(() => attr(t('attn-summary-count'), 'data-ratio'), String(variants.LAB_BLOCKS[m]), `${m}: tokens per summary`)
      await eq(() => attr(t('attn-summary-count'), 'data-summaries'), String(layout.summaries.length), `${m}: summaries`)
      await eq(() => attr(t('attn-summary-count'), 'data-pending'), String(layout.pending.length), `${m}: tokens waiting`)
      await eq(() => attr(t('attn-summary-count'), 'data-window'), String(layout.window.length), `${m}: window`)
      await eq(() => cells('attn-grid-after', 'summary'), layout.summaries.length, `${m}: summary cells`)
      await eq(() => cells('attn-grid-after', 'pending'), layout.pending.length, `${m}: pending cells`)
      await eq(() => cells('attn-grid-after', 'kv'), layout.window.length, `${m}: window cells`)
      await eq(() => attr(t('attn-grid-after'), 'data-rows'), '2', `${m}: a summaries row and a window row`)
    },
    async state(q, m) {
      const d = lesson.d, heads = lesson.heads.length
      await eq(() => attr(t('attn-state-count'), 'data-cache'), String(q * heads * d * 2), 'cache numbers at this token')
      await eq(() => attr(t('attn-state-count'), 'data-state'), String(heads * d * d), 'state numbers, the same at every token')
      await eq(() => fig(t('attn-state')).count(), heads, 'one state per head')
      await eq(() => fig(`${t('attn-state')} i`).count(), heads * d * d, 'd × d cells per state')
      await eq(() => attr(t('attn-state-decay'), 'data-alpha'), decayOf(m).join(' '), `${m}: decay per key channel, as the Lab uses it`)
      await eq(() => page.locator(t('attn-theory-equation')).getAttribute('data-mechanism'), m, 'the audited update equations of the selected mechanism')
      await eq(() => page.locator(`${t('attn-theory-equation')} pre`).innerText(), ATTENTION_THEORY[m].equation, 'equation text is the theory record\'s, verbatim')
      await eq(() => page.locator(t('attn-formula-lit')).innerText(), 'This step · 这一步：这一族不用这条公式', 'nothing is lit in the attention formula')
    },
    async recap() {
      await eq(JSON.stringify(await fig(t('attn-recap-family')).evaluateAll(links => links.map(el => el.dataset.family))), JSON.stringify(LESSON_FAMILIES.map(item => item.id)), 'one recap line per family')
      for (const item of LESSON_FAMILIES) await check(async () => (await text(t('attn-recap'))).includes(FAMILY_COPY[item.id].recap), `${item.id}: recap line`)
      await eq(() => attr(t('attn-recap-lab'), 'href'), hash(labHref('mha', { compare: 'gqa', frame: 45 })), 'onward: the Lab with a suggested first comparison')
      await eq(() => attr(t('attn-recap-storyline'), 'href'), '#/architecture?tab=evolution&beat=baseline', 'onward: the evolution storyline')
      await check(async () => (await attr(t('attn-recap-chapter1'), 'href')).startsWith('#/architecture?tab=attention&lesson=1&step=1'), 'back to chapter 1')
    },
  }
}

const TITLES = STEPS.map(item => LESSON_STEP_COPY[item.id].title)
const LIT = { tokens: 'Q · K · V', qkv: 'Q · Kᵀ · V', score: 'Q · Kᵀ', mask: 'mask', weights: 'softmax · √d', output: 'V', heads: 'MultiHead · Wᴼ' }

async function desktop(browser, label, options) {
  const ctx = await open(browser, options)
  const { context, page, errors, heavy, goto, params, query, overflow, shot, mode, guide } = ctx
  const checks = stepChecks(ctx)
  const name = text => `${label} · ${text}`
  const onStep = async (position, id) => {
    await eq(() => guide('data-step'), String(position), 'step')
    await eq(() => page.locator(t('attn-step')).getAttribute('data-step-id'), id, 'step id')
  }
  const onChapterStep = async (lesson, position, id) => {
    await eq(() => guide('data-lesson'), String(lesson), 'chapter')
    await onStep(position, id)
    // Chapters 2 and 3 are lazy chunks: wait until the step's own figure is on screen.
    await page.waitForSelector(lesson === 1 ? t('attn-figure') : `${t('attn-figure')} ${t('attn-try')}`)
  }
  const chapter = chapterChecks(ctx)

  await step(name('the bare tab lands on the Guide, step 1'), async () => {
    await goto('tab=attention')
    await eq(mode, 'guide', 'mode')
    await onStep(1, 'tokens')
    await eq(query, 'tab=attention', 'the URL is left alone')
    await eq(() => page.locator(t('attn-mode-guide')).getAttribute('aria-pressed'), 'true', 'Guide is the pressed option')
    await check(async () => (await page.locator(t('attn-mode-guide')).innerText()).includes('一步一个概念') && (await page.locator(t('attn-mode-lab')).innerText()).includes('13 种机制的完整轨迹'), 'both options carry their one-line description')
    await eq(() => page.locator(t('attn-fidelity')).count(), 1, 'the teaching-values note appears once')
    await check(async () => (await page.locator(t('attn-fidelity')).innerText()).includes('Teaching values, not model weights · 教学数值，不是真实模型权重'), 'teaching-values note text')
    await eq(() => page.locator(t('attn-transformer-link')).getAttribute('href'), '#/architecture?tab=transformer', '"You are here" links to the Transformer tab')
    await eq(() => page.locator('canvas').count(), 0, 'no canvas in the Guide')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    await shot(`${label}-mode-switch`, t('attn-mode-switch'))
  })

  await step(name('the owner\'s bookmark (trace=2&frame=0) lands on the Guide'), async () => {
    await goto('tab=attention&trace=2&frame=0')
    await eq(mode, 'guide', 'mode')
    await onStep(1, 'tokens')
    await eq(query, 'tab=attention', 'stale Lab params are dropped')
    await eq(() => page.locator(t('attn-guide')).getAttribute('data-query'), String(DEFAULT_Q), 'default query token')
  })

  await step(name('seven steps by the rail: title, progress, Lab stage, lit formula terms, focus'), async () => {
    await goto('tab=attention')
    await eq(() => page.locator(t('attn-rail-step')).count(), 7, 'rail steps')
    for (let i = STEPS.length - 1; i >= 0; i--) {
      await page.locator(`${t('attn-rail-step')}[data-step="${i + 1}"]`).click()
      await onStep(i + 1, STEPS[i].id)
      await eq(() => page.locator(`${t('attn-rail-step')}[aria-current="step"]`).getAttribute('data-step'), String(i + 1), 'aria-current')
      await eq(() => page.locator(`${t('attn-rail-step')}[aria-current="step"]`).count(), 1, 'one current step')
      await check(async () => (await page.locator(t('attn-step-title')).innerText()).startsWith(TITLES[i]), `title ${TITLES[i]}`)
      await eq(() => page.locator(t('attn-progress')).innerText(), `STEP ${i + 1} OF 7`, 'progress')
      await eq(() => page.locator(t('attn-live')).textContent(), `Chapter 1, Step ${i + 1} of 7: ${TITLES[i]}`, 'live region')
      await eq(() => page.locator(t('attn-lab-stage')).getAttribute('data-stage'), STEPS[i].labStage, 'Lab stage')
      await check(async () => (await page.locator(t('attn-lab-stage')).innerText()).startsWith(`In the Lab this is the ${STEPS[i].labStage} stage`), 'Lab stage sentence')
      await eq(() => page.locator(t('attn-formula-lit')).innerText(), `This step · 这一步：${LIT[STEPS[i].id]}`, 'lit formula terms')
      await check(() => page.locator(`${t('attn-formula-strip')} [data-lit="true"]`).count().then(n => n > 0), 'something is lit')
      await check(() => page.locator(`${t('attn-formula-strip')} [data-lit="false"]`).count().then(n => n > 0), 'the rest is dimmed')
      await eq(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'attn-step-title', 'focus moves to the step heading')
      await eq(() => page.locator(t('attn-try')).count().then(n => n + 0), STEPS[i].id === 'score' ? 0 : 1, 'one Try it block (the Score step starts with the guess)')
      await eq(() => page.locator(t('attn-explanation')).count(), 1, 'explanation')
      await eq(() => page.locator(t('attn-shapes')).count(), 1, 'shapes')
      await eq(() => params().get('step'), String(i + 1), 'step in the URL')
      await eq(() => params().get('lesson'), '1', 'lesson in the URL')
    }
  })

  await step(name('seven steps by Next and by →, back by Prev and ←'), async () => {
    await goto('tab=attention')
    await check(() => page.locator(t('attn-prev')).isDisabled(), 'Prev is disabled on step 1')
    await check(async () => (await page.locator(t('attn-key-hint')).innerText()).includes('to move between steps'), 'visible keyboard hint')
    for (let i = 2; i <= 7; i++) { await page.locator(t('attn-next')).click(); await onStep(i, STEPS[i - 1].id) }
    // The last step of chapter 1 leads on into chapter 2 (it was a dead end while chapter 2 was "coming soon").
    await check(() => page.locator(t('attn-next')).isEnabled(), 'Next is enabled on step 7')
    await eq(() => page.locator(t('attn-next')).getAttribute('data-chapter'), '2', 'Next on step 7 names chapter 2')
    for (let i = 6; i >= 1; i--) { await page.locator(t('attn-prev')).click(); await onStep(i, STEPS[i - 1].id) }
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    for (let i = 2; i <= 7; i++) { await page.keyboard.press('ArrowRight'); await onStep(i, STEPS[i - 1].id) }
    await page.keyboard.press('ArrowRight'); await onChapterStep(2, 1, 'generate')
    await page.keyboard.press('ArrowLeft'); await onChapterStep(1, 7, 'heads')
    for (let i = 6; i >= 1; i--) { await page.keyboard.press('ArrowLeft'); await onStep(i, STEPS[i - 1].id) }
    await page.keyboard.press('ArrowLeft'); await onStep(1, 'tokens')
    await eq(() => params().get('step'), '1', 'step in the URL')
  })

  await step(name('every step shows the lesson\'s numbers, and its Try it works (default query 「它」)'), async () => {
    await goto('tab=attention')
    await checks.tokens(DEFAULT_Q); await shot(`${label}-step-1`)
    await page.locator(t('attn-next')).click(); await onStep(2, 'qkv'); await checks.qkv(DEFAULT_Q); await shot(`${label}-step-2`)
    await page.locator(t('attn-next')).click(); await onStep(3, 'score')
    // Guess first: the scores are hidden until the learner guesses or asks; Next is never blocked.
    await eq(() => page.locator(t('attn-guess')).count(), 1, 'guess prompt')
    await eq(JSON.stringify(await page.locator(t('attn-score')).allInnerTexts()), JSON.stringify(TOKENS.map(() => '?')), 'scores start hidden')
    await check(() => page.locator(t('attn-next')).isEnabled(), 'Next stays enabled while guessing')
    await page.locator(`${t('attn-score')}[data-token="3"]`).click()
    await eq(() => page.locator(t('attn-guess-result')).getAttribute('data-correct'), 'false', 'a wrong guess is said to be wrong')
    await checks.score(DEFAULT_Q); await shot(`${label}-step-3`)
    await page.locator(t('attn-next')).click(); await onStep(4, 'mask'); await checks.mask(DEFAULT_Q); await shot(`${label}-step-4`)
    await page.locator(t('attn-next')).click(); await onStep(5, 'weights'); await checks.weights(DEFAULT_Q); await shot(`${label}-step-5`)
    await page.locator(t('attn-next')).click(); await onStep(6, 'output'); await checks.output(DEFAULT_Q); await shot(`${label}-step-6`)
    await page.locator(t('attn-next')).click(); await onStep(7, 'heads'); await checks.heads(DEFAULT_Q, 0)
    // The showcase: four heads, four different tokens.
    await eq(JSON.stringify(await page.locator(t('attn-head-row')).evaluateAll(rows => rows.map(el => el.dataset.peak))), JSON.stringify(['1', '2', '3', '4']), 'the four heads peak on four different tokens')
    for (const h of [2, 3, 1]) { await page.locator(`${t('attn-head')}[data-head="${h}"]`).click(); await eq(() => guide('data-head'), String(h), 'head'); await checks.heads(DEFAULT_Q, h) }
    await page.locator(`${t('attn-figure')} details.arch-attn-details > summary`).click()
    await eq(JSON.stringify(await page.locator(`${t('attn-wo-matrix')} td`).allInnerTexts()), JSON.stringify(LESSON_FIXTURE.wo.flat().map(v => formatTrimmed(v, 0, 1))), 'Wᴼ matrix')
    await shot(`${label}-step-7`)
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    // Back on the Score step the scores stay revealed for the rest of the visit.
    await page.locator(`${t('attn-rail-step')}[data-step="3"]`).click(); await onStep(3, 'score')
    await eq(() => page.locator(t('attn-guess')).count(), 0, 'the guess is not asked twice')
  })

  await step(name('changing the query token recomputes steps 3–6 (and 1, 2, 7)'), async () => {
    await goto('tab=attention&lesson=1&step=3')
    for (const q of [3, 6, 1]) {
      await page.locator(`${t('attn-rail-step')}[data-step="3"]`).click(); await onStep(3, 'score')
      await page.locator(`${t('attn-figure')} ${t('attn-token')}[data-token="${q}"]`).click()
      await eq(() => guide('data-query'), String(q), 'query token')
      await eq(() => params().get('q'), String(q), 'q in the URL')
      await checks.score(q)
      await page.keyboard.press('ArrowRight'); await onStep(4, 'mask'); await checks.mask(q)
      await page.keyboard.press('ArrowRight'); await onStep(5, 'weights'); await checks.weights(q)
      await page.keyboard.press('ArrowRight'); await onStep(6, 'output'); await checks.output(q)
      await page.keyboard.press('ArrowRight'); await onStep(7, 'heads'); await checks.heads(q, 0)
      await page.locator(`${t('attn-rail-step')}[data-step="2"]`).click(); await onStep(2, 'qkv'); await checks.qkv(q)
      await page.locator(t('attn-prev')).click(); await onStep(1, 'tokens'); await checks.tokens(q)
    }
    // The mask step's own control moves the query token one position at a time.
    await page.locator(`${t('attn-rail-step')}[data-step="4"]`).click(); await onStep(4, 'mask')
    await check(() => atEnd(page.locator(t('attn-mask-earlier'))), 'Earlier is at its end at the first token (aria-disabled, still focusable)')
    for (let q = 2; q <= N; q++) { await page.locator(t('attn-mask-later')).click(); await eq(() => guide('data-query'), String(q), 'Later'); await checks.mask(q) }
    await check(() => atEnd(page.locator(t('attn-mask-later'))), 'Later is at its end at the last token')
    await page.locator(t('attn-mask-earlier')).click(); await eq(() => guide('data-query'), String(N - 1), 'Earlier')
    await eq(() => params().get('q'), null, 'the default query token is left out of the URL')
  })

  await step(name('reload and shared links restore step, q and h; bad values are clamped'), async () => {
    await goto('tab=attention&lesson=1&step=7&q=3&h=2')
    await onStep(7, 'heads'); await checks.heads(3, 2)
    await page.reload(); await page.waitForSelector(t('attn-guide'))
    await onStep(7, 'heads'); await checks.heads(3, 2)
    await eq(query, 'tab=attention&lesson=1&step=7&q=3&h=2', 'URL after reload')
    await goto('tab=attention&lesson=1&step=5&q=2')
    await onStep(5, 'weights'); await checks.weights(2)
    await goto('tab=attention&lesson=7&step=99&q=0&h=9')
    await onStep(7, 'heads')
    await eq(query, 'tab=attention&lesson=1&step=7&q=1&h=3', 'a bad URL is rewritten to the state it shows')
    await checks.heads(1, 3)
    await goto('tab=attention&lesson=1&step=abc')
    await onStep(1, 'tokens')
  })

  await step(name('← / → leave the page tab strip, sliders, selects and the term popover alone'), async () => {
    await goto('tab=attention&lesson=1&step=3&q=2')
    await onStep(3, 'score')
    // The page tab strip switches tabs with the arrows; the lesson must not also move.
    await page.getByRole('tab', { name: '注意力演进', exact: true }).focus()
    await page.keyboard.press('ArrowRight')
    await eq(() => params().get('tab'), 'pricing', 'the tab strip handled →')
    await eq(() => params().get('step'), null, 'no lesson params on another tab')
    await page.keyboard.press('ArrowLeft')
    await eq(() => params().get('tab'), 'attention', 'the tab strip handled ←')
    await onStep(3, 'score')
    await eq(() => guide('data-query'), '2', 'the lesson state came back with the tab')
    // Native controls keep their arrows.
    await page.evaluate(() => {
      const host = document.createElement('div')
      host.id = 'attn-qa-controls'
      host.innerHTML = '<input id="attn-qa-range" type="range" min="0" max="10" value="5"><select id="attn-qa-select"><option>a</option><option>b</option><option>c</option></select><input id="attn-qa-text" type="text" value="abc"><textarea id="attn-qa-area">abc</textarea>'
      document.querySelector('[data-testid="attn-root"]').append(host)
    })
    await page.locator('#attn-qa-range').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight')
    await eq(() => page.locator('#attn-qa-range').inputValue(), '7', 'the slider moved')
    for (const id of ['#attn-qa-select', '#attn-qa-text', '#attn-qa-area']) { await page.locator(id).focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft') }
    await page.evaluate(() => new Promise(r => setTimeout(r, 150)))
    await onStep(3, 'score')
    await page.evaluate(() => document.getElementById('attn-qa-controls').remove())
    // An open term popover is a dialog: arrows stay inside it, and Esc closes only the popover.
    await page.locator(`${t('attn-explanation')} ${t('arch-concept')}`).first().click()
    await check(() => page.locator(t('arch-term-popover')).isVisible(), 'concept popover opens')
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft')
    await page.evaluate(() => new Promise(r => setTimeout(r, 150)))
    await onStep(3, 'score')
    await page.keyboard.press('Escape')
    await eq(() => page.locator(t('arch-term-popover')).count(), 0, 'Esc closes the popover')
    // Modifiers belong to the browser (⌘← / Alt← are Back).
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Control+ArrowRight')
    await page.evaluate(() => new Promise(r => setTimeout(r, 150)))
    await onStep(3, 'score')
    await page.keyboard.press('ArrowRight'); await onStep(4, 'mask')
  })

  await step(name('every concept of the lesson opens its explanation'), async () => {
    const expected = { qkv: ['query', 'key', 'value'], score: ['dot-product'], mask: ['causal-mask'], weights: ['softmax', 'attention-weight'], heads: ['attention-head'] }
    await goto('tab=attention')
    for (let i = 0; i < STEPS.length; i++) {
      await page.locator(`${t('attn-rail-step')}[data-step="${i + 1}"]`).click(); await onStep(i + 1, STEPS[i].id)
      const ids = await page.locator(`${t('attn-explanation')} ${t('arch-concept')}`).evaluateAll(buttons => buttons.map(el => el.dataset.conceptId))
      await eq(JSON.stringify(ids), JSON.stringify(expected[STEPS[i].id] ?? []), `concepts on step ${i + 1}`)
    }
    await page.locator(`${t('attn-rail-step')}[data-step="2"]`).click(); await onStep(2, 'qkv')
    await page.locator(`${t('arch-concept')}[data-concept-id="key"]`).click()
    await check(async () => (await page.locator(t('arch-term-popover')).innerText()).includes('Key (K) · 键向量'), 'popover content')
    await page.keyboard.press('Escape')
  })

  await step(name('tab round trip (attention → evolution → attention) restores the lesson step'), async () => {
    await goto('tab=attention&lesson=1&step=4&q=3')
    await onStep(4, 'mask')
    await page.getByRole('tab', { name: '模型演进', exact: true }).click()
    await page.waitForSelector(t('evo-root'))
    await eq(query, 'tab=evolution', 'no lesson params leak into the evolution tab')
    await page.getByRole('tab', { name: '注意力演进', exact: true }).click()
    await onStep(4, 'mask')
    await eq(() => guide('data-query'), '3', 'query token restored')
    await eq(query, 'tab=attention&lesson=1&step=4&q=3', 'URL restored')
  })


  // ── Chapters 2 and 3 ──
  const stepMeta = async (lesson, steps, i) => {
    const heading = headingOf(steps[i].id), total = steps.length
    await check(async () => (await page.locator(t('attn-step-title')).innerText()).startsWith(heading.title), `title ${heading.title}`)
    await eq(() => page.locator(t('attn-progress')).innerText(), `STEP ${i + 1} OF ${total}`, 'progress')
    await eq(() => page.locator(t('attn-live')).textContent(), `Chapter ${lesson}, Step ${i + 1} of ${total}: ${heading.title}`, 'live region')
    await eq(() => page.locator(t('attn-lab-stage')).getAttribute('data-stage'), steps[i].labStage, 'Lab stage')
    await check(async () => (await page.locator(t('attn-lab-stage')).innerText()).startsWith(steps[i].labStage ? `In the Lab this is the ${steps[i].labStage} stage` : 'In the Lab ·'), 'Lab line')
    await check(async () => (await page.locator(t('attn-lab-stage')).innerText()).includes(heading.labNote), 'Lab note')
    await eq(() => page.locator(t('attn-try')).count(), 1, 'one Try it block')
    await eq(() => page.locator(`${t('attn-explanation')} p`).count(), 1, 'explanation')
    await eq(() => page.locator(t('attn-shapes')).count(), 1, 'shapes')
    await eq(() => page.locator(`${t('attn-rail-step')}[aria-current="step"]`).getAttribute('data-step'), String(i + 1), 'aria-current in the rail')
    await eq(() => page.locator(t('attn-rail-step')).count(), total, 'the rail shows this chapter\'s steps')
    await eq(() => params().get('lesson'), String(lesson), 'lesson in the URL'); await eq(() => params().get('step'), String(i + 1), 'step in the URL')
    // The token picker is there exactly where the picture uses the query token.
    await eq(() => page.locator(`${t('attn-figure')} ${t('attn-token')}`).count().then(n => n > 0), steps[i].usesQuery, `token picker on ${steps[i].id}`)
    await eq(() => page.locator(`${t('attn-sentence')} [data-query="true"]`).count(), steps[i].usesQuery ? 1 : 0, 'the sentence marks the query token only where it is used')
  }

  await step(name('chapter switcher: three chapters, the current one marked, each opens its first step'), async () => {
    await goto('tab=attention')
    await eq(() => page.locator(t('attn-chapter')).count(), 3, 'chapters')
    for (const n of [1, 2, 3]) await check(async () => { const label = await page.locator(`${t('attn-chapter')}[data-chapter="${n}"]`).innerText(); return label.toUpperCase().includes(`CHAPTER ${n}`) && label.includes(LESSON_CHAPTER_COPY[n].title) && label.includes(LESSON_CHAPTER_COPY[n].chinese) }, `chapter ${n} label`)
    await eq(() => page.locator(`${t('attn-chapter')}[aria-current="true"]`).getAttribute('data-chapter'), '1', 'current chapter')
    await eq(() => page.locator(t('attn-you-are-here')).count(), 1, '"You are here" in chapter 1')
    await page.locator(`${t('attn-chapter')}[data-chapter="3"]`).click()
    await onChapterStep(3, 1, 'overview')
    await eq(query, 'tab=attention&lesson=3&step=1', 'URL')
    await eq(() => page.locator(`${t('attn-chapter')}[aria-current="true"]`).getAttribute('data-chapter'), '3', 'current chapter')
    await eq(() => page.locator(`${t('attn-chapter')}[aria-current="true"]`).count(), 1, 'one current chapter')
    await eq(() => page.locator(t('attn-rail-step')).count(), CHAPTER3.length, 'the rail shows chapter 3')
    await eq(() => page.locator(t('attn-chapter-eyebrow')).innerText(), 'GUIDED LESSON · CHAPTER 3', 'eyebrow')
    await check(async () => (await page.locator(t('attn-chapter-title')).innerText()).startsWith(LESSON_CHAPTER_COPY[3].title), 'chapter title')
    await eq(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'attn-step-title', 'focus moves to the step heading')
    await eq(() => page.locator(t('attn-fidelity')).count(), 1, 'the teaching-values note stays')
    await shot(`${label}-chapter-switcher`, t('attn-chapters'))
    await page.locator(`${t('attn-chapter')}[data-chapter="2"]`).click()
    await onChapterStep(2, 1, 'generate')
    await eq(() => page.locator(t('attn-rail-step')).count(), CHAPTER2.length, 'the rail shows chapter 2')
    await eq(() => page.locator(t('attn-you-are-here')).count(), 0, 'no "You are here" strip outside chapter 1')
    // The query token is the reader's choice: it carries across chapters.
    await page.locator(`${t('attn-figure')} ${t('attn-token')}[data-token="3"]`).click(); await eq(() => guide('data-query'), '3', 'query token')
    await page.locator(`${t('attn-chapter')}[data-chapter="1"]`).click()
    await onChapterStep(1, 1, 'tokens')
    await eq(() => guide('data-query'), '3', 'query token kept'); await eq(query, 'tab=attention&lesson=1&step=1&q=3', 'URL')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
  })

  await step(name('chapters 2 and 3: every step by the rail — title, progress, Lab line, focus, one Try it'), async () => {
    for (const [lesson, steps] of [[2, CHAPTER2], [3, CHAPTER3]]) {
      await goto(`tab=attention&lesson=${lesson}&step=1`)
      for (let i = steps.length - 1; i >= 0; i--) {
        await page.locator(`${t('attn-rail-step')}[data-step="${i + 1}"]`).click()
        await onChapterStep(lesson, i + 1, steps[i].id)
        await stepMeta(lesson, steps, i)
        if (i > 0) await eq(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'attn-step-title', 'focus moves to the step heading')
        await check(async () => (await overflow()) <= 0, `${steps[i].id}: page overflows horizontally`)
      }
    }
  })

  await step(name('Next / Prev and → / ← walk through all three chapters and across the chapter boundaries'), async () => {
    const all = LESSON_CHAPTERS.flatMap(item => item.steps.map((model, i) => [item.id, i + 1, model.id]))
    await goto('tab=attention&lesson=1&step=6')
    const from = all.findIndex(([lesson, position]) => lesson === 1 && position === 6)
    for (let i = from + 1; i < all.length; i++) {
      const crosses = all[i][0] !== all[i - 1][0]
      await eq(() => page.locator(t('attn-next')).getAttribute('data-chapter'), crosses ? String(all[i][0]) : null, 'Next names the chapter it crosses into')
      if (crosses) await check(async () => (await page.locator(t('attn-next')).innerText()).includes(`Chapter ${all[i][0]}`), 'Next label at a chapter boundary')
      await page.locator(t('attn-next')).click(); await onChapterStep(...all[i])
    }
    await check(() => page.locator(t('attn-next')).isDisabled(), 'Next is disabled on the last step of the last chapter')
    await page.keyboard.press('ArrowRight'); await page.evaluate(() => new Promise(r => setTimeout(r, 150))); await onChapterStep(...all[all.length - 1])
    // Back by ← to the end of chapter 1…
    for (let i = all.length - 2; i >= from; i--) { await page.keyboard.press('ArrowLeft'); await onChapterStep(...all[i]) }
    // …forward by → to the start of chapter 3, then Prev across both boundaries.
    for (let i = from + 1; all[i][0] < 3 || all[i][1] === 1; i++) { await page.keyboard.press('ArrowRight'); await onChapterStep(...all[i]) }
    await onChapterStep(3, 1, 'overview')
    await eq(() => page.locator(t('attn-prev')).getAttribute('data-chapter'), '2', 'Prev names chapter 2')
    await page.locator(t('attn-prev')).click(); await onChapterStep(2, CHAPTER2.length, 'levers')
    for (let i = CHAPTER2.length - 1; i >= 1; i--) { await page.locator(t('attn-prev')).click(); await onChapterStep(2, i, CHAPTER2[i - 1].id) }
    await page.locator(t('attn-prev')).click(); await onChapterStep(1, 7, 'heads')
    // Moving back into chapter 1 is announced with its chapter, like every other move.
    await eq(() => page.locator(t('attn-live')).textContent(), `Chapter 1, Step 7 of 7: ${TITLES[6]}`, 'live region names chapter 1')
    await eq(query, 'tab=attention&lesson=1&step=7', 'URL after walking back')
    // The link at the end of each chapter is a real link to the next one.
    await page.locator(t('attn-next-chapter')).click(); await onChapterStep(2, 1, 'generate')
    await page.goBack(); await onChapterStep(1, 7, 'heads')
    await goto('tab=attention&lesson=2&step=5')
    await page.locator(`${t('attn-figure')} ${t('attn-next-chapter')}`).click(); await onChapterStep(3, 1, 'overview')
    await page.goBack(); await onChapterStep(2, 5, 'levers')
  })

  await step(name('chapter 2: every figure shows the pure modules\' numbers, and each Try it works'), async () => {
    const fig = selector => page.locator(`${t('attn-figure')} ${selector}`)
    await goto('tab=attention&lesson=2&step=1')
    await onChapterStep(2, 1, 'generate'); await chapter.generate(DEFAULT_Q); await shot(`${label}-c2-step-1`)
    // Try it: step the current token from t1 to t6.
    for (let q = DEFAULT_Q - 1; q >= 1; q--) { await fig(t('attn-gen-earlier')).click(); await eq(() => guide('data-query'), String(q), 'Earlier') }
    await check(() => atEnd(fig(t('attn-gen-earlier'))), 'Earlier is at its end at t1')
    for (let q = 1; q <= N; q++) { if (q > 1) { await fig(t('attn-gen-later')).click(); await eq(() => guide('data-query'), String(q), 'Later') } await chapter.generate(q) }
    await check(() => atEnd(fig(t('attn-gen-later'))), 'Later is at its end at t6')
    await fig(`${t('attn-token')}[data-token="${DEFAULT_Q}"]`).click(); await eq(() => params().get('q'), null, 'back to the default token')

    await page.locator(t('attn-next')).click(); await onChapterStep(2, 2, 'recompute')
    await eq(() => fig(`${t('attn-cache-mode')}[aria-pressed="true"]`).getAttribute('data-mode'), 'none', 'starts without a cache')
    await chapter.recompute(DEFAULT_Q)
    await check(async () => (await fig(t('attn-recompute-total')).innerText()).includes('1 + 2 + 3 + 4 + 5 = 15'), 'the sum is written out')
    await shot(`${label}-c2-step-2`)
    for (const q of [1, N]) { await fig(`${t('attn-token')}[data-token="${q}"]`).click(); await eq(() => guide('data-query'), String(q), 'current token'); await chapter.recompute(q) }
    await eq(() => fig(t('attn-recompute-total')).getAttribute('data-without'), '21', 'six tokens without a cache: 21')
    await fig(t('attn-recompute-earlier')).click(); await eq(() => guide('data-query'), String(N - 1), 'the stepper moves the current token'); await chapter.recompute(N - 1)

    await page.locator(t('attn-next')).click(); await onChapterStep(2, 3, 'prefill')
    const range = CHAPTER2[2].number
    await chapter.prefill(DEFAULT_Q, range.default); await eq(() => params().get('n'), null, 'the default prompt length is left out of the URL'); await shot(`${label}-c2-step-3`)
    for (let prompt = range.default - 1; prompt >= range.min; prompt--) { await fig(t('attn-prefill-shorter')).click(); await chapter.prefill(DEFAULT_Q, prompt); await eq(() => params().get('n'), String(prompt), 'n in the URL') }
    await check(() => atEnd(fig(t('attn-prefill-shorter'))), 'Shorter is at its end at the shortest prompt')
    for (let prompt = range.min + 1; prompt <= range.max; prompt++) { await fig(t('attn-prefill-longer')).click(); await chapter.prefill(DEFAULT_Q, prompt) }
    await check(() => atEnd(fig(t('attn-prefill-longer'))), 'Longer is at its end at the longest prompt')

    await page.locator(t('attn-next')).click(); await onChapterStep(2, 4, 'cost')
    await eq(() => params().get('n'), null, 'the prompt length does not follow to a step without a number')
    await chapter.cost(); await shot(`${label}-c2-step-4`)
    // ← / → on the slider move the slider, not the lesson.
    await fig(t('attn-cost-slider')).focus(); await page.keyboard.press('ArrowRight')
    await eq(() => fig(t('attn-cost-slider')).inputValue(), String(cost.CONTEXT_EXPONENTS.default + 1), 'the slider took the arrow key')
    await onChapterStep(2, 4, 'cost')

    await page.locator(t('attn-next')).click(); await onChapterStep(2, 5, 'levers')
    await chapter.levers(N - 1); await shot(`${label}-c2-step-5`)
    // A family link from a factor lands on that family's step of chapter 3, and Back returns here.
    await fig(`${t('attn-lever')}[data-lever="entry"]`).click()
    await fig(`${t('attn-lever-family')}[data-family="latent"]`).click(); await onChapterStep(3, familyStep('latent'), 'latent')
    await eq(() => guide('data-query'), String(N - 1), 'the query token follows')
    await page.goBack(); await onChapterStep(2, 5, 'levers')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
  })

  await step(name('chapter 3: overview, the six family steps and the recap show the pure modules\' numbers; each Try it works'), async () => {
    const fig = selector => page.locator(`${t('attn-figure')} ${selector}`)
    const choose = async m => { await fig(`${t('attn-mechanism')}[data-mechanism="${m}"]`).click(); await eq(() => guide('data-mechanism'), m, 'mechanism') }
    const slide = async (testId, value) => { await fig(t(testId)).fill(String(value)); await eq(() => guide('data-number'), String(value), 'slider value') }
    const family = id => LESSON_FAMILIES.find(item => item.id === id)
    const open = async id => { await page.locator(`${t('attn-rail-step')}[data-step="${familyStep(id)}"]`).click(); await onChapterStep(3, familyStep(id), id) }

    await goto('tab=attention&lesson=3&step=1')
    await onChapterStep(3, 1, 'overview'); await chapter.overview(DEFAULT_Q); await shot(`${label}-c3-step-1`)
    // A family card opens that family's step.
    await fig(`${t('attn-family-card')}[data-family="window"]`).click(); await onChapterStep(3, familyStep('window'), 'window')
    await page.goBack(); await onChapterStep(3, 1, 'overview')

    // A · share K/V: 4 → 2 → 1 groups, recomputed.
    await open('share'); await eq(() => params().get('m'), null, 'the default mechanism is left out of the URL')
    await chapter.family('share', 'gqa'); await chapter.share(DEFAULT_Q, 'gqa'); await shot(`${label}-c3-step-2`)
    for (const m of ['mha', 'mqa', 'gqa']) { await choose(m); await eq(() => params().get('m'), m === 'gqa' ? null : m, 'm in the URL'); await chapter.share(DEFAULT_Q, m) }
    await choose('mqa'); await chapter.family('share', 'mqa')
    // The showcase: one shared K/V set, and the four heads still look at four different tokens.
    await eq(JSON.stringify(await fig(t('attn-share-row')).evaluateAll(rows => rows.map(el => el.dataset.peak))), JSON.stringify(['1', '2', '3', '4']), 'four heads, four different peaks, one shared K/V')

    // B · latent: structure and accounting only.
    await open('latent'); await chapter.family('latent', 'mla'); await chapter.latent(DEFAULT_Q); await shot(`${label}-c3-step-3`)

    // C · window: every window size; 「它」 loses 「小猫」 below 5.
    await open('window'); await eq(() => params().get('n'), null, 'the default window is left out of the URL')
    await chapter.family('window', 'swa'); await chapter.window(DEFAULT_Q, CHAPTER3[familyStep('window') - 1].number.default); await shot(`${label}-c3-step-4`)
    for (const size of [6, 5, 4, 2, 1, 3]) {
      await slide('attn-window-size', size); await chapter.window(IT, size)
      await eq(() => fig(t('attn-window-summary')).getAttribute('data-peak-lost'), String(size < 5), `W=${size}: 「它」 ${size < 5 ? 'loses' : 'keeps'} 「小猫」`)
      await eq(() => fig(`[data-name="ww:${CAT}"]`).getAttribute('data-value'), size < 5 ? '0' : String(H0.rows[IT - 1].weights[CAT - 1]), `W=${size}: weight on 「小猫」`)
    }
    await slide('attn-window-size', 4); await eq(() => params().get('n'), '4', 'n in the URL')

    // D · sparse: every k; the three mechanisms' selection units.
    await open('sparse'); await eq(() => params().get('n'), null, 'n starts at the step\'s own default, not the window\'s')
    await chapter.family('sparse', 'dsa'); await chapter.sparse(DEFAULT_Q, CHAPTER3[familyStep('sparse') - 1].number.default, 'dsa'); await shot(`${label}-c3-step-5`)
    for (const k of [1, 3, 6, 5, 2]) { await slide('attn-topk', k); await chapter.sparse(DEFAULT_Q, k, 'dsa') }
    for (const m of ['qsa', 'msa', 'dsa']) { await choose(m); await chapter.sparse(DEFAULT_Q, 2, m) }
    await choose('msa'); await chapter.family('sparse', 'msa')

    // E · summaries: CSA / HCA / CSA2, structure only.
    await open('summaries'); await chapter.family('summaries', 'csa'); await chapter.summaries(DEFAULT_Q, 'csa'); await shot(`${label}-c3-step-6`)
    for (const m of ['hca', 'csa2', 'csa']) { await choose(m); await chapter.summaries(DEFAULT_Q, m) }
    await choose('csa2'); await chapter.family('summaries', 'csa2'); await shot(`${label}-c3-step-6-csa2`)

    // F · state: GDN / KDA, structure only.
    await open('state'); await chapter.family('state', 'gdn'); await chapter.state(DEFAULT_Q, 'gdn'); await shot(`${label}-c3-step-7`)
    await choose('kda'); await chapter.state(DEFAULT_Q, 'kda'); await chapter.family('state', 'kda')

    // The query token recomputes every family picture.
    for (const q of [2, N]) {
      await open('share'); await page.locator(`${t('attn-figure')} ${t('attn-token')}[data-token="${q}"]`).click(); await eq(() => guide('data-query'), String(q), 'query token')
      await chapter.share(q, 'gqa')
      await open('latent'); await chapter.latent(q)
      await open('window'); await chapter.window(q, 3); await slide('attn-window-size', 2); await chapter.window(q, 2)
      await open('sparse'); await chapter.sparse(q, 2, 'dsa'); await slide('attn-topk', 4); await chapter.sparse(q, 4, 'dsa'); await choose('qsa'); await chapter.sparse(q, 4, 'qsa'); await choose('msa'); await chapter.sparse(q, 4, 'msa')
      await open('summaries'); await chapter.summaries(q, 'csa'); await choose('hca'); await chapter.summaries(q, 'hca')
      await open('state'); await chapter.state(q, 'gdn')
      await page.locator(`${t('attn-rail-step')}[data-step="1"]`).click(); await onChapterStep(3, 1, 'overview'); await chapter.overview(q)
    }
    await page.locator(`${t('attn-figure')} ${t('attn-token')}[data-token="${DEFAULT_Q}"]`).click(); await eq(() => params().get('q'), null, 'back to the default token')

    // A mechanism name is a Term: its explanation opens in place.
    await open('sparse')
    await fig(`${t('attn-mech')}[data-mechanism="qsa"] ${t('arch-term')}`).click()
    await check(async () => (await page.locator(t('arch-term-popover')).innerText()).includes(TERMS.qsa.english), 'the mechanism\'s Term popover')
    await page.keyboard.press('Escape'); await eq(() => page.locator(t('arch-term-popover')).count(), 0, 'Esc closes it')
    await onChapterStep(3, familyStep('sparse'), 'sparse')

    await page.locator(`${t('attn-rail-step')}[data-step="${CHAPTER3.length}"]`).click(); await onChapterStep(3, CHAPTER3.length, 'recap')
    await chapter.recap(); await shot(`${label}-c3-step-8`)
    await fig(`${t('attn-recap-family')}[data-family="state"]`).click(); await onChapterStep(3, familyStep('state'), 'state')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
  })

  await step(name('chapters 2 and 3: reload and shared links restore chapter, step, q, m and n; bad values are clamped'), async () => {
    await goto('tab=attention&lesson=3&step=5&q=6&m=msa&n=4')
    await onChapterStep(3, 5, 'sparse'); await chapter.sparse(6, 4, 'msa'); await chapter.family('sparse', 'msa')
    await page.reload(); await page.waitForSelector(t('attn-guide'))
    await onChapterStep(3, 5, 'sparse'); await chapter.sparse(6, 4, 'msa')
    await eq(query, 'tab=attention&lesson=3&step=5&q=6&m=msa&n=4', 'URL after reload')
    await goto('tab=attention&lesson=3&step=4&n=5')
    await onChapterStep(3, 4, 'window'); await chapter.window(DEFAULT_Q, 5)
    await page.reload(); await page.waitForSelector(t('attn-guide')); await onChapterStep(3, 4, 'window'); await chapter.window(DEFAULT_Q, 5)
    await goto('tab=attention&lesson=2&step=3&n=2')
    await onChapterStep(2, 3, 'prefill'); await chapter.prefill(DEFAULT_Q, 2)
    await page.reload(); await page.waitForSelector(t('attn-guide')); await onChapterStep(2, 3, 'prefill'); await chapter.prefill(DEFAULT_Q, 2)
    await eq(query, 'tab=attention&lesson=2&step=3&n=2', 'URL after reload')
    // A mechanism of another family and a number on a step that has none are dropped from the URL.
    await goto('tab=attention&lesson=3&step=2&m=kda&n=9')
    await onChapterStep(3, 2, 'share'); await chapter.share(DEFAULT_Q, 'gqa')
    await eq(query, 'tab=attention&lesson=3&step=2', 'a bad URL is rewritten to the state it shows')
    await goto('tab=attention&lesson=3&step=99&q=0')
    await onChapterStep(3, CHAPTER3.length, 'recap'); await eq(query, `tab=attention&lesson=3&step=${CHAPTER3.length}&q=1`, 'step and q clamped')
    await goto('tab=attention&lesson=2&step=3&n=99')
    await onChapterStep(2, 3, 'prefill'); await chapter.prefill(DEFAULT_Q, CHAPTER2[2].number.max); await eq(() => params().get('n'), String(CHAPTER2[2].number.max), 'n clamped')
    // `mode=guide` and `lesson` win over a Lab `mechanism` left in the URL, which is then dropped.
    await goto('tab=attention&lesson=3&step=7&m=kda&mechanism=mla&trace=2&frame=45')
    await eq(mode, 'guide', 'lesson wins over a Lab mechanism'); await onChapterStep(3, 7, 'state'); await chapter.state(DEFAULT_Q, 'kda')
    await eq(query, 'tab=attention&lesson=3&step=7&m=kda', 'the Lab params are dropped')
    // A tab round trip restores the chapter, the step and its params.
    await goto('tab=attention&lesson=3&step=4&q=6&n=5')
    await onChapterStep(3, 4, 'window')
    await page.getByRole('tab', { name: '模型演进', exact: true }).click()
    await page.waitForSelector(t('evo-root')); await eq(query, 'tab=evolution', 'no lesson params leak into the evolution tab')
    await page.getByRole('tab', { name: '注意力演进', exact: true }).click()
    await onChapterStep(3, 4, 'window'); await chapter.window(6, 5)
    await eq(query, 'tab=attention&lesson=3&step=4&q=6&n=5', 'URL restored')
  })

  await step(name('"Explain" links: evolution chips, the dossier, storyline beats and the reference table open the family step; Back to <model> returns'), async () => {
    const model = ARCHITECTURE_MODELS.find(entry => entry.id === 'deepseek-v41-flash')
    const first = model.mechanisms[0]
    // A mechanism chip in a list row: explain only.
    const origin = `tab=evolution&model=${model.id}&evo=list`
    const carried = evolutionReturn(new URLSearchParams(origin))
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?${origin}`)
    await page.waitForSelector(t('evo-root'))
    const rowChips = page.locator(`[data-testid="evo-row"][data-model-id="${model.id}"] .arch-evo-row-side`)
    await eq(JSON.stringify(await rowChips.locator(t('evo-mechanism-link')).evaluateAll(links => links.map(el => [el.dataset.mechanism, el.getAttribute('href')]))), JSON.stringify(model.mechanisms.map(id => [id, hash(familyHref(id, { from: model.id, back: carried }))])), 'row chips link to the family steps, carrying the tab\'s state')
    await eq(() => rowChips.locator(t('evo-mechanism-lab')).count(), 0, 'no Lab chip in the compact row')
    await check(async () => (await rowChips.locator(t('evo-mechanism-link')).first().innerText()).includes('Explain · 讲解 →'), 'chip label')
    await rowChips.locator(t('evo-mechanism-link')).first().click()
    await page.waitForSelector(t('attn-root')); await eq(mode, 'guide', 'the chip opens the Guide')
    await onChapterStep(3, familyStep(familyOf(first).id), familyOf(first).id)
    await eq(() => guide('data-mechanism'), first, 'with the chip\'s mechanism selected')
    await eq(() => params().get('from'), model.id, 'from'); await eq(() => params().get('model'), null, 'no model param'); await eq(() => params().get('mechanism'), null, 'no Lab mechanism param')
    // The family step links back to the model it was opened from.
    await check(async () => (await page.locator(t('attn-back-model')).innerText()).includes(`Back to ${model.name}`), 'Back to <model name>')
    await eq(() => page.locator(t('attn-back-model')).getAttribute('href'), `#/architecture?${origin}`, 'Back link: the evolution state the reader left')
    await eq(() => params().get('back'), carried, 'the state travels in `back`')
    // `from` survives in-lesson moves and is carried by the Lab link.
    await page.locator(`${t('attn-figure')} ${t('attn-token')}[data-token="2"]`).click(); await eq(() => params().get('q'), '2', 'query token'); await eq(() => params().get('from'), model.id, 'from survives a move inside the lesson')
    await eq(() => params().get('back'), carried, 'back survives a move inside the lesson')
    await check(async () => (await page.locator(`${t('attn-figure')} ${t('attn-open-lab')}`).first().getAttribute('href')).includes(`&from=${model.id}&back=`), 'the Lab link carries from and back')
    await shot(`${label}-family-from-model`, t('attn-figure'))
    await page.locator(t('attn-back-model')).click()
    await page.waitForSelector(t('evo-root')); await eq(() => page.locator(t('evo-dossier')).getAttribute('data-model-id'), model.id, 'Back opens that model\'s dossier')
    await eq(query, origin, 'Back returns to the identical evolution URL'); for (const key of ['lesson', 'step', 'm', 'from', 'back']) await eq(() => params().get(key), null, `${key} does not leak into the evolution tab`)
    // The dossier has both links per mechanism: Explain (primary) and Lab (secondary).
    const dossier = page.locator(t('evo-dossier'))
    await eq(JSON.stringify(await dossier.locator(t('evo-mechanism-link')).evaluateAll(links => links.map(el => el.getAttribute('href')))), JSON.stringify(model.mechanisms.map(id => hash(familyHref(id, { from: model.id, back: carried })))), 'dossier: Explain links')
    await eq(JSON.stringify(await dossier.locator(t('evo-mechanism-lab')).evaluateAll(links => links.map(el => el.getAttribute('href')))), JSON.stringify(model.mechanisms.map(id => `#/architecture?tab=attention&mechanism=${id}&trace=2&frame=45&from=${model.id}`)), 'dossier: Lab links')
    await page.evaluate(() => document.querySelector('[data-testid="evo-dossier"] .arch-evo-story-links')?.scrollIntoView({ block: 'center' }))
    await shot(`${label}-evolution-dossier-explain`, `${t('evo-dossier')} .arch-evo-story`)
    await dossier.locator(t('evo-mechanism-link')).last().click()
    const last = model.mechanisms[model.mechanisms.length - 1]
    await page.waitForSelector(t('attn-root')); await onChapterStep(3, familyStep(familyOf(last).id), familyOf(last).id); await eq(() => guide('data-mechanism'), last, 'the dossier chip\'s mechanism')
    // A from that is not a catalog id shows no Back link.
    await goto('tab=attention&lesson=3&step=2&from=not-a-model'); await onChapterStep(3, 2, 'share'); await eq(() => page.locator(t('attn-back-model')).count(), 0, 'no Back link for an unknown source')
    // Storyline beats: Explain opens the family of the mechanism the beat introduces.
    for (const beat of STORY_BEATS.filter(item => item.lab)) {
      const target = explainTarget(beat.lab)
      await page.goto('about:blank'); await page.goto(`${base}/#/architecture?tab=evolution&beat=${beat.id}`)
      await page.waitForSelector(t('evo-beat-explain'))
      await eq(() => page.locator(t('evo-beat-explain')).getAttribute('href'), hash(familyHref(target, { from: beat.startId, back: `beat=${beat.id}` })), `${beat.id}: Explain link`)
      await check(async () => (await page.locator(t('evo-beat-explain')).innerText()).includes('Explain · 讲解 →'), 'Explain label')
      await eq(() => page.locator(t('evo-beat-lab')).count(), 1, `${beat.id}: the Lab link stays, as the secondary link`)
      await page.locator(t('evo-beat-explain')).click()
      await page.waitForSelector(t('attn-root')); await eq(mode, 'guide', `${beat.id}: Explain opens the Guide`)
      await onChapterStep(3, familyStep(familyOf(target).id), familyOf(target).id); await eq(() => guide('data-mechanism'), target, `${beat.id}: mechanism`)
      await check(async () => (await page.locator(t('attn-back-model')).getAttribute('data-model-id')) === beat.startId, `${beat.id}: Back to the beat's starting model`)
      // Back returns to the storyline with the beat still active (it used to open the model and drop the beat).
      await page.locator(t('attn-back-model')).click()
      await page.waitForSelector(t('evo-root')); await eq(query, `tab=evolution&beat=${beat.id}`, `${beat.id}: Back keeps the beat`)
      await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).getAttribute('data-beat-id'), beat.id, `${beat.id}: the beat is still selected`)
    }
    // The reference table under the tab: one Explain link per mechanism, next to Open lab.
    await goto('tab=attention&lesson=1&step=2')
    const links = page.locator(`${t('attn-reference-explain')}:visible`)
    await eq(JSON.stringify(await links.evaluateAll(items => items.map(el => [el.dataset.mechanism, el.getAttribute('href')]))), JSON.stringify(MECHANISMS.map(id => [id, hash(familyHref(id))])), 'reference table: Explain links')
    await page.locator(`${t('attn-reference-explain')}[data-mechanism="kda"]:visible`).click()
    await onChapterStep(3, familyStep('state'), 'state'); await eq(() => guide('data-mechanism'), 'kda', 'the reference row\'s mechanism'); await chapter.state(DEFAULT_Q, 'kda')
    await check(() => page.locator(t('attn-step-title')).evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight }), 'the family step heading is scrolled into view')
    await page.goBack(); await onChapterStep(1, 2, 'qkv')
  })

  await step(name('every "used by" link opens that model\'s dossier'), async () => {
    let opened = 0
    for (const item of LESSON_FAMILIES) for (const mechanism of item.mechanisms) {
      const users = modelsUsing(mechanism, ARCHITECTURE_MODELS)
      for (const user of users) {
        await goto(`tab=attention&lesson=3&step=${familyStep(item.id)}&m=${mechanism}`)
        await onChapterStep(3, familyStep(item.id), item.id)
        await page.locator(`${t('attn-mech')}[data-mechanism="${mechanism}"] ${t('attn-used-by-model')}[data-model-id="${user.id}"]`).click()
        await page.waitForSelector(t('evo-root'))
        await eq(() => page.locator(t('evo-dossier')).getAttribute('data-model-id'), user.id, `${mechanism} → ${user.id}: dossier`)
        await eq(() => params().get('model'), user.id, 'model in the URL'); await eq(() => params().get('lesson'), null, 'no lesson params leak')
        // The dossier it lands on lists that mechanism among its chips.
        await check(async () => (await page.locator(`${t('evo-dossier')} ${t('evo-mechanism-link')}`).evaluateAll(links => links.map(el => el.dataset.mechanism))).includes(mechanism), `${user.id} lists ${mechanism}`)
        opened++
      }
    }
    await check(opened >= 20, `only ${opened} used-by links were found`)
  })

  await step(name('Back to <model> restores the evolution state: beat + compare selection + list view → Explain → Back → identical URL (also after a reload)'), async () => {
    const origin = 'tab=evolution&model=deepseek-v41-flash&models=deepseek-v41-flash%2Cdeepseek-v4-pro&evo=list&beat=shared-history'
    const evolution = async () => {
      await page.waitForSelector(t('evo-root'))
      await eq(query, origin, 'the evolution URL is identical to the one the reader left')
      await eq(() => page.locator(t('evo-root')).getAttribute('data-view'), 'list', 'list view')
      await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).getAttribute('data-beat-id'), 'shared-history', 'the storyline beat is still active')
      await eq(() => page.locator(`${t('evo-row-compare')}:checked`).count(), 2, 'the compare selection is still there')
      await eq(() => page.locator(t('evo-dossier')).getAttribute('data-model-id'), 'deepseek-v41-flash', 'the model\'s dossier is open')
    }
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?${origin}`)
    await evolution()
    // From the dossier's Explain chip (CSA2 → the summaries family)…
    await page.locator(`${t('evo-dossier')} ${t('evo-mechanism-link')}[data-mechanism="csa2"]`).click()
    await page.waitForSelector(t('attn-root')); await onChapterStep(3, familyStep('summaries'), 'summaries')
    await eq(() => params().get('back'), evolutionReturn(new URLSearchParams(origin)), 'the evolution state travels with the link')
    await eq(() => page.locator(t('attn-back-model')).getAttribute('href'), `#/architecture?${origin}`, 'Back link')
    // …the state survives a reload of the family step (it is in the URL, not in page memory)…
    await page.reload(); await page.waitForSelector(t('attn-guide')); await onChapterStep(3, familyStep('summaries'), 'summaries')
    await eq(() => page.locator(t('attn-back-model')).getAttribute('href'), `#/architecture?${origin}`, 'Back link after a reload')
    // …and moving around inside the lesson (another step, a Try it, the chapter switcher and back).
    await page.locator(t('attn-next')).click(); await onChapterStep(3, familyStep('state'), 'state')
    await page.locator(`${t('attn-figure')} ${t('attn-mechanism')}[data-mechanism="kda"]`).click(); await eq(() => guide('data-mechanism'), 'kda', 'mechanism')
    await page.locator(`${t('attn-chapter')}[data-chapter="2"]`).click(); await onChapterStep(2, 1, 'generate')
    await page.locator(`${t('attn-chapter')}[data-chapter="3"]`).click(); await onChapterStep(3, 1, 'overview')
    await page.locator(`${t('attn-figure')} ${t('attn-family-card')}[data-family="summaries"]`).click(); await onChapterStep(3, familyStep('summaries'), 'summaries')
    await eq(() => page.locator(t('attn-back-model')).getAttribute('href'), `#/architecture?${origin}`, 'Back link after moving around the lesson')
    await page.locator(t('attn-back-model')).click()
    await evolution()
    for (const key of ['lesson', 'step', 'm', 'from', 'back']) await eq(() => params().get(key), null, `${key} does not leak into the evolution tab`)
    // The same from a compact list row of another model, and from the storyline beat's own Explain link.
    await page.locator(`[data-testid="evo-row"][data-model-id="deepseek-v4-pro"] .arch-evo-row-side ${t('evo-mechanism-link')}`).first().click()
    await page.waitForSelector(t('attn-root')); await page.waitForSelector(t('attn-back-model'))
    await eq(() => page.locator(t('attn-back-model')).getAttribute('data-model-id'), 'deepseek-v4-pro', 'the row\'s model')
    await page.locator(t('attn-back-model')).click(); await evolution()
    await page.locator(t('evo-beat-explain')).click()
    await page.waitForSelector(t('attn-root')); await page.waitForSelector(t('attn-back-model'))
    await page.locator(t('attn-back-model')).click(); await evolution()
    // Map view with a beat and a compare selection (the QA repro).
    const map = 'tab=evolution&model=deepseek-v3&models=deepseek-v3%2Cglm-45&evo=map&beat=kv-compress'
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?${map}`)
    await page.waitForSelector(t('evo-dossier'))
    await page.locator(`${t('evo-dossier')} ${t('evo-mechanism-link')}[data-mechanism="mla"]`).click()
    await page.waitForSelector(t('attn-root')); await onChapterStep(3, familyStep('latent'), 'latent')
    await page.locator(t('attn-back-model')).click()
    await page.waitForSelector(t('evo-root')); await eq(query, map, 'map view: identical URL')
    await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).getAttribute('data-beat-id'), 'kv-compress', 'map view: beat kept')
  })

  await step(name('steppers keep the keyboard focus at both ends of their range (chapter 1 mask, chapter 2 steps 1–3)'), async () => {
    const active = () => page.evaluate(() => document.activeElement === document.body ? 'BODY' : document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName)
    // [url, lesson, step id, position, the two buttons, how many presses reach each end]
    const steppers = [
      ['tab=attention&lesson=1&step=4&q=3', 1, 4, 'mask', 'attn-mask-earlier', 'attn-mask-later', N],
      ['tab=attention&lesson=2&step=1&q=3', 2, 1, 'generate', 'attn-gen-earlier', 'attn-gen-later', N],
      ['tab=attention&lesson=2&step=2&q=3', 2, 2, 'recompute', 'attn-recompute-earlier', 'attn-recompute-later', N],
      ['tab=attention&lesson=2&step=3', 2, 3, 'prefill', 'attn-prefill-shorter', 'attn-prefill-longer', CHAPTER2[2].number.max],
    ]
    for (const [url, lesson, position, id, down, up, span] of steppers) {
      await goto(url); await onChapterStep(lesson, position, id)
      for (const [button, other] of [[down, up], [up, down]]) {
        const locator = page.locator(`${t('attn-figure')} ${t(button)}`)
        await locator.focus()
        // More presses than the range is long: the last ones land on the button at its end.
        for (let i = 0; i < span + 2; i++) {
          await page.keyboard.press(i % 2 ? 'Enter' : 'Space')
          await eq(active, button, `${id} · ${button}: focus after press ${i + 1}`)
        }
        await check(() => atEnd(locator), `${id} · ${button}: at its end, aria-disabled and still focusable`)
        await eq(active, button, `${id} · ${button}: focus is on the button, not on <body>`)
        await check(async () => !(await atEnd(page.locator(`${t('attn-figure')} ${t(other)}`))), `${id} · ${other}: the other direction is available`)
        // Tab still starts from here, not from the top of the page.
        await page.keyboard.press('Tab')
        await check(async () => (await active()) !== 'BODY' && (await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="attn-root"]')))), `${id}: Tab continues inside the lesson`)
        await onChapterStep(lesson, position, id)
        await eq(() => guide('data-step'), String(position), `${id}: the lesson step did not change`)
      }
      // Both ends were really reached.
      if (id === 'prefill') await eq(() => guide('data-number'), String(CHAPTER2[2].number.max), 'prefill: ended at the longest prompt')
      else await eq(() => guide('data-query'), String(N), `${id}: ended at the last token`)
    }
  })

  await step(name('sliders apply every key press, however fast (window W, top-k)'), async () => {
    for (const [stepId, testId, readout, summary, name] of [['window', 'attn-window-size', 'attn-window-value', 'attn-window-summary', 'data-window'], ['sparse', 'attn-topk', 'attn-topk-value', 'attn-sparse-summary', 'data-k']]) {
      await goto(`tab=attention&lesson=3&step=${familyStep(stepId)}&q=${N}&n=1`); await onChapterStep(3, familyStep(stepId), stepId)
      const slider = page.locator(`${t('attn-figure')} ${t(testId)}`)
      await slider.focus()
      // Five presses with no pause between them: 1 → 6.
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
      await eq(() => slider.inputValue(), '6', `${stepId}: slider after five fast presses`)
      await eq(() => page.locator(t(readout)).innerText(), '6', `${stepId}: readout`)
      await eq(() => page.locator(t(summary)).getAttribute(name), '6', `${stepId}: the picture follows`)
      await eq(() => params().get('n'), '6', `${stepId}: n in the URL`)
      // A held key (auto-repeat every ~30 ms) back down, and a burst fired without awaiting each press.
      await page.keyboard.down('ArrowLeft')
      for (let i = 0; i < 4; i++) { await page.waitForTimeout(30); await page.keyboard.down('ArrowLeft') }
      await page.keyboard.up('ArrowLeft')
      await eq(() => slider.inputValue(), '1', `${stepId}: slider after a held key`)
      await eq(() => params().get('n'), '1', `${stepId}: n after a held key`)
      await Promise.all([0, 1, 2].map(() => page.keyboard.press('ArrowRight')))
      await eq(() => slider.inputValue(), '4', `${stepId}: slider after an un-awaited burst`)
      await eq(() => page.locator(t(summary)).getAttribute(name), '4', `${stepId}: the picture after the burst`)
      await eq(() => params().get('n'), '4', `${stepId}: n after the burst`)
      await onChapterStep(3, familyStep(stepId), stepId)
      // A value that arrives from outside still wins once the hand is off the control.
      await page.evaluate(([step]) => { location.hash = `/architecture?tab=attention&lesson=3&step=${step}&q=6&n=2` }, [familyStep(stepId)])
      await eq(() => slider.inputValue(), '2', `${stepId}: slider follows a link`)
      await eq(() => page.locator(t(summary)).getAttribute(name), '2', `${stepId}: the picture follows a link`)
    }
    // Chapter 2's steppers apply every press of a burst as well.
    await goto('tab=attention&lesson=2&step=1&q=1'); await onChapterStep(2, 1, 'generate')
    await page.locator(`${t('attn-figure')} ${t('attn-gen-later')}`).focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Enter')
    await eq(() => guide('data-query'), '5', 'four fast presses move four tokens')
  })

  await step(name('contrast: dimmed formula symbols, idle cells and the prefill labels are at least 4.5:1'), async () => {
    const least = async (selector, what) => {
      const ratios = await Promise.all((await page.locator(selector).all()).map(contrastOf))
      await check(ratios.length > 0, `${what}: nothing to measure`)
      await check(Math.min(...ratios) >= 4.5, `${what}: contrast ${Math.min(...ratios).toFixed(2)}:1`)
      return Math.min(...ratios)
    }
    await goto('tab=attention&lesson=1&step=3'); await onChapterStep(1, 3, 'score')
    const dimmed = await least(`${t('attn-formula-strip')} [data-lit="false"]`, 'dimmed formula symbols (chapter 1)')
    // Still clearly quieter than the lit terms: lighter weight, no tint, no underline.
    const quiet = await page.evaluate(() => { const dim = getComputedStyle(document.querySelector('[data-testid="attn-formula-strip"] [data-lit="false"]')), lit = getComputedStyle(document.querySelector('[data-testid="attn-formula-strip"] [data-lit="true"][data-role]')); return Number(dim.fontWeight) < Number(lit.fontWeight) && dim.borderBottomColor !== lit.borderBottomColor })
    await check(quiet && dimmed < 7, `dimmed symbols still read as dimmed (${dimmed.toFixed(2)}:1, lighter than the lit terms)`)
    await goto('tab=attention&lesson=2&step=1'); await onChapterStep(2, 1, 'generate')
    await least(`${t('attn-formula-strip')} [data-lit="false"]`, 'dimmed formula symbols (chapter 2)')
    await least(`${t('attn-figure')} .arch-attn-cell.is-idle`, 'idle "—" cells')
    await goto('tab=attention&lesson=2&step=3'); await onChapterStep(2, 3, 'prefill')
    await least(`${t('attn-prefill-cache')} small`, 'prefill / decode labels in the cache strip')
    await goto('tab=attention&lesson=3&step=7'); await onChapterStep(3, 7, 'state')
    await least(`${t('attn-formula-strip')} [data-lit="false"]`, 'dimmed formula symbols (chapter 3)')
  })

  await step(name('Guide never fetches the Lab or three.js, and draws no canvas'), async () => {
    await eq(heavy.length, 0, `Lab / three.js requests in Guide mode ${JSON.stringify(heavy.slice(0, 3))}`)
    await eq(() => page.locator('canvas').count(), 0, 'canvas elements')
  })

  // ── From here on the Lab is opened. ──
  await step(name('mode switch pushes one entry: Lab survives its own frame write and a reload, Back returns to the step'), async () => {
    await goto('tab=attention')
    await page.locator(`${t('attn-rail-step')}[data-step="3"]`).click(); await onStep(3, 'score')
    await page.locator(`${t('attn-figure')} ${t('attn-token')}[data-token="2"]`).click(); await eq(() => params().get('q'), '2', 'q')
    await page.locator(t('attn-mode-lab')).click()
    await eq(mode, 'lab', 'mode')
    await eq(() => params().get('mode'), 'lab', 'mode=lab is written')
    await eq(() => params().get('step'), null, 'lesson params do not linger in the Lab URL')
    await page.waitForSelector('.architecture-lab')
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), 'gqa', 'the Lab opens at its default mechanism')
    // ~400 ms after mounting the Lab writes trace / frame back. That must not bounce the user to the Guide.
    await eq(query, 'tab=attention&mode=lab&trace=2&frame=0', 'the Lab wrote its frame back')
    await eq(mode, 'lab', 'still the Lab')
    await page.reload(); await page.waitForSelector('.architecture-lab')
    await eq(mode, 'lab', 'still the Lab after a reload')
    await eq(() => page.locator(t('attn-mode-lab')).getAttribute('aria-pressed'), 'true', 'Lab is the pressed option')
    await page.goBack()
    await eq(mode, 'guide', 'Back returns to the Guide')
    await onStep(3, 'score')
    await eq(() => guide('data-query'), '2', 'on the same query token')
    await eq(query, 'tab=attention&lesson=1&step=3&q=2', 'URL after Back')
    await page.goForward()
    await eq(mode, 'lab', 'Forward returns to the Lab')
    // The switch itself restores each side's last state.
    await page.locator(t('attn-mode-guide')).click()
    await eq(mode, 'guide', 'switch to Guide')
    await onStep(3, 'score')
    await eq(() => params().get('frame'), null, 'Lab params do not linger in the Guide URL')
  })

  await step(name('legacy and documented links still open the Lab in the same state'), async () => {
    const position = text => eq(() => page.getByTestId('trace-position').innerText(), text, 'trace position')
    const primary = id => eq(() => page.getByLabel('Primary mechanism').inputValue(), id, 'primary mechanism')
    const lab = async () => { await eq(mode, 'lab', 'mode'); await page.waitForSelector('.architecture-lab'); await eq(() => params().get('mode'), 'lab', 'the URL names the mode') }

    await goto('tab=attention&mechanism=kda&trace=2&frame=45'); await lab(); await primary('kda'); await position('46 / 48')
    await eq(query, 'tab=attention&mode=lab&mechanism=kda&trace=2&frame=45', 'same state, mode named')
    await shot(`${label}-lab-from-legacy-link`)
    await goto('tab=attention&mechanism=gqa&compare=mla'); await lab(); await primary('gqa')
    await eq(() => page.getByLabel('Compare mechanism').inputValue(), 'mla', 'compare'); await eq(() => page.locator('.arch-lab-panel').count(), 2, 'two panels')
    await goto('tab=attention&mechanism=csa2&from=deepseek-v41-flash'); await lab(); await primary('csa2'); await eq(() => params().get('from'), 'deepseek-v41-flash', 'from is kept')
    await goto('tab=attention&trace=2&frame=17'); await lab(); await primary('gqa'); await position('18 / 48')
    // Links from before Trace v2: five stages per token, migrated by token and meaning.
    await goto('tab=attention&mechanism=mha&frame=37'); await lab(); await primary('mha'); await position('46 / 48'); await eq(() => params().get('frame'), '45', 'migrated frame'); await eq(() => params().get('trace'), '2', 'trace')
    await goto('tab=attention&frame=37'); await lab(); await primary('gqa'); await position('46 / 48')
    // `view=2d` is now the default renderer spelled out: the 2D diagram, for everyone, with no canvas.
    await goto('tab=attention&view=2d'); await lab(); await check(() => page.locator('svg[data-testid="scene-gqa"]').isVisible(), '2D diagram'); await eq(() => page.locator('canvas').count(), 0, 'no canvas in the 2D view')
    // Picking "2D diagram" removes the only Lab-only param the link had; the user stays in the Lab.
    await eq(() => params().get('frame'), '0', 'the Lab wrote its frame'); await eq(() => params().get('view'), '2d', 'view is kept')
    await page.locator('[data-testid="lab-view"] [data-view="2d"]').click()
    await eq(() => params().get('view'), null, 'view removed'); await eq(mode, 'lab', 'still the Lab without any Lab-only param')
    await goto('tab=attention&mechanism=mha&head=3'); await lab(); await eq(() => page.getByLabel('Inspect MHA Q Head').inputValue(), '3', 'head focus')
    await goto('tab=attention&head=2'); await lab(); await eq(() => page.getByLabel('Inspect GQA Q Head').inputValue(), '2', 'head focus without a mechanism')
    // Every attention link in docs/architecture-lab.md.
    await goto('tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45'); await lab(); await primary('gqa'); await position('46 / 48'); await eq(() => page.locator('.arch-lab-panel').count(), 2, 'two panels')
    await goto('tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46'); await lab(); await primary('gdn'); await position('47 / 48')
    await goto('tab=attention&mechanism=csa2&trace=2&frame=44'); await lab(); await primary('csa2'); await position('45 / 48')
    await goto('tab=attention&mechanism=csa2&trace=2&frame=44&view=2d'); await lab(); await check(() => page.locator('svg[data-testid="scene-csa2"]').isVisible(), '2D diagram')
    // A Lab that seeks back to its first frame stays a Lab.
    await goto('tab=attention&trace=2&frame=17'); await lab(); await position('18 / 48')
    await page.getByLabel('Trace position', { exact: true }).fill('0'); await position('1 / 48')
    await eq(() => params().get('frame'), '0', 'frame 0 written'); await eq(mode, 'lab', 'still the Lab at frame 0')
    await page.reload(); await page.waitForSelector('.architecture-lab'); await eq(mode, 'lab', 'and after a reload')
    // An old link followed while the Lab is open (a hash change, no reload) still migrates and stays in the Lab,
    // even with a playhead write pending.
    await page.getByLabel('Trace position', { exact: true }).fill('9')
    await page.evaluate(() => { location.hash = '/architecture?tab=attention&mechanism=mha&frame=32' })
    await primary('mha'); await eq(() => params().get('mode'), 'lab', 'mode named'); await eq(mode, 'lab', 'Lab')
    // The playhead follows the link on the dev server too: the Lab's URL reconciliation is pure under React
    // StrictMode's double render (lab/useLabPlayback.ts).
    await position('40 / 48'); await eq(() => params().get('frame'), '39', 'migrated frame')
    // …and the bare bookmark followed the same way goes to the Guide.
    await page.evaluate(() => { location.hash = '/architecture?tab=attention&trace=2&frame=0' })
    await eq(mode, 'guide', 'the bookmark opens the Guide'); await eq(query, 'tab=attention', 'with a clean URL')
  })

  await step(name('links into the Lab from the lesson, the reference table and the evolution tab'), async () => {
    // "Open this in the Lab" at the end of the lesson.
    await goto('tab=attention&lesson=1&step=7&h=1')
    await page.locator(t('attn-open-lab')).click()
    await eq(mode, 'lab', 'mode'); await page.waitForSelector('.architecture-lab')
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), 'mha', 'plain multi-head attention')
    await eq(() => page.getByTestId('trace-position').innerText(), '46 / 48', 'the Score stage of the last token')
    await page.goBack(); await eq(mode, 'guide', 'Back returns to the lesson'); await onStep(7, 'heads'); await eq(() => guide('data-head'), '1', 'on the same head')
    // "Open lab" in the reference table below the tab.
    await page.getByRole('button', { name: /^KDA · Kimi Delta Attention/ }).first().click()
    await eq(mode, 'lab', 'the reference table opens the Lab'); await page.waitForSelector('.architecture-lab')
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), 'kda', 'mechanism')
    await eq(() => params().get('mode'), 'lab', 'mode=lab'); await eq(() => params().get('lesson'), null, 'no lesson params')
    await page.goBack(); await eq(mode, 'guide', 'Back returns to the lesson'); await onStep(7, 'heads')
    // A mechanism's secondary "Lab ↗" chip in an evolution dossier. (The primary chip now explains the mechanism in
    // the Guide; that path is covered by the "Explain links" step above.)
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?tab=evolution&model=deepseek-v41-flash`)
    await page.waitForSelector(t('evo-dossier'))
    const chip = page.locator(`${t('evo-dossier')} ${t('evo-mechanism-lab')}`).first()
    const href = await chip.getAttribute('href')
    await check(/tab=attention/.test(href) && /mechanism=/.test(href) && /from=deepseek-v41-flash/.test(href), `chip href ${href}`)
    await chip.click()
    await page.waitForSelector(t('attn-root')); await eq(mode, 'lab', 'the Lab chip opens the Lab'); await page.waitForSelector('.architecture-lab')
    await eq(() => params().get('from'), 'deepseek-v41-flash', 'from'); await eq(() => params().get('model'), null, 'no model param')
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), new URLSearchParams(href.split('?')[1]).get('mechanism'), 'the chip\'s mechanism')
    // A storyline beat's secondary Lab link.
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?tab=evolution&beat=kv-compress`)
    await page.waitForSelector(t('evo-beat-lab'))
    await page.locator(t('evo-beat-lab')).click()
    await page.waitForSelector(t('attn-root')); await eq(mode, 'lab', 'the beat link opens the Lab')
    await eq(() => page.locator('.arch-lab-panel').count(), 2, 'with its comparison')
  })

  await step(name('every "Open in the Lab" link of chapter 3 lands on its mechanism at a non-empty frame'), async () => {
    for (const item of LESSON_FAMILIES) for (const mechanism of item.mechanisms) {
      const frame = familyLabFrame(mechanism)
      await goto(`tab=attention&lesson=3&step=${familyStep(item.id)}&m=${mechanism}`)
      await onChapterStep(3, familyStep(item.id), item.id)
      await page.locator(`${t('attn-mech')}[data-mechanism="${mechanism}"] ${t('attn-open-lab')}`).click()
      await eq(mode, 'lab', `${mechanism}: mode`); await page.waitForSelector('.architecture-lab')
      await eq(() => page.getByLabel('Primary mechanism').inputValue(), mechanism, `${mechanism}: the Lab's mechanism`)
      await eq(() => page.getByTestId('trace-position').innerText(), `${frame + 1} / 48`, `${mechanism}: frame`)
      await eq(() => params().get('frame'), String(frame), `${mechanism}: frame in the URL`); await eq(() => params().get('m'), null, 'no Guide params linger in the Lab URL')
      // The frame is a stage where this mechanism has something to show: not one of its empty stages.
      await check(!EMPTY_STAGES[mechanism].includes(frame % 6) && frame % 6 === FAMILY_LAB_STAGE[mechanism].stage, `${mechanism}: stage ${frame % 6}`)
      await eq(() => page.locator(t('lab-this-step')).first().getAttribute('data-empty'), null, `${mechanism}: "This step" is not marked empty`)
      await eq(() => page.locator(t('lab-this-step')).first().getAttribute('data-stage'), String(frame % 6), `${mechanism}: stage shown`)
      await check(async () => Number(await page.locator(`[data-testid="scene-${mechanism}"]`).first().getAttribute('data-edge-count')) > 0, `${mechanism}: the diagram draws paths at this frame`)
      await page.goBack(); await eq(mode, 'guide', `${mechanism}: Back returns to the lesson`); await onChapterStep(3, familyStep(item.id), item.id)
      await eq(() => guide('data-mechanism'), mechanism, 'on the same mechanism')
    }
    // The recap's suggested start: plain MHA next to GQA.
    await goto(`tab=attention&lesson=3&step=${CHAPTER3.length}`); await onChapterStep(3, CHAPTER3.length, 'recap')
    await page.locator(t('attn-recap-lab')).click()
    await eq(mode, 'lab', 'recap → Lab'); await page.waitForSelector('.architecture-lab')
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), 'mha', 'MHA'); await eq(() => page.getByLabel('Compare mechanism').inputValue(), 'gqa', 'next to GQA'); await eq(() => page.locator('.arch-lab-panel').count(), 2, 'two panels')
    await page.goBack(); await onChapterStep(3, CHAPTER3.length, 'recap')
    await page.locator(t('attn-recap-storyline')).click(); await page.waitForSelector(t('evo-root'))
    await eq(() => params().get('beat'), 'baseline', 'recap → the evolution storyline'); await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).getAttribute('data-beat-id'), 'baseline', 'on its first beat')
  })

  await step(name('no console errors'), async () => { await eq(errors.length, 0, `errors ${JSON.stringify(errors.slice(0, 3))}`) })
  await context.close()
}

async function mobile(browser) {
  const ctx = await open(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const { context, page, errors, goto, overflow, shot, guide } = ctx
  const checks = stepChecks(ctx)
  const audit = async what => {
    await check(async () => (await overflow()) <= 0, `${what}: the page overflows horizontally by ${await overflow()}px`)
    const small = await smallestText(page, t('attn-root')); await check(small.size >= 12, `${what}: text below 12px: ${small.size}px in ${small.text}`)
    const targets = await smallTargets(page, t('attn-root')); await eq(targets.length, 0, `${what}: touch targets under 40px ${JSON.stringify(targets)}`)
  }
  const fig = selector => page.locator(`${t('attn-figure')} ${selector}`)

  await step('390 · every step: no horizontal overflow, text ≥ 12px, targets ≥ 40px, numbers intact', async () => {
    await goto('tab=attention')
    for (let i = 0; i < STEPS.length; i++) {
      const id = STEPS[i].id
      if (i > 0) { await page.locator(t('attn-next')).tap(); await eq(() => guide('data-step'), String(i + 1), 'step') }
      await audit(`step ${i + 1} (${id})`)
      await checks[id](DEFAULT_Q, 0)
      // The expanded states must fit as well.
      if (id === 'qkv') { await fig(`${t('attn-projection-toggle')}[data-matrix="q"]`).tap(); await page.waitForSelector(t('attn-projection')); await audit('step 2 with a projection open') }
      if (id === 'weights') { await fig(`${t('attn-sharpness')}[data-mode="unscaled"]`).tap(); await audit('step 5 without scaling'); await fig(`${t('attn-sharpness')}[data-mode="scaled"]`).tap() }
      if (id === 'heads') { await fig('details.arch-attn-details > summary').tap(); await audit('step 7 with Wᴼ open'); await check(() => fig('.arch-attn-scroll').last().evaluate(el => el.scrollWidth >= el.clientWidth), 'the 4 × 16 matrix scrolls inside its own box') }
      if (['score', 'weights', 'heads'].includes(id)) await shot(`390-step-${i + 1}`)
      // Prev / Next sit in the flow, above the app's bottom tab bar when scrolled into view.
      await eq(() => page.locator(t('attn-nav')).evaluate(el => getComputedStyle(el).position), 'static', 'Prev / Next are inline, not fixed')
    }
    await page.locator(t('attn-about')).locator('summary').tap(); await audit('the "About these numbers" disclosure')
  })

  await step('390 · the mode switch and a changed query token fit', async () => {
    await goto('tab=attention&lesson=1&step=3&q=6')
    await fig(t('attn-reveal')).tap(); await checks.score(6); await audit('step 3 for the last token')
    await fig(`${t('attn-token')}[data-token="1"]`).tap(); await eq(() => guide('data-query'), '1', 'query token'); await audit('step 3 for the first token')
    const guideBox = await page.locator(t('attn-mode-guide')).boundingBox(), labBox = await page.locator(t('attn-mode-lab')).boundingBox()
    await check(guideBox.height >= 40 && labBox.height >= 40 && Math.abs(guideBox.y - labBox.y) < 1, 'the two options sit side by side')
    // After Next the step heading is brought into view, so the learner starts at the top of the new step.
    await page.locator(t('attn-next')).tap(); await eq(() => guide('data-step'), '4', 'step')
    await check(() => page.locator(t('attn-step-title')).evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= document.querySelector('header.sticky').getBoundingClientRect().bottom && r.bottom <= window.innerHeight }), 'the new step heading is in view, below the sticky app header')
    await eq(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'attn-step-title', 'and holds focus')
  })

  await step('390 · no console errors', async () => { await eq(errors.length, 0, `errors ${JSON.stringify(errors.slice(0, 3))}`) })
  await context.close()
}

/** Chapters 2 and 3 on a phone: every step fits, reads at 12px or more, and every control is a 40px target. */
async function mobileChapters(browser, width, height) {
  const ctx = await open(browser, { viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const { context, page, errors, goto, overflow, shot, guide } = ctx
  const chapter = chapterChecks(ctx)
  const fig = selector => page.locator(`${t('attn-figure')} ${selector}`)
  const audit = async what => {
    await check(async () => (await overflow()) <= 0, `${what}: the page overflows horizontally by ${await overflow()}px`)
    const small = await smallestText(page, t('attn-root')); await check(small.size >= 12, `${what}: text below 12px: ${small.size}px in ${small.text}`)
    const targets = await smallTargets(page, t('attn-root')); await eq(targets.length, 0, `${what}: touch targets under 40px ${JSON.stringify(targets)}`)
    // Nothing inside the step is wider than the screen, except a table scrolling inside its own box.
    const wide = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-step"] *')].filter(el => el.getClientRects().length && el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5 && !el.closest('.arch-attn-scroll')).map(el => `${el.tagName}.${String(el.className).slice(0, 30)}`).slice(0, 4))
    await eq(wide.length, 0, `${what}: wider than the screen ${JSON.stringify(wide)}`)
    // No row or column label of a family picture is cut off, and no cell text is clipped.
    const clipped = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-figure"] .arch-attn-grid :is(.arch-attn-grid-label, .arch-attn-grid-label b, .arch-attn-grid-label small, .arch-attn-grid-row.is-head span, .arch-attn-grid-row i)')].filter(el => el.getClientRects().length && el.textContent.trim() && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)).map(el => `${el.className || el.tagName}: "${el.textContent.trim()}" ${el.scrollWidth}>${el.clientWidth}`).slice(0, 4))
    await eq(clipped.length, 0, `${what}: clipped labels in the picture ${JSON.stringify(clipped)}`)
    // …nor does a row label run under the first cell of its row.
    const under = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-figure"] .arch-attn-grid-row:not(.is-head)')].flatMap(row => { const label = row.querySelector('.arch-attn-grid-label'), cell = row.querySelector('i'); if (!label || !cell) return []; const right = Math.max(...[...label.children].map(child => { const range = document.createRange(); range.selectNodeContents(child); return range.getBoundingClientRect().right })); return right > cell.getBoundingClientRect().left + 0.5 ? [`"${label.textContent.trim()}" ends at ${Math.round(right)}, cell starts at ${Math.round(cell.getBoundingClientRect().left)}`] : [] }).slice(0, 4))
    await eq(under.length, 0, `${what}: a row label runs under its first cell ${JSON.stringify(under)}`)
  }
  const pick = async m => { await fig(`${t('attn-mechanism')}[data-mechanism="${m}"]`).tap(); await eq(() => guide('data-mechanism'), m, 'mechanism') }
  const tall = async id => {
    // The storage table is a list of cards on a phone: it does not scroll sideways.
    const table = fig(`${t(id)} .arch-attn-scroll`)
    await check(() => table.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `${id}: the storage table fits without sideways scrolling`)
  }
  const visit = {
    generate: async () => { await chapter.generate(DEFAULT_Q) },
    recompute: async () => { await chapter.recompute(DEFAULT_Q); await fig(`${t('attn-cache-mode')}[data-mode="cache"]`).tap(); await audit('recompute with a cache') },
    prefill: async () => { await chapter.prefill(DEFAULT_Q, CHAPTER2[2].number.default); await fig(t('attn-prefill-shorter')).tap(); await chapter.prefill(DEFAULT_Q, CHAPTER2[2].number.default - 1) },
    cost: async () => { await chapter.cost(); await fig(t('attn-cost-slider')).fill('20'); await fig(t('attn-cost-concurrency')).selectOption('256'); await audit('cost at the largest size') },
    levers: async () => { await chapter.levers(DEFAULT_Q); await fig(`${t('attn-lever')}[data-lever="tokens"]`).tap(); await audit('levers with three family links') },
    overview: async () => {
      // On a phone the family map is reached before the chapter-1 details, and the 13-row table starts closed.
      await check(() => fig(t('attn-family-map')).evaluate(map => map.getBoundingClientRect().top < document.querySelector('[data-testid="attn-figure"] [data-testid="attn-grid-before"]').getBoundingClientRect().top), 'the family map is above the before-picture')
      await chapter.overview(DEFAULT_Q); await tall('attn-stats-all')
      await fig(`${t('attn-stats-disclosure')} > summary`).tap(); await eq(() => fig(t('attn-stats-disclosure')).evaluate(el => el.open), false, 'the table can be closed again'); await audit('overview with the table closed')
      await fig(`${t('attn-stats-disclosure')} > summary`).tap()
    },
    share: async () => {
      await chapter.family('share', 'gqa'); await chapter.share(DEFAULT_Q, 'gqa'); await pick('mqa'); await chapter.share(DEFAULT_Q, 'mqa'); await tall('attn-family-stats')
      // The one shared group names all four heads, in full, inside its label column.
      await eq(() => fig(`${t('attn-grid-after')} .arch-attn-grid-label small`).innerText(), 'H0–H3', 'MQA row label')
      await audit('share with MQA'); await pick('mha'); await audit('share with MHA'); await pick('mqa')
    },
    latent: async () => { await chapter.family('latent', 'mla'); await chapter.latent(DEFAULT_Q) },
    window: async () => { await chapter.family('window', 'swa'); await chapter.window(DEFAULT_Q, 3); await fig(t('attn-window-size')).fill('5'); await chapter.window(DEFAULT_Q, 5) },
    sparse: async () => { await chapter.family('sparse', 'dsa'); await chapter.sparse(DEFAULT_Q, 2, 'dsa'); await pick('qsa'); await chapter.sparse(DEFAULT_Q, 2, 'qsa'); await pick('dsa'); await tall('attn-family-stats') },
    summaries: async () => { await chapter.family('summaries', 'csa'); await chapter.summaries(DEFAULT_Q, 'csa'); await pick('csa2'); await chapter.summaries(DEFAULT_Q, 'csa2'); await audit('summaries with CSA2'); await pick('csa') },
    state: async () => { await chapter.family('state', 'gdn'); await chapter.state(DEFAULT_Q, 'gdn'); await pick('kda'); await chapter.state(DEFAULT_Q, 'kda') },
    recap: async () => { await chapter.recap() },
  }
  const SHOTS = { '2:recompute': 'c2-step-2', '3:overview': 'c3-step-1', '3:sparse': 'c3-step-5' }

  await step(`${width} · chapters 2 and 3, every step: no horizontal overflow, text ≥ 12px, targets ≥ 40px, numbers intact`, async () => {
    for (const [lesson, steps] of [[2, CHAPTER2], [3, CHAPTER3]]) {
      await goto(`tab=attention&lesson=${lesson}&step=1`)
      for (let i = 0; i < steps.length; i++) {
        const id = steps[i].id
        if (i > 0) await page.locator(t('attn-next')).tap()
        await eq(() => guide('data-step'), String(i + 1), 'step'); await eq(() => guide('data-lesson'), String(lesson), 'chapter')
        await page.waitForSelector(`${t('attn-figure')} ${t('attn-try')}`)
        await audit(`chapter ${lesson} step ${i + 1} (${id})`)
        await visit[id]()
        await audit(`chapter ${lesson} step ${i + 1} (${id}) after its Try it`)
        if (width === 390 && SHOTS[`${lesson}:${id}`]) await shot(`390-${SHOTS[`${lesson}:${id}`]}`)
        await eq(() => page.locator(t('attn-nav')).evaluate(el => getComputedStyle(el).position), 'static', 'Prev / Next are inline, not fixed')
      }
    }
    // The three chapters sit side by side, each a full tap target.
    const boxes = await page.locator(t('attn-chapter')).evaluateAll(buttons => buttons.map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.top), r.height, r.width] }))
    await check(boxes.length === 3 && boxes.every(([top, h, w]) => top === boxes[0][0] && h >= 40 && w >= 40), `chapter switcher on a phone ${JSON.stringify(boxes)}`)
  })

  await step(`${width} · Next at the end of a chapter brings the next chapter's heading into view`, async () => {
    await goto('tab=attention&lesson=2&step=5')
    await page.waitForSelector(`${t('attn-figure')} ${t('attn-try')}`)
    await page.locator(t('attn-next')).tap()
    await eq(() => guide('data-lesson'), '3', 'chapter'); await eq(() => guide('data-step'), '1', 'step')
    await check(() => page.locator(t('attn-step-title')).evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= document.querySelector('header.sticky').getBoundingClientRect().bottom && r.bottom <= window.innerHeight }), 'the new step heading is in view, below the sticky app header')
    await eq(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'attn-step-title', 'and holds focus')
  })

  await step(`${width} · chapters 2 and 3: no console errors`, async () => { await eq(errors.length, 0, `errors ${JSON.stringify(errors.slice(0, 3))}`) })
  await context.close()
}

async function reduced(browser) {
  const ctx = await open(browser, { reducedMotion: 'reduce' })
  const { context, page, goto, guide } = ctx
  await step('reduced-motion · nothing in the Guide transitions or animates, on any step', async () => {
    await goto('tab=attention')
    for (let i = 1; i <= 7; i++) {
      if (i > 1) { await page.locator(t('attn-next')).click(); await eq(() => guide('data-step'), String(i), 'step') }
      if (i === 3) await page.locator(t('attn-reveal')).click()
      const moving = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-root"] *')].filter(el => { const s = getComputedStyle(el); return parseFloat(s.transitionDuration) > 0 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) }).map(el => el.className).slice(0, 3))
      await eq(moving.length, 0, `step ${i}: elements with a transition or animation ${JSON.stringify(moving)}`)
    }
  })
  await step('reduced-motion · nothing in chapters 2 and 3 transitions or animates, on any step', async () => {
    for (const [lesson, steps] of [[2, CHAPTER2], [3, CHAPTER3]]) for (let i = 1; i <= steps.length; i++) {
      await goto(`tab=attention&lesson=${lesson}&step=${i}`)
      await page.waitForSelector(`${t('attn-figure')} ${t('attn-try')}`)
      const moving = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-root"] *')].filter(el => { const s = getComputedStyle(el); return parseFloat(s.transitionDuration) > 0 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) }).map(el => el.className).slice(0, 3))
      await eq(moving.length, 0, `chapter ${lesson} step ${i}: elements with a transition or animation ${JSON.stringify(moving)}`)
      await eq(() => page.locator('canvas').count(), 0, 'no canvas')
    }
    // Nothing moves by itself there either.
    await goto('tab=attention&lesson=3&step=4')
    await page.waitForSelector(`${t('attn-figure')} ${t('attn-try')}`)
    const before = await page.locator(t('attn-root')).innerText(), url = page.url()
    await page.waitForTimeout(2000)
    await eq(page.url(), url, 'the URL did not change'); await eq(await page.locator(t('attn-root')).innerText(), before, 'the page did not change')
    await eq(ctx.heavy.length, 0, `Lab / three.js requests in Guide mode ${JSON.stringify(ctx.heavy.slice(0, 3))}`)
  })
  await step('reduced-motion · nothing advances on its own', async () => {
    await goto('tab=attention&lesson=1&step=5')
    const before = await page.locator(t('attn-root')).innerText(), url = page.url()
    await page.waitForTimeout(2500)
    await eq(page.url(), url, 'the URL did not change')
    await eq(await page.locator(t('attn-root')).innerText(), before, 'the page did not change')
    await eq(() => guide('data-step'), '5', 'still on step 5')
    await eq(() => page.locator('canvas').count(), 0, 'no canvas')
  })
  await context.close()
}

const browser = await chromium.launch({ headless: !args.includes('--headed'), args: ['--use-mock-keychain'] })
try {
  await desktop(browser, '1440', {})
  await mobile(browser)
  await mobileChapters(browser, 390, 844)
  await mobileChapters(browser, 360, 740)
  // The owner's real setup: Reduce Motion on. The whole desktop flow is repeated without any transition.
  await desktop(browser, 'reduced-motion', { reducedMotion: 'reduce' })
  await reduced(browser)
} finally {
  await browser.close()
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length} / ${results.length} steps passed against ${base}`)
for (const f of failed) console.log(`  FAILED ${f.name}: ${f.error}`)
process.exit(failed.length ? 1 : 0)
