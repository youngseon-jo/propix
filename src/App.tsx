import { removeBackground } from '@imgly/background-removal'
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision'
import { zipSync } from 'fflate'
import { useEffect, useRef, useState } from 'react'
import { detectInApp, externalUrl, LINE_PARAM } from './inapp'
import { faceLayout, findBounds, orderFaces, outputSize, squareLayout, type Box } from './square'
import { estimateCorrection, MAX_KEYSTONE, rotatedBounds, rowEdges, warpEdges, warpWidth, type Correction } from './tilt'

type Item = {
  id: number
  name: string
  status: 'waiting' | 'working' | 'done' | 'failed' // 원본 읽기 + 얼굴 찾기
  original?: ImageBitmap
  face?: Box // 고른 얼굴. 얼굴을 못 찾으면 없음 → 전체 모드로 그린다
  faces?: Box[] // 찾은 얼굴 전부(왼쪽부터). 2개 이상이면 사람을 고르게 한다
  cut: 'none' | 'working' | 'done' | 'failed' // 배경 제거는 필요할 때만 한다
  cutout?: ImageBitmap
  box?: Box
  edges?: Float32Array // 누끼 외곽 점: 돌렸을 때 피사체 상자를 구한다
  auto?: Correction | null // 자동으로 잰 보정값. null이면 곧은 모서리를 못 찾음
  angle: number // 전체 모드에서 돌릴 각도(도, 시계 방향 +). 기본 0, "자동"을 누르면 auto.angle
  keystone: number // 전체 모드 세로 사다리꼴 펴기(tilt.ts warpX). 기본 0
  error?: string
}

type Options = {
  mode: 'face' | 'full'
  fill: number // 얼굴 모드: 얼굴이 한 변에서 차지하는 비율
  removeBg: boolean // 얼굴 모드에서 배경 지우기 (전체 모드는 항상 지움)
  padding: number // 전체 모드: 여백 비율
  background: string // 'transparent' 또는 #rrggbb
}

const faceMode = (item: Item, o: Options) => o.mode === 'face' && !!item.face
const needsCutout = (item: Item, o: Options) => !faceMode(item, o) || o.removeBg
const ready = (item: Item, o: Options) => item.status === 'done' && (!needsCutout(item, o) || item.cut === 'done')

let nextId = 1

const MEDIAPIPE_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
let detector: Promise<FaceDetector> | null = null

function getDetector() {
  detector ??= FilesetResolver.forVisionTasks(MEDIAPIPE_WASM)
    .then((vision) => FaceDetector.createFromOptions(vision, { baseOptions: { modelAssetPath: FACE_MODEL }, runningMode: 'IMAGE' }))
    .catch((e) => {
      detector = null // 다음 사진에서 다시 시도
      throw e
    })
  return detector
}

/** 얼굴 전부(왼쪽부터)와 기본 선택(가장 큰 얼굴). 못 찾거나 인식기를 못 불러오면 얼굴 없음. */
async function findFaces(image: ImageBitmap): Promise<{ face?: Box; faces: Box[] }> {
  try {
    const boxes = (await getDetector())
      .detect(image)
      .detections.flatMap((d) => (d.boundingBox ? [{ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height }] : []))
    const { faces, largest } = orderFaces(boxes)
    return { face: faces[largest], faces }
  } catch (e) {
    console.warn('얼굴 인식 실패', e)
    return { faces: [] }
  }
}

const PREVIEW_MAX = 500 // 화면 미리보기는 이 크기까지만 그린다(큰 원본을 매번 그리면 폰이 느려진다)

