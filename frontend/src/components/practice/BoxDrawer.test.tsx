// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { BoxDrawer } from '@/components/practice/BoxDrawer'
import { containRect, type NormBox } from '@/lib/practice'
import { setupDom } from '@/test/dom'

setupDom()

/** The layer reports a displayed size of `w` x `h` at the page origin (in the viewer this includes zoom). */
function displayAt(el: Element, w: number, h: number) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: w, height: h, right: w, bottom: h, toJSON: () => ({}) })
}

function drag(el: Element, from: [number, number], to: [number, number], pointerId = 1) {
  fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], pointerId, button: 0 })
  fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1], pointerId })
  fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1], pointerId })
}

function Harness({ onChange, onLimit, disabled }: { onChange?: (b: NormBox[]) => void; onLimit?: () => void; disabled?: boolean }) {
  const [boxes, setBoxes] = useState<NormBox[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  return (
    <BoxDrawer
      naturalSize={{ width: 800, height: 1000 }}
      boxes={boxes}
      onChange={(b) => {
        setBoxes(b)
        onChange?.(b)
      }}
      color="var(--box-1)"
      selected={selected}
      onSelect={setSelected}
      onLimit={onLimit}
      disabled={disabled}
      label="Kalimat 1"
    />
  )
}

const near = (box: number[], expected: number[]) => expected.forEach((v, i) => expect(box[i]).toBeCloseTo(v, 6))

describe('BoxDrawer', () => {
  it('normalizes to the natural image size: 800x1000 shown at 400x500', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const svg = screen.getByTestId('box-drawer')
    displayAt(svg, 400, 500)
    drag(svg, [40, 50], [200, 250])
    near(onChange.mock.lastCall![0][0], [0.1, 0.1, 0.5, 0.5])
  })

  it('stays right when the viewer is zoomed (the layer is shown 2x larger)', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const svg = screen.getByTestId('box-drawer')
    displayAt(svg, 800, 1000)
    drag(svg, [80, 100], [400, 500])
    near(onChange.mock.lastCall![0][0], [0.1, 0.1, 0.5, 0.5])
  })

  it('accounts for letterboxing and drags in any direction', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const svg = screen.getByTestId('box-drawer')
    displayAt(svg, 600, 500) // shown 400x500, centered with 100 px bars
    drag(svg, [300, 250], [140, 50])
    near(onChange.mock.lastCall![0][0], [0.1, 0.1, 0.5, 0.5])
    expect(containRect({ width: 800, height: 1000 }, { width: 600, height: 500 })).toEqual({ x: 100, y: 0, width: 400, height: 500 })
  })

  it('ignores clicks that are not drags, and drags while panning', () => {
    const onChange = vi.fn()
    const { unmount } = render(<Harness onChange={onChange} />)
    displayAt(screen.getByTestId('box-drawer'), 400, 500)
    drag(screen.getByTestId('box-drawer'), [40, 50], [41, 51])
    unmount()
    render(<Harness onChange={onChange} disabled />)
    displayAt(screen.getByTestId('box-drawer'), 400, 500)
    drag(screen.getByTestId('box-drawer'), [40, 50], [200, 250])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('stops at 4 boxes', () => {
    const onLimit = vi.fn()
    render(<Harness onLimit={onLimit} />)
    const svg = screen.getByTestId('box-drawer')
    displayAt(svg, 400, 500)
    for (let i = 0; i < 5; i++) drag(svg, [10 + i * 60, 10], [50 + i * 60, 60], i + 1)
    expect(screen.getAllByTestId('user-box')).toHaveLength(4)
    expect(onLimit).toHaveBeenCalledTimes(1)
  })

  it('selects a box by clicking it and deletes it with Delete', () => {
    render(<Harness />)
    const svg = screen.getByTestId('box-drawer')
    displayAt(svg, 400, 500)
    drag(svg, [10, 10], [100, 100], 1)
    drag(svg, [200, 200], [300, 300], 2)
    fireEvent.pointerDown(screen.getAllByTestId('user-box')[0], { pointerId: 3, button: 0 })
    fireEvent.keyDown(svg, { key: 'Delete' })
    expect(screen.getAllByTestId('user-box')).toHaveLength(1)
  })
})
