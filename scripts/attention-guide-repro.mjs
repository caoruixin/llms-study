// Browser regression for the Attention tab's Guide | Lab split (#/architecture?tab=attention). Chromium only,
// no login, no writes.
//
//   node scripts/attention-guide-repro.mjs [baseUrl] [--shots <dir>] [--headed]
//   ATTENTION_BASE=https://llm-pro.cn node scripts/attention-guide-repro.mjs
//
// Every number checked on screen is compared with `buildLesson(LESSON_FIXTURE)` from src/lib/attention/lesson.ts,
// loaded here through Vite's SSR loader (no second copy of the arithmetic in this script). The Lab's own
// behaviour stays with scripts/architecture-repro.py; this script only checks that old links still reach it.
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
const { LESSON_STEP_COPY } = await loader.ssrLoadModule('/src/data/attentionLesson.ts')
const { LESSON_CHAPTERS } = await loader.ssrLoadModule('/src/lib/attention/lessonSteps.ts')
await loader.close()
const lesson = buildLesson(LESSON_FIXTURE)
const TOKENS = LESSON_FIXTURE.tokens
const N = TOKENS.length
const STEPS = LESSON_CHAPTERS[0].steps
const H0 = lesson.heads[0]
const DEFAULT_Q = LESSON_FIXTURE.showcaseQuery + 1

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
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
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
      await eq(() => fig(t('attn-next-chapter')).getAttribute('aria-disabled'), 'true', 'chapter 2 is a placeholder')
      await check(params().get('h') === (h === 0 ? null : String(h)), `h in the URL (${params().get('h')})`)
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
      await eq(() => page.locator(t('attn-live')).textContent(), `Step ${i + 1} of 7: ${TITLES[i]}`, 'live region')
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
    await check(() => page.locator(t('attn-next')).isDisabled(), 'Next is disabled on step 7')
    for (let i = 6; i >= 1; i--) { await page.locator(t('attn-prev')).click(); await onStep(i, STEPS[i - 1].id) }
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    for (let i = 2; i <= 7; i++) { await page.keyboard.press('ArrowRight'); await onStep(i, STEPS[i - 1].id) }
    await page.keyboard.press('ArrowRight'); await onStep(7, 'heads')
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
    await check(() => page.locator(t('attn-mask-earlier')).isDisabled(), 'Earlier is disabled at the first token')
    for (let q = 2; q <= N; q++) { await page.locator(t('attn-mask-later')).click(); await eq(() => guide('data-query'), String(q), 'Later'); await checks.mask(q) }
    await check(() => page.locator(t('attn-mask-later')).isDisabled(), 'Later is disabled at the last token')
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
    await goto('tab=attention&view=2d'); await lab(); await check(() => page.getByTestId('fallback-scene').isVisible(), '2D view'); await eq(() => page.locator('canvas').count(), 0, 'no canvas in the 2D view')
    // Turning the 2D view off removes the only Lab-only param the link had; the user stays in the Lab.
    await eq(() => params().get('frame'), '0', 'the Lab wrote its frame'); await eq(() => params().get('view'), '2d', 'view is kept')
    // (With Reduce Motion on the Lab keeps its 2D view and disables this toggle.)
    if (await page.getByRole('button', { name: '2D step view', exact: true }).isEnabled()) {
      await page.getByRole('button', { name: '2D step view', exact: true }).click()
      await eq(() => params().get('view'), null, 'view removed'); await eq(mode, 'lab', 'still the Lab without any Lab-only param')
    }
    await goto('tab=attention&mechanism=mha&head=3'); await lab(); await eq(() => page.getByLabel('Inspect MHA Q Head').inputValue(), '3', 'head focus')
    await goto('tab=attention&head=2'); await lab(); await eq(() => page.getByLabel('Inspect GQA Q Head').inputValue(), '2', 'head focus without a mechanism')
    // Every attention link in docs/architecture-lab.md.
    await goto('tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45'); await lab(); await primary('gqa'); await position('46 / 48'); await eq(() => page.locator('.arch-lab-panel').count(), 2, 'two panels')
    await goto('tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46'); await lab(); await primary('gdn'); await position('47 / 48')
    await goto('tab=attention&mechanism=csa2&trace=2&frame=44'); await lab(); await primary('csa2'); await position('45 / 48')
    await goto('tab=attention&mechanism=csa2&trace=2&frame=44&view=2d'); await lab(); await check(() => page.getByTestId('fallback-scene').isVisible(), '2D view')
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
    // The frame itself is only checked on a production build. Under the dev server React StrictMode renders twice,
    // and the Lab's render-time playhead sync (AttentionLab.tsx, unchanged here) is lost on the second pass — the
    // committed code before the Guide existed behaves the same way in dev.
    if (await page.evaluate(() => !document.querySelector('script[src*="@vite/client"]'))) { await position('40 / 48'); await eq(() => params().get('frame'), '39', 'migrated frame') }
    else console.log('      (dev server: skipped the in-page legacy frame check, see the comment in the script)')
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
    // A mechanism chip on the evolution tab.
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?tab=evolution&evo=list`)
    await page.waitForSelector(t('evo-root'))
    const chip = page.locator(`[data-testid="evo-row"][data-model-id="deepseek-v41-flash"] .arch-evo-row-side ${t('evo-mechanism-link')}`).first()
    const href = await chip.getAttribute('href')
    await check(/tab=attention/.test(href) && /mechanism=/.test(href) && /from=deepseek-v41-flash/.test(href), `chip href ${href}`)
    await chip.click()
    await page.waitForSelector(t('attn-root')); await eq(mode, 'lab', 'the chip opens the Lab'); await page.waitForSelector('.architecture-lab')
    await eq(() => params().get('from'), 'deepseek-v41-flash', 'from'); await eq(() => params().get('model'), null, 'no model param')
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), new URLSearchParams(href.split('?')[1]).get('mechanism'), 'the chip\'s mechanism')
    // A storyline beat link.
    await page.goto('about:blank'); await page.goto(`${base}/#/architecture?tab=evolution&beat=kv-compress`)
    await page.waitForSelector(t('evo-beat-lab'))
    await page.locator(t('evo-beat-lab')).click()
    await page.waitForSelector(t('attn-root')); await eq(mode, 'lab', 'the beat link opens the Lab')
    await eq(() => page.locator('.arch-lab-panel').count(), 2, 'with its comparison')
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
