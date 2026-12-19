import { describe, expect, it } from 'vitest'
import { faceLayout, findBounds, orderFaces, outputSize, squareLayout } from './square'

function image(width: number, height: number, opaque: [number, number][]) {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (const [x, y] of opaque) rgba[(y * width + x) * 4 + 3] = 255
  return rgba
}

describe('findBounds', () => {
  it('불투명 픽셀을 감싸는 상자를 찾는다', () => {
    expect(findBounds(image(10, 8, [[2, 3], [6, 5]]), 10, 8)).toEqual({ x: 2, y: 3, w: 5, h: 3 })
  })
  it('투명한 이미지는 null', () => {
    expect(findBounds(image(4, 4, []), 4, 4)).toBeNull()
  })
})

describe('squareLayout', () => {
  it('여백 없이 긴 변에 맞추고 짧은 변은 가운데', () => {
    expect(squareLayout({ x: 0, y: 0, w: 100, h: 50 }, 0)).toEqual({ size: 100, ox: 0, oy: 25 })
  })
  it('여백 10%면 양쪽에 10%씩 남고 원본 위치를 빼서 옮긴다', () => {
    const box = { x: 30, y: 70, w: 80, h: 40 }
    const { size, ox, oy } = squareLayout(box, 0.1)
    expect(size).toBe(100)
    // 피사체가 캔버스에서 놓이는 자리
    expect(box.x + ox).toBe(10)
    expect(box.y + oy).toBe(30)
    // 가로·세로 중앙
    expect(box.x + ox + box.w / 2).toBe(size / 2)
    expect(box.y + oy + box.h / 2).toBe(size / 2)
  })
})

describe('faceLayout', () => {
  const face = { x: 400, y: 300, w: 200, h: 200 }
  it('얼굴이 한 변의 fill 비율을 차지한다', () => {
    expect(faceLayout(face, 0.8).size).toBe(250)
  })
  it('얼굴은 가로 중앙, 세로는 중심보다 조금 아래(이마 쪽 여유)', () => {
    const { size, ox, oy } = faceLayout(face, 0.8)
    expect(face.x + ox + face.w / 2).toBe(size / 2)
    expect(face.y + oy + face.h / 2).toBe(size / 2 + face.h * 0.05)
  })
})

describe('orderFaces', () => {
  it('왼쪽부터 정렬하고 가장 큰 얼굴을 고른다', () => {
    const right = { x: 300, y: 0, w: 50, h: 50 }
    const left = { x: 10, y: 0, w: 80, h: 80 }
    expect(orderFaces([right, left])).toEqual({ faces: [left, right], largest: 0 })
  })
  it('얼굴이 없으면 빈 목록', () => {
    expect(orderFaces([])).toEqual({ faces: [], largest: 0 })
  })
})

describe('outputSize', () => {
  it('얼굴 모드: 500 미만만 500으로 키운다', () => {
    expect(outputSize(180, true)).toBe(500)
    expect(outputSize(1200, true)).toBe(1200)
  })
  it('전체 모드: 자른 크기 그대로', () => {
    expect(outputSize(180, false)).toBe(180)
    expect(outputSize(3500, false)).toBe(3500)
  })
})
