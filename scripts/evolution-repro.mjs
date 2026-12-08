// Browser regression for the Evolution tab (#/architecture?tab=evolution). Chromium only, no login, no writes.
//
//   node scripts/evolution-repro.mjs [baseUrl] [--shots <dir>] [--headed]
//   EVOLUTION_BASE=https://llm-pro.cn node scripts/evolution-repro.mjs
//
// The attention tab keeps its own scripts (attention-guide-repro.mjs, attention-lab-repro.mjs). Selectors are data-testids.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flag = name => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1] }
const base = (args.find(a => /^https?:/.test(a)) ?? process.env.EVOLUTION_BASE ?? 'http://localhost:5173').replace(/\/$/, '')
const shots = flag('--shots')
if (shots) mkdirSync(shots, { recursive: true })

const results = []
const t = id => `[data-testid="${id}"]`
const node = id => `${t('evo-node')}[data-model-id="${id}"]`
const row = id => `${t('evo-row')}[data-model-id="${id}"]`
// URL-driven state is committed by React Router inside a transition, so the DOM can trail an action by a few
// frames. Assertions therefore take a thunk and poll it; a plain value is compared once.
async function poll(read, ok, describe) {
  const deadline = Date.now() + 4000
  for (;;) {
    const value = await read()
    if (ok(value)) return value
    if (Date.now() > deadline) throw new Error(describe(value))
    await new Promise(resolve => setTimeout(resolve, 40))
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

async function open(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference', ...options })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  await page.route('**/api/app/auth/me', r => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthenticated"}' }))
  const goto = async query => {
    // A hash-only navigation does not reload the app, so go through about:blank to get a clean mount each time.
    await page.goto('about:blank')
    await page.goto(`${base}/#/architecture?${query}`)
    await page.waitForSelector(t('evo-root'))
  }
  const params = () => new URLSearchParams(page.url().split('?')[1] ?? '')
  // Measured against the layout viewport too: under mobile emulation `innerWidth` grows with the content, so
  // `scrollWidth - innerWidth` alone reads 0 on a page that does overflow.
  const overflow = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth))
  const shot = async (name, locator) => { if (shots) await (locator ?? page).screenshot({ path: join(shots, `${name}.png`) }) }
  return { context, page, errors, goto, params, overflow, shot }
}

