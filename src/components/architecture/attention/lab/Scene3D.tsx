import { lazy, Suspense, useSyncExternalStore } from 'react'
import type { SceneProps } from '../../TraceScene'
import type { ProgressStore } from './useLabPlayback'

// three.js is fetched only when a reader opts into the 3D scene (`view=3d`).
const TraceScene = lazy(() => import('../../TraceScene'))

type Props = Omit<SceneProps, 'progress'> & { progress: ProgressStore }

/** Feeds Auto's progress to the 3D scene without re-rendering the panel around it. */
function Subscribed({ progress, ...rest }: Props) {
  const value = useSyncExternalStore(progress.subscribe, progress.get, () => 0)
  return <TraceScene {...rest} progress={value} />
}

export default function Scene3D(props: Props) {
  return (
    <Suspense fallback={<div className="arch-three-scene arch-lab-loading">Loading 3D scene…</div>}>
      <Subscribed {...props} />
    </Suspense>
  )
}
