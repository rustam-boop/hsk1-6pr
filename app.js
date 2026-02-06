const STORAGE_KEY_PREFIX = 'hsk-progress-v1-';
const SETTINGS_KEY = 'hsk-settings-v1';
const LEVELS = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'];

const intervalsDays = {
  1: 0,
  2: 1,
  3: 3,
  4: 7,
};

const elements = {
  card: document.getElementById('card'),
  cardBack: document.getElementById('card-back'),
  hanzi: document.getElementById('card-hanzi'),
  pinyin: document.getElementById('card-pinyin'),
  ru: document.getElementById('card-ru'),
  controls: document.getElementById('controls'),
  statTotal: document.getElementById('stat-total'),
  statDue: document.getElementById('stat-due'),
  statMastered: document.getElementById('stat-mastered'),
  progressBar: document.getElementById('progress-bar'),
  sessionMeta: document.getElementById('session-meta'),
  shuffle: document.getElementById('shuffle'),
  reset: document.getElementById('reset'),
  tabs: Array.from(document.querySelectorAll('.tab')),
  title: document.querySelector('h1'),
  subtitle: document.querySelector('.brand p'),
  statDueBox: document.getElementById('stat-due-box'),
  statMasteredBox: document.getElementById('stat-mastered-box'),
  listPanel: document.getElementById('list-panel'),
  listTitle: document.getElementById('list-title'),
  listBody: document.getElementById('list-body'),
  listClose: document.getElementById('list-close'),
  listPrint: document.getElementById('list-print'),
  gridType: document.getElementById('grid-type'),
  gridSize: document.getElementById('grid-size'),
  gridPinyin: document.getElementById('grid-pinyin'),
};

let cards = [];
let progress = {};
let queue = [];
let current = null;
let shown = false;
let sessionIndex = 0;
let sessionTotal = 0;
let currentLevel = 'HSK3';
let lastList = [];
let lastListTitle = '';

function storageKey(level) {
  return `${STORAGE_KEY_PREFIX}${level}`;
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.warn('Некорректные данные в localStorage, сбрасываю.', err);
    return fallback;
  }
}

function loadProgress(level) {
  try {
    const raw = localStorage.getItem(storageKey(level));
    return safeJsonParse(raw, {});
  } catch (err) {
    console.warn('LocalStorage недоступен, прогресс не сохранится.', err);
    return {};
  }
}

function saveProgress() {
  try {
    localStorage.setItem(storageKey(currentLevel), JSON.stringify(progress));
  } catch (err) {
    console.warn('Не удалось сохранить прогресс.', err);
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return safeJsonParse(raw, { level: 'HSK3' });
  } catch (err) {
    console.warn('LocalStorage недоступен, настройки не сохранятся.', err);
    return { level: 'HSK3' };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ level: currentLevel })
    );
  } catch (err) {
    console.warn('Не удалось сохранить настройки.', err);
  }
}

function ensureProgress() {
  cards.forEach((card) => {
    if (!progress[card.id]) {
      progress[card.id] = {
        box: 1,
        correct: 0,
        incorrect: 0,
        lastSeen: 0,
        due: 0,
      };
    }
  });
}

function isDue(card) {
  const state = progress[card.id];
  if (!state) return true;
  return state.due <= Date.now();
}

function buildQueue() {
  const filtered = cards.filter((card) => isDue(card));
  queue = shuffleArray(filtered.slice());
  sessionIndex = 0;
  sessionTotal = queue.length;
}

function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function updateStats() {
  elements.statTotal.textContent = cards.length;
  const dueCount = cards.filter(isDue).length;
  elements.statDue.textContent = dueCount;
  const mastered = cards.filter((c) => progress[c.id] && progress[c.id].box >= 4).length;
  elements.statMastered.textContent = mastered;
}

function showList(title, list) {
  elements.listTitle.textContent = title;
  elements.listBody.textContent = list.length ? list.map((c) => c.hanzi).join(' ') : 'Пока пусто.';
  elements.listPanel.classList.add('visible');
  lastList = list.slice();
  lastListTitle = title;
}

function hideList() {
  elements.listPanel.classList.remove('visible');
}

function getDueCardList() {
  return cards.filter(isDue);
}

function getMasteredCardList() {
  return cards.filter((c) => progress[c.id] && progress[c.id].box >= 4);
}

function updateSessionUI() {
  const percent = sessionTotal === 0 ? 0 : Math.round((sessionIndex / sessionTotal) * 100);
  elements.progressBar.style.width = `${percent}%`;
  elements.sessionMeta.textContent = `${sessionIndex} из ${sessionTotal}`;
}