async function step(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}`) }
  catch (error) { results.push({ name, ok: false, error: String(error.message ?? error).split('\n')[0] }); console.log(`FAIL  ${name}\n      ${String(error.message ?? error).split('\n')[0]}`) }
}

/** Smallest computed font size of any element that directly holds visible text inside the evolution root. */
const smallestText = page => page.evaluate(() => {
  let min = { size: 99, text: '' }
  for (const el of document.querySelectorAll('[data-testid="evo-root"] *')) {
    if (el.closest('svg') && el.tagName !== 'text') continue
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    if (!own || !el.getClientRects().length) continue
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (size < min.size) min = { size, text: `${el.tagName}.${el.className?.baseVal ?? el.className}: ${el.textContent.trim().slice(0, 30)}` }
  }
  return min
})
/** Pairs of map labels whose boxes overlap, and labels whose text is clipped. */
const labelProblems = page => page.evaluate(() => {
  const nodes = [...document.querySelectorAll('[data-testid="evo-node"]')].map(el => ({ id: el.dataset.modelId, r: el.getBoundingClientRect(), clipped: el.scrollWidth > el.clientWidth + 1 }))
  const overlaps = []
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i].r, b = nodes[j].r
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push([nodes[i].id, nodes[j].id])
  }
  return { overlaps, clipped: nodes.filter(n => n.clipped).map(n => n.id) }
})
const inViewport = (page, selector) => page.evaluate(sel => {
  const el = document.querySelector(sel)
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.bottom > 0 && r.top < window.innerHeight
}, selector)

async function desktop(browser, label, options) {
  const { context, page, errors, goto, params, overflow, shot } = await open(browser, options)
  const name = text => `${label} · ${text}`

  await step(name('default map renders every model, with a start cue and no selection'), async () => {
    await goto('tab=evolution')
    const total = Number(await page.locator('.arch-evo-hero-count strong').innerText())
    await check(total >= 30, `hero count ${total}`)
    await eq(() => page.locator(t('evo-map')).getAttribute('data-density'), 'full', 'map density')
    await eq(() => page.locator(t('evo-node')).count(), total, 'map nodes')
    await eq(() => page.locator('.arch-evo-dot').count(), total, 'map dots')
    await eq(() => page.locator(t('evo-dossier')).count(), 0, 'dossier before selection')
    await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).count(), 0, 'active beats on landing')
    await check(() => page.locator(t('evo-start-here')).isVisible(), 'the "Start here" cue is missing')
    await check(async () => (await page.locator(t('evo-story-note')).innerText()).includes('不是因果证明'), 'storyline note')
    await eq(() => page.locator(t('evo-beat')).count(), 7, 'beats')
    await check(async () => (await page.locator(t('evo-origin')).getAttribute('href')).includes('tab=transformer'), 'origin marker link')
    await eq(() => page.locator('path[data-edge-kind]').count(), 17, 'predecessor edges')
    await eq(() => page.locator('path[data-edge-kind]:not([data-edge-kind="successor"])').count(), 7, 'dashed edges')
    await eq(() => page.locator('path.arch-evo-edge.is-dashed').count(), 7, 'dashed edge class')
    await eq(() => page.locator('[data-empty-quarter]').count(), 3, 'hatched empty quarters')
    await check(async () => (await page.locator(t('evo-map-legend')).innerText()).includes('successor'), 'legend')
    const problems = await labelProblems(page)
    await eq(problems.overlaps.length, 0, `overlapping labels ${JSON.stringify(problems.overlaps)}`)
    await eq(problems.clipped.length, 0, `clipped labels ${JSON.stringify(problems.clipped)}`)
    await eq(() => page.locator(`${t('evo-node')}[tabindex="0"]`).count(), 1, 'tab stops among nodes (roving tabindex)')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    const small = await smallestText(page)
    await check(small.size >= 12, `text below 12px: ${small.size}px in ${small.text}`)
    await eq(() => page.locator('a[href*="huggingface.co/undefined"]').count(), 0, 'undefined weight links')
    await shot(`${label}-01-default-map`)
  })

  await step(name('selecting a node shows the footer line and the dossier'), async () => {
    await goto('tab=evolution')
    await page.locator(node('deepseek-v32')).click()
    await eq(() => params().get('model'), 'deepseek-v32', 'model param')
    await eq(() => page.locator(node('deepseek-v32')).getAttribute('aria-pressed'), 'true', 'node pressed')
    await eq(() => page.locator(node('deepseek-v32')).getAttribute('aria-label'), 'DeepSeek-V3.2-Exp, 2025-09-29, vs DeepSeek-V3: adds DSA', 'accessible name')
    await page.mouse.move(5, 5)
    const line = () => page.locator(t('evo-map-line')).innerText()
    await check(async () => { const text = await line(); return /Selected/i.test(text) && text.includes('DeepSeek-V3.2-Exp') && text.includes('vs DeepSeek-V3: +DSA') }, `footer line: ${await line()}`)
    await check(async () => (await page.locator(t('evo-live')).innerText()).includes('Selected DeepSeek-V3.2-Exp'), 'live region')
    const dossier = page.locator(t('evo-dossier'))
    await eq(() => dossier.getAttribute('data-model-id'), 'deepseek-v32', 'dossier model')
    const text = await dossier.innerText()
    for (const heading of ['What changed', 'Why it matters', 'How a token flows through this model', 'What changed vs DeepSeek-V3', 'Parameters', 'Evidence & sources']) await check(text.includes(heading), `dossier heading "${heading}"`)
    await check(text.indexOf('What changed') < text.indexOf('How a token flows') && text.indexOf('How a token flows') < text.indexOf('Parameters') && text.indexOf('Parameters') < text.indexOf('Evidence & sources'), 'dossier section order')
    await eq(() => dossier.locator(`${t('evo-axis')}[data-axis="attention"]`).getAttribute('data-status'), 'new', 'attention status')
    await check(async () => (await dossier.locator(`${t('evo-axis')}[data-axis="attention"]`).innerText()).includes('New'), 'status has text, not only colour')
    await eq((await dossier.locator(t('evo-axis-same-count')).innerText()).trim(), '6 axes unchanged from DeepSeek-V3', 'unchanged count')
    await eq(() => dossier.locator(t('evo-axis-rest')).getAttribute('open'), null, 'unchanged axes collapsed by default')
    await dossier.locator(`${t('evo-axis-rest')} > summary`).click()
    await eq(() => dossier.locator(`${t('evo-axis-rest')} ${t('evo-axis')}`).count(), 6, 'unchanged axes after expanding')
    await eq(() => dossier.locator(t('evo-axis')).count(), 8, 'axis rows')
    await eq(() => dossier.locator(t('evo-provenance')).getAttribute('open'), null, 'evidence collapsed by default')
    await check(async () => !(await dossier.locator('.arch-evo-sources').isVisible()), 'sources hidden until opened')
    await dossier.locator(`${t('evo-provenance')} > summary`).click()
    await check(() => dossier.locator('.arch-evo-sources').isVisible(), 'sources visible after opening')
    await check(async () => (await dossier.locator(t('evo-provenance')).innerText()).includes('Weights revision'), 'weights revision')
    await dossier.getByLabel('Architecture baseline').selectOption('classic')
    await eq(() => dossier.locator(t('evo-axis-diff')).getAttribute('data-baseline'), 'classic', 'baseline switch')
    await check(async () => (await dossier.locator(t('evo-axis-diff')).innerText()).includes('What changed vs Classic Transformer'), 'classic heading')
    await page.locator(t('evo-view-dossier')).click()
    await check(() => inViewport(page, t('evo-dossier')), '"View dossier" did not bring the dossier into view')
    await shot(`${label}-02-selected-dossier`)
    await page.locator(t('evo-footer-compare')).click()
    await eq(() => page.locator(t('evo-compare-tray')).getAttribute('data-count'), '1', 'tray after "Add to compare"')
    await check(async () => (await page.locator(t('evo-tray-hint')).innerText()).includes('Pick one more'), 'single-pick feedback')
    await check(() => page.locator(t('evo-open-compare')).isDisabled(), 'comparison cannot open with one model')
    await page.locator(node('deepseek-v32')).click()
    await eq(() => params().get('model'), null, 'clicking the selected node clears the selection')
    await eq(() => page.locator(t('evo-dossier')).count(), 0, 'dossier after deselect')
  })

  await step(name('hover previews; month precision shows the month only; refreshes show the neutral state'), async () => {
    await goto('tab=evolution&model=glm-53')
    await page.locator(node('kimi-k3')).hover()
    const line = () => page.locator(t('evo-map-line')).innerText()
    await check(async () => { const text = await line(); return /Preview/i.test(text) && text.includes('Kimi K3') && text.includes('+KDA') }, `preview line: ${await line()}`)
    const meta = await page.locator('.arch-evo-dossier-meta').innerText()
    await check(meta.includes('Aug 2026') && !/2026-08/.test(meta), `month precision: ${meta}`)
    await check(async () => (await page.locator(node('glm-53')).innerText()).includes('仅更新'), 'neutral chip on a refresh')
    await check(async () => (await page.locator(node('glm-53')).getAttribute('aria-label')).includes('no architecture change'), 'neutral accessible name')
    await check(async () => (await page.locator(node('glm-53')).getAttribute('aria-label')).includes('Aug 2026'), 'month in accessible name')
    await eq(() => page.locator(`${t('evo-dossier')} ${t('evo-axis')}[data-axis="attention"]`).getAttribute('data-status'), 'same', 'GLM-5.3 attention is unchanged')
    await check(async () => (await page.locator(`${t('evo-dossier')} ${t('evo-parameters')}`).innerText()).includes('lists no parameter counts'), 'undisclosed parameters are not invented')
    await eq(() => page.locator(`${t('evo-dossier')} ${t('evo-param-ratio')}`).count(), 0, 'no ratio bar without numbers')
  })

  await step(name('lineage strip: the family line in order, with badges, branches and navigation'), async () => {
    const strip = page.locator(`${t('evo-dossier')} ${t('evo-lineage')}`)
    const chainIds = () => strip.locator(`.arch-evo-lineage-chain ${t('evo-lineage-step')}`).evaluateAll(els => els.map(el => el.dataset.modelId).join(' > '))
    const chainText = () => strip.locator(`.arch-evo-lineage-chain ${t('evo-lineage-step')}`).evaluateAll(els => els.map(el => el.innerText.replace(/\s+/g, ' ').trim()).join(' → '))
    await goto('tab=evolution&model=deepseek-v41-flash&beat=shared-history')
    await eq(chainIds, 'deepseek-v3 > deepseek-v32 > deepseek-v4-pro > deepseek-v41-flash > deepseek-v41-flash-1017', 'DeepSeek chain order')
    await eq(chainText, 'V3 +MLA +MoE → V3.2-Exp +DSA → V4 +CSA +HCA → V4.1-Flash +CED +CSA2 → V4.1-Flash-1017 仅更新', 'DeepSeek chain as rendered')
    await eq(() => strip.locator('[aria-current="true"]').evaluateAll(els => els.map(el => `${el.tagName}:${el.dataset.modelId}`).join()), 'SPAN:deepseek-v41-flash', 'current step is marked and is not a button')
    await eq(() => strip.locator(`button${t('evo-lineage-step')}`).count(), 5, 'every other step (4 on the chain, 1 branch) is a button')
    const branch = strip.locator(`${t('evo-lineage-branch')}[data-from="deepseek-v4-pro"]`)
    await check(async () => { const text = await branch.innerText(); return text.includes('Also from V4') && text.includes('V4-Flash-Vision') && text.includes('variant') }, 'branch line off V4')
    await eq(() => strip.locator('.arch-evo-lineage-arrow:not([data-kind="successor"])').count(), 2, 'non-successor arrows (refresh on the chain, variant on the branch)')
    await eq(() => strip.locator('.arch-evo-lineage-arrow[data-kind="refresh"]').evaluate(el => getComputedStyle(el.querySelector('i')).borderTopStyle), 'dashed', 'refresh arrow is dashed like the map edge')
    await check(() => page.evaluate(() => { const d = document.querySelector('[data-testid="evo-dossier"]'); return d.querySelector('[data-testid="evo-lineage"]').getBoundingClientRect().top < d.querySelector('[data-testid="evo-story"]').getBoundingClientRect().top }), 'lineage sits above "What changed"')
    await strip.locator(`${t('evo-lineage-step')}[data-model-id="deepseek-v32"]`).click()
    await eq(() => params().get('model'), 'deepseek-v32', 'a step selects its model')
    await eq(() => params().get('beat'), 'shared-history', 'the beat is kept'); await eq(() => params().get('evo'), null, 'the view is kept')
    await eq(() => strip.locator('[aria-current="true"]').getAttribute('data-model-id'), 'deepseek-v32', 'current step follows')
    await eq(chainIds, 'deepseek-v3 > deepseek-v32 > deepseek-v4-pro > deepseek-v41-flash > deepseek-v41-flash-1017', 'the chain itself is unchanged')
    await goto('tab=evolution&model=qwen35-397b')
    await eq(chainText, 'Qwen3 +GQA +MoE → Qwen3.5 +GDN +Vision → Qwen3.8-Flash-Next +QSA +GR → Qwen4-35B 同架构', 'Qwen chain as rendered')
    await check(async () => (await strip.locator(`${t('evo-lineage-branch')}[data-from="qwen35-397b"]`).innerText()).includes('Qwen3.8-27B'), 'Qwen3.5 branch lists the 27B variant')
    await goto('tab=evolution&model=llama3-70b')
    await check(async () => (await strip.innerText()).includes('No lineage recorded in this catalog'), 'a model with no lineage says so')
    await eq(() => strip.locator('button').count(), 0, 'no steps for a singleton')
    await goto('tab=evolution&evo=list&model=glm-53')
    await eq(chainText, 'GLM-4.5 +GQA +MoE → GLM-5 +DSA → GLM-5.2 ~IndexShare → GLM-5.3 仅更新 → GLM-5.3-Flash +State +mHC', 'GLM chain as rendered (inline dossier)')
    await strip.locator(`${t('evo-lineage-step')}[data-model-id="glm-5"]`).click()
    await eq(() => params().get('model'), 'glm-5', 'a step selects its model in the list view'); await eq(() => params().get('evo'), 'list', 'the list view is kept')
    await eq(() => page.locator(`${row('glm-5')} ${t('evo-dossier')}`).count(), 1, 'its dossier opens under its row')
    await goto('tab=evolution&model=kimi-k31-pro')
    await eq(chainText, 'Kimi K2 +MLA +MoE → Kimi K3 +KDA +AttnRes → Kimi K3.1 Pro +DSA +Indexer', 'Kimi chain as rendered')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    await page.locator(t('evo-dossier')).scrollIntoViewIfNeeded()
    await page.evaluate(() => document.querySelector('[data-testid="evo-dossier"]').scrollIntoView({ block: 'start' }))
    await goto('tab=evolution&model=deepseek-v41-flash')
    await page.evaluate(() => document.querySelector('[data-testid="evo-dossier-slot"]').scrollIntoView({ block: 'start' }))
    await shot(`${label}-09-dossier-lineage`)
  })

  await step(name('keyboard: roving focus, arrows, Home/End, Enter, Esc'), async () => {
    await goto('tab=evolution')
    const focused = () => page.evaluate(() => document.activeElement?.dataset?.modelId ?? null)
    await page.locator(node('deepseek-v3')).focus()
    await page.keyboard.press('ArrowRight'); await eq(() => focused(), 'deepseek-v32', 'ArrowRight')
    await page.keyboard.press('ArrowLeft'); await eq(() => focused(), 'deepseek-v3', 'ArrowLeft')
    await page.keyboard.press('ArrowDown'); await eq(() => focused(), 'qwen3-235b', 'ArrowDown')
    await page.keyboard.press('ArrowUp'); await eq(() => focused(), 'deepseek-v3', 'ArrowUp')
    await page.keyboard.press('End'); await eq(() => focused(), 'deepseek-v41-flash-1017', 'End')
    await page.keyboard.press('Home'); await eq(() => focused(), 'deepseek-v3', 'Home')
    await eq(() => page.locator(`${t('evo-node')}[tabindex="0"]`).count(), 1, 'one tab stop')
    await eq(() => page.locator(`${t('evo-node')}[tabindex="0"]`).getAttribute('data-model-id'), 'deepseek-v3', 'tab stop follows focus')
    await check(async () => (await page.locator(t('evo-map-line')).innerText()).includes('DeepSeek-V3'), 'focus shows the one-liner')
    await page.keyboard.press('Enter'); await eq(() => params().get('model'), 'deepseek-v3', 'Enter selects')
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space'); await eq(() => params().get('model'), 'deepseek-v32', 'Space selects')
    await page.keyboard.press('Escape'); await eq(() => params().get('model'), null, 'Esc clears the selection')
    await eq(() => focused(), 'deepseek-v32', 'focus stays on the node after Esc')
  })

  await step(name('storyline beats highlight models and step with Prev / Next'), async () => {
    await goto('tab=evolution')
    await page.locator(`${t('evo-beat')}[data-beat-id="sparse-read"]`).click()
    await eq(() => params().get('beat'), 'sparse-read', 'beat param')
    await eq(() => page.locator(t('evo-start-here')).count(), 0, 'start cue hides once a beat is active')
    await check(() => page.locator(t('evo-beat-panel')).isVisible(), 'beat panel')
    for (const part of ['Problem', 'Idea', 'Trade-off']) await check(async () => (await page.locator(t('evo-beat-panel')).innerText()).includes(part), `beat ${part}`)
    await eq(() => page.locator(`${t('evo-node')}[data-state="exemplar"]`).count(), 6, 'strongly highlighted exemplars')
    await check(async () => (await page.locator(`${t('evo-node')}[data-state="match"]`).count()) >= 1, 'lightly highlighted matches')
    const dim = page.locator(`${t('evo-node')}[data-state="dim"]`).first()
    await eq(() => dim.evaluate(el => getComputedStyle(el).opacity), '1', 'dimmed nodes keep full opacity')
    await dim.focus(); await check(() => dim.evaluate(el => el === document.activeElement), 'dimmed nodes stay focusable')
    await check(async () => (await page.locator(t('evo-live')).innerText()).includes('Storyline step 4 of 7'), 'live region announces the beat')
    await shot(`${label}-03-beat-active`)
    await page.locator(t('evo-beat-next')).click(); await eq(() => params().get('beat'), 'shared-history', 'Next')
    await page.locator(t('evo-beat-prev')).click(); await eq(() => params().get('beat'), 'sparse-read', 'Prev')
    await page.locator(t('evo-beat-start')).click(); await eq(() => params().get('model'), 'deepseek-v32', '"Start with" selects the model')
    await eq(() => page.locator(`${t('evo-dossier')}`).getAttribute('data-model-id'), 'deepseek-v32', 'dossier follows')
    // The beat's primary link explains the mechanism it introduces (the Guide's family step for DSA, chapter 3
    // step 5); the Lab link stays as the secondary one.
    await eq(() => page.locator(t('evo-beat-explain')).getAttribute('href'), '#/architecture?tab=attention&lesson=3&step=5&m=dsa&from=deepseek-v32&back=model%3Ddeepseek-v32%26beat%3Dsparse-read', 'explain link (carries the tab state for the way back)')
    await check(async () => (await page.locator(t('evo-beat-explain')).innerText()).trim() === 'Explain · 讲解 →', 'explain link label')
    const lab = await page.locator(t('evo-beat-lab')).getAttribute('href')
    await check(/tab=attention/.test(lab) && /mechanism=mla/.test(lab) && /from=deepseek-v32/.test(lab) && !/[?&]model=/.test(lab), `lab link ${lab}`)
    await check(async () => (await page.locator(t('evo-beat-lab')).innerText()).trim() === 'Lab ↗', 'lab link label')
    await page.locator(`${t('evo-beat')}[data-beat-id="baseline"]`).click()
    await check(() => page.locator(t('evo-beat-prev')).isDisabled(), 'Prev is disabled on the first beat')
    await page.locator(`${t('evo-beat')}[data-beat-id="beyond-attention"]`).click()
    await check(() => page.locator(t('evo-beat-next')).isDisabled(), 'Next is disabled on the last beat')
    await eq(() => page.locator(t('evo-beat-lab')).count(), 0, 'no lab link where it does not apply')
    await eq(() => page.locator(t('evo-beat-explain')).count(), 0, 'and no explain link either')
    await page.locator(t('evo-beat-clear')).click(); await eq(() => params().get('beat'), null, 'Close clears the beat')
    await eq(() => page.locator(`${t('evo-node')}[data-state="dim"]`).count(), 0, 'no dimming without a beat')
  })

  await step(name('legacy links keep their meaning; unknown ids are ignored'), async () => {
    await goto('tab=evolution&model=deepseek-v41-flash')
    await eq(() => page.locator(t('evo-root')).getAttribute('data-view'), 'map', 'model= opens the map')
    await eq(() => page.locator(node('deepseek-v41-flash')).getAttribute('data-state'), 'selected', 'model= selects the node')
    await eq(() => page.locator(t('evo-dossier')).getAttribute('data-model-id'), 'deepseek-v41-flash', 'model= shows the dossier')
    await goto('tab=evolution&models=deepseek-v41-flash,qwen38-flash-next')
    await eq(() => page.locator(t('evo-root')).getAttribute('data-view'), 'list', 'models=a,b opens the list')
    await check(() => page.locator(`${t('evo-compare-sheet')}[open]`).isVisible(), 'models=a,b opens the comparison sheet')
    await eq(() => page.locator(`${t('evo-compare-sheet')} [role="columnheader"]`).count(), 3, 'sheet columns')
    await page.locator(t('evo-close-compare')).click()
    await eq(() => page.locator(`${t('evo-compare-sheet')}[open]`).count(), 0, 'sheet closes')
    await check(page.url().includes('tab=evolution') && params().get('evo') === 'list' && params().get('cmp') === null && params().get('models') === 'deepseek-v41-flash,qwen38-flash-next', `URL after closing a linked sheet: ${page.url()}`)
    await goto('tab=evolution&model=nope&models=nope,glm-5,alsonope&beat=nope&vendor=nope&feature=nope')
    await eq(() => page.locator(t('evo-root')).getAttribute('data-view'), 'map', 'unknown ids do not switch the view')
    await eq(() => page.locator(t('evo-dossier')).count(), 0, 'unknown model is ignored')
    await eq(() => page.locator(t('evo-compare-tray')).getAttribute('data-count'), '1', 'only the known compare id is kept')
    await eq(() => page.locator(t('evo-node')).count(), 30, 'map still renders')
  })

  await step(name('list view: search, URL-persisted provider / feature filters, empty state, grouping'), async () => {
    await goto('tab=evolution&evo=list')
    const rows = () => page.locator(t('evo-row')).count()
    await eq(() => rows(), 30, 'rows')
    const dates = await page.locator('.arch-evo-row-date').allInnerTexts()
    await check(dates[0].includes('Dec 2026'), `newest first: ${dates[0]}`)
    await page.getByLabel('Search models').fill('N-gram')
    await check(async () => { const hits = await rows(); return hits >= 1 && hits < 30 }, 'search narrows the list')
    await eq(() => params().get('q'), null, 'search text stays local')
    await page.getByLabel('Search models').fill('')
    const providers = await page.getByLabel('Provider', { exact: true }).locator('option').allInnerTexts()
    await eq(new Set(providers).size, providers.length, 'provider options are unique')
    await eq(providers.filter(p => p.includes('Qwen')).join(), 'Qwen', 'one Qwen'); await eq(providers.filter(p => p.includes('Z.ai')).join(), 'Z.ai', 'one Z.ai')
    await page.getByLabel('Provider', { exact: true }).selectOption('qwen')
    await eq(() => params().get('vendor'), 'qwen', 'vendor param'); await eq(() => rows(), 5, 'Qwen rows')
    await page.getByLabel('Architecture feature').selectOption('gdn')
    await eq(() => params().get('feature'), 'gdn', 'feature param'); await eq(() => rows(), 4, 'Qwen + GDN rows')
    await page.reload(); await page.waitForSelector(t('evo-list'))
    await eq(() => rows(), 4, 'filters survive a reload')
    await eq(() => page.getByLabel('Provider', { exact: true }).inputValue(), 'qwen', 'provider select after reload')
    await eq(() => page.getByLabel('Architecture feature').inputValue(), 'gdn', 'feature select after reload')
    const features = await page.getByLabel('Architecture feature').locator('option').evaluateAll(options => options.map(o => ({ value: o.value, text: o.textContent })))
    await check(features.filter(f => f.value !== 'all').every(f => /\(\d+\)$/.test(f.text)), 'every feature option carries a count')
    await check(!features.some(f => f.value === 'mha' || f.value === 'mqa'), 'unused terms are not offered')
    await page.getByLabel('Search models').fill('xyz-no-match')
    await check(() => page.locator(t('evo-empty')).isVisible(), 'empty state')
    await page.getByRole('button', { name: '清除筛选', exact: true }).click()
    await eq(() => rows(), 30, 'rows after clearing'); await eq(() => params().get('vendor'), null, 'vendor cleared'); await eq(() => params().get('feature'), null, 'feature cleared')
    await page.locator(t('evo-group-vendor')).click()
    await eq(() => page.locator(t('evo-vendor-group')).count(), 9, 'vendor groups'); await eq(() => rows(), 30, 'rows when grouped')
    await page.locator(t('evo-group-date')).click()
    await page.locator(`${row('glm-52')} ${t('evo-row-toggle')}`).click()
    await eq(() => params().get('model'), 'glm-52', 'row select sets model')
    await eq(() => page.locator(`${row('glm-52')} ${t('evo-dossier')}`).getAttribute('data-model-id'), 'glm-52', 'dossier opens inline under the row')
    await check(async () => (await page.locator(`${row('glm-52')} ${t('evo-row-toggle')}`).innerText()).includes('~IndexShare'), 'row badge')
    // Mechanism chips explain the mechanism (the Guide's family step); the inline dossier adds a "Lab ↗" chip per
    // mechanism as the secondary link.
    const chips = await page.locator(t('evo-mechanism-link')).allInnerTexts()
    await check(chips.length > 30 && chips.every(c => /Explain · 讲解 →$/.test(c.trim()) && !c.includes('3D')), 'mechanism chips read "Explain · 讲解 →"')
    const chipHrefs = await page.locator(t('evo-mechanism-link')).evaluateAll(links => links.map(el => el.getAttribute('href')))
    await check(chipHrefs.every(href => /^#\/architecture\?tab=attention&lesson=3&step=[2-7]&m=[a-z0-9]+&from=[a-z0-9-]+&back=[A-Za-z0-9%._-]+$/.test(href)), `chips link to a family step with m, from and the state to return to ${chipHrefs.find(href => !/lesson=3.*&back=/.test(href))}`)
    await eq(() => page.locator(`${row('glm-52')} .arch-evo-row-side ${t('evo-mechanism-lab')}`).count(), 0, 'compact rows carry the explain link only')
    const labChips = await page.locator(`${row('glm-52')} ${t('evo-dossier')} ${t('evo-mechanism-lab')}`).allInnerTexts()
    await check(labChips.length >= 1 && labChips.every(c => c.trim() === 'Lab ↗'), `the dossier keeps a "Lab ↗" link per mechanism ${JSON.stringify(labChips)}`)
    await eq(() => page.locator(`${row('glm-52')} ${t('evo-dossier')} ${t('evo-mechanism-lab')}`).first().getAttribute('href'), '#/architecture?tab=attention&mechanism=dsa&trace=2&frame=45&from=glm-52', 'dossier Lab link')
    await eq(() => page.locator('a[href*="huggingface.co/undefined"]').count(), 0, 'undefined weight links')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    const small = await smallestText(page); await check(small.size >= 12, `text below 12px: ${small.size}px in ${small.text}`)
    await page.locator(`${row('glm-52')} ${t('evo-row-toggle')}`).click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot(`${label}-04-list`)
  })

  await step(name('compare: tray, cap of three, sheet, differences only, Esc and Back'), async () => {
    await goto('tab=evolution&evo=list')
    const boxes = page.locator(t('evo-row-compare'))
    await boxes.nth(0).click()
    await eq(() => page.locator(t('evo-compare-tray')).getAttribute('data-count'), '1', 'tray after one pick')
    await check(() => page.locator(t('evo-open-compare')).isDisabled(), 'one model cannot be compared')
    await boxes.nth(1).click(); await boxes.nth(2).click()
    await check(() => boxes.nth(3).isDisabled(), 'a fourth model cannot be picked')
    await eq(() => page.locator(t('evo-tray-model')).count(), 3, 'tray models')
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2))
    await check(() => inViewport(page, t('evo-compare-tray')), 'tray is not visible mid-page')
    await page.locator(t('evo-tray-model')).nth(2).click()
    await eq(() => page.locator(t('evo-tray-model')).count(), 2, 'removing from the tray')
    await page.locator(t('evo-open-compare')).click()
    const sheet = page.locator(`${t('evo-compare-sheet')}[open]`)
    await check(() => sheet.isVisible(), 'sheet opens'); await eq(() => params().get('cmp'), '1', 'cmp param')
    const box = await sheet.boundingBox(); await check(Math.abs(box.x + box.width / 2 - 720) < 4, `sheet is centred (x=${box.x}, w=${box.width})`)
    await eq(() => sheet.locator(t('evo-compare-row')).count(), 12, 'sheet rows')
    const differing = await sheet.locator(`${t('evo-compare-row')}[data-differs="true"]`).count()
    await check(differing >= 1 && differing < 12, `differing rows ${differing}`)
    await check(async () => (await sheet.locator('.arch-evo-cmp-cell[data-differs="true"]').count()) >= 2, 'differing cells are marked')
    await check(async () => (await sheet.locator('.arch-evo-cmp-cell[data-differs="true"]').first().innerText()).includes('≠'), 'difference marked with a glyph, not only colour')
    await shot(`${label}-05-compare-sheet`)
    await sheet.locator(t('evo-diff-only')).click()
    await eq(() => sheet.locator(t('evo-compare-row')).count(), differing, 'differences only')
    await sheet.locator(t('evo-diff-only')).click()
    // A term popover inside the modal: it must be usable, and Esc closes it before the sheet.
    await sheet.locator(t('arch-term')).first().click()
    const popover = page.locator(t('arch-term-popover'))
    await check(() => popover.isVisible(), 'term popover inside the sheet')
    await check(() => popover.evaluate(el => !!el.closest('dialog')), 'popover is rendered inside the modal dialog')
    await page.keyboard.press('Escape')
    await eq(() => popover.count(), 0, 'Esc closes the popover'); await check(() => sheet.isVisible(), 'the sheet stays open after closing the popover')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('[data-testid="evo-compare-sheet"]').open)
    await eq(() => params().get('cmp'), null, 'Esc closes the sheet and clears cmp'); await eq(() => params().get('models').split(',').length, 2, 'picks survive closing')
    await page.locator(t('evo-open-compare')).click(); await check(() => sheet.isVisible(), 'sheet reopens')
    await page.goBack()
    await page.waitForFunction(() => !document.querySelector('[data-testid="evo-compare-sheet"]').open)
    await check(page.url().includes('tab=evolution') && params().get('evo') === 'list' && params().get('cmp') === null, `Back closes the sheet and stays on the tab: ${page.url()}`)
    await page.locator(t('evo-clear-compare')).click()
    await eq(() => page.locator(t('evo-compare-tray')).count(), 0, 'Clear empties the tray'); await eq(() => params().get('models'), null, 'models param cleared')
  })

  await step(name('term popover: open, Esc returns focus, outside click closes, one at a time'), async () => {
    await goto('tab=evolution&model=deepseek-v4-pro')
    const terms = page.locator(`${t('evo-dossier')} ${t('arch-term')}`)
    const popover = page.locator(t('arch-term-popover'))
    await terms.first().click()
    await check(() => popover.isVisible(), 'popover opens')
    await check(async () => (await popover.innerText()).length > 20, 'popover has an explanation')
    await eq(() => terms.first().getAttribute('aria-expanded'), 'true', 'aria-expanded')
    await page.keyboard.press('Escape')
    await eq(() => popover.count(), 0, 'Esc closes')
    await check(() => terms.first().evaluate(el => el === document.activeElement), 'focus returns to the term')
    await eq(() => params().get('model'), 'deepseek-v4-pro', 'Esc in a popover does not clear the map selection')
    await terms.first().click(); await terms.nth(1).click()
    await eq(() => popover.count(), 1, 'one popover at a time')
    await page.locator('.arch-evo-hero h2').click()
    await eq(() => popover.count(), 0, 'outside click closes')
    const concept = page.locator(`${t('evo-dossier')} ${t('arch-concept')}`).first()
    await concept.click(); await check(() => popover.isVisible(), 'concept popover'); await page.keyboard.press('Escape')
    await page.locator(`${t('arch-glossary')} > summary`).click()
    const glossary = await page.locator(t('arch-glossary')).innerText()
    await check(glossary.indexOf('Basics') !== -1 && glossary.indexOf('Basics') < glossary.indexOf('Architecture mechanisms'), 'glossary lists basics first')
    await eq(() => page.locator(`${t('arch-glossary')} a button`).count(), 0, 'no button nested in a glossary link')
  })

  await step(name('mechanism chip explains the mechanism (Guide family step, m + from), the dossier\'s Lab chip opens the Lab, and tab round trips restore state'), async () => {
    await goto('tab=evolution&evo=list&beat=moe&model=deepseek-v41-flash')
    // The primary chip: the Guide's family step for that mechanism (CSA2 → chapter 3, step 6).
    await page.locator(`${row('deepseek-v41-flash')} .arch-evo-row-side ${t('evo-mechanism-link')}`).first().click()
    await page.waitForSelector('[data-testid="attn-guide"][data-step-id="summaries"]')
    await eq(() => page.locator(t('attn-guide')).getAttribute('data-mechanism'), 'csa2', 'the chip\'s mechanism is selected in the family step')
    await eq(() => params().get('tab'), 'attention', 'tab'); await eq(() => params().get('from'), 'deepseek-v41-flash', 'from param')
    await eq(() => params().get('lesson'), '3', 'lesson'); await eq(() => params().get('step'), '6', 'step'); await eq(() => params().get('m'), 'csa2', 'm')
    for (const key of ['model', 'models', 'evo', 'beat', 'vendor', 'feature', 'cmp', 'mechanism']) await eq(() => params().get(key), null, `${key} must not leak into the attention tab`)
    // The family step links back to the model, and Back returns to the list as it was.
    // The family step's "← Back to <model>" returns to the tab's state as it was left — view, beat and model — and
    // so does the browser's Back.
    await eq(() => page.locator(t('attn-back-model')).getAttribute('href'), '#/architecture?tab=evolution&model=deepseek-v41-flash&evo=list&beat=moe', 'Back to the model, in the state the tab was left')
    await page.locator(t('attn-back-model')).click(); await page.waitForSelector(t('evo-root'))
    await eq(() => params().get('evo'), 'list', 'Back link: list view'); await eq(() => params().get('beat'), 'moe', 'Back link: beat'); await eq(() => params().get('model'), 'deepseek-v41-flash', 'Back link: model')
    for (const key of ['lesson', 'step', 'm', 'from', 'back']) await eq(() => params().get(key), null, `${key} must not leak into the evolution tab`)
    await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).getAttribute('data-beat-id'), 'moe', 'Back link: beat selected in the rail')
    await page.goBack(); await page.waitForSelector('[data-testid="attn-guide"][data-step-id="summaries"]')
    await page.goBack(); await page.waitForSelector(t('evo-root'))
    await eq(() => params().get('evo'), 'list', 'Back: list view'); await eq(() => params().get('beat'), 'moe', 'Back: beat'); await eq(() => params().get('model'), 'deepseek-v41-flash', 'Back: model')
    // The secondary chip in the dossier goes straight to the Lab.
    await page.locator(`${row('deepseek-v41-flash')} ${t('evo-dossier')} ${t('evo-mechanism-lab')}`).first().click()
    await page.getByLabel('Primary mechanism').waitFor()
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), 'csa2', 'lab mechanism')
    await eq(() => params().get('tab'), 'attention', 'tab'); await eq(() => params().get('from'), 'deepseek-v41-flash', 'from param')
    for (const key of ['model', 'models', 'evo', 'beat', 'vendor', 'feature', 'cmp']) await eq(() => params().get(key), null, `${key} must not leak into the attention tab`)
    await page.getByRole('tab', { name: '模型演进', exact: true }).click()
    await page.waitForSelector(t('evo-root'))
    await eq(() => params().get('evo'), 'list', 'evo restored'); await eq(() => params().get('beat'), 'moe', 'beat restored'); await eq(() => params().get('model'), 'deepseek-v41-flash', 'model restored')
    for (const key of ['mechanism', 'from', 'frame', 'trace']) await eq(() => params().get(key), null, `${key} must not leak into the evolution tab`)
    await eq(() => page.locator(`${row('deepseek-v41-flash')} ${t('evo-dossier')}`).count(), 1, 'dossier restored')
    await eq(() => page.locator(`${t('evo-beat')}[aria-pressed="true"]`).getAttribute('data-beat-id'), 'moe', 'beat restored in the rail')
    await page.getByRole('tab', { name: '注意力演进', exact: true }).click()
    await page.getByLabel('Primary mechanism').waitFor()
    await eq(() => page.getByLabel('Primary mechanism').inputValue(), 'csa2', 'attention state restored')
    await eq(() => params().get('model'), null, 'model does not leak on the way back')
  })

  await step(name('the map scrolls inside its own box below the fit width, with sticky lane headers'), async () => {
    await page.setViewportSize({ width: 900, height: 900 })
    await goto('tab=evolution')
    await eq(() => page.locator(t('evo-map')).getAttribute('data-density'), 'full', 'density at 900px')
    await eq(() => page.locator(t('evo-map')).getAttribute('data-fits'), 'false', 'map reports that it scrolls')
    const scroller = page.locator(t('evo-map-scroll'))
    await check(() => scroller.evaluate(el => el.scrollWidth > el.clientWidth + 20), 'map box does not scroll')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    const before = await page.locator('.arch-evo-lane-head').first().boundingBox()
    await scroller.evaluate(el => { el.scrollLeft = el.scrollWidth })
    const after = await page.locator('.arch-evo-lane-head').first().boundingBox()
    await check(Math.abs(before.x - after.x) < 1, 'lane headers are not sticky')
    const problems = await labelProblems(page); await eq(problems.overlaps.length, 0, 'overlapping labels at 900px'); await eq(problems.clipped.length, 0, `clipped labels at 900px ${problems.clipped}`)
    await page.setViewportSize({ width: 1440, height: 1000 })
  })

  await step(name('no console errors'), async () => { await eq(errors.length, 0, `errors ${JSON.stringify(errors.slice(0, 3))}`) })
  await context.close()
}

async function mobile(browser) {
  const { context, page, errors, goto, params, overflow, shot } = await open(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const name = text => `390×844 · ${text}`
  /** Interactive elements inside the evolution root that are shorter than a 40px touch target. */
  const smallTargets = selector => page.evaluate(sel => [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length && el.getBoundingClientRect().height < 39.5).map(el => `${el.className}: ${el.textContent.trim().slice(0, 24)} (${Math.round(el.getBoundingClientRect().height)}px)`).slice(0, 5), selector)

  await step(name('map view: compact dots, lane buttons, grouped list with inline dossier'), async () => {
    await goto('tab=evolution')
    await eq(() => page.locator(t('evo-map')).getAttribute('data-density'), 'dots', 'map density')
    await eq(() => page.locator(t('evo-node')).count(), 0, 'no labelled nodes in the compact map')
    await eq(() => page.locator('.arch-evo-dot').count(), 30, 'dots')
    await eq(() => page.locator(t('evo-lane')).count(), 9, 'lane buttons')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    await check(() => page.locator(t('evo-map-scroll')).evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'compact map scrolls sideways')
    await eq(() => page.locator(t('evo-list')).getAttribute('data-variant'), 'companion', 'labelled content is the grouped list')
    await eq(() => page.locator(t('evo-vendor-group')).count(), 9, 'vendor groups'); await eq(() => page.locator(t('evo-row')).count(), 30, 'rows')
    await shot('390-06-map', page)
    await page.locator(`${t('evo-lane')}[data-lane-id="qwen"]`).click()
    await check(() => page.evaluate(() => { const r = document.getElementById('evo-vendor-qwen').getBoundingClientRect(); return r.top >= -2 && r.top < 300 }), 'lane button scrolls to its vendor group')
    await page.locator(`${t('evo-lane')}[data-lane-id="other"]`).click()
    await check(() => page.evaluate(() => { const r = document.getElementById('evo-vendor-meta').getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0 }), '"Other vendors" scrolls to the single-entry vendor')
    await page.locator(`${t('evo-row')}[data-model-id="qwen35-397b"] ${t('evo-row-toggle')}`).click()
    await eq(() => params().get('model'), 'qwen35-397b', 'row tap selects')
    await eq(() => page.locator(`${t('evo-row')}[data-model-id="qwen35-397b"] ${t('evo-dossier')}`).count(), 1, 'dossier opens inline under the tapped row')
    await eq(() => page.locator(t('evo-dossier-slot')).count(), 0, 'no detached dossier slot on mobile')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally with a dossier open')
    const small = await smallestText(page); await check(small.size >= 12, `text below 12px: ${small.size}px in ${small.text}`)
    const lineage = page.locator(`${row('qwen35-397b')} ${t('evo-lineage')}`)
    await eq(() => lineage.locator(`.arch-evo-lineage-chain ${t('evo-lineage-step')}`).count(), 4, 'lineage steps in the inline dossier')
    await check(async () => (await lineage.evaluate(el => el.scrollWidth - el.clientWidth)) <= 1, 'lineage strip does not wrap cleanly')
    await page.evaluate(() => document.querySelector('[data-testid="evo-dossier"]').scrollIntoView({ block: 'start' }))
    await shot('390-09-dossier-lineage', page)
    await page.locator(`${row('qwen35-397b')} ${t('evo-provenance')} > summary`).scrollIntoViewIfNeeded()
    const targets = await smallTargets('.arch-evo-lane-button, .arch-evo-beat, .arch-evo-views button, .arch-evo-row-toggle, .arch-evo-check, .arch-evo-mech, .arch-evo-button, .arch-evo-pill, .arch-evo-lineage-step, .arch-evo select, .arch-evo-provenance > summary, .arch-evo-axis-rest > summary, .arch-glossary > summary')
    await eq(targets.length, 0, `touch targets under 40px ${JSON.stringify(targets)}`)
    await page.locator(`${t('evo-beat')}[data-beat-id="fixed-state"]`).click()
    await eq(() => page.locator('.arch-evo-dot[data-state="exemplar"], .arch-evo-dot[data-state="selected"]').count(), 5, 'beat highlights dots (one of them is the selected model)')
    await eq(() => page.locator(`${t('evo-row')}[data-beat-role="exemplar"]`).count(), 5, 'beat marks rows')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally with a beat open')
  })

  await step(name('list view: filters, tray above the tab bar, stacked sheet, bottom-sheet popover'), async () => {
    await goto('tab=evolution&evo=list')
    await eq(() => page.locator(t('evo-list')).getAttribute('data-grouping'), 'vendor', 'grouped by vendor by default on mobile')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally')
    await page.getByLabel('Provider', { exact: true }).selectOption('zai'); await eq(() => page.locator(t('evo-row')).count(), 5, 'filtered rows')
    await page.locator(t('evo-row-compare')).nth(0).click(); await page.locator(t('evo-row-compare')).nth(1).click()
    const tray = await page.locator(t('evo-compare-tray')).boundingBox()
    const bar = await page.locator('nav.fixed').last().boundingBox()
    await check(tray.y + tray.height <= bar.y + 1, `tray (bottom ${tray.y + tray.height}) is covered by the tab bar (top ${bar.y})`)
    await shot('390-07-list', page)
    await page.locator(t('evo-open-compare')).click()
    const sheet = page.locator(`${t('evo-compare-sheet')}[open]`)
    await check(() => sheet.isVisible(), 'sheet opens')
    await check(async () => !(await sheet.locator('.arch-evo-cmp-row.is-head').isVisible()), 'wide table header is hidden: rows stack per axis')
    await check(() => sheet.locator('.arch-evo-cmp-model').first().isVisible(), 'each stacked cell names its model')
    await check(() => sheet.evaluate(el => el.querySelector('.arch-evo-cmp').scrollWidth <= el.querySelector('.arch-evo-cmp').clientWidth + 1), 'stacked sheet scrolls sideways')
    await shot('390-08-compare-sheet', page)
    await sheet.locator(t('arch-term')).first().click()
    const pop = await page.locator(t('arch-term-popover')).boundingBox()
    await check(pop.width >= 388 && Math.abs(pop.y + pop.height - 844) < 2, `popover is a bottom sheet (${JSON.stringify(pop)})`)
    await page.keyboard.press('Escape'); await page.locator(t('evo-close-compare')).click()
    await eq(() => page.locator(`${t('evo-compare-sheet')}[open]`).count(), 0, 'sheet closes')
    await check(async () => (await overflow()) <= 0, 'page overflows horizontally after the sheet')
    const controls = await smallTargets('.arch-evo select, .arch-evo input[type="search"], .arch-evo-grouping button, .arch-glossary > summary')
    await eq(controls.length, 0, `filter controls under 40px ${JSON.stringify(controls)}`)
    const small = await smallestText(page); await check(small.size >= 12, `text below 12px: ${small.size}px in ${small.text}`)
  })

  await step(name('no console errors'), async () => { await eq(errors.length, 0, `errors ${JSON.stringify(errors.slice(0, 3))}`) })
  await context.close()
}

const browser = await chromium.launch({ headless: !args.includes('--headed'), args: ['--use-mock-keychain'] })
try {
  await desktop(browser, '1440', {})
  await mobile(browser)
  // The owner's real setup: Reduce Motion on. Everything must work without any transition.
  await desktop(browser, 'reduced-motion', { reducedMotion: 'reduce' })
  const { context, page, goto } = await open(browser, { reducedMotion: 'reduce' })
  await step('reduced-motion · no element of the tab keeps a transition or animation', async () => {
    await goto('tab=evolution&model=kimi-k3&beat=fixed-state')
    const moving = await page.evaluate(() => [...document.querySelectorAll('[data-testid="evo-root"] *')].filter(el => { const s = getComputedStyle(el); return parseFloat(s.transitionDuration) > 0 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) }).length)
    await eq(moving, 0, 'elements with a transition or animation')
  })
  await context.close()
} finally {
  await browser.close()
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length} / ${results.length} steps passed against ${base}`)
for (const f of failed) console.log(`  FAILED ${f.name}: ${f.error}`)
process.exit(failed.length ? 1 : 0)