function layoutOf(item: Item, options: Options) {
  const face = faceMode(item, options)
  if (face) {
    const layout = faceLayout(item.face!, options.fill)
    return { ...layout, out: outputSize(layout.size, true), angle: 0, keystone: 0 }
  }
  // 전체 모드: 사다리꼴을 펴고 돌린 뒤의 피사체 상자를 가운데에 둔다.
  const { angle, keystone } = item
  const src = item.cutout!
  let box = item.box!
  if (angle || keystone) {
    const edges = keystone ? warpEdges(item.edges!, keystone, src.width, src.height) : item.edges!
    box = rotatedBounds(edges, angle, warpWidth(src.width, keystone) / 2, src.height / 2)
  }
  const layout = squareLayout(box, options.padding)
  return { ...layout, out: outputSize(layout.size, false), angle, keystone }
}

/** 저장될 한 변 길이(px). ready()일 때만 부른다. */
const savedSize = (item: Item, options: Options) => layoutOf(item, options).out

/** 정사각형 캔버스에 그린다. 얼굴 모드+배경 유지면 원본, 아니면 누끼 이미지. ready()일 때만 부른다. max를 주면 그 크기 이하로 줄여 그린다. */
function renderSquare(item: Item, options: Options, canvas = document.createElement('canvas'), max = Infinity) {
  const { size, ox, oy, out: full, angle, keystone } = layoutOf(item, options)
  const out = Math.min(full, max)
  const scale = out / size
  canvas.width = out
  canvas.height = out
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, out, out)
  if (options.background !== 'transparent') {
    ctx.fillStyle = options.background
    ctx.fillRect(0, 0, out, out)
  }
  ctx.imageSmoothingQuality = 'high'
  const image = needsCutout(item, options) ? item.cutout! : item.original!
  const src = keystone ? warped(image, keystone) : image
  ctx.scale(scale, scale)
  ctx.translate(ox, oy)
  if (angle) {
    // 이미지 가운데를 중심으로 돌린다(rotatedBounds와 같은 기준).
    ctx.translate(src.width / 2, src.height / 2)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.translate(-src.width / 2, -src.height / 2)
  }
  ctx.drawImage(src, 0, 0)
  return canvas
}

const warpCache = new WeakMap<ImageBitmap, { keystone: number; canvas: HTMLCanvasElement }>()

/** 세로 사다리꼴을 편 이미지(tilt.ts warpX와 같은 식). 행마다 가로로 늘여 그린다. 슬라이더를 안 움직이면 다시 그리지 않는다. */
function warped(image: ImageBitmap, keystone: number): HTMLCanvasElement {
  const hit = warpCache.get(image)
  if (hit?.keystone === keystone) return hit.canvas
  const { width, height } = image
  const canvas = hit?.canvas ?? document.createElement('canvas')
  canvas.width = warpWidth(width, keystone)
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  for (let y = 0; y < height; y++) {
    const s = 1 + (keystone * (y + 0.5 - height / 2)) / height
    ctx.drawImage(image, 0, y, width, 1, canvas.width / 2 - (width / 2) * s, y, width * s, 1)
  }
  warpCache.set(image, { keystone, canvas })
  return canvas
}

/** 기울기·사다리꼴 재기: 작게 줄인 사진으로 충분하다. */
function measureCorrection(image: ImageBitmap): Correction | null {
  const k = Math.min(1, 512 / Math.max(image.width, image.height))
  const w = Math.max(1, Math.round(image.width * k)), h = Math.max(1, Math.round(image.height * k))
  const c = new OffscreenCanvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.drawImage(image, 0, 0, w, h)
  return estimateCorrection(ctx.getImageData(0, 0, w, h).data, w, h)
}

