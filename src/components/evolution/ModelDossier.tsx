import { useState } from 'react'
import { getArchitectureModel, parameterLabel } from '../../data/architectureModels'
import type { ArchitectureModel } from '../../data/architectureTypes'
import { MAX_COMPARE } from '../../lib/architectureUrl'
import { defaultBaselineKind, type BaselineKind } from '../../lib/evolution/axisDiff'
import { formatReleased } from '../../lib/evolution/releaseDate'
import { beatsForModel } from '../../lib/evolution/storyline'
import { STORY_BEATS } from '../../data/evolutionStoryline'
import ArchitectureStrip from './ArchitectureStrip'
import LineageStrip from './LineageStrip'
import AxisDiffList from './AxisDiffList'
import ParameterFacts from './ParameterFacts'
import ProvenanceDisclosure from './ProvenanceDisclosure'
import { EDGE_KIND_LABEL, MechanismChips } from './shared'

interface Props {
  model: ArchitectureModel
  compareIds: string[]
  onToggleCompare: (id: string) => void
  onSelectModel: (id: string) => void
  onBeat: (id: string) => void
}

/** Everything about one model, story first: what changed, why it matters, then structure, diff, numbers, provenance. */
export default function ModelDossier({ model, compareIds, onToggleCompare, onSelectModel, onBeat }: Props) {
  // Remounted per model (keyed by the caller), so the baseline always starts from the model's default.
  const [baselineKind, setBaselineKind] = useState<BaselineKind>(defaultBaselineKind(model))
  const predecessor = getArchitectureModel(model.predecessorId ?? null)
  const picked = compareIds.includes(model.id)
  const beats = beatsForModel(model.id)
  const titleId = `evo-dossier-title-${model.id}`

  return (
    <article className="arch-evo-dossier" data-testid="evo-dossier" data-model-id={model.id} aria-labelledby={titleId}>
      <header className="arch-evo-dossier-head">
        <div>
          <span className="arch-evo-eyebrow">MODEL DOSSIER · {model.vendor}</span>
          <h3 id={titleId}>{model.name}</h3>
          <p className="arch-evo-dossier-meta">
            <span>{formatReleased(model.released)}</span>
            <span>{parameterLabel(model)}</span>
            <span>Context {model.context}</span>
          </p>
        </div>
        <button
          type="button"
          className="arch-evo-button"
          data-testid="evo-dossier-compare"
          aria-pressed={picked}
          disabled={!picked && compareIds.length >= MAX_COMPARE}
          onClick={() => onToggleCompare(model.id)}
        >
          {picked ? '✓ In compare · 已加入对比' : '+ Add to compare · 加入对比'}
        </button>
      </header>

      <LineageStrip model={model} onSelectModel={onSelectModel} />

      <section className="arch-evo-story" data-testid="evo-story">
        <div>
          <h4 className="arch-evo-h4">
            What changed <span>改了什么</span>
          </h4>
          <p>{model.story?.what ?? model.summary}</p>
        </div>
        <div>
          <h4 className="arch-evo-h4">
            Why it matters <span>为什么重要</span>
          </h4>
          <p>{model.story?.why ?? model.summary}</p>
        </div>
        {model.story?.caveat && <p className="arch-evo-caveat">Caveat · {model.story.caveat}</p>}
        <p className="arch-evo-story-links">
          {predecessor && (
            <span>
              Compared with · 对照{' '}
              <button type="button" className="arch-evo-link" onClick={() => onSelectModel(predecessor.id)}>
                {predecessor.name}
              </button>{' '}
              <span className="arch-evo-kind">{EDGE_KIND_LABEL[model.predecessorKind ?? 'successor']}</span>
            </span>
          )}
          {beats.length > 0 && (
            <span>
              Storyline · 出现在{' '}
              {beats.map((beat, i) => (
                <span key={beat.id}>
                  {i > 0 && '、'}
                  <button type="button" className="arch-evo-link" onClick={() => onBeat(beat.id)}>
                    {STORY_BEATS.indexOf(beat) + 1}. {beat.english}
                  </button>
                </span>
              ))}
            </span>
          )}
          {model.mechanisms.length > 0 && (
            <span>
              Attention mechanisms · 注意力机制 <MechanismChips model={model} lab />
            </span>
          )}
        </p>
      </section>

      <ArchitectureStrip model={model} />
      <AxisDiffList model={model} baselineKind={baselineKind} onBaselineChange={setBaselineKind} />
      <ParameterFacts model={model} />
      <ProvenanceDisclosure model={model} />
    </article>
  )
}
