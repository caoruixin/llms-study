import { lazy, Suspense, useEffect, useRef } from 'react'
import SegmentedTabs from '../components/ui/SegmentedTabs'
import TransformerDiagram from '../components/TransformerDiagram'
import ModelEvolution from '../components/ModelEvolution'
import { Link, useSearchParams } from 'react-router-dom'
import { ATTENTION_EVOLUTION, ATTENTION_SUMMARY } from '../data/attention'
import { familyHref } from '../lib/attention/families'
import { Glossary } from '../components/architecture/Term'
// The Attention tab is one lazy chunk (Guide | Lab switch + the Guided lesson); the Lab itself is a second lazy chunk inside it.
const AttentionTab = lazy(() => import('../components/architecture/attention/AttentionTab'))
import { isPromoExpired, PRICING, PRICING_NOTES, PRICING_VERIFIED_ON } from '../data/pricing'
import type { PriceRow } from '../data/types'
import { paramsForTab, tabFromParams, type ArchitectureTab } from '../lib/architectureUrl'
import { switchMode } from '../lib/attention/routeState'

// Tab ids and the query params each tab owns live in src/lib/architectureUrl.ts.
const TABS: readonly { id: ArchitectureTab; label: string }[] = [
  { id: 'transformer', label: '经典 Transformer' },
  { id: 'evolution', label: '模型演进' },
  { id: 'attention', label: '注意力演进' },
  { id: 'pricing', label: '模型 API 横评' },
]

type TabId = ArchitectureTab

// 价目表数字格式化：表格行与卡片共用，避免公式双份
function fmtPrice(currency: 'USD' | 'RMB', v: number | null) {
  const cur = currency === 'USD' ? '$' : '¥'
  return v === null ? 'N/A' : `${cur}${v}`
}
function fmtContextK(k: number | null) {
  return k === null ? 'N/A' : k >= 1000 ? `${Math.round(k / 1000)}M` : `${k}K`
}
function fmtMaxOutputK(k: number | null) {
  return k === null ? 'N/A' : `${k}K`
}

// 每行价格来源标注：桌面表与移动卡片共用（modelId 超链之外的显式来源入口）
function SourceLink({ p }: { p: PriceRow }) {
  return (
    <a
      href={p.sourceUrl}
      target="_blank"
      rel="noreferrer"
      className="mt-0.5 block text-[11px] text-dim underline underline-offset-2 hover:text-accent"
    >
      来源 · {p.asOf} ↗
    </a>
  )
}

// 脚注「数据时点」从数据派生，避免与行内 asOf 漂移
const MAX_AS_OF = PRICING.reduce((m, p) => (p.asOf > m ? p.asOf : m), PRICING[0].asOf)

