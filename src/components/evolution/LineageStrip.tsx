import { useEffect, useRef } from 'react'
import { ARCHITECTURE_MODELS, getArchitectureModel } from '../../data/architectureModels'
import type { ArchitectureModel, PredecessorKind } from '../../data/architectureTypes'
import { lineageOf } from '../../lib/evolution/lineage'
import { BadgeChips, EDGE_KIND_LABEL } from './shared'

// Module-scoped, not a ref: the dossier (and this strip with it) remounts when the selected model changes.
let pendingFocusId: string | null = null

const KIND_SHORT: Record<PredecessorKind, string> = { successor: 'successor', variant: 'variant', 'new-base': 'new base', refresh: 'refresh' }

/** The arrow into a step: solid for a successor, dashed with a small label for variant / new base / refresh (as on the map). */
function Arrow({ kind }: { kind: PredecessorKind }) {
  return (
    <span className="arch-evo-lineage-arrow" data-kind={kind} title={EDGE_KIND_LABEL[kind]}>
      <i aria-hidden="true" />
      {kind !== 'successor' && <small>{KIND_SHORT[kind]}</small>}
      <span className="arch-evo-sr">{kind === 'successor' ? 'then' : `then (${KIND_SHORT[kind]})`}</span>
    </span>
  )
}

function Step({ model, current, onSelect }: { model: ArchitectureModel; current: boolean; onSelect: (id: string) => void }) {
  const body = (
    <>
      <span className="arch-evo-lineage-name">{model.mapLabel ?? model.name}</span>
      <BadgeChips model={model} />
    </>
  )
  return current ? (
    <span className="arch-evo-lineage-step is-current" aria-current="true" tabIndex={-1} data-testid="evo-lineage-step" data-model-id={model.id}>
      {body}
    </span>
  ) : (
    <button type="button" className="arch-evo-lineage-step" data-testid="evo-lineage-step" data-model-id={model.id} title={model.name} onClick={() => onSelect(model.id)}>
      {body}
    </button>
  )
}

/**
 * "Lineage · 这条线": the model's whole predecessor chain and the line after it, each step with the badges it carries
 * on the map, so a family's progression reads in one line. Other branches off the chain are listed below it.
 */
export default function LineageStrip({ model, onSelectModel }: { model: ArchitectureModel; onSelectModel: (id: string) => void }) {
  const { chain, branches } = lineageOf(model.id, ARCHITECTURE_MODELS)
  // The activated step button unmounts when its model becomes the current (non-button) step, which would drop focus
  // to <body>. Hand focus to the new current step instead — only after a selection made from this strip.
  const root = useRef<HTMLElement>(null)
  const select = (id: string) => {
    pendingFocusId = id
    onSelectModel(id)
  }
  useEffect(() => {
    if (pendingFocusId !== model.id) return
    pendingFocusId = null
    root.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true })
  }, [model.id])
  if (chain.length <= 1) {
    return (
      <p className="arch-evo-helper arch-evo-lineage-none" data-testid="evo-lineage" data-steps={chain.length}>
        Lineage · No lineage recorded in this catalog · 目录里没有记录它的上下代。
      </p>
    )
  }
  return (
    <nav ref={root} className="arch-evo-lineage" aria-label="Lineage" data-testid="evo-lineage" data-steps={chain.length}>
      <h4 className="arch-evo-h4">
        Lineage <span>这条线：目录里它的上一代和下一代；徽标是每一步相对上一步的变化（第一步相对经典 Transformer）</span>
      </h4>
      <ol className="arch-evo-lineage-chain">
        {chain.map(step => (
          <li key={step.id}>
            {step.kind && <Arrow kind={step.kind} />}
            <Step model={getArchitectureModel(step.id)!} current={step.current} onSelect={select} />
          </li>
        ))}
      </ol>
      {branches.map(branch => {
        const from = getArchitectureModel(branch.fromId)!
        return (
          <p key={branch.fromId} className="arch-evo-lineage-branch" data-testid="evo-lineage-branch" data-from={branch.fromId}>
            <span>
              Also from {from.mapLabel ?? from.name} · 同样以它为基线
            </span>
            {branch.steps.map(step => (
              <span key={step.id} className="arch-evo-lineage-branch-step">
                <Arrow kind={step.kind} />
                <Step model={getArchitectureModel(step.id)!} current={false} onSelect={select} />
              </span>
            ))}
          </p>
        )
      })}
    </nav>
  )
}
