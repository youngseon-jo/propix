import { describe, expect, it } from 'vitest'
import { findBounds } from './square'
import { estimateTilt, rotatedBounds, rowEdges } from './tilt'

/** 회색 바탕에 angle도(시계 방향 +) 돌린 어두운 사각형. 4×4 슈퍼샘플링으로 가장자리를 부드럽게. */
function rotatedRect(size: number, angle: number, alphaOnly = false) {
  const rgba = new Uint8ClampedArray(size * size * 4)
  const t = (-angle * Math.PI) / 180 // 화면 점을 거꾸로 돌려 사각형 안인지 본다
  const c = Math.cos(t), s = Math.sin(t), mid = size / 2
  const halfW = size * 0.22, halfH = size * 0.3
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0
      for (let sy = 0; sy < 4; sy++)
        for (let sx = 0; sx < 4; sx++) {
          const dx = x + (sx + 0.5) / 4 - mid, dy = y + (sy + 0.5) / 4 - mid
          const u = c * dx - s * dy, v = s * dx + c * dy
          if (Math.abs(u) < halfW && Math.abs(v) < halfH) inside++
        }
      const k = inside / 16
      const i = (y * size + x) * 4
      const v = alphaOnly ? 0 : 200 - 150 * k
      rgba[i] = rgba[i + 1] = rgba[i + 2] = v
      rgba[i + 3] = alphaOnly ? (k > 0.5 ? 255 : 0) : 255
    }
  }
  return rgba
}

describe('estimateTilt', () => {
  it('시계 방향으로 3도 기운 사각형', () => {
    expect(estimateTilt(rotatedRect(160, 3), 160, 160)).toBeCloseTo(3, 0)
  })
  it('반시계 방향으로 2도 기운 사각형', () => {
    expect(estimateTilt(rotatedRect(160, -2), 160, 160)).toBeCloseTo(-2, 0)
  })
  it('반듯한 사각형은 0', () => {
    expect(estimateTilt(rotatedRect(160, 0), 160, 160)).toBe(0)
  })
  it('무늬가 없으면 null', () => {
    expect(estimateTilt(new Uint8ClampedArray(40 * 40 * 4).fill(128), 40, 40)).toBeNull()
  })
})

describe('rotatedBounds', () => {
  it('0도면 findBounds와 같다', () => {
    const a = rotatedRect(80, 5, true)
    expect(rotatedBounds(rowEdges(a, 80, 80), 0, 40, 40)).toEqual(findBounds(a, 80, 80))
  })
  it('기운 사각형을 바로 돌리면 상자가 줄어 원래 크기에 가까워진다', () => {
    const a = rotatedRect(120, 6, true)
    const edges = rowEdges(a, 120, 120)
    const tilted = rotatedBounds(edges, 0, 60, 60)
    const fixed = rotatedBounds(edges, -6, 60, 60)
    expect(fixed.w).toBeLessThan(tilted.w)
    expect(fixed.w).toBeCloseTo(120 * 0.44, -1)
    expect(fixed.h).toBeCloseTo(120 * 0.6, -1)
  })
})
