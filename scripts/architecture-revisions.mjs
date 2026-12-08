#!/usr/bin/env node
// Read-only helper for the Architecture Atlas evidence checklist (docs/architecture-lab.md).
// Prints what the Hugging Face API says about official weight repositories so a maintainer can pin
// `src/data/architectureRevisions.ts` and then read README / config.json / LICENSE at that exact commit.
//
//   node scripts/architecture-revisions.mjs deepseek-ai/DeepSeek-V4.1-Flash Qwen/Qwen3.8-Flash-Next
//   node scripts/architecture-revisions.mjs --org zai-org --since 2026-09-01      # list an organization
//   node scripts/architecture-revisions.mjs --commits Qwen/Qwen3.8-Flash-Next     # + first weights commit
//   node scripts/architecture-revisions.mjs --json <repo…>                        # machine-readable
//
// Options: --endpoint https://hf-mirror.com (READ verification only; record that a mirror was used),
// HF_TOKEN env var (optional, only sent as a Bearer header to the endpoint, never printed).
// It never writes files, never downloads weights and never edits the catalog: upload / modification
// timestamps are NOT release dates, and a licence tag of `other` still requires opening the LICENSE file.

const args = process.argv.slice(2)
const flag = name => { const i = args.indexOf(name); if (i < 0) return undefined; const [, value] = args.splice(i, 2); return value ?? '' }
const bool = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true }
const endpoint = (flag('--endpoint') ?? process.env.HF_ENDPOINT ?? 'https://huggingface.co').replace(/\/$/, '')
const org = flag('--org'), since = flag('--since'), limit = Number(flag('--limit') ?? 100)
const asJson = bool('--json'), withCommits = bool('--commits'), help = bool('--help') || bool('-h')
const repos = args.filter(a => !a.startsWith('-'))
const WEIGHT_FILE = /\.(safetensors|bin|gguf|pt|pth|ckpt|onnx|npz)$/i

if (help || (!org && !repos.length)) {
  console.log('Usage: node scripts/architecture-revisions.mjs [--endpoint URL] [--json] [--commits] <org/repo>…\n       node scripts/architecture-revisions.mjs --org <organization> [--since YYYY-MM-DD] [--limit N]')
  process.exit(help ? 0 : 1)
}

const headers = { 'user-agent': 'llms-study-architecture-revisions/1 (read-only)' }
if (process.env.HF_TOKEN) headers.authorization = `Bearer ${process.env.HF_TOKEN}`

async function api(path) {
  const response = await fetch(`${endpoint}${path}`, { headers, signal: AbortSignal.timeout(30_000) })
  const text = await response.text()
  let body
  try { body = JSON.parse(text) } catch { body = undefined }
  return { status: response.status, ok: response.ok, body, link: response.headers.get('link') }
}
const encode = repo => repo.split('/').map(encodeURIComponent).join('/')

async function inspect(repo) {
  const id = encode(repo)
  const [model, revision, tree] = await Promise.all([api(`/api/models/${id}`), api(`/api/models/${id}/revision/main`), api(`/api/models/${id}/tree/main`)])
  if (!model.ok) return { repo, exists: false, status: model.status, error: model.body?.error ?? 'not readable' }
  const m = model.body, files = Array.isArray(tree.body) ? tree.body : []
  const siblings = (revision.body?.siblings ?? m.siblings ?? []).map(s => s.rfilename)
  const licenseTag = (m.tags ?? []).find(t => t.startsWith('license:'))?.slice('license:'.length) ?? m.cardData?.license ?? null
  const result = {
    repo: m.id, exists: true, author: m.author, private: m.private, gated: m.gated, disabled: m.disabled,
    sha: revision.body?.sha ?? m.sha, apiSha: m.sha, lastModified: m.lastModified, createdAt: m.createdAt,
    licenseTag, licenseName: m.cardData?.license_name ?? null, licenseLink: m.cardData?.license_link ?? null,
    pipeline: m.pipeline_tag ?? null, library: m.library_name ?? null, baseModel: m.cardData?.base_model ?? null,
    weightFiles: siblings.filter(f => WEIGHT_FILE.test(f)).length, totalFiles: siblings.length,
    treeReadable: tree.ok, topLevel: files.map(f => `${f.type === 'directory' ? `${f.path}/` : f.path}${f.type === 'file' && f.size > 1e6 ? ` (${(f.size / 1e9).toFixed(2)} GB)` : ''}`),
    licenseFiles: siblings.filter(f => /^(LICENSE|LICENCE|NOTICE|USE_POLICY)/i.test(f)),
  }
  if (withCommits) result.commits = await commits(id)
  return result
}