async function cutOut(original: ImageBitmap, onProgress: (text: string) => void): Promise<{ cutout: ImageBitmap; box: Box; edges: Float32Array }> {
  // 원본 비트맵을 그대로 넘겨서 얼굴 좌표와 누끼 좌표가 같은 기준(회전·크기)이 되게 한다.
  const png = new OffscreenCanvas(original.width, original.height)
  png.getContext('2d')!.drawImage(original, 0, 0)
  const blob = await removeBackground(await png.convertToBlob({ type: 'image/png' }), {
    progress: (key, current, total) => {
      if (key.startsWith('fetch:')) onProgress(`AI 모델 내려받는 중 ${Math.round((current / total) * 100)}% (처음 한 번만)`)
      else onProgress('배경 지우는 중…')
    },
  })
  const cutout = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(cutout.width, cutout.height)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(cutout, 0, 0)
  const pixels = ctx.getImageData(0, 0, cutout.width, cutout.height).data
  const box = findBounds(pixels, cutout.width, cutout.height)
  if (!box) throw new Error('피사체를 찾지 못했어요')
  return { cutout, box, edges: rowEdges(pixels, cutout.width, cutout.height) }
}

const UA = navigator.userAgent
// iPadOS는 Mac처럼 보이므로 터치 지점 수로 가린다.
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1)
const IS_ANDROID = /Android/.test(UA)
// 앱 안 브라우저는 파일 다운로드를 못 한다: 바깥 브라우저로 보낸다.
const IN_APP = detectInApp(UA)
const EXTERNAL_URL = externalUrl(IN_APP, location.href, IS_ANDROID)
// 카톡·라인은 열자마자 자동으로 넘긴다. 라인이 값을 무시해 다시 열려도 반복하지 않게 이미 붙어 있으면 멈춘다.
if (EXTERNAL_URL && (IN_APP === 'kakao' || (IN_APP === 'line' && !new URLSearchParams(location.search).has(LINE_PARAM)))) {
  location.href = EXTERNAL_URL
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function saveFiles(files: File[]) {
  // 아이폰은 공유 메뉴의 "이미지 저장"으로만 사진 앱에 들어간다(다운로드는 파일 앱으로 간다).
  // 안드로이드는 다운로드하면 갤러리 Download 폴더에 바로 들어가므로 공유 메뉴를 띄우지 않는다.
  if (IS_IOS && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files })
      return
    } catch (e) {
      const name = (e as Error).name
      if (name === 'AbortError') return
      // 큰 사진을 만드는 사이 터치 허용 시간이 지나면 NotAllowedError: 다운로드로 넘어간다.
      if (name !== 'NotAllowedError') throw e
    }
  }
  if (files.length === 1) return download(files[0])
  // 폰 갤러리는 ZIP을 못 열어서 한 장씩 받는다(처음 한 번 "여러 파일 다운로드 허용"을 물을 수 있다).
  if (IS_ANDROID) {
    for (const f of files) {
      download(f)
      await new Promise((r) => setTimeout(r, 400))
    }
    return
  }
  // PC는 ZIP 하나로: 브라우저가 연속 다운로드를 막는 경우가 많다.
  download(
    new File(
      [zipSync(Object.fromEntries(await Promise.all(files.map(async (f, i) => [`${i + 1}_${f.name}`, new Uint8Array(await f.arrayBuffer())]))), { level: 0 })],
      'propix.zip',
      { type: 'application/zip' },
    ),
  )
}

function toFile(item: Item, options: Options): Promise<File> {
  return new Promise((resolve, reject) => {
    renderSquare(item, options).toBlob((blob) => {
      if (!blob) return reject(new Error('이미지를 만들지 못했어요'))
      resolve(new File([blob], item.name.replace(/\.[^.]+$/, '') + '_square.png', { type: 'image/png' }))
    }, 'image/png')
  })
}

/** 사진 속 한 사람의 얼굴을 동그랗게 잘라 보여 주는 고르기 버튼 */
function FaceChip({ image, face, index, selected, onPick }: { image: ImageBitmap; face: Box; index: number; selected: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = c.height = 112
    const s = Math.max(face.w, face.h) * 1.5
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, face.x + face.w / 2 - s / 2, face.y + face.h / 2 - s / 2, s, s, 0, 0, 112, 112)
  }, [image, face])
  return (
    <button type="button" className="face-chip" aria-pressed={selected} aria-label={`${index + 1}번째 사람`} onClick={onPick}>
      <canvas ref={ref} aria-hidden="true" />
    </button>
  )
}

