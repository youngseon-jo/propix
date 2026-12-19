import { removeBackground } from '@imgly/background-removal'
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision'
import { zipSync } from 'fflate'
import { useEffect, useRef, useState } from 'react'
import { faceLayout, findBounds, squareLayout, type Box } from './square'

type Item = {
  id: number
  name: string
  status: 'waiting' | 'working' | 'done' | 'failed' // 원본 읽기 + 얼굴 찾기
  original?: ImageBitmap
  face?: Box // 얼굴을 못 찾으면 없음 → 전체 모드로 그린다
  cut: 'none' | 'working' | 'done' | 'failed' // 배경 제거는 필요할 때만 한다
  cutout?: ImageBitmap
  box?: Box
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

/** 가장 큰 얼굴 상자. 못 찾거나 인식기를 못 불러오면 undefined. */
async function findFace(image: ImageBitmap): Promise<Box | undefined> {
  try {
    const boxes = (await getDetector()).detect(image).detections.flatMap((d) => (d.boundingBox ? [d.boundingBox] : []))
    const big = boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0]
    return big && { x: big.originX, y: big.originY, w: big.width, h: big.height }
  } catch (e) {
    console.warn('얼굴 인식 실패', e)
    return undefined
  }
}

const OUTPUT_SIZE = 500 // 저장 이미지는 항상 500×500 (작은 사진은 키우고 큰 사진은 줄인다)

/** 정사각형 캔버스에 그린다. 얼굴 모드+배경 유지면 원본, 아니면 누끼 이미지. ready()일 때만 부른다. */
function renderSquare(item: Item, options: Options, canvas = document.createElement('canvas')) {
  const face = faceMode(item, options)
  const { size, ox, oy } = face ? faceLayout(item.face!, options.fill) : squareLayout(item.box!, options.padding)
  const scale = OUTPUT_SIZE / size
  canvas.width = OUTPUT_SIZE
  canvas.height = OUTPUT_SIZE
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  if (options.background !== 'transparent') {
    ctx.fillStyle = options.background
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  }
  ctx.imageSmoothingQuality = 'high'
  const src = needsCutout(item, options) ? item.cutout! : item.original!
  ctx.drawImage(src, ox * scale, oy * scale, src.width * scale, src.height * scale)
  return canvas
}

async function cutOut(original: ImageBitmap, onProgress: (text: string) => void): Promise<{ cutout: ImageBitmap; box: Box }> {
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
  const box = findBounds(ctx.getImageData(0, 0, cutout.width, cutout.height).data, cutout.width, cutout.height)
  if (!box) throw new Error('피사체를 찾지 못했어요')
  return { cutout, box }
}

async function saveFiles(files: File[]) {
  // 폰에서는 공유 메뉴(사진첩 저장)가 편하고, PC에서는 바로 다운로드가 편하다.
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files })) {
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
  // 여러 장은 ZIP 하나로: 브라우저가 연속 다운로드를 막는 경우가 많다.
  const file =
    files.length === 1
      ? files[0]
      : new File(
          [zipSync(Object.fromEntries(await Promise.all(files.map(async (f, i) => [`${i + 1}_${f.name}`, new Uint8Array(await f.arrayBuffer())]))), { level: 0 })],
          'nukki.zip',
          { type: 'application/zip' },
        )
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function toFile(item: Item, options: Options): Promise<File> {
  return new Promise((resolve, reject) => {
    renderSquare(item, options).toBlob((blob) => {
      if (!blob) return reject(new Error('이미지를 만들지 못했어요'))
      resolve(new File([blob], item.name.replace(/\.[^.]+$/, '') + '_square.png', { type: 'image/png' }))
    }, 'image/png')
  })
}

function Preview({ item, options }: { item: Item; options: Options }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const avatar = useRef<HTMLCanvasElement>(null)
  const ok = ready(item, options)
  useEffect(() => {
    if (!ref.current || !avatar.current || !ok) return
    renderSquare(item, options, ref.current)
    // 프로필 앱처럼 동그랗게 잘린 모습 (CSS로 원형 처리)
    const a = avatar.current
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
      <div className="previews">
        <div className="profile">
          <canvas ref={ref} className="preview" aria-label={`${item.name} 결과`} />
          <span>정사각형</span>
        </div>
        <div className="profile">
          <canvas ref={avatar} className="avatar" aria-label={`${item.name} 프로필 미리보기`} />
          <span>원형 프로필</span>
        </div>
      </div>
      {options.mode === 'face' && !item.face && <p className="note">얼굴을 못 찾아 전체로 맞췄어요</p>}
    </>
  )
}

export default function App() {
  const [items, setItems] = useState<Item[]>([])
  const [options, setOptions] = useState<Options>({ mode: 'face', fill: 1, removeBg: false, padding: 0.1, background: 'transparent' })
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
      setItems((list) => [...list, { id, name: file.name, status: 'waiting', cut: 'none' }])
      enqueue(async () => {
        update(id, { status: 'working' })
        try {
          const original = await createImageBitmap(file)
          setProgress('얼굴 찾는 중…')
          update(id, { status: 'done', original, face: await findFace(original) })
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
              ['face', '얼굴(얼빡)'],
              ['full', '전체'],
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
        <span>500 × 500</span>
      </div>
      {items.length === 0 && (
        <div className="empty-state">
          <div className="previews">
            <div className="profile"><div className="empty-preview transparent"><span className="photo-icon" aria-hidden="true" /></div><span>정사각형</span></div>
            <div className="profile"><div className="empty-preview transparent round"><span className="photo-icon" aria-hidden="true" /></div><span>원형 프로필</span></div>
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
                <Preview item={item} options={options} />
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
        <a href="https://github.com/youngseon-jo/nukki-bot">소스 코드</a> (AGPL-3.0)
      </footer>
    </main>
  )
}
