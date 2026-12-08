// Browser regression for the Attention Lab (#/architecture?tab=attention&mode=lab). Chromium only, no login, no writes.
//
//   node scripts/attention-lab-repro.mjs [baseUrl] [--shots <dir>] [--headed]
//   ATTENTION_BASE=https://llm-pro.cn node scripts/attention-lab-repro.mjs
//
// Run it against the dev server AND a `vite preview` of the production build: React StrictMode only exists in dev,
// and the playhead/URL reconciliation must hold in both.
//
// Expected edge counts, empty stages, stepping order and "foreign mechanism" detection come from the app's own pure
// modules, loaded through Vite's SSR loader — there is no second copy of that logic in this script.
// The Guide and the Guide | Lab switch are covered by scripts/attention-guide-repro.mjs; the Evolution tab by
// scripts/evolution-repro.mjs. This script replaces the Lab part of the retired scripts/architecture-repro.py.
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

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const loader = await createServer({ root, configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
const { buildAttentionTrace, PHASES, TOKENS, LAST_FRAME } = await loader.ssrLoadModule('/src/lib/attention/engine.ts')
const { buildSceneFrame } = await loader.ssrLoadModule('/src/lib/attention/sceneGraph.ts')
const { MECHANISMS, TERMS } = await loader.ssrLoadModule('/src/data/architectureTerms.ts')
const { captionFor, stageIsEmpty, stageNames, foreignMechanisms, emptyStageNote } = await loader.ssrLoadModule('/src/lib/attention/captions.ts')
const { nextFrame } = await loader.ssrLoadModule('/src/lib/attention/playback.ts')
await loader.close()
const TRACES = Object.fromEntries(MECHANISMS.map(id => [id, buildAttentionTrace(id)]))
const scene = (id, frame) => buildSceneFrame(TRACES[id], frame)

const results = []
const t = id => `[data-testid="${id}"]`
async function poll(read, ok, describe) {
  const deadline = Date.now() + 6000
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
async function step(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}`) }
  catch (error) { results.push({ name, ok: false, error: String(error.message ?? error).split('\n')[0] }); console.log(`FAIL  ${name}\n      ${String(error.message ?? error).split('\n')[0]}`) }
}

// Counts WebGL contexts created and released (three.js calls WEBGL_lose_context on dispose).
const GPU_TRACKING = `(() => {
  window.__gpu = { created: 0, lost: 0 }; const seen = new WeakSet()
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const gl = original.call(this, kind, ...rest)
    if (gl && /webgl/.test(kind) && !seen.has(gl)) {
      seen.add(gl); window.__gpu.created++
      const get = gl.getExtension.bind(gl); let counted = false
      gl.getExtension = name => { const ext = get(name); if (name === 'WEBGL_lose_context' && ext && !ext.__wrapped) { ext.__wrapped = true; const lose = ext.loseContext.bind(ext); ext.loseContext = () => { if (!counted) { window.__gpu.lost++; counted = true } return lose() } } return ext }
    }
    return gl
  }
})()`
const NO_WEBGL = `(() => { const original = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : original.call(this, kind, ...rest) } })()`

async function open(browser, options = {}, initScript = GPU_TRACKING) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference', ...options })
  const page = await context.newPage()
  const errors = [], three = [], api = []
  await page.addInitScript(initScript)
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/401|Failed to load resource|WebGL|GPU stall|THREE\.WebGLRenderer/.test(m.text())) errors.push(m.text()) })
  page.on('request', r => {
    const path = new URL(r.url()).pathname
    if (/three|TraceScene|OrbitControls/i.test(path)) three.push(path)
    if (path.includes('/api/') && !path.includes('/api/app/auth/me')) api.push(path)
  })
  await page.route('**/api/app/auth/me', r => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthenticated"}' }))
  const goto = async query => {
    await page.goto('about:blank')
    await page.goto(`${base}/#/architecture?${query}`)
    await page.waitForSelector(t('attn-root'))
  }
  const lab = async query => { await goto(query); await page.waitForSelector(t('attn-lab')); await page.waitForSelector(`${t('attn-lab')} svg[data-stage], ${t('attn-lab')} canvas`) }
  const params = () => new URLSearchParams(page.url().split('?')[1] ?? '')
  const position = () => page.getByTestId('trace-position').innerText()
  const frame = async () => Number((await position()).split(' / ')[0]) - 1
  const seek = async f => { await page.getByLabel('Trace position', { exact: true }).fill(String(f)); await eq(position, `${f + 1} / 48`, 'trace position') }
  const svg = id => page.locator(`svg${t(`scene-${id}`)}`)
  // Measured against the layout viewport too: under mobile emulation `innerWidth` grows with the content, so
  // `scrollWidth - innerWidth` alone reads 0 on a page that does overflow.
  const overflow = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth))
  const shot = async (name, selector = t('attn-lab')) => {
    if (!shots) return
    const chrome = await page.addStyleTag({ content: 'header.sticky, nav.fixed { visibility: hidden !important }' })
    const clip = await page.locator(selector).first().evaluate(el => { const r = el.getBoundingClientRect(); return { x: Math.max(0, r.left + window.scrollX), y: r.top + window.scrollY, width: Math.min(r.width, window.innerWidth), height: Math.min(r.height, 2600) } })
    await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true, clip })
    await chrome.evaluate(el => el.remove())
  }
  const isDev = () => page.evaluate(() => Boolean(document.querySelector('script[src*="@vite/client"]')))
  return { context, page, errors, three, api, goto, lab, params, position, frame, seek, svg, overflow, shot, isDev }
}

/** Smallest computed font size of any element that directly holds visible text inside a root (SVG text included). */
const smallestText = (page, rootSelector) => page.evaluate(sel => {
  let min = { size: 99, text: '' }
  for (const el of document.querySelectorAll(`${sel} *`)) {
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    if (!own || !el.getClientRects().length || el.tagName === 'title') continue
    const style = getComputedStyle(el)
    if (style.clipPath !== 'none' || style.visibility === 'hidden') continue
    const size = parseFloat(style.fontSize)
    if (size < min.size) min = { size, text: `${el.tagName}.${el.getAttribute('class') ?? ''}: ${el.textContent.trim().slice(0, 30)}` }
  }
  return min
}, rootSelector)
/** Interactive controls inside a root that are smaller than 40px in either direction. */
const smallTargets = (page, rootSelector) => page.evaluate(sel => [...document.querySelectorAll(`${sel} button, ${sel} a[href], ${sel} summary, ${sel} select, ${sel} input`)]
  // Term / Concept buttons count too: in the Lab they are independent controls (the mechanism name, score, weight).
  .filter(el => el.getClientRects().length)
  .map(el => ({ el, r: el.getBoundingClientRect() }))
  .filter(({ r }) => r.height < 39.5 || r.width < 39.5)
  .map(({ el, r }) => `${el.className || el.tagName}: ${el.textContent.trim().slice(0, 20)} (${Math.round(r.width)}×${Math.round(r.height)})`)
  .slice(0, 6), rootSelector)