function Preview({ item, options }: { item: Item; options: Options }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const avatar = useRef<HTMLCanvasElement>(null)
  const ok = ready(item, options)
  useEffect(() => {
    if (!ref.current || !ok) return
    renderSquare(item, options, ref.current, PREVIEW_MAX)
    // 얼굴 모드만: 프로필 앱처럼 동그랗게 잘린 모습 (CSS로 원형 처리)
    const a = avatar.current
    if (!a) return
    a.width = a.height = 192
    const ctx = a.getContext('2d')!
    ctx.clearRect(0, 0, 192, 192)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(ref.current, 0, 0, 192, 192)
  }, [item, options, ok])
  if (!ok)
    return <p className="state">{item.cut === 'failed' ? `배경 지우기 실패: ${item.error}` : '배경 지우는 중…'}</p>
  return (
    <>
      <div className={options.mode === 'full' ? 'previews single' : 'previews'}>
        <div className="profile">
          <div className={options.mode === 'full' ? 'preview-wrap grid-lines' : 'preview-wrap'}>
            <canvas ref={ref} className="preview" aria-label={`${item.name} 결과`} />
          </div>
          <span>정사각형 · {savedSize(item, options)} × {savedSize(item, options)}</span>
        </div>
        {options.mode === 'face' && (
          <div className="profile">
            <canvas ref={avatar} className="avatar" aria-label={`${item.name} 프로필 미리보기`} />
            <span>원형 프로필</span>
          </div>
        )}
      </div>
      {options.mode === 'face' && !item.face && <p className="note">얼굴을 못 찾아 전체로 맞췄어요</p>}
    </>
  )
}

