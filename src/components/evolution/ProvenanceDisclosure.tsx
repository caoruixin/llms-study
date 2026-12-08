import type { ArchitectureModel, BenchmarkEvidence } from '../../data/architectureTypes'
import { formatReleased } from '../../lib/evolution/releaseDate'

const KIND: Record<BenchmarkEvidence['kind'], string> = {
  model: 'Whole-model result · 整模型',
  ablation: 'Module ablation · 模块消融',
  runtime: 'Runtime result · 运行时',
  architecture: 'Architecture measurement · 架构测量',
}

/** Everything about provenance in one place, collapsed by default: evidence, pinned revision, sources, licence. */
export default function ProvenanceDisclosure({ model }: { model: ArchitectureModel }) {
  const evidence = model.evidence.slice(0, 3)
  return (
    <details className="arch-evo-provenance" data-testid="evo-provenance">
      <summary>
        Evidence &amp; sources <span>证据与来源</span>
        <small>
          {evidence.length} official result{evidence.length === 1 ? '' : 's'} · {model.sources.length} sources · verified {model.verifiedOn}
        </small>
      </summary>
      <div className="arch-evo-provenance-body">
        <section aria-label={`${model.name} official evidence`}>
          <h5>
            Official evidence <span>官方结果与测试条件</span>
          </h5>
          <p className="arch-evo-helper">不同测试口径分开读。整模型结果里混着数据、训练和架构的共同影响；没有消融证据时，不归因到单个模块。</p>
          {evidence.length === 0 && <p className="arch-evo-note">这个条目没有录入可完整追溯的量化结果；官方评测入口见下面的 Sources。</p>}
          <div className="arch-evo-evidence-grid">
            {evidence.map(e => {
              const source = model.sources.find(s => s.id === e.sourceId)
              return (
                <article key={e.id} className="arch-evo-evidence" data-testid="evo-evidence">
                  <small>{KIND[e.kind]}</small>
                  <div className="arch-evo-evidence-value">
                    {e.value} <span>{e.unit}</span>
                  </div>
                  <strong>{e.metric}</strong>
                  <p>
                    Baseline · {e.baseline}
                    {e.baselineValue !== undefined ? ` (${e.baselineValue} ${e.unit})` : ''}
                  </p>
                  <p>{e.conditions}</p>
                  {source && (
                    <>
                      <a href={source.url} target="_blank" rel="noreferrer">
                        {source.title} ↗
                      </a>
                      <small>
                        {e.locator} · {source.locator} · 核验 {source.verifiedOn}
                      </small>
                    </>
                  )}
                </article>
              )
            })}
          </div>
        </section>
        <section>
          <h5>
            Sources <span>来源位置与最后核验</span>
          </h5>
          <ul className="arch-evo-sources">
            {model.sources.map(s => (
              <li key={s.id}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title} ↗
                </a>
                <span>
                  {s.locator} · {s.verifiedOn}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <dl className="arch-evo-facts">
          <div>
            <dt>Weights revision</dt>
            <dd>
              <code>{model.weightsRevision?.slice(0, 12) ?? '未披露'}</code> · 模型卡与配置链接固定到这个核验版本
            </dd>
          </div>
          <div>
            <dt>License</dt>
            <dd>{model.license}</dd>
          </div>
          <div>
            <dt>Release</dt>
            <dd>
              {formatReleased(model.released)}
              {model.releaseNote ? ` · ${model.releaseNote}` : ''}
            </dd>
          </div>
          <div>
            <dt>Verified</dt>
            <dd>{model.verifiedOn}</dd>
          </div>
          <div>
            <dt>Weights</dt>
            <dd>
              <a href={model.weightsUrl} target="_blank" rel="noreferrer">
                Official weights ↗
              </a>
            </dd>
          </div>
        </dl>
      </div>
    </details>
  )
}