// Oldest-first commit list, with the first commit whose title mentions weights. The API only returns titles,
// so "first weights commit" is a hint to confirm on the repository's commit page, not a release date by itself.
async function commits(id) {
  const all = []
  for (let page = 0; page < 20; page++) {
    const r = await api(`/api/models/${id}/commits/main?p=${page}`)
    if (!r.ok || !Array.isArray(r.body) || !r.body.length) break
    all.push(...r.body.map(c => ({ sha: c.id, date: c.date, title: c.title })))
    if (r.body.length < 50) break
  }
  all.reverse()
  return { count: all.length, first: all[0] ?? null, last: all.at(-1) ?? null, all }
}

function print(r) {
  if (!r.exists) { console.log(`\n✗ ${r.repo}\n  not readable · HTTP ${r.status} · ${r.error}${r.status === 401 || r.status === 403 ? ' (gated or private: do not profile without reading the files)' : ''}`); return }
  console.log(`\n✓ ${r.repo}`)
  console.log(`  sha           ${r.sha}${r.apiSha && r.apiSha !== r.sha ? `  (model API reports ${r.apiSha})` : ''}`)
  console.log(`  lastModified  ${r.lastModified}   createdAt ${r.createdAt ?? '—'}   (neither is a release date)`)
  console.log(`  licence tag   ${r.licenseTag ?? '— none —'}${r.licenseName ? ` · name ${r.licenseName}` : ''}${r.licenseLink ? ` · ${r.licenseLink}` : ''}${r.licenseTag === 'other' ? '   ← open the LICENSE file' : ''}`)
  console.log(`  gated ${r.gated}   private ${r.private}   disabled ${r.disabled}   pipeline ${r.pipeline ?? '—'}   library ${r.library ?? '—'}${r.baseModel ? `   base_model ${[].concat(r.baseModel).join(', ')}` : ''}`)
  console.log(`  weight files  ${r.weightFiles} of ${r.totalFiles} files${r.weightFiles ? '' : '   ← NO weight files: fails the inclusion gate'}   licence files: ${r.licenseFiles.join(', ') || '— none —'}`)
  console.log(`  top level     ${r.treeReadable ? r.topLevel.join(', ') : 'tree not readable'}`)
  console.log(`  pinned card   ${endpoint}/${r.repo}/raw/${r.sha}/README.md`)
  if (r.commits) {
    console.log(`  commits       ${r.commits.count} · first ${r.commits.first?.date} · last ${r.commits.last?.date}`)
    for (const c of r.commits.all) console.log(`    ${c.date}  ${c.sha.slice(0, 12)}  ${c.title}`)
  }
}

async function listOrg() {
  const r = await api(`/api/models?author=${encodeURIComponent(org)}&sort=createdAt&direction=-1&limit=${limit}&full=false`)
  if (!r.ok || !Array.isArray(r.body)) { console.error(`Cannot list ${org}: HTTP ${r.status}`); process.exit(2) }
  const rows = r.body.filter(m => !since || (m.createdAt ?? '') >= since).map(m => ({ repo: m.id, createdAt: m.createdAt, pipeline: m.pipeline_tag ?? null, gated: m.gated ?? false, license: (m.tags ?? []).find(t => t.startsWith('license:'))?.slice(8) ?? null }))
  if (asJson) console.log(JSON.stringify(rows, null, 2))
  else { console.log(`${org} · ${rows.length} repositories${since ? ` created since ${since}` : ''} (newest first; createdAt is not a release date)`); for (const m of rows) console.log(`  ${m.createdAt?.slice(0, 10)}  ${m.repo}  [${m.pipeline ?? '—'}]  ${m.license ?? '—'}${m.gated ? '  gated' : ''}`) }
}

try {
  if (org) await listOrg()
  if (repos.length) {
    const results = await Promise.all(repos.map(repo => inspect(repo).catch(e => ({ repo, exists: false, status: 0, error: e.cause?.code ?? e.message }))))
    if (asJson) console.log(JSON.stringify(results, null, 2))
    else { console.log(`Endpoint ${endpoint}${process.env.HF_TOKEN ? ' · authenticated' : ' · anonymous'} · ${new Date().toISOString()}`); results.forEach(print) }
    if (results.some(r => !r.exists)) process.exitCode = 3
  }
} catch (e) {
  console.error(`Request failed: ${e.cause?.code ?? e.message}. If huggingface.co is unreachable, retry with --endpoint https://hf-mirror.com for READ verification only.`)
  process.exit(2)
}
