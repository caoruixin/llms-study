import { TermLabel } from '../architecture/Term'
import type { ArchitectureModel } from '../../data/architectureTypes'

/** The model's stack as numbered steps. Each step is a self-contained box, so a wrapped row never dangles an arrow. */
export default function ArchitectureStrip({ model }: { model: ArchitectureModel }) {
  return (
    <section className="arch-evo-section" aria-label="Overall architecture">
      <h4 className="arch-evo-h4">
        How a token flows through this model <span>一个 token 怎么走</span>
      </h4>
      <ol className="arch-evo-strip" data-testid="evo-strip">
        {model.topology.map((node, i) => (
          <li key={i} className="arch-evo-strip-node">
            <span className="arch-evo-strip-step">
              <b>{i + 1}</b>
              {i < model.topology.length - 1 ? <i aria-hidden="true">→</i> : <i aria-hidden="true">■</i>}
            </span>
            <strong>{node.label}</strong>
            <p>{node.detail}</p>
            {node.term && (
              <small>
                <TermLabel id={node.term} full />
              </small>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
