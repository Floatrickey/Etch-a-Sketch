'use strict';

const DEFAULT_GRID_SIZE = 16;
const MIN_GRID_SIZE = 1;
const MAX_GRID_SIZE = 100;
const DENSE_BORDER_THRESHOLD = 50;

const grid = document.getElementById('grid');
const gridStatus = document.getElementById('grid-status');
const resizeBtn = document.getElementById('resize-btn');
const clearBtn = document.getElementById('clear-btn');
const knobX = document.getElementById('knob-x');
const knobY = document.getElementById('knob-y');

const dialog = document.getElementById('grid-size-dialog');
const form = document.getElementById('grid-size-form');
const sizeInput = document.getElementById('grid-size-input');
const errorText = document.getElementById('grid-size-error-text');
const cancelDialogBtn = document.getElementById('cancel-dialog-btn');

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const themeMeta = document.querySelector('meta[name="color-scheme"]');
const themeToggle = document.getElementById('theme-toggle');
const THEME_STORAGE_KEY = 'color-scheme';
const numberFormatter = new Intl.NumberFormat('id-ID');

function readStoredTheme() {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(value) {
  try {
    if (value === 'light' || value === 'dark') {
      localStorage.setItem(THEME_STORAGE_KEY, value);
    } else {
      localStorage.removeItem(THEME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g., restricted privacy mode) while still updating <meta>.
  }
}

function getEffectiveTheme() {
  const stored = readStoredTheme();
  if (stored) return stored;
  return systemDarkQuery.matches ? 'dark' : 'light';
}

function syncThemeUI() {
  const stored = readStoredTheme();
  themeMeta.content = stored ?? 'light dark';
  themeToggle.checked = getEffectiveTheme() === 'dark';
}

if (!('switch' in HTMLInputElement.prototype)) {
  themeToggle.setAttribute('role', 'switch');
}

themeToggle.addEventListener('change', () => {
  const targetScheme = themeToggle.checked ? 'dark' : 'light';
  const systemScheme = systemDarkQuery.matches ? 'dark' : 'light';
  const nextStored = targetScheme === systemScheme ? null : targetScheme;

  writeStoredTheme(nextStored);
  themeMeta.content = nextStored ?? 'light dark';
});

systemDarkQuery.addEventListener('change', () => {
  // Never clear a stored override when the OS later changes to match it.
  if (!readStoredTheme()) {
    themeToggle.checked = systemDarkQuery.matches;
  }
});

window.addEventListener('storage', (event) => {
  if (event.key === THEME_STORAGE_KEY || event.key === null) {
    syncThemeUI();
  }
});

syncThemeUI();

let currentGridSize = DEFAULT_GRID_SIZE;
let lastPaintedCell = null;

function randomRgbColor() {
  const r = Math.floor(Math.random() * 256);
  const g = Math.floor(Math.random() * 256);
  const b = Math.floor(Math.random() * 256);
  return `rgb(${r}, ${g}, ${b})`;
}

function paintCell(cell) {
  if (!(cell instanceof HTMLElement) || !cell.classList.contains('cell')) return;
  cell.style.backgroundColor = randomRgbColor();
}

function updateStatus(size) {
  const total = size * size;
  gridStatus.textContent = `${size} × ${size} · ${numberFormatter.format(total)} kotak`;
  grid.setAttribute(
    'aria-label',
    `Kanvas grid Etch-a-Sketch ${size} kali ${size}. Arahkan kursor untuk mewarnai kotak dengan warna RGB acak.`
  );
}

function buildGrid(requestedSize) {
  const parsed = Number(requestedSize);
  if (!Number.isInteger(parsed) || parsed < MIN_GRID_SIZE || parsed > MAX_GRID_SIZE) {
    return false;
  }

  currentGridSize = parsed;
  lastPaintedCell = null;

  grid.style.setProperty('--grid-size', String(currentGridSize));
  grid.classList.toggle('grid--dense', currentGridSize > DENSE_BORDER_THRESHOLD);

  const fragment = document.createDocumentFragment();
  const totalCells = currentGridSize * currentGridSize;
  for (let i = 0; i < totalCells; i += 1) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    fragment.appendChild(cell);
  }

  grid.replaceChildren(fragment);
  updateStatus(currentGridSize);
  return true;
}

function clearGrid() {
  for (const cell of grid.children) {
    cell.style.backgroundColor = '';
  }
  lastPaintedCell = null;
}

function updateKnobs(clientX, clientY) {
  if (reducedMotionQuery.matches) return;
  const rect = grid.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const xRatio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const yRatio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
  knobX.style.setProperty('--knob-angle', `${(xRatio * 360 - 180).toFixed(1)}deg`);
  knobY.style.setProperty('--knob-angle', `${(yRatio * 360 - 180).toFixed(1)}deg`);
}

// Hover drawing: delegated pointerover paints each square with a random RGB color
// and leaves a persistent pixelated trail like a pen as the mouse moves on.
grid.addEventListener('pointerover', (event) => {
  if (event.pointerType === 'touch') return;
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains('cell')) return;
  if (target === lastPaintedCell) return;

  paintCell(target);
  lastPaintedCell = target;
});

