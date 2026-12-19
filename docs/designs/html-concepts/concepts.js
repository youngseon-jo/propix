const designs = [
  { theme: 'pocket', name: '1. 민트 포켓봇', description: '작고 편안한 미니 앱' },
  { theme: 'envelope', name: '2. 분홍 사진 편지', description: '포근한 문구점 감성' },
  { theme: 'butter', name: '3. 버터 카메라', description: '간결한 레트로 도구' },
  { theme: 'blue', name: '4. 하늘 사진 작업실', description: '결과가 먼저 보이는 구성' },
  { theme: 'lilac', name: '5. 보라색 도토리봇', description: '차분한 설정 중심 구성' },
];

// Original 15 × 14 pixel sprite, drawn on a CSS grid.
const sprite = [
  '.......i.......',
  '......iai......',
  '.......i.......',
  '....iiiiiii....',
  '...ittttttti...',
  '..iatwwwwwtai..',
  '..iatwiwiwtai..',
  '..iatwbwbwtai..',
  '...itwwwwwti...',
  '....iiiiiii....',
  '.....itaati....',
  '....iitaatii...',
  '....i.iii..i...',
  '.....ii.ii.....',
];

function select(buttons, active) {
  buttons.forEach((button) => {
    const selected = button === active;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

function configurePreview(card) {
  const fileInput = card.querySelector('input[type="file"]');
  const images = [];
  const photos = [...card.querySelectorAll('.photo')];
  const size = card.querySelector('.size-range');
  const output = card.querySelector('output');
  const modeButtons = [...card.querySelectorAll('[data-mode]')];
  const backgrounds = [...card.querySelectorAll('[data-background]')];
  const colorInput = card.querySelector('input[type="color"]');
  const colorLabel = card.querySelector('.custom-color');
  const switchInput = card.querySelector('.switch');
  const save = card.querySelector('.save');
  const hint = card.querySelector('.result-hint');
  let url;
  let faceMode = true;
  let background = 'transparent';

  function updateSize() {
    output.textContent = size.value + '%';
    images.forEach((image) => {
      const scale = faceMode ? Number(size.value) / 100 : 1 - Number(size.value) / 100;
      image.style.transform = 'scale(' + scale + ')';
    });
  }

  function setBackground(value) {
    background = value;
    photos.forEach((photo) => {
      photo.classList.toggle('checker', value === 'transparent');
      photo.style.backgroundColor = value === 'transparent' ? '' : value;
    });
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    if (!images.length) {
      photos.forEach((photo, index) => {
        const image = document.createElement('img');
        image.alt = index === 0 ? '정사각형 미리보기' : '프로필 미리보기';
        photo.append(image);
        images.push(image);
      });
    }
    images.forEach((image) => {
      image.src = url;
      image.previousElementSibling.hidden = true;
    });
    card.querySelector('.file-hint').textContent = file.name;
    hint.textContent = '레이아웃 미리보기';
    save.disabled = false;
    updateSize();
  });

  modeButtons.forEach((button) => button.addEventListener('click', () => {
    select(modeButtons, button);
    faceMode = button.dataset.mode === 'face';
    card.querySelector('.size-label').textContent = faceMode ? '얼굴 크기' : '여백';
    size.setAttribute('aria-label', faceMode ? '얼굴 크기' : '여백');
    size.min = faceMode ? 40 : 0;
    size.max = faceMode ? 130 : 30;
    size.value = faceMode ? 100 : 10;
    switchInput.checked = !faceMode;
    switchInput.disabled = !faceMode;
    updateSize();
  }));

  size.addEventListener('input', updateSize);
  backgrounds.forEach((button) => button.addEventListener('click', () => {
    select(backgrounds, button);
    colorLabel.classList.remove('selected');
    setBackground(button.dataset.background);
  }));
  colorInput.addEventListener('input', () => {
    select(backgrounds, null);
    colorLabel.classList.add('selected');
    setBackground(colorInput.value);
  });
  switchInput.addEventListener('change', () => {
    hint.textContent = switchInput.checked
      ? '배경 제거 기능은 기존 앱에서 작동해요.'
      : '레이아웃 미리보기';
  });

  save.addEventListener('click', () => {
    const image = images[0];
    if (!image.naturalWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 500;
    const ctx = canvas.getContext('2d');
    if (background !== 'transparent') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, 500, 500);
    }
    const zoom = faceMode ? Number(size.value) / 100 : 1 - Number(size.value) / 100;
    const scale = 500 / Math.min(image.naturalWidth, image.naturalHeight) * zoom;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(image, (500 - width) / 2, (500 - height) / 2, width, height);
    const link = document.createElement('a');
    link.download = 'propix-design-preview.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  });
}

const template = document.getElementById('concept-template');
const gallery = document.getElementById('gallery');
for (const design of designs) {
  const card = template.content.firstElementChild.cloneNode(true);
  card.classList.add(design.theme);
  card.querySelector('.concept-caption h2').textContent = design.name;
  card.querySelector('.concept-caption span').textContent = design.description;
  const bot = card.querySelector('.bot');
  for (const pixel of sprite.join('')) {
    const cell = document.createElement('span');
    if (pixel !== '.') cell.className = pixel;
    bot.append(cell);
  }
  configurePreview(card);
  gallery.append(card);
}