function showCard(card) {
  current = card;
  shown = false;
  elements.card.classList.remove('revealed');
  elements.controls.classList.remove('visible');
  if (!card) {
    elements.hanzi.textContent = 'Готово!';
    elements.pinyin.textContent = '';
    elements.ru.textContent = cards.length === 0
      ? 'Не удалось загрузить карточки. Проверьте файлы data/cards-hsk3.js и data/cards-hsk4.js.'
      : 'Нет карточек на сегодня. Переключите режим или обновите очередь.';
    elements.card.classList.add('revealed');
    return;
  }
  elements.hanzi.textContent = card.hanzi;
  elements.pinyin.textContent = card.pinyin || '';
  elements.ru.textContent = card.ru || '';
}

function revealCard() {
  if (!current) return;
  shown = true;
  elements.card.classList.add('revealed');
  elements.controls.classList.add('visible');
}

function scheduleCard(cardId, grade) {
  const state = progress[cardId];
  if (!state) return;
  const now = Date.now();
  if (grade === 'know') {
    state.box = 4;
    state.correct += 1;
    const days = intervalsDays[state.box] || 7;
    state.due = now + days * 24 * 60 * 60 * 1000;
  } else if (grade === 'again') {
    state.box = 1;
    state.incorrect += 1;
    state.due = now;
  } else if (grade === 'later') {
    state.due = now;
  } else if (grade === 'hard') {
    state.box = Math.max(1, state.box - 1);
    state.incorrect += 1;
    state.due = now;
  }
  state.lastSeen = now;
}

function nextCard() {
  if (queue.length === 0) {
    showCard(null);
    updateSessionUI();
    return;
  }
  const card = queue.shift();
  sessionIndex += 1;
  showCard(card);
  updateSessionUI();
}

function handleGrade(grade) {
  if (!current || !shown) return;
  scheduleCard(current.id, grade);
  saveProgress();
  updateStats();
  nextCard();
}

function setActiveTab(level) {
  elements.tabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.level === level);
  });
}

function updateTitle(level) {
  elements.title.textContent = `${level} карточки`;
  elements.subtitle.textContent = 'Учите иероглифы через озвучивание и самопроверку';
}

function loadCardsForLevel(level) {
  if (level === 'HSK1' && Array.isArray(window.HSK1_CARDS)) return window.HSK1_CARDS;
  if (level === 'HSK2' && Array.isArray(window.HSK2_CARDS)) return window.HSK2_CARDS;
  if (level === 'HSK3' && Array.isArray(window.HSK3_CARDS)) return window.HSK3_CARDS;
  if (level === 'HSK4' && Array.isArray(window.HSK4_CARDS)) return window.HSK4_CARDS;
  if (level === 'HSK5' && Array.isArray(window.HSK5_CARDS)) return window.HSK5_CARDS;
  if (level === 'HSK6' && Array.isArray(window.HSK6_CARDS)) return window.HSK6_CARDS;
  return [];
}

function setLevel(level) {
  if (!LEVELS.includes(level)) return;
  currentLevel = level;
  setActiveTab(level);
  updateTitle(level);
  cards = loadCardsForLevel(level);
  progress = loadProgress(level);
  ensureProgress();
  updateStats();
  buildQueue();
  updateSessionUI();
  nextCard();
  saveSettings();
}

async function init() {
  const settings = loadSettings();
  const initialLevel = LEVELS.includes(settings.level) ? settings.level : 'HSK3';
  setLevel(initialLevel);
}

// Event listeners

elements.card.addEventListener('click', () => {
  if (!shown) revealCard();
});

elements.controls.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-grade]');
  if (!button) return;
  handleGrade(button.dataset.grade);
});

elements.shuffle.addEventListener('click', () => {
  buildQueue();
  updateSessionUI();
  nextCard();
});

elements.reset.addEventListener('click', () => {
  if (!confirm('Сбросить весь прогресс?')) return;
  localStorage.removeItem(storageKey(currentLevel));
  progress = {};
  ensureProgress();
  updateStats();
  buildQueue();
  updateSessionUI();
  nextCard();
});

elements.tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    if (tab.dataset.level === currentLevel) return;
    setLevel(tab.dataset.level);
  });
});

elements.statDueBox.addEventListener('click', () => {
  showList(`К повторению — ${currentLevel}`, getDueCardList());
});