async function desktop(browser) {
  const ctx = await open(browser)
  const { page, errors, three, api, goto, lab, params, position, frame, seek, svg, overflow, shot, isDev } = ctx
  const primary = () => page.getByLabel('Primary mechanism').inputValue()

  await step('default renderer is the 2D diagram: no canvas, three.js never requested', async () => {
    await lab('tab=attention&mode=lab')
    await eq(primary, 'gqa', 'default mechanism stays GQA')
    await eq(() => page.locator('canvas').count(), 0, 'canvas count')
    await check(() => svg('gqa').isVisible(), 'the 2D diagram is shown')
    await eq(() => page.locator(t('attn-lab')).getAttribute('data-view'), '2d', 'view')
    await eq(() => page.locator(`${t('lab-view')} [data-view="2d"]`).getAttribute('aria-pressed'), 'true', '2D option pressed')
    await eq(() => page.locator(`${t('lab-view')} button`).allInnerTexts().then(x => x.join(' | ')), '2D diagram · 2D 图解 | 3D scene · 3D 场景', 'renderer control labels')
    await lab('tab=attention&mechanism=csa2&trace=2&frame=44&view=2d')
    await eq(() => page.locator('canvas').count(), 0, 'view=2d is a no-op')
    await eq(() => params().get('view'), '2d', 'view=2d is left in the URL')
    await page.waitForTimeout(300)
    await eq(three.length, 0, `three.js requested in the 2D view ${JSON.stringify(three.slice(0, 3))}`)
    // The mechanism list goes simplest → most complex, in labelled groups, with a visible way to start at MHA.
    await eq(() => page.locator('select[aria-label="Primary mechanism"] option').evaluateAll(o => o.map(x => x.value).join(',')), 'mha,mqa,gqa,mla,swa,dsa,qsa,msa,csa,hca,csa2,gdn,kda', 'mechanism order')
    await eq(() => page.locator('select[aria-label="Primary mechanism"] optgroup').count(), 8, 'option groups')
    await page.getByTestId('lab-start-mha').click()
    await eq(primary, 'mha', 'Start with plain attention opens MHA'); await eq(position, '46 / 48', 'at a non-trivial frame')
    await eq(() => `${params().get('mechanism')}|${params().get('frame')}`, 'mha|45', 'and writes both to the URL')
    await eq(() => page.getByTestId('lab-start-mha').count(), 0, 'the affordance hides once MHA is shown')
  })

  await step('legacy links migrate; head focus round-trips; the inspector shows the picked object', async () => {
    await lab('tab=attention&mechanism=csa2&from=deepseek-v41-flash&model=deepseek-v41-flash')
    await eq(primary, 'csa2', 'mechanism from an evolution chip')
    await lab('tab=attention&mechanism=mha&frame=37')
    await eq(position, '46 / 48', 'five-stage frame 37 → Trace v2 frame 45')
    await eq(() => params().get('trace'), '2', 'trace written'); await eq(() => params().get('frame'), '45', 'frame written')
    await eq(() => page.getByLabel('Inspect MHA Q Head').inputValue(), 'all', 'no head focused')
    await eq(() => svg('mha').getAttribute('data-active-heads'), '0,1,2,3', 'all heads take part')
    await eq(() => page.getByTestId('lab-scores').getAttribute('data-head'), '0', 'the scores row shows H0 by default')
    await check(async () => (await page.getByTestId('lab-scores').innerText()).includes('showing H0 because no head is focused'), 'and says why')
    await eq(() => svg('mha').getAttribute('data-strand-head'), '0', 'H0 strands by default')
    await check(async () => (await page.getByTestId('lab-strand-hint').innerText()).includes('Pick a head to see its connections · 点一个 Head 看它的连线'), 'hint')
    await page.getByLabel('Inspect MHA Q Head').selectOption('3')
    await eq(() => params().get('head'), '3', 'head in the URL')
    await eq(() => svg('mha').getAttribute('data-strand-head'), '3', 'strands follow the focus')
    await eq(() => svg('mha').getAttribute('data-active-heads'), '0,1,2,3', 'focus changes emphasis only')
    await eq(() => page.getByTestId('lab-scores').getAttribute('data-head'), '3', 'scores row follows')
    await page.reload(); await page.waitForSelector(t('attn-lab'))
    await eq(() => page.getByLabel('Inspect MHA Q Head').inputValue(), '3', 'head survives a reload')
    // Head chips in the legend drive the same focus.
    await page.locator(`${t('lab-legend')} [data-head="1"]`).click(); await eq(() => params().get('head'), '1', 'legend chip focuses H1')
    await page.locator(`${t('lab-legend')} [data-head="1"]`).click(); await eq(() => params().get('head'), null, 'clicking it again clears the focus')
    // Go deeper is collapsed until the reader picks an object; then the inspector opens on THAT object.
    await eq(() => page.locator(`${t('lab-deep')} > details[open]`).count(), 0, 'every Go deeper disclosure starts collapsed')
    await page.getByLabel('Inspect MHA tensor').selectOption('kv:g2:t5')
    await check(async () => (await page.locator('.arch-lab-inspector').innerText()).includes('Object ID: kv:g2:t5'), 'inspector shows the object that was picked, not H0\'s')
    await check(() => page.locator('.arch-lab-inspector').evaluate(el => el.open), 'inspector opened')
    // Clicking a box in the diagram selects it and focuses its head; a token column selects the token.
    await svg('mha').locator('[data-layout-id="head-output:2"]').click()
    await check(async () => (await page.getByTestId('lab-selected').innerText()).includes('O[h2]'), 'selected line names the clicked box')
    await eq(() => params().get('head'), '2', 'clicking a head\'s box focuses the head')
    await svg('mha').locator('.arch-lab-colhit[data-token="2"]').click({ position: { x: 5, y: 5 } })
    await eq(position, '16 / 48', 'tapping column t3 goes to t3 at the same stage')
    await svg('mha').locator('[data-layout-id="input"]').hover()
    await check(() => page.locator('.arch-lab-tip').isVisible(), 'hover shows a text tooltip')
  })

  await step('back / forward and in-page hash changes move the playhead (also under StrictMode)', async () => {
    await lab('tab=attention&mechanism=mha&trace=2&frame=17')
    for (const target of [37, 32, 27]) {
      await seek(0) // a pending playhead write…
      await page.evaluate(f => { location.hash = `/architecture?tab=attention&mechanism=mha&frame=${f}` }, target)
      const migrated = Math.floor(target / 5) * 6 + 3
      await eq(position, `${migrated + 1} / 48`, `in-page legacy link frame=${target}`) // …must not win over the link
      await eq(() => params().get('frame'), String(migrated), 'migrated frame is written back')
    }
    console.log(`      (${await isDev() ? 'dev server: React StrictMode double render' : 'production build'})`)
    await page.evaluate(() => { location.hash = '/architecture?tab=attention&mode=lab&mechanism=kda&trace=2&frame=9' })
    await eq(primary, 'kda', 'mechanism from the hash'); await eq(position, '10 / 48', 'frame from the hash')
    await page.evaluate(() => { location.hash = '/architecture?tab=attention&mode=lab&mechanism=gqa&trace=2&frame=30' })
    await eq(position, '31 / 48', 'second link')
    await page.goBack(); await eq(primary, 'kda', 'Back: mechanism'); await eq(position, '10 / 48', 'Back: frame')
    await page.goForward(); await eq(primary, 'gqa', 'Forward: mechanism'); await eq(position, '31 / 48', 'Forward: frame')
    // Guide ↔ Lab: the switch keeps the Lab's state.
    await page.locator(t('attn-mode-guide')).click(); await eq(() => page.locator(t('attn-root')).getAttribute('data-mode'), 'guide', 'Guide')
    await page.locator(t('attn-mode-lab')).click(); await page.waitForSelector(t('attn-lab'))
    await eq(primary, 'gqa', 'Lab restored'); await eq(position, '31 / 48', 'at its frame')
  })

  await step('a navigation beats a pending playhead write: same frame number, other comparison / mechanism; Back; Auto (QA-P0-01)', async () => {
    // Step and navigate inside ONE task, so the navigation is certain to land before the 400 ms write-back.
    const stepThenGo = (target, how = 'hash') => page.evaluate(async ({ target, how }) => {
      document.querySelector('[data-testid="lab-step-button"]').click()
      await new Promise(resolve => setTimeout(resolve, 0)) // let React commit the step; still far inside the 400 ms
      const local = document.querySelector('[data-testid="trace-position"]').textContent
      if (how === 'back') history.back(); else location.hash = target
      return local
    }, { target, how })
    const settled = async (expected, what) => {
      for (const delay of [0, 500, 700]) { // before, around and well after the 400 ms a stale write would need
        await page.waitForTimeout(delay)
        for (const [key, value] of Object.entries(expected.params)) await eq(() => params().get(key), value, `${what}: ${key} in the URL after ${delay} ms`)
        await eq(position, expected.position, `${what}: playhead after ${delay} ms`)
      }
    }
    // 1. The exact report: frame 7 → Step (local 9) → link to the same frame number with a comparison added.
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'); await page.waitForTimeout(500)
    await eq(await stepThenGo('/architecture?tab=attention&mode=lab&mechanism=gqa&compare=dsa&trace=2&frame=7'), '10 / 48', 'Step moved the local playhead to frame 9 first')
    await eq(() => page.locator('.arch-lab-panel').count(), 2, 'the link\'s comparison is shown')
    await settled({ position: '8 / 48', params: { mechanism: 'gqa', compare: 'dsa', frame: '7' } }, 'same frame, comparison added')
    // 2. Only the mechanism differs; the frame number is identical.
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'); await page.waitForTimeout(500)
    await eq(await stepThenGo('/architecture?tab=attention&mode=lab&mechanism=mla&trace=2&frame=7'), '10 / 48', 'local playhead moved')
    await eq(primary, 'mla', 'the link\'s mechanism')
    await settled({ position: '8 / 48', params: { mechanism: 'mla', compare: null, frame: '7' } }, 'same frame, other mechanism')
    // 3. Only the head differs.
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'); await page.waitForTimeout(500)
    await stepThenGo('/architecture?tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7&head=2')
    await settled({ position: '8 / 48', params: { head: '2', frame: '7' } }, 'same frame, head added')
    // 4. Back / Forward while a write is pending.
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'); await page.waitForTimeout(500)
    await page.evaluate(() => { location.hash = '/architecture?tab=attention&mode=lab&mechanism=gqa&compare=mla&trace=2&frame=30' })
    await eq(position, '31 / 48', 'second entry'); await page.waitForTimeout(600)
    await eq(await stepThenGo(null, 'back'), '32 / 48', 'local playhead moved on the second entry')
    await eq(() => page.locator('.arch-lab-panel').count(), 1, 'Back: the first entry has no comparison')
    await settled({ position: '8 / 48', params: { mechanism: 'gqa', compare: null, frame: '7' } }, 'Back with a pending write')
    await page.goForward()
    await settled({ position: '31 / 48', params: { compare: 'mla', frame: '30' } }, 'Forward: the entry we left was never overwritten')
    await stepThenGo(null, 'back')
    await settled({ position: '8 / 48', params: { compare: null, frame: '7' } }, 'Back again')
    // 5. A link arriving while Auto is playing: Auto stops and the link wins.
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=24')
    await page.getByLabel('Playback speed').selectOption('2'); await page.getByTestId('lab-auto').click()
    await poll(position, v => v === '26 / 48', v => `Auto advanced: ${v}`)
    await page.evaluate(() => { location.hash = '/architecture?tab=attention&mode=lab&mechanism=dsa&trace=2&frame=40' })
    await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'false', 'Auto stopped by the navigation')
    await eq(primary, 'dsa', 'the link\'s mechanism')
    await page.waitForTimeout(2600) // more than a stage at 2×: Auto must not be running
    await settled({ position: '41 / 48', params: { mechanism: 'dsa', frame: '40' } }, 'link during Auto')
    // 6. The Lab's own writes are still its own: Auto keeps running across its write-backs, and a control change
    //    (head focus) while a step is pending keeps the local playhead.
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=24')
    await page.getByLabel('Playback speed').selectOption('2'); await page.getByTestId('lab-auto').click()
    await poll(position, v => v === '28 / 48', v => `Auto ran through two stages and their write-backs: ${v}`)
    await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'true', 'Auto is still on after its own URL writes')
    await page.getByTestId('lab-auto').click()
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'); await page.waitForTimeout(500)
    await page.getByTestId('lab-step-button').click(); await page.getByLabel('Inspect GQA Q Head').selectOption('1')
    await settled({ position: '10 / 48', params: { head: '1', frame: '9' } }, 'own write (head focus) with a pending step')
  })

  await step('13 mechanisms × 6 stages: a 2D diagram with the scene\'s edge count, own captions, empty stages marked', async () => {
    await lab('tab=attention&mode=lab&mechanism=mha&trace=2&frame=42')
    let checks = 0
    for (const id of MECHANISMS) {
      await page.getByLabel('Primary mechanism').selectOption(id)
      await page.waitForSelector(`svg${t(`scene-${id}`)}`)
      for (let stage = 0; stage < PHASES; stage++) {
        const f = 7 * PHASES + stage
        await seek(f)
        const expected = scene(id, f)
        await eq(() => svg(id).getAttribute('data-stage'), String(stage), `${id} stage`)
        await eq(() => svg(id).getAttribute('data-edge-count'), String(expected.edges.length), `${id} stage ${stage} edge count`)
        await eq(() => svg(id).getAttribute('data-node-count'), String(expected.nodes.length), `${id} stage ${stage} node count`)
        await check(async () => (await svg(id).locator('.arch-lab-node').count()) >= 1, `${id} stage ${stage}: at least one node drawn`)
        const drawn = Number(await svg(id).getAttribute('data-drawn-edges'))
        await eq(await svg(id).locator('.arch-lab-edge').count(), drawn, `${id} stage ${stage}: drawn edges`)
        await check(expected.edges.length === 0 ? drawn === 0 : drawn >= 1, `${id} stage ${stage}: draws ${drawn} of ${expected.edges.length} paths`)
        await eq(() => svg(id).getAttribute('data-active-heads'), [...new Set(expected.edges.flatMap(e => e.head === undefined ? [] : [e.head]))].sort().join(','), `${id} stage ${stage} active heads`)
        await eq(() => page.locator('canvas').count(), 0, 'no canvas')
        // Captions: the mechanism's own, naming no other mechanism.
        const caption = captionFor(id, stage)
        await eq(() => page.getByTestId('lab-caption').innerText(), caption.text, `${id} stage ${stage} caption`)
        // Everything the step says in prose. (The formula strip is the audited equation text, checked by unit tests.)
        const prose = await page.getByTestId('lab-this-step').evaluate(el => [...el.querySelectorAll('h4, [data-testid="lab-caption"], .arch-lab-look, [data-testid="lab-empty-note"], .arch-lab-scores-title, .arch-lab-stats, .arch-lab-step-foot')].map(x => x.textContent).join(' \n '))
        await eq(foreignMechanisms(id, prose, MECHANISMS).join(','), '', `${id} stage ${stage}: "This step" names a foreign mechanism`)
        await check(prose.includes(stageNames(id)[stage]) && prose.includes(TERMS[id].short), `${id} stage ${stage}: stage and mechanism named`)
        // Empty stages are marked in the stage list and in the step.
        const empty = stageIsEmpty(id, stage)
        await eq(() => page.locator(`${t('lab-stages')} [data-stage="${stage}"]`).getAttribute('data-empty'), empty ? 'true' : null, `${id} stage ${stage} empty marker`)
        await eq(() => page.getByTestId('lab-empty-note').count(), empty ? 1 : 0, `${id} stage ${stage} empty note`)
        if (empty) await eq(() => page.getByTestId('lab-empty-note').innerText(), emptyStageNote(id), 'empty note text')
        await eq(await overflow() <= 0, true, `${id} stage ${stage}: no horizontal overflow`)
        checks++
      }
      if (id !== 'csa2') {
        await eq(() => page.locator('.arch-lab-operations [data-edge-to="concat"]').count(), 4, `${id}: four heads merge at Output`)
        await eq(() => page.locator(`${t('lab-legend')} .arch-lab-head-chip`).count(), 5, `${id}: legend head chips`)
      } else {
        await eq(() => page.getByTestId('lab-fidelity').innerText().then(x => x.split('\n')[0]), 'Structure only', 'CSA2 badge')
        await check(async () => (await svg('csa2').innerHTML()).includes('Structure only'), 'the diagram itself says structure only')
      }
      await check(async () => (await page.getByTestId('lab-fidelity').innerText()).split('\n').length >= 2, `${id}: the fidelity badge is explained`)
    }
    await eq(checks, 78, 'stage checks')
    await eq(three.length, 0, 'three.js still not requested')
  })

  await step('labels on the diagram do not overlap and stay inside it (DOM boxes, 1440)', async () => {
    for (const [id, f] of [['gqa', 45], ['mha', 45], ['msa', 44], ['csa', 43], ['kda', 46], ['csa2', 44]]) {
      await lab(`tab=attention&mode=lab&mechanism=${id}&trace=2&frame=${f}`)
      const bad = await svg(id).evaluate(el => {
        const frame = el.getBoundingClientRect(), out = []
        const texts = [...el.querySelectorAll('text')].map(x => ({ text: x.textContent, r: x.getBoundingClientRect() }))
        for (const item of texts) if (item.r.left < frame.left - 1 || item.r.right > frame.right + 1) out.push(`outside: ${item.text}`)
        for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i].r, b = texts[j].r
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`${texts[i].text} × ${texts[j].text}`)
        }
        // A label must also fit the box it was laid out for (the layout's width estimate against the real font).
        for (const g of el.querySelectorAll('.arch-lab-node')) { const box = g.querySelector('rect').getBoundingClientRect(); for (const x of g.querySelectorAll('text')) { const r = x.getBoundingClientRect(); if (r.left < box.left - 1 || r.right > box.right + 1) out.push(`overflows its box: ${x.textContent}`) } }
        return out.slice(0, 5)
      })
      await eq(bad.join(' ; '), '', `${id} frame ${f}`)
    }
  })

  await step('step-paced by default; Step skips a stage that is empty for the mechanism; deep links to it still open', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=25')
    await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'false', 'Auto is off')
    await page.waitForTimeout(1200); await eq(position, '26 / 48', 'nothing advances on its own')
    await page.getByTestId('lab-step-button').click(); await eq(position, '28 / 48', 'Step skips Route for GQA (frame 25 → 27)')
    await eq(() => page.getByTestId('lab-readout').innerText(), 't5 「Attention」 · Score · 28 / 48', 'step readout')
    await page.getByRole('button', { name: 'Previous step', exact: true }).click(); await eq(position, '26 / 48', 'and back')
    await page.getByRole('button', { name: 'Next token', exact: true }).click(); await eq(position, '32 / 48', 'next token keeps the stage')
    await page.getByRole('button', { name: 'Previous token', exact: true }).click(); await eq(position, '26 / 48', 'previous token')
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=26')
    await eq(position, '27 / 48', 'a deep link to the empty frame opens it'); await eq(() => page.getByTestId('lab-empty-note').innerText(), emptyStageNote('gqa'), 'with the note')
    await eq(() => svg('gqa').getAttribute('data-edge-count'), '0', 'no paths there')
    await page.getByTestId('lab-step-button').click(); await eq(position, '28 / 48', 'Step leaves it')
    await page.locator(`${t('lab-stages')} [data-stage="2"]`).click(); await eq(position, '27 / 48', 'the stage list can still open it')
    await page.getByLabel('Primary mechanism').selectOption('dsa'); await seek(25)
    await page.getByTestId('lab-step-button').click(); await eq(position, '27 / 48', 'DSA stops at Route')
    await page.getByRole('button', { name: 'Decode · t6–t8' }).click(); await eq(position, '31 / 48', 'Decode jumps to t6')
    await page.getByRole('button', { name: 'Prefill · t1–t5' }).click(); await eq(position, '1 / 48', 'Prefill jumps to t1')
    await eq(() => page.getByRole('button', { name: 'Previous step', exact: true }).isDisabled(), true, 'Prev disabled at the start')
  })

  await step('Auto is opt-in, ≥ 3 s per stage at 1×, skips empty stages, pauses stably, replays from the end', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=24')
    const started = Date.now()
    await page.getByTestId('lab-auto').click()
    await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'true', 'Auto on')
    await page.waitForTimeout(2400); await eq(position, '25 / 48', 'still on the same stage after 2.4 s at 1×')
    await poll(position, v => v === '26 / 48', v => `first advance: ${v}`)
    await check(Date.now() - started >= 2900, `a stage lasted ${Date.now() - started} ms`)
    await page.getByLabel('Playback speed').selectOption('2')
    await poll(position, v => v === '28 / 48', v => `Auto skips Route (26 → 28), got ${v}`)
    await page.getByTestId('lab-auto').click()
    const frozen = await page.locator(`${t('lab-progress')} span`).getAttribute('style'), paused = await position()
    await page.waitForTimeout(500)
    await eq(await page.locator(`${t('lab-progress')} span`).getAttribute('style'), frozen, 'progress frozen while paused'); await eq(await position(), paused, 'position frozen')
    await seek(47); await page.getByTestId('lab-auto').click(); await eq(position, '1 / 48', 'Auto at the end replays from the start')
    await page.getByTestId('lab-auto').click(); await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'false', 'Auto off')
    // A manual step stops Auto.
    await page.getByTestId('lab-auto').click(); await page.getByTestId('lab-step-button').click()
    await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'false', 'stepping stops Auto')
  })

  await step('compare mode: one shared clock, per-panel focus, a stage is skipped only when empty for both', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&compare=mla&trace=2&frame=25')
    await eq(() => page.locator('.arch-lab-panel').count(), 2, 'two panels')
    await page.getByTestId('lab-step-button').click(); await eq(position, '28 / 48', 'GQA | MLA: Route is empty for both → skipped')
    await eq(() => svg('gqa').getAttribute('data-stage'), '3', 'GQA stage'); await eq(() => svg('mla').getAttribute('data-stage'), '3', 'MLA on the same stage')
    await page.getByLabel('Inspect MLA Q Head').selectOption('2'); await eq(() => params().get('head2'), '2', 'head2 for the second panel')
    await eq(() => params().get('head'), null, 'first panel untouched')
    await page.reload(); await page.waitForSelector(t('attn-lab')); await eq(() => page.getByLabel('Inspect MLA Q Head').inputValue(), '2', 'head2 survives a reload')
    await page.getByLabel('Compare mechanism').selectOption('dsa'); await seek(25)
    await page.getByTestId('lab-step-button').click(); await eq(position, '27 / 48', 'GQA | DSA: DSA routes, so both stop at Route')
    await eq(() => page.locator(`${t('lab-panel-gqa')} ${t('lab-empty-note')}`).count(), 1, 'GQA\'s panel says the stage is empty for it')
    await eq(() => page.locator(`${t('lab-panel-dsa')} ${t('lab-empty-note')}`).count(), 0, 'DSA\'s does not')
    await eq(() => page.getByTestId('lab-readout').innerText(), 't5 「Attention」 · Route · 27 / 48', 'readout')
    await page.getByLabel('Compare mechanism').selectOption('kda'); await seek(26)
    await eq(() => page.getByTestId('lab-readout').innerText(), 't5 「Attention」 · Route / Decay · 27 / 48', 'two stage names when they differ')
    await page.getByLabel('Playback speed').selectOption('2'); await seek(33); await page.getByTestId('lab-auto').click()
    await poll(position, v => v === '35 / 48', v => `Auto in compare mode: ${v}`)
    await eq(await svg('gqa').getAttribute('data-stage'), await svg('kda').getAttribute('data-stage'), 'both panels advance together')
    await page.getByTestId('lab-auto').click()
    await eq(await overflow() <= 0, true, 'no horizontal overflow in compare mode')
    // One panel of a 1440px comparison: the long token uses its authored short form, never an ellipsis.
    await eq(() => svg('gqa').locator('.arch-lab-header.is-column text.is-sub').allTextContents().then(x => x.join(' ')), '我 想 理解 不同 Attention 的 Cache 机制', 'column headers in a comparison panel')
    await page.setViewportSize({ width: 1100, height: 1000 })
    await eq(() => svg('gqa').locator('.arch-lab-header.is-column text.is-sub').allTextContents().then(x => x.join(' ')), '我 想 理解 不同 Attn 的 Cache 机制', 'column headers in a narrow comparison panel')
    await eq(() => page.locator(`${t('lab-panel-gqa')} ${t('lab-tokens')} button`).nth(4).evaluate(b => [...b.querySelectorAll('span')].filter(x => x.getClientRects().length).map(x => x.textContent).join('')), 'Attn', 'token strip in a narrow comparison panel')
    await page.setViewportSize({ width: 1440, height: 1000 })
    await shot('lab-compare-1440')
    await page.getByLabel('Compare mechanism').selectOption(''); await eq(() => page.locator('.arch-lab-panel').count(), 1, 'back to one panel')
  })

  await step('keyboard: ← → step, Shift+← → token, 1–6 stage, Space toggles Auto, ? opens help; guarded controls keep their keys', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=25')
    await check(async () => { const text = await page.getByTestId('lab-hints').innerText(); return ['Step', 'Token', 'Stage', 'Auto', 'Help'].every(word => text.includes(word)) }, 'a visible hint row lists the shortcuts')
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    await page.keyboard.press('ArrowRight'); await eq(position, '28 / 48', '→ steps and skips the empty stage')
    await page.keyboard.press('ArrowLeft'); await eq(position, '26 / 48', '←')
    await page.keyboard.press('Shift+ArrowRight'); await eq(position, '32 / 48', 'Shift+→ next token')
    await page.keyboard.press('Shift+ArrowLeft'); await eq(position, '26 / 48', 'Shift+← previous token')
    await page.keyboard.press('5'); await eq(position, '29 / 48', '5 → Aggregate')
    await page.keyboard.press('1'); await eq(position, '25 / 48', '1 → Project')
    await page.keyboard.press('3'); await eq(position, '27 / 48', '3 opens the (empty) Route stage on request')
    await page.keyboard.press('Space'); await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'true', 'Space starts Auto')
    await page.keyboard.press('Space'); await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'false', 'Space pauses')
    await page.keyboard.press('Shift+?'); await check(() => page.getByTestId('lab-help').isVisible(), '? opens the shortcut help')
    const inHelp = await position(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); await eq(await position(), inHelp, 'keys inside the help panel (a dialog) do nothing')
    await page.keyboard.press('Escape'); await eq(() => page.getByTestId('lab-help').count(), 0, 'Esc closes it')
    await eq(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'lab-help-button', 'focus returns to the Shortcuts button')
    // Guards.
    const before = await position()
    await page.getByLabel('Primary mechanism').focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150)
    await page.getByLabel('Primary mechanism').selectOption('gqa'); await eq(await position(), before, 'arrows on a select do not step')
    await page.getByLabel('Trace position', { exact: true }).focus(); await page.keyboard.press('ArrowRight')
    await eq(position, `${Number(before.split(' / ')[0]) + 1} / 48`, 'the slider keeps its own arrows: exactly one frame, no skip')
    await page.keyboard.press('5'); await page.waitForTimeout(150); await eq(await frame(), Number(before.split(' / ')[0]), 'digits on the slider do nothing')
    await page.locator('[role="tablist"] [role="tab"][aria-selected="true"]').focus()
    const tabUrl = page.url(); await page.keyboard.press('2'); await page.waitForTimeout(150); await eq(page.url(), tabUrl, 'digits on the page tab strip do nothing')
    await page.getByTestId('lab-step-button').focus(); const beforeSpace = await position(); await page.keyboard.press('Space')
    await eq(() => page.getByTestId('lab-auto').getAttribute('aria-pressed'), 'false', 'Space on a button presses that button, not Auto')
    await check(async () => (await position()) !== beforeSpace, 'and the button acted')
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    const withModifier = await position(); await page.keyboard.press('Alt+ArrowRight'); await page.keyboard.press('Control+1'); await page.waitForTimeout(150)
    await eq(await position(), withModifier, 'modifiers are left to the browser')
    await page.locator(t('attn-mode-guide')).click(); await eq(() => page.locator(t('attn-root')).getAttribute('data-mode'), 'guide', 'Guide')
    const guideStep = await page.locator(t('attn-guide')).getAttribute('data-step')
    await page.locator('body').click({ position: { x: 5, y: 400 } }); await page.keyboard.press('3'); await page.keyboard.press('Space'); await page.waitForTimeout(150)
    await eq(await page.locator(t('attn-guide')).getAttribute('data-step'), guideStep, 'Lab keys are gone once the Guide is shown')
  })

  await step('scrubbing is immediate; the frame is written once, 400 ms after it stops; 20 rapid seeks do not flood history', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=30')
    const historyBefore = await page.evaluate(() => history.length)
    await page.getByLabel('Trace position', { exact: true }).fill('12')
    await eq(position, '13 / 48', 'the picture moves at once'); await eq(params().get('frame'), '30', 'the URL has not been written yet')
    await poll(() => params().get('frame'), v => v === '12', v => `frame written after the pause, got ${v}`)
    for (let f = 0; f < 20; f++) await seek(f)
    await poll(() => params().get('frame'), v => v === '19', v => `final frame written, got ${v}`)
    await eq(await page.evaluate(() => history.length), historyBefore, 'frame writes replace the entry')
    await page.reload(); await page.waitForSelector(t('attn-lab')); await eq(position, '20 / 48', 'reload restores the frame')
  })

  await step('view=3d is opt-in: one canvas, three.js fetched only then, GPU context released on leaving', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=45')
    await eq(three.length, 0, 'not fetched before opting in')
    await page.locator(`${t('lab-view')} [data-view="3d"]`).click()
    await eq(() => params().get('view'), '3d', 'view=3d written')
    await page.waitForSelector('canvas'); await eq(() => page.locator('canvas').count(), 1, 'one canvas')
    await check(() => three.length > 0, 'three.js fetched on demand')
    await eq(() => page.locator('[data-renderer="3d"]').getAttribute('data-edge-count'), String(scene('gqa', 45).edges.length), '3D scene has the same paths')
    await eq(() => page.locator('[data-renderer="3d"]').getAttribute('data-animate'), 'true', 'animated when motion is allowed')
    await eq(() => page.locator('canvas').evaluate(el => getComputedStyle(el).touchAction), 'pan-y', 'canvas lets the page scroll vertically')
    await check(() => page.getByRole('button', { name: 'Reset camera' }).isVisible(), 'Reset camera only in 3D')
    await shot('lab-3d-1440', '.arch-lab-panel')
    await page.reload(); await page.waitForSelector('canvas'); await eq(() => page.locator('canvas').count(), 1, 'a view=3d link opens the 3D scene')
    await page.locator(`${t('lab-view')} [data-view="2d"]`).click()
    await eq(() => page.locator('canvas').count(), 0, 'back to 2D'); await eq(() => params().get('view'), null, 'view removed')
    await eq(() => page.evaluate(() => window.__gpu.created - window.__gpu.lost), 0, 'the WebGL context was released')
    await page.locator(`${t('lab-view')} [data-view="3d"]`).click(); await page.waitForSelector('canvas')
    await page.getByLabel('Compare mechanism').selectOption('mla'); await eq(() => page.locator('canvas').count(), 2, 'two canvases in compare mode')
    await page.getByRole('tab', { name: '模型演进', exact: true }).click(); await page.waitForTimeout(200)
    const gpu = await page.evaluate(() => window.__gpu); await eq(gpu.created, gpu.lost, `every context released on leaving the tab ${JSON.stringify(gpu)}`)
  })

  await step('no page errors, no API calls', async () => {
    await eq(errors.length, 0, `page errors ${JSON.stringify(errors.slice(0, 3))}`)
    await eq(api.length, 0, `API calls ${JSON.stringify(api.slice(0, 3))}`)
  })
  await ctx.context.close()

  // WebGL unavailable: the 3D request falls back to the 2D diagram with a notice.
  const broken = await open(browser, {}, NO_WEBGL)
  await step('WebGL failure falls back to the 2D diagram with a short notice', async () => {
    await broken.lab('tab=attention&mechanism=mha&trace=2&frame=47&view=3d')
    await check(() => broken.svg('mha').isVisible(), '2D diagram shown instead')
    await eq(() => broken.page.locator('canvas').count(), 0, 'no canvas')
    await check(async () => (await broken.page.getByTestId('lab-webgl-notice').innerText()).includes('3D unavailable (WebGL)'), 'notice')
    await eq(() => broken.page.locator(`${t('lab-view')} [data-view="3d"]`).isDisabled(), true, '3D option disabled')
    await eq(() => broken.position(), '48 / 48', 'same frame')
  })
  await broken.context.close()
}