grid.addEventListener('pointermove', (event) => {
  updateKnobs(event.clientX, event.clientY);

  if (event.pointerType === 'touch') {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    if (element && element !== lastPaintedCell && grid.contains(element)) {
      paintCell(element);
      lastPaintedCell = element;
    }
  }
});

grid.addEventListener('pointerdown', (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.classList.contains('cell')) {
    paintCell(target);
    lastPaintedCell = target;
  }
});

grid.addEventListener('pointerleave', () => {
  lastPaintedCell = null;
});

clearBtn.addEventListener('click', clearGrid);

// Dialog support & progressive enhancement fallbacks
function prepareDialogInput() {
  form.reset();
  sizeInput.value = String(currentGridSize);
  sizeInput.setCustomValidity('');
  updateErrorMessage(sizeInput);
  sizeInput.classList.remove('user-invalid-fallback', 'user-valid-fallback');
  setTimeout(() => {
    syncAria(sizeInput);
    if (dialog.open) sizeInput.select();
  }, 0);
}

function updateErrorMessage(input) {
  const { validity } = input;
  if (validity.valueMissing) {
    errorText.textContent = 'Mohon isi jumlah kotak per sisi terlebih dahulu.';
  } else if (validity.rangeOverflow) {
    errorText.textContent = `Maksimum ${MAX_GRID_SIZE} kotak per sisi agar halaman tidak lag atau crash.`;
  } else if (validity.rangeUnderflow) {
    errorText.textContent = `Minimum ${MIN_GRID_SIZE} kotak per sisi.`;
  } else {
    errorText.textContent = `Masukkan bilangan bulat antara ${MIN_GRID_SIZE} sampai ${MAX_GRID_SIZE}.`;
  }
}

resizeBtn.addEventListener('click', () => {
  prepareDialogInput();
  if (!('commandForElement' in HTMLButtonElement.prototype) && !dialog.open) {
    dialog.showModal();
  }
});

if (!('commandForElement' in HTMLButtonElement.prototype)) {
  cancelDialogBtn.addEventListener('click', () => dialog.close('cancel'));
}

// Fallback light-dismiss for browsers without <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (event, targetDialog) => {
    const r = targetDialog.getBoundingClientRect();
    return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (event) => {
    pressedOutside = isOutside(event, dialog);
  });
  dialog.addEventListener('pointerup', (event) => {
    if (pressedOutside && isOutside(event, dialog)) {
      dialog.close();
    }
  });
}

dialog.addEventListener('close', () => {
  // Always clear returnValue so Esc or backdrop dismiss cannot leak a previous button value.
  dialog.returnValue = '';
});

// Accessible validation syncing (:user-invalid + ARIA + polite live region)
const linkError = (el, shown) => {
  const errorId = el.dataset.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
  else el.removeAttribute('aria-describedby');
};

const announcer = document.createElement('div');
announcer.setAttribute('aria-live', 'polite');
announcer.classList.add('visually-hidden');
document.body.append(announcer);

let announceTimer;
let announcedField;