elements.statMasteredBox.addEventListener('click', () => {
  showList(`Освоено — ${currentLevel}`, getMasteredCardList());
});

elements.statDueBox.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    showList(`К повторению — ${currentLevel}`, getDueCardList());
  }
});

elements.statMasteredBox.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    showList(`Освоено — ${currentLevel}`, getMasteredCardList());
  }
});

elements.listClose.addEventListener('click', hideList);

function buildPrintHtml(title, list, options) {
  const sizeMap = {
    large: { cell: 70, font: 34, header: 64 },
    medium: { cell: 60, font: 30, header: 56 },
    small: { cell: 52, font: 26, header: 48 },
  };
  const cfg = sizeMap[options.size] || sizeMap.medium;
  const cols = 10;

  const diagonal = options.type === 'mi'
    ? 'linear-gradient(45deg, transparent 49%, rgba(0,0,0,0.12) 50%, transparent 51%), linear-gradient(-45deg, transparent 49%, rgba(0,0,0,0.12) 50%, transparent 51%)'
    : 'none';

  const cellsRow = (char, faintCount = 0) => {
    const cells = [];
    for (let i = 0; i < cols; i += 1) {
      if (i === 0 && char) {
        cells.push(`<div class=\"cell\"><div class=\"char\">${char}</div></div>`);
      } else if (i < faintCount + 1 && char) {
        cells.push(`<div class=\"cell\"><div class=\"char faint\">${char}</div></div>`);
      } else {
        cells.push('<div class=\"cell\"></div>');
      }
    }
    return `<div class=\"row\">${cells.join('')}</div>`;
  };

  const sections = [];
  list.forEach((card) => {
    const chars = Array.from(card.hanzi);
    chars.forEach((char, index) => {
      const showMeta = index === 0;
      const pinyin = options.pinyin ? card.pinyin : '';
      const meta = showMeta
        ? `<div class=\"meta\"><div class=\"ru\">${card.ru || ''}</div><div class=\"pinyin\">${pinyin || ''}</div></div>`
        : '';

      sections.push(`
        <section class=\"char-section\">
          <div class=\"char-header\">
            ${meta}
          </div>
          <div class=\"grid\">
            ${cellsRow(char, 0)}
          </div>
        </section>
      `);
    });
  });

  return `<!doctype html>
<html lang=\"ru\">
<head>
  <meta charset=\"utf-8\" />
  <title>${title}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: \"PingFang SC\", \"Noto Serif SC\", \"Songti SC\", serif;
      color: #000;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    h1 { font-size: 18px; margin: 0 0 12px; }
    .char-section { page-break-inside: avoid; margin-bottom: 18px; }
    .char-header { display: flex; align-items: flex-end; gap: 16px; margin-bottom: 8px; }
    .meta { display: grid; gap: 4px; font-size: 14px; }
    .meta .pinyin { font-family: \"Avenir Next\", \"Segoe UI\", sans-serif; }
    .grid { display: grid; gap: 6px; }
    .row { display: grid; grid-template-columns: repeat(${cols}, 1fr); gap: 6px; }
    .cell {
      border: 1px solid #777;
      height: ${cfg.cell}px;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .cell::before, .cell::after {
      content: \"\";
      position: absolute;
      inset: 0;
      background:
        linear-gradient(to right, transparent 49%, rgba(0,0,0,0.12) 50%, transparent 51%),
        linear-gradient(to bottom, transparent 49%, rgba(0,0,0,0.12) 50%, transparent 51%),
        ${diagonal};
      pointer-events: none;
    }
    .char {
      font-size: ${cfg.font}px;
      color: #000;
      opacity: 1;
      line-height: 1;
    }
    .char.faint { opacity: 0.3; }
    .pinyin {
      font-size: 12px;
      color: #333;
    }
  </style>
</head>
<body>
  <h1>${title}</h1>
  ${sections.join('')}
</body>
</html>`;
}

function printList() {
  if (!lastList.length) {
    alert('Список пуст.');
    return;
  }
  const html = buildPrintHtml(lastListTitle || 'Пропись', lastList, {
    type: elements.gridType.value,
    size: elements.gridSize.value,
    pinyin: elements.gridPinyin.checked,
  });
  const win = window.open('', '_blank');
  if (!win) {
    alert('Окно печати заблокировано браузером.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.onload = () => {
    win.focus();
    win.print();
  };
}

elements.listPrint.addEventListener('click', printList);

window.addEventListener('load', init);