export default function App() {
  const [items, setItems] = useState<Item[]>([])
  const [options, setOptions] = useState<Options>({ mode: 'full', fill: 1, removeBg: false, padding: 0.1, background: 'transparent' })
  const [progress, setProgress] = useState('')
  const [dragging, setDragging] = useState(false)
  const queue = useRef(Promise.resolve())

  const update = (id: number, patch: Partial<Item>) =>
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)))

  // 폰 메모리를 아끼려고 무거운 작업은 한 장씩 차례로 처리한다.
  const enqueue = (job: () => Promise<void>) => {
    queue.current = queue.current.then(job).finally(() => setProgress(''))
  }

  function addFiles(fileList: FileList | null) {
    const files = [...(fileList ?? [])].filter((f) => f.type.startsWith('image/'))
    for (const file of files) {
      const id = nextId++
      setItems((list) => [...list, { id, name: file.name, status: 'waiting', cut: 'none', angle: 0, keystone: 0 }])
      enqueue(async () => {
        update(id, { status: 'working' })
        try {
          const original = await createImageBitmap(file)
          setProgress('얼굴 찾는 중…')
          const auto = measureCorrection(original)
          update(id, { status: 'done', original, auto, angle: 0, keystone: 0, ...(await findFaces(original)) })
        } catch {
          update(id, { status: 'failed', error: '사진을 읽지 못했어요' })
        }
      })
    }
  }

  // 지금 옵션에 누끼가 필요한 사진만 배경 제거를 돌린다.
  const started = useRef(new Set<number>())
  useEffect(() => {
    for (const item of items) {
      if (item.status !== 'done' || started.current.has(item.id) || !needsCutout(item, options)) continue
      started.current.add(item.id)
      enqueue(async () => {
        update(item.id, { cut: 'working' })
        try {
          update(item.id, { cut: 'done', ...(await cutOut(item.original!, setProgress)) })
        } catch (e) {
          update(item.id, { cut: 'failed', error: (e as Error).message })
        }
      })
    }
  }, [items, options])

  async function save(list: Item[]) {
    try {
      await saveFiles(await Promise.all(list.map((it) => toFile(it, options))))
    } catch (e) {
      alert('저장하지 못했어요: ' + (e as Error).message)
    }
  }

  const done = items.filter((it) => ready(it, options))

  return (
    <main
      className={dragging ? 'dragging' : ''}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        addFiles(e.dataTransfer.files)
      }}
    >
      <header className="brand">
        <img src="/favicon.svg" alt="" width="56" height="56" />
        <h1>프로픽스</h1>
      </header>

      {IN_APP && (
        <div className="kakao-banner" role="note">
          <p>앱 안 브라우저에서는 사진 저장이 안 돼요. 다른 브라우저로 열어 주세요.</p>
          {EXTERNAL_URL ? (
            <a href={EXTERNAL_URL}>다른 브라우저로 열기</a>
          ) : (
            <>
              <p>오른쪽 위 ··· 메뉴에서 "브라우저로 열기"를 눌러 주세요.</p>
              <button type="button" onClick={() => navigator.clipboard.writeText(location.href).then(() => alert('링크를 복사했어요'))}>
                링크 복사
              </button>
            </>
          )}
        </div>
      )}

      <label className="pick">
        <span className="upload-icon" aria-hidden="true" />
        사진 고르기
        <input type="file" accept="image/*" multiple onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
      </label>
      <p className="hint upload-hint">사진 여러 장 선택 가능 · 끌어다 놓기</p>

      <fieldset className="options" aria-label="사진 설정">
        <div className="mode" role="radiogroup" aria-label="맞추는 방식">
          {(
            [
              ['full', '전체'],
              ['face', '얼굴(얼빡)'],
            ] as const
          ).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="mode" checked={options.mode === value} onChange={() => setOptions({ ...options, mode: value })} />
              {label}
            </label>
          ))}
        </div>
        {options.mode === 'face' ? (
          <label className="range">
            <span>얼굴 크기 <output>{Math.round(options.fill * 100)}%</output></span>
            <input
              type="range"
              min="40"
              max="130"
              value={Math.round(options.fill * 100)}
              onChange={(e) => setOptions({ ...options, fill: Number(e.target.value) / 100 })}
            />
          </label>
        ) : null}
        {options.mode === 'face' ? (
          <label className="switch-row">
            배경 지우기
            <input className="switch" type="checkbox" checked={options.removeBg} onChange={(e) => setOptions({ ...options, removeBg: e.target.checked })} />
          </label>
        ) : (
          <label className="range">
            <span>여백 <output>{Math.round(options.padding * 100)}%</output></span>
            <input
              type="range"
              min="0"
              max="30"
              value={Math.round(options.padding * 100)}
              onChange={(e) => setOptions({ ...options, padding: Number(e.target.value) / 100 })}
            />
          </label>
        )}
        <div className="background">
          <span className="setting-label">배경</span>
          <div className="bg" role="radiogroup" aria-label="배경">
          {[
            ['transparent', '투명'],
            ['#ffffff', '흰색'],
          ].map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="bg"
                checked={options.background === value}
                onChange={() => setOptions({ ...options, background: value })}
              />
              <span className={value === 'transparent' ? 'swatch transparent' : 'swatch white'} aria-hidden="true" />
              {label}
            </label>
          ))}
          <label>
            <input
              type="radio"
              name="bg"
              checked={!['transparent', '#ffffff'].includes(options.background)}
              onChange={() => setOptions({ ...options, background: '#ffe066' })}
            />
            <input
              type="color"
              aria-label="배경색"
              value={options.background.startsWith('#') ? options.background : '#ffe066'}
              onChange={(e) => setOptions({ ...options, background: e.target.value })}
            />
            색상
          </label>
          </div>
        </div>
      </fieldset>

      {progress && <p className="progress" role="status">{progress}</p>}

      <div className="result-heading">
        <h2>미리보기</h2>
        <span>얼굴 컷은 최소 500 × 500</span>
      </div>
      {items.length === 0 && (
        <div className="empty-state">
          <div className={options.mode === 'full' ? 'previews single' : 'previews'}>
            <div className="profile"><div className="empty-preview transparent"><span className="photo-icon" aria-hidden="true" /></div><span>정사각형</span></div>
            {options.mode === 'face' && <div className="profile"><div className="empty-preview transparent round"><span className="photo-icon" aria-hidden="true" /></div><span>원형 프로필</span></div>}
          </div>
          <p className="hint">사진을 고르면 미리 볼 수 있어요.</p>
          <button disabled>사진 저장</button>
        </div>
      )}

      {done.length > 1 && (
        <button className="save-all" onClick={() => save(done)}>
          {done.length}장 모두 저장
        </button>
      )}

      <ul className="grid">
        {items.map((item) => (
          <li key={item.id} className={options.background === 'transparent' ? 'checker' : ''}>
            {item.status === 'done' ? (
              <>
                {options.mode === 'face' && item.faces && item.faces.length > 1 && (
                  <div className="faces" role="group" aria-label="저장할 사람 고르기">
                    <span>{item.faces.length}명을 찾았어요. 저장할 사람을 골라 주세요.</span>
                    <div className="face-list">
                      {item.faces.map((f, i) => (
                        <FaceChip key={i} image={item.original!} face={f} index={i} selected={f === item.face} onPick={() => update(item.id, { face: f })} />
                      ))}
                    </div>
                  </div>
                )}
                <Preview item={item} options={options} />
                {options.mode === 'full' && (
                  <div className="tilt">
                    <label>
                      <span>
                        기울기 바로잡기 <b>{item.angle > 0 ? '+' : ''}{item.angle.toFixed(1)}°</b>
                      </span>
                      <input
                        type="range"
                        min={-10}
                        max={10}
                        step={0.1}
                        value={item.angle}
                        onChange={(e) => update(item.id, { angle: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      <span>
                        원근(사다리꼴) <b>{item.keystone > 0 ? '+' : ''}{(item.keystone * 100).toFixed(1)}%</b>
                      </span>
                      <input
                        type="range"
                        min={-MAX_KEYSTONE}
                        max={MAX_KEYSTONE}
                        step={0.005}
                        value={item.keystone}
                        onChange={(e) => update(item.id, { keystone: Number(e.target.value) })}
                      />
                    </label>
                    <div className="tilt-actions">
                      <span className="note">
                        {!item.auto
                          ? '자동으로 찾지 못했어요. 격자선을 보고 맞춰 주세요'
                          : item.auto.angle || item.auto.keystone
                            ? `"자동"을 누르면 회전 ${item.auto.angle.toFixed(1)}°, 원근 ${(item.auto.keystone * 100).toFixed(1)}%로 바로잡아요`
                            : '자동으로 재 보니 반듯해요'}
                      </span>
                      <button type="button" className="small" onClick={() => update(item.id, item.auto ?? { angle: 0, keystone: 0 })}>자동</button>
                      <button type="button" className="small" onClick={() => update(item.id, { angle: 0, keystone: 0 })}>0</button>
                    </div>
                  </div>
                )}
                <button disabled={!ready(item, options)} onClick={() => save([item])}>사진 저장</button>
              </>
            ) : (
              <p className="state">
                {item.status === 'failed' ? `실패: ${item.error}` : item.status === 'working' ? '처리 중…' : '대기 중'}
              </p>
            )}
            <span className="name">{item.name}</span>
            <button className="remove" aria-label={`${item.name} 지우기`} onClick={() => setItems((l) => l.filter((it) => it !== item))}>
              ×
            </button>
          </li>
        ))}
      </ul>

      {/* AGPL-3.0: 사용자에게 소스 코드 위치를 알린다 */}
      <footer className="hint footer">
        <p>사진은 이 기기에서만 처리돼요.</p>
        <a href="https://github.com/youngseon-jo/propix">소스 코드</a> (AGPL-3.0)
      </footer>
    </main>
  )
}
