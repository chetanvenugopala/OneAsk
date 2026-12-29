import * as React from "react"

export interface BeforeAfterSliderProps {
  beforeLabel?: string
  afterLabel?: string
  beforeText: string
  afterText: string
}

export function BeforeAfterSlider({
  beforeLabel = "Original",
  afterLabel = "Refined brief",
  beforeText,
  afterText,
}: BeforeAfterSliderProps) {
  const [split, setSplit] = React.useState(45)
  const [dragging, setDragging] = React.useState(false)
  const wrapRef = React.useRef(null as HTMLDivElement | null)

  const clamp = (val: number) => Math.max(8, Math.min(92, val))

  const updateFromClientX = (clientX: number) => {
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width) return
    setSplit(clamp(((clientX - rect.left) / rect.width) * 100))
  }

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    updateFromClientX(e.clientX)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return
    updateFromClientX(e.clientX)
  }

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setDragging(false)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 15 : 5
    if (e.key === "ArrowLeft") {
      e.preventDefault()
      setSplit((s) => clamp(s - step))
    } else if (e.key === "ArrowRight") {
      e.preventDefault()
      setSplit((s) => clamp(s + step))
    } else if (e.key === "Home") {
      e.preventDefault()
      setSplit(8)
    } else if (e.key === "End") {
      e.preventDefault()
      setSplit(92)
    }
  }

  return (
    <div
      ref={wrapRef}
      className="mpt-compare"
      data-dragging={dragging ? "true" : "false"}
      style={{ ["--split" as string]: `${split}%` } as React.CSSProperties}
    >
      <div className="mpt-compare-layer mpt-compare-after" aria-hidden={split >= 90}>
        <span className="mpt-compare-tag mpt-compare-tag-after">{afterLabel}</span>
        <pre className="mpt-compare-text">{afterText}</pre>
      </div>
      <div className="mpt-compare-layer mpt-compare-before" aria-hidden={split <= 10}>
        <span className="mpt-compare-tag mpt-compare-tag-before">{beforeLabel}</span>
        <pre className="mpt-compare-text">{beforeText}</pre>
      </div>
      <button
        type="button"
        role="slider"
        className="mpt-compare-handle"
        aria-label={`Compare ${beforeLabel} and ${afterLabel}`}
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={Math.round(split)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span className="mpt-compare-grip" aria-hidden="true">
          <i />
          <i />
        </span>
      </button>
    </div>
  )
}