const spokenText = (node) => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
    n.replaceWith(`${n.getAttribute('aria-label')}: `);
  });
  return copy.textContent.replace(/\s+/g, ' ').trim();
};

const announceError = (el) => {
  const error = document.getElementById(el.dataset.error);
  if (!error) return;
  const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
  clearTimeout(announceTimer);
  announcer.textContent = '';
  announcedField = el;
  announceTimer = setTimeout(() => {
    announcer.textContent = label + spokenText(error);
  }, 500);
};

const flagged = new WeakSet();
const announced = new WeakSet();

const syncAria = (el, announce = false) => {
  if (!el.matches?.('input, select, textarea')) return;
  const invalid = el.matches(':user-invalid') || el.classList.contains('user-invalid-fallback');
  if (invalid) {
    if (announce && !announced.has(el)) {
      announceError(el);
      announced.add(el);
    }
    el.setAttribute('aria-invalid', 'true');
    linkError(el, true);
    flagged.add(el);
  } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
    el.setAttribute('aria-invalid', 'false');
    linkError(el, false);
    flagged.delete(el);
    announced.delete(el);
    if (announcedField === el) {
      clearTimeout(announceTimer);
      announcer.textContent = '';
    }
  }
};

const UserInvalidFallback = (() => {
  const dirtyState = new WeakMap();

  const updateState = (input) => {
    const isValid = input.validity.valid;
    input.classList.toggle('user-invalid-fallback', !isValid);
    input.classList.toggle('user-valid-fallback', isValid);
    syncAria(input, !isValid);
  };

  const handleEvent = (event) => {
    const input = event.target;
    if (event.type === 'reset') {
      for (const control of input.elements || []) {
        dirtyState.delete(control);
        control.classList.remove('user-invalid-fallback', 'user-valid-fallback');
        if (control.matches?.('input, select, textarea')) syncAria(control);
      }
      return;
    }
    if (!input.checkValidity) return;

    if (event.type === 'invalid') {
      dirtyState.set(input, { hasInteracted: true, hasBlurred: true });
      updateState(input);
      return;
    }

    const state = dirtyState.get(input) || { hasInteracted: false, hasBlurred: false };
    if (event.type === 'input' || event.type === 'change') {
      state.hasInteracted = true;
      dirtyState.set(input, state);
      if (state.hasBlurred) updateState(input);
    } else if (event.type === 'blur') {
      state.hasBlurred = true;
      dirtyState.set(input, state);
      if (state.hasInteracted) updateState(input);
    }
  };

  const init = (root) => {
    if (CSS.supports('selector(:user-invalid)')) return;
    root.addEventListener('blur', handleEvent, true);
    root.addEventListener('input', handleEvent);
    root.addEventListener('change', handleEvent);
    root.addEventListener('invalid', handleEvent, true);
    root.addEventListener('reset', handleEvent, true);
  };

  return { init };
})();

syncAria(sizeInput);
UserInvalidFallback.init(form);

sizeInput.addEventListener('input', () => {
  sizeInput.setCustomValidity('');
  updateErrorMessage(sizeInput);
  syncAria(sizeInput);
});

form.addEventListener('blur', (event) => {
  if (event.target === sizeInput) {
    updateErrorMessage(sizeInput);
    syncAria(sizeInput, true);
  }
}, true);

form.addEventListener('invalid', (event) => {
  // Suppress default browser bubble so the styled inline Indonesian error is shown instead.
  event.preventDefault();
  if (event.target === sizeInput) {
    updateErrorMessage(sizeInput);
    announced.add(sizeInput);
    syncAria(sizeInput);
    sizeInput.focus();
  }
}, true);

form.addEventListener('submit', (event) => {
  event.preventDefault();

  const rawValue = sizeInput.value.trim();
  const parsed = Number(rawValue);
  if (!rawValue || !Number.isInteger(parsed) || parsed < MIN_GRID_SIZE || parsed > MAX_GRID_SIZE) {
    updateErrorMessage(sizeInput);
    sizeInput.focus();
    return;
  }

  buildGrid(parsed);
  dialog.close('confirm');
});

// Initialize default 16×16 grid
buildGrid(DEFAULT_GRID_SIZE);