export default function ArchitecturePage() {
  const [params, setParams] = useSearchParams()
  const tab: TabId = tabFromParams(params)
  // Per-tab memory of the params each tab owns. It follows the URL (so <Link> navigations are covered too);
  // switching tabs drops the other tab's params and restores the target tab's last state.
  const memory = useRef<Partial<Record<TabId, URLSearchParams>>>({})
  useEffect(() => { memory.current[tab] = paramsForTab(params, tab) }, [params, tab])
  const setTab = (next: TabId) => {
    memory.current[tab] = paramsForTab(params, tab)
    setParams(paramsForTab(params, next, memory.current[next]))
  }
  // The reference table below the tab opens a mechanism in the Lab, whichever mode is showing (`mode=lab`).
  const openMechanism = (id: string) => {
    setParams(p => { const next = paramsForTab(p, 'attention'); next.set('mechanism', id); return switchMode(next, 'lab') })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  return (
    <div className="space-y-5">
      <SegmentedTabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === 'transformer' && <TransformerDiagram />}
      {tab === 'evolution' && <ModelEvolution />}

      {tab === 'attention' && (
        <div className="space-y-4">
          <Suspense fallback={<div className="arch-box">Loading Attention…</div>}><AttentionTab /></Suspense>
          <h3 className="pt-5 text-lg font-semibold">Attention reference · 机制速查</h3>
          <div className="rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm leading-relaxed">
            {ATTENTION_SUMMARY}
          </div>
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-panel shadow-sm md:block">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-panel-2 text-left text-xs text-dim">
                <tr>
                  <th className="px-4 py-3">机制</th>
                  <th className="px-4 py-3">原理一句话</th>
                  <th className="px-4 py-3">KV cache 代价</th>
                  <th className="px-4 py-3">代表模型</th>
                </tr>
              </thead>
              <tbody>
                {ATTENTION_EVOLUTION.map((a, i) => (
                  <tr key={a.id} className={i % 2 ? '' : 'bg-panel-2/60'}>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap text-accent">
                      <button onClick={() => openMechanism(a.id)} className="text-left hover:underline">{a.name}<span className="block text-xs font-normal">Open lab ↗</span></button>
                      {/* The Guide's family step for this mechanism (chapter 3). */}
                      <Link to={familyHref(a.id)} data-testid="attn-reference-explain" data-mechanism={a.id} className="block text-xs font-normal hover:underline">Explain · 讲解 →</Link>
                    </td>
                    <td className="px-4 py-3 leading-relaxed">{a.mechanism}</td>
                    <td className="px-4 py-3 leading-relaxed text-dim">{a.kvCost}</td>
                    <td className="px-4 py-3 text-dim">{a.models}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {ATTENTION_EVOLUTION.map((a) => (
              <div key={a.id} className="rounded-xl border border-line bg-panel p-4">
                <div className="font-semibold text-accent">
                  <button onClick={() => openMechanism(a.id)} className="text-left hover:underline">{a.name} <span className="text-xs font-normal">Open lab ↗</span></button>
                  <Link to={familyHref(a.id)} data-testid="attn-reference-explain" data-mechanism={a.id} className="ml-3 inline-flex min-h-10 items-center text-xs font-normal hover:underline">Explain · 讲解 →</Link>
                </div>
                <div className="mt-3 space-y-2">
                  <div>
                    <div className="text-xs text-dim">原理一句话</div>
                    <p className="leading-relaxed">{a.mechanism}</p>
                  </div>
                  <div>
                    <div className="text-xs text-dim">KV cache 代价</div>
                    <p className="leading-relaxed text-dim">{a.kvCost}</p>
                  </div>
                  <div>
                    <div className="text-xs text-dim">代表模型</div>
                    <p className="text-dim">{a.models}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Glossary />
        </div>
      )}

      {tab === 'pricing' && (
        <div className="space-y-4">
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-panel shadow-sm md:block">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-panel-2 text-left text-xs text-dim">
                <tr>
                  <th className="px-3 py-3">Provider / 模型 ID</th>
                  <th className="px-3 py-3 text-right">输入 /MTok</th>
                  <th className="px-3 py-3 text-right">输出 /MTok</th>
                  <th className="px-3 py-3 text-right">缓存命中</th>
                  <th className="px-3 py-3 text-right">上下文</th>
                  <th className="px-3 py-3 text-right">最大输出</th>
                  <th className="px-3 py-3">实用上下文</th>
                  <th className="px-3 py-3">开源</th>
                  <th className="px-3 py-3">备注</th>
                </tr>
              </thead>
              <tbody>
                {PRICING.map((p, i) => (
                  <tr key={`${p.provider}-${p.modelId}-${i}`} className={i % 2 ? '' : 'bg-panel-2/60'}>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="text-xs text-dim">{p.provider}</div>
                      <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="font-mono font-semibold text-accent hover:underline">
                        {p.modelId}
                      </a>
                      <SourceLink p={p} />
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{fmtPrice(p.currency, p.inputPerMTok)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtPrice(p.currency, p.outputPerMTok)}</td>
                    <td className="px-3 py-3 text-right font-mono text-ok">{fmtPrice(p.currency, p.cachedInputPerMTok)}</td>
                    <td className="px-3 py-3 text-right">{fmtContextK(p.contextK)}</td>
                    <td className="px-3 py-3 text-right">{fmtMaxOutputK(p.maxOutputK)}</td>
                    <td className="px-3 py-3 text-xs text-dim">{p.practicalContextNote ?? 'N/A'}</td>
                    <td className="px-3 py-3">{p.openWeights ? <span className="text-ok">✓</span> : <span className="text-dim">—</span>}</td>
                    <td className="max-w-64 px-3 py-3 text-xs leading-relaxed text-dim">
                      {p.notes}
                      {isPromoExpired(p.validUntil) && (
                        <span className="ml-1 font-semibold text-warn">限时价已过期，现价见来源 ↗</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {PRICING.map((p, i) => (
              <div key={`${p.provider}-${p.modelId}-${i}`} className="rounded-xl border border-line bg-panel p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-dim">{p.provider}</div>
                    <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="font-mono font-semibold text-accent hover:underline">
                      {p.modelId}
                    </a>
                    <SourceLink p={p} />
                  </div>
                  {p.openWeights && (
                    <span className="shrink-0 rounded bg-ok/15 px-1.5 py-0.5 text-xs font-semibold text-ok">开源 ✓</span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div>
                    <div className="text-xs text-dim">输入 /MTok</div>
                    <div className="font-mono">{fmtPrice(p.currency, p.inputPerMTok)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-dim">输出 /MTok</div>
                    <div className="font-mono">{fmtPrice(p.currency, p.outputPerMTok)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-dim">缓存命中</div>
                    <div className="font-mono text-ok">{fmtPrice(p.currency, p.cachedInputPerMTok)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-dim">上下文</div>
                    <div className="font-mono">{fmtContextK(p.contextK)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-dim">最大输出</div>
                    <div className="font-mono">{fmtMaxOutputK(p.maxOutputK)}</div>
                  </div>
                </div>
                <div className="mt-3 space-y-1 text-xs text-dim">
                  <p>实用上下文：{p.practicalContextNote ?? 'N/A'}</p>
                  <p className="leading-relaxed">
                    {p.notes}
                    {isPromoExpired(p.validUntil) && (
                      <span className="ml-1 font-semibold text-warn">限时价已过期，现价见来源 ↗</span>
                    )}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-line bg-panel shadow-sm p-5">
            <h3 className="mb-2 text-sm font-semibold text-warn">售前速记（长上下文 / Batch / 缓存）</h3>
            <ul className="list-inside list-disc space-y-1.5 text-sm leading-relaxed text-dim">
              {PRICING_NOTES.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-dim">
              数据时点 {MAX_AS_OF}，核对于 {PRICING_VERIFIED_ON}，均来自各家官方定价页（每行「来源」可跳转）；价格月月变，报价前务必再核对。
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
