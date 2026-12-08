import { Link, useSearchParams } from 'react-router-dom'
import { STORY_BEATS, STORY_NOTE } from '../../data/evolutionStoryline'
import { attentionLabLink, evolutionReturn } from '../../lib/architectureUrl'
import { explainTarget, familyHref } from '../../lib/attention/families'
import { adjacentBeat, getBeat, resolveBeat } from '../../lib/evolution/storyline'
import type { ConceptId } from '../../data/architectureTerms'
import { Concept, Term } from '../architecture/Term'

// The handful of basics the storyline leans on; the full list is in the glossary at the bottom of the page.
const BASICS: ConceptId[] = ['kv-cache', 'prefill', 'decode', 'total-active', 'moe-router', 'context-window', 'top-k', 'draft-head']

interface Props {
  activeId: string | null
  onChange: (id: string | null) => void
  selectedModelId: string | null
  onSelectModel: (id: string) => void
}

/**
 * Seven teaching beats that give the catalog a reading order. Nothing plays by itself: the learner picks a beat or
 * steps with Prev / Next, and the map highlights that beat's models.
 */
export default function StorylineRail({ activeId, onChange, selectedModelId, onSelectModel }: Props) {
  // The tab's current state travels with the "Explain" link, so the family step can return to this exact view.
  const [params] = useSearchParams()
  const beat = getBeat(activeId)
  const index = beat ? STORY_BEATS.indexOf(beat) : -1
  const resolved = beat ? resolveBeat(beat) : null
  const start = resolved?.exemplars.find(m => m.id === beat!.startId)

  return (
    <section className="arch-evo-rail arch-box" aria-label="Storyline" data-testid="evo-storyline">
      <div className="arch-evo-rail-head">
        <h3 className="arch-evo-h3">
          Storyline <span>七步读懂这张图：每一步解决上一步留下的问题</span>
        </h3>
        <span className="arch-evo-rail-note" data-testid="evo-story-note">
          {STORY_NOTE}
        </span>
      </div>
      <ol className="arch-evo-beats">
        {STORY_BEATS.map((b, i) => {
          const active = b.id === activeId
          return (
            <li key={b.id}>
              <button
                type="button"
                className="arch-evo-beat"
                data-testid="evo-beat"
                data-beat-id={b.id}
                aria-pressed={active}
                onClick={() => onChange(active ? null : b.id)}
              >
                <span className="arch-evo-beat-step">{i + 1}</span>
                <span className="arch-evo-beat-text">
                  <strong>{b.english}</strong>
                  <span>{b.title}</span>
                </span>
                {i === 0 && !beat && (
                  <span className="arch-evo-start" data-testid="evo-start-here">
                    <span>Start here</span> <span>· 从这里开始</span>
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>

      {beat && resolved ? (
        <div className="arch-evo-beat-panel" data-testid="evo-beat-panel" data-beat-id={beat.id}>
          <h4 className="arch-evo-h4">
            {index + 1} / {STORY_BEATS.length} · {beat.english} <span>{beat.title}</span>
          </h4>
          <dl className="arch-evo-beat-body">
            <div>
              <dt>Problem · 问题</dt>
              <dd>{beat.problem}</dd>
            </div>
            <div>
              <dt>Idea · 思路</dt>
              <dd>{beat.idea}</dd>
            </div>
            <div>
              <dt>Trade-off · 代价</dt>
              <dd>{beat.tradeoff}</dd>
            </div>
          </dl>
          <div className="arch-evo-beat-models">
            {start && (
              <span className="arch-evo-beat-start">
                Start with · 先看这个{' '}
                <button type="button" className="arch-evo-pill is-primary" data-testid="evo-beat-start" data-model-id={start.id} aria-pressed={selectedModelId === start.id} onClick={() => onSelectModel(start.id)}>
                  {start.name}
                </button>
              </span>
            )}
            <span>
              Then · 接着看{' '}
              {resolved.exemplars
                .filter(m => m.id !== beat.startId)
                .map(m => (
                  <button key={m.id} type="button" className="arch-evo-pill" data-testid="evo-beat-model" data-model-id={m.id} aria-pressed={selectedModelId === m.id} onClick={() => onSelectModel(m.id)}>
                    {m.name}
                  </button>
                ))}
            </span>
            {resolved.matches.length > 0 && (
              <span className="arch-evo-helper" data-testid="evo-beat-matches">
                另有 {resolved.matches.length} 个模型也用到这些机制，图上以浅色标出。
              </span>
            )}
          </div>
          <div className="arch-evo-beat-foot">
            <span className="arch-evo-beat-terms">
              Terms ·{' '}
              {beat.terms.map((term, i) => (
                <span key={term}>
                  {i > 0 && ' · '}
                  <Term id={term} />
                </span>
              ))}
            </span>
            {beat.lab && (
              <span className="arch-evo-beat-links">
                {/* Primary: the Guide step that explains the mechanism this beat introduces. Secondary: the Lab. */}
                <Link className="arch-evo-lab-link" data-testid="evo-beat-explain" to={familyHref(explainTarget(beat.lab)!, { from: beat.startId, back: evolutionReturn(params) || undefined })} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
                  Explain · 讲解 →
                </Link>
                <Link className="arch-evo-lab-link is-secondary" data-testid="evo-beat-lab" to={attentionLabLink(beat.lab.mechanism, { compare: beat.lab.compare, from: beat.startId })} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
                  Lab ↗
                </Link>
              </span>
            )}
            <span className="arch-evo-stepper">
              <button type="button" className="arch-evo-button" data-testid="evo-beat-prev" disabled={index <= 0} onClick={() => onChange(adjacentBeat(beat.id, -1))}>
                ← Prev
              </button>
              <button type="button" className="arch-evo-button" data-testid="evo-beat-next" disabled={index >= STORY_BEATS.length - 1} onClick={() => onChange(adjacentBeat(beat.id, 1))}>
                Next →
              </button>
              <button type="button" className="arch-evo-link" data-testid="evo-beat-clear" onClick={() => onChange(null)}>
                Close · 收起
              </button>
            </span>
          </div>
        </div>
      ) : (
        <p className="arch-evo-helper arch-evo-rail-hint">
          点一步，图上会高亮这一步的代表模型，并给出先看哪一个；也可以跳过故事线，直接点图上的任何模型。
        </p>
      )}
      <p className="arch-evo-helper arch-evo-basics" data-testid="evo-basics">
        Basics · 先补几个基础词：
        {BASICS.map((id, i) => (
          <span key={id}>
            {i > 0 && ' · '}
            <Concept id={id} />
          </span>
        ))}
      </p>
    </section>
  )
}