async function mobile(browser) {
  const ctx = await open(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const { page, lab, position, seek, svg, overflow, shot, three } = ctx
  await step('390 · all 13 mechanisms at a late frame: no horizontal overflow, text ≥ 12px, targets ≥ 40px, numbers intact', async () => {
    await lab('tab=attention&mode=lab&mechanism=mha&trace=2&frame=45')
    for (const id of MECHANISMS) {
      await page.getByLabel('Primary mechanism').selectOption(id); await page.waitForSelector(`svg${t(`scene-${id}`)}`)
      for (const f of [44, 45, 47]) {
        await seek(f)
        await eq(await overflow() <= 0, true, `${id} frame ${f}: horizontal overflow ${await overflow()}px`)
        const box = await svg(id).boundingBox(), host = await page.locator(t(`diagram-${id}`)).boundingBox()
        await check(box.width <= host.width + 0.5, `${id} frame ${f}: the diagram (${box.width}px) fits its container (${host.width}px)`)
      }
      await seek(45)
      const small = await smallestText(page, t('attn-lab')); await check(small.size >= 12, `${id}: text below 12px: ${small.size}px in ${small.text}`)
      const targets = await smallTargets(page, t('attn-lab')); await eq(targets.length, 0, `${id}: touch targets under 40px ${JSON.stringify(targets)}`)
      // Go deeper, opened: still contained.
      for (const summary of await page.locator(`${t('lab-deep')} > details > summary`).all()) await summary.click()
      await eq(await overflow() <= 0, true, `${id}: Go deeper opened overflows by ${await overflow()}px`)
      const deep = await smallestText(page, t('lab-deep')); await check(deep.size >= 12, `${id}: Go deeper text below 12px: ${deep.size}px in ${deep.text}`)
      const deepTargets = await smallTargets(page, t('lab-deep')); await eq(deepTargets.length, 0, `${id}: Go deeper targets under 40px ${JSON.stringify(deepTargets)}`)
      for (const summary of await page.locator(`${t('lab-deep')} > details > summary`).all()) await summary.click()
      if (id === 'gqa' || id === 'kda') await shot(`lab-${id}-390`, '.arch-lab-panel')
    }
    // The weights in the diagram are the trace's own numbers (two decimals on a phone).
    await page.getByLabel('Primary mechanism').selectOption('gqa'); await seek(45)
    const expected = TRACES.gqa.steps[7].heads.flatMap(h => h.entries.map(e => e.weight.toFixed(2).replace(/^0/, '')))
    await eq(() => svg('gqa').locator('.arch-lab-node.is-weight text').allTextContents().then(x => x.join(' ')), expected.join(' '), 'weight cells')
    await eq(three.length, 0, 'three.js not requested on a phone')
  })
  await step('390 · tokens are shown in full or as an authored short form, never cut with an ellipsis', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=45')
    const headers = () => svg('gqa').locator('.arch-lab-header.is-column text.is-sub').allTextContents().then(x => x.join(' '))
    await eq(headers, '我 想 理解 不同 Attn 的 Cache 机制', 'diagram column headers on a phone')
    const strip = () => page.locator(`${t('lab-tokens')} button`).evaluateAll(buttons => buttons.map(b => [...b.querySelectorAll('span')].filter(x => x.getClientRects().length).map(x => x.textContent).join('')).join(' '))
    await eq(strip, '我 想 理解 不同 Attn 的 Cache 机制', 'token strip on a phone')
    await eq(() => page.locator(`${t('lab-tokens')} button`).nth(4).getAttribute('aria-label'), 't5 Attention', 'the accessible name keeps the full token')
    await eq(() => page.locator(`${t('lab-tokens')} button`).nth(4).getAttribute('title'), 'Attention', 'and the tooltip')
    await check(async () => (await svg('gqa').locator('.arch-lab-colhit[data-token="4"] title').textContent()).includes('Attention'), 'the diagram column names the full token')
    const clipped = await page.locator(`${t('lab-tokens')} button span`).evaluateAll(spans => spans.filter(x => x.getClientRects().length && x.scrollWidth > x.clientWidth + 1).map(x => x.textContent))
    await eq(clipped.join(','), '', 'no token text is clipped in the strip')
  })
  await step('360 × 740 · no overflow, text ≥ 12px, every control ≥ 40px, tokens in full or short form', async () => {
    await page.setViewportSize({ width: 360, height: 740 })
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=45')
    for (const id of ['gqa', 'mha', 'msa', 'csa', 'kda', 'csa2']) {
      await page.getByLabel('Primary mechanism').selectOption(id); await page.waitForSelector(`svg${t(`scene-${id}`)}`)
      await eq(await overflow() <= 0, true, `${id}: horizontal overflow ${await overflow()}px`)
      const small = await smallestText(page, t('attn-lab')); await check(small.size >= 12, `${id}: text below 12px: ${small.size}px in ${small.text}`)
      const targets = await smallTargets(page, t('attn-lab')); await eq(targets.length, 0, `${id}: touch targets under 40px ${JSON.stringify(targets)}`)
      const cut = (await svg(id).locator('.arch-lab-header.is-column text').allTextContents()).filter(text => /…$/.test(text))
      await eq(cut.join(','), '', `${id}: a column header is cut with an ellipsis`)
    }
    await page.getByLabel('Primary mechanism').selectOption('gqa')
    await eq(() => svg('gqa').locator('.arch-lab-header.is-column text.is-sub').allTextContents().then(x => x.join(' ')), '我 想 理解 不同 Attn 的 Cache 机制', 'column headers at 360px')
    // With the real font: neighbouring column headers do not run into each other, and weights keep two decimals.
    for (const f of [45, 39]) {
      await seek(f)
      const collisions = await svg('gqa').locator('.arch-lab-header.is-column text').evaluateAll(texts => { const boxes = texts.map(x => ({ text: x.textContent, r: x.getBoundingClientRect() })), out = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i].r, b = boxes[j].r; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`${boxes[i].text}×${boxes[j].text}`) } return out })
      await eq(collisions.join(','), '', `column headers collide at 360px (frame ${f})`)
    }
    await seek(45)
    const expected = TRACES.gqa.steps[7].heads.flatMap(h => h.entries.map(e => e.weight.toFixed(2).replace(/^0/, '')))
    await eq(() => svg('gqa').locator('.arch-lab-node.is-weight text').allTextContents().then(x => x.join(' ')), expected.join(' '), 'weight cells at 360px: two decimals')
    const widths = await page.locator(`${t('lab-tokens')} button`).evaluateAll(buttons => buttons.map(b => Math.round(b.getBoundingClientRect().width)))
    await check(widths.every(w => w >= 40), `token buttons ${JSON.stringify(widths)}`)
    await page.setViewportSize({ width: 390, height: 844 })
  })
  await step('390 · a touch drag that starts on the diagram scrolls the page', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=45')
    await svg('gqa').scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollBy(0, -120)); await page.waitForTimeout(100)
    const box = await svg('gqa').boundingBox(), before = await page.evaluate(() => window.scrollY)
    const x = box.x + box.width / 2, y = Math.min(box.y + box.height / 2, 700)
    await eq(() => svg('gqa').evaluate(el => getComputedStyle(el).touchAction), 'auto', 'the diagram does not capture touch')
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 25 }] }); await page.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await poll(() => page.evaluate(() => window.scrollY), v => v > before + 150, v => `the page scrolled from ${before} to ${v}`)
    await eq(position, '46 / 48', 'the drag did not change the step')
  })
  await ctx.context.close()
}

