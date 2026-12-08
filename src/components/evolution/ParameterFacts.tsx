import { Concept } from '../architecture/Term'
import type { ArchitectureModel } from '../../data/architectureTypes'
import { parameterFacts } from '../../lib/evolution/parameterFacts'

/** Only the parameter figures a source states, each with what it means, plus active / total bars where both exist. */
export default function ParameterFacts({ model }: { model: ArchitectureModel }) {
  const facts = parameterFacts(model)
  return (
    <section className="arch-evo-section" aria-label="Parameters" data-testid="evo-parameters">
      <h4 className="arch-evo-h4">
        Parameters <span>只列官方披露的口径；<Concept id="total-active">total vs active</Concept> 是两回事</span>
      </h4>
      {facts.cells.length === 0 ? (
        <p className="arch-evo-empty-note">The model card lists no parameter counts · 模型卡没有列出参数量，这里不从前代或第三方推算。</p>
      ) : (
        <dl className="arch-evo-params">
          {facts.cells.map(cell => (
            <div key={cell.key} data-param={cell.key}>
              <dt>{cell.label}</dt>
              <dd>{cell.display}</dd>
              <p>{cell.explain}</p>
            </div>
          ))}
        </dl>
      )}
      {facts.ratios.map(r => (
        <div key={r.key} className="arch-evo-ratio" data-testid="evo-param-ratio">
          <span>
            {r.label} / Total <b>{r.display}</b>
          </span>
          <span className="arch-evo-ratio-bar" role="img" aria-label={`${r.label}: ${r.display}`}>
            <i style={{ width: `${Math.max(1.5, r.ratio * 100)}%` }} />
          </span>
        </div>
      ))}
      {facts.note && <p className="arch-evo-note">{facts.note}</p>}
      {facts.variants.length > 0 && <p className="arch-evo-note">Variants · {facts.variants.join('；')}</p>}
    </section>
  )
}