async function reduced(browser) {
  const ctx = await open(browser, { reducedMotion: 'reduce' })
  const { page, lab, position, params, svg, three, errors } = ctx
  await step('reduced motion · same 2D diagram, nothing auto-advances, no transitions', async () => {
    await lab('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=45')
    await check(() => svg('gqa').isVisible(), 'the 2D diagram (not a fallback grid)')
    await eq(() => svg('gqa').locator('.arch-lab-edge').count(), Number(await svg('gqa').getAttribute('data-drawn-edges')), 'edges are drawn')
    await check(Number(await svg('gqa').getAttribute('data-drawn-edges')) > 0, 'with arrows')
    const before = await page.locator(t('attn-lab')).innerText(), url = page.url()
    await page.waitForTimeout(3500)
    await eq(await position(), '46 / 48', 'the step did not change'); await eq(page.url(), url, 'the URL did not change')
    await eq(await page.locator(t('attn-lab')).innerText(), before, 'the page did not change')
    const moving = await page.evaluate(() => [...document.querySelectorAll('[data-testid="attn-lab"] *')].filter(el => { const s = getComputedStyle(el); return parseFloat(s.transitionDuration) > 0 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) }).map(el => el.getAttribute('class')).slice(0, 5))
    await eq(moving.length, 0, `elements with a transition or animation ${JSON.stringify(moving)}`)
    await eq(three.length, 0, 'three.js not requested')
  })
  await step('reduced motion · Auto is still available, changes state in instant steps', async () => {
    await page.getByLabel('Playback speed').selectOption('2'); await page.getByLabel('Trace position', { exact: true }).fill('24')
    await page.getByTestId('lab-auto').click()
    await poll(position, v => v === '26 / 48', v => `Auto advanced one stage: ${v}`)
    await eq(() => page.locator(`${t('lab-progress')}`).getAttribute('data-active'), null, 'no animated progress bar')
    await page.getByTestId('lab-auto').click()
  })
  await step('reduced motion · opting into 3D gives a static scene', async () => {
    await page.locator(`${t('lab-view')} [data-view="3d"]`).click()
    await page.waitForSelector('canvas'); await eq(() => page.locator('canvas').count(), 1, 'one canvas')
    await eq(() => page.locator('[data-renderer="3d"]').getAttribute('data-animate'), 'false', 'animate off: no particles, no damping')
    await eq(() => params().get('view'), '3d', 'view=3d')
    await eq(errors.length, 0, `page errors ${JSON.stringify(errors.slice(0, 3))}`)
  })
  await ctx.context.close()
}

const browser = await chromium.launch({ headless: !args.includes('--headed'), args: ['--use-mock-keychain'] })
try {
  await desktop(browser)
  await mobile(browser)
  await reduced(browser)
} finally {
  await browser.close()
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length} / ${results.length} steps passed against ${base}`)
for (const f of failed) console.log(`  FAILED ${f.name}: ${f.error}`)
console.log(`frames checked per mechanism: ${PHASES} stages at t${TOKENS.length}; last frame ${LAST_FRAME}; stepping order from playback.ts (${nextFrame(['gqa'], 25, 1) === 27 ? 'Route skipped for GQA' : 'unexpected'})`)
process.exit(failed.length ? 1 : 0)
