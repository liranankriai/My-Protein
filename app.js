// ── Data Layer ──────────────────────────────────────────────

const DB = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};

function getSettings() {
  return DB.get('settings', { dailyProteinGoal: 150 });
}

function saveSettings(s) {
  DB.set('settings', s);
}

function getFoods() {
  return DB.get('foods', []);
}

function saveFoods(foods) {
  DB.set('foods', foods);
}

function getEntries() {
  return DB.get('entries', []);
}

function saveEntries(entries) {
  DB.set('entries', entries);
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function round(n, d = 1) {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

// ── Screens ────────────────────────────────────────────────

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function showScreen(name) {
  $$('.screen').forEach((s) => s.classList.remove('active'));
  $(`#screen-${name}`).classList.add('active');
  $$('.nav-btn').forEach((b) => b.classList.remove('active'));
  $(`.nav-btn[data-screen="${name}"]`).classList.add('active');

  if (name === 'home') renderHome();
  if (name === 'foods') renderFoods();
  if (name === 'settings') renderSettings();
}

// Nav
$$('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => showScreen(btn.dataset.screen));
});

// ── Home Screen ────────────────────────────────────────────

function renderHome() {
  const settings = getSettings();
  const goal = settings.dailyProteinGoal;
  const entries = getEntries().filter((e) => e.date === todayStr());
  const total = round(entries.reduce((s, e) => s + e.calculatedProtein, 0), 1);
  const remaining = round(goal - total, 1);

  $('#home-goal').textContent = `${goal} גרם`;
  $('#home-consumed').textContent = total;

  // Progress ring
  const circumference = 2 * Math.PI * 52; // r=52
  const pct = goal > 0 ? Math.min(total / goal, 1) : 0;
  const offset = circumference - pct * circumference;
  const ringFill = $('#progress-ring-fill');
  ringFill.style.strokeDasharray = circumference;
  ringFill.style.strokeDashoffset = offset;

  // Progress bar
  const bar = $('#home-progress-bar');
  const barPct = goal > 0 ? Math.min((total / goal) * 100, 100) : 0;
  bar.style.width = barPct + '%';

  if (total > goal) {
    ringFill.classList.add('over-goal');
    bar.classList.add('over-goal');
  } else {
    ringFill.classList.remove('over-goal');
    bar.classList.remove('over-goal');
  }

  // Remaining text
  const remEl = $('#home-remaining');
  if (remaining > 0) {
    remEl.innerHTML = `נותרו <strong>${remaining} גרם</strong>`;
    remEl.classList.remove('over');
  } else if (remaining === 0) {
    remEl.innerHTML = `<strong>הגעת ליעד!</strong>`;
    remEl.classList.remove('over');
  } else {
    remEl.innerHTML = `חרגת ב-<strong>${Math.abs(remaining)} גרם</strong> מעל היעד`;
    remEl.classList.add('over');
  }

  // Entry list
  const listEl = $('#intake-list');
  const emptyEl = $('#intake-empty');
  listEl.innerHTML = '';

  if (entries.length === 0) {
    listEl.style.display = 'none';
    emptyEl.style.display = 'block';
  } else {
    listEl.style.display = 'flex';
    emptyEl.style.display = 'none';
    entries.forEach((entry) => {
      const amountLabel =
        entry.amountType === 'units'
          ? `${entry.amount} יח'`
          : `${entry.amount} גרם`;
      const div = document.createElement('div');
      div.className = 'record-item';
      div.innerHTML = `
        <div class="record-info">
          <div class="record-name">${esc(entry.foodNameSnapshot)}</div>
          <div class="record-detail">${amountLabel}</div>
        </div>
        <div class="record-protein">${round(entry.calculatedProtein, 1)} ג'</div>
        <div class="record-actions">
          <button class="btn-icon" data-edit-entry="${entry.id}" title="ערוך">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="btn-icon danger" data-delete-entry="${entry.id}" title="מחק">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      `;
      listEl.appendChild(div);
    });
  }
}

// Delegate clicks for entry actions
$('#intake-list').addEventListener('click', (e) => {
  const editBtn = e.target.closest('[data-edit-entry]');
  const deleteBtn = e.target.closest('[data-delete-entry]');
  if (editBtn) openIntakeForm(editBtn.dataset.editEntry);
  if (deleteBtn) openDeleteConfirm('entry', deleteBtn.dataset.deleteEntry);
});

$('#btn-add-intake').addEventListener('click', () => openIntakeForm());
$('#btn-add-intake-empty').addEventListener('click', () => openIntakeForm());

// ── Food Database Screen ───────────────────────────────────

let foodSearchQuery = '';

function renderFoods() {
  const foods = getFoods();
  const query = foodSearchQuery.trim().toLowerCase();
  const filtered = query
    ? foods.filter((f) => f.name.toLowerCase().includes(query))
    : foods;

  const listEl = $('#food-list');
  const emptyEl = $('#food-empty');
  listEl.innerHTML = '';

  if (filtered.length === 0 && foods.length === 0) {
    listEl.style.display = 'none';
    emptyEl.style.display = 'block';
  } else {
    listEl.style.display = 'flex';
    emptyEl.style.display = 'none';

    if (filtered.length === 0) {
      listEl.innerHTML =
        '<div class="empty-state"><p>לא נמצאו תוצאות</p></div>';
    } else {
      filtered.forEach((food) => {
        const modeText =
          food.proteinMode === 'per_unit'
            ? `${food.proteinValue} ג' ל${food.unitName}`
            : `${food.proteinValue} ג' ל-100 גרם`;
        const badge =
          food.proteinMode === 'per_unit' ? 'ליחידה' : 'ל-100 גרם';
        const div = document.createElement('div');
        div.className = 'record-item';
        div.innerHTML = `
          <div class="record-info">
            <div class="record-name">${esc(food.name)}</div>
            <div class="record-detail">${modeText} <span class="food-mode-badge">${badge}</span></div>
          </div>
          <div class="record-actions">
            <button class="btn-icon" data-edit-food="${food.id}" title="ערוך">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn-icon danger" data-delete-food="${food.id}" title="מחק">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        `;
        listEl.appendChild(div);
      });
    }
  }
}

$('#food-search').addEventListener('input', (e) => {
  foodSearchQuery = e.target.value;
  renderFoods();
});

$('#food-list').addEventListener('click', (e) => {
  const editBtn = e.target.closest('[data-edit-food]');
  const deleteBtn = e.target.closest('[data-delete-food]');
  if (editBtn) openFoodForm(editBtn.dataset.editFood);
  if (deleteBtn) openDeleteConfirm('food', deleteBtn.dataset.deleteFood);
});

$('#btn-add-food').addEventListener('click', () => openFoodForm());
$('#btn-add-food-empty').addEventListener('click', () => openFoodForm());

// ── Settings Screen ────────────────────────────────────────

function renderSettings() {
  const s = getSettings();
  $('#settings-goal').value = s.dailyProteinGoal;
  $('#settings-success').style.display = 'none';
}

$('#btn-save-settings').addEventListener('click', () => {
  const val = parseFloat($('#settings-goal').value);
  if (!val || val <= 0) {
    $('#settings-goal').classList.add('has-error');
    return;
  }
  $('#settings-goal').classList.remove('has-error');
  const s = getSettings();
  s.dailyProteinGoal = val;
  saveSettings(s);
  $('#settings-success').style.display = 'block';
  setTimeout(() => ($('#settings-success').style.display = 'none'), 2000);
});

// ── Modal Helpers ──────────────────────────────────────────

function openModal() {
  $('#modal-overlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  $('#modal-overlay').style.display = 'none';
  document.body.style.overflow = '';
  // Hide all modal children
  $('#modal-food-form').style.display = 'none';
  $('#modal-intake-form').style.display = 'none';
  $('#modal-confirm').style.display = 'none';
}

$('#modal-overlay').addEventListener('click', (e) => {
  if (e.target === $('#modal-overlay')) closeModal();
});

// ── Food Form ──────────────────────────────────────────────

let editingFoodId = null;

function openFoodForm(foodId) {
  editingFoodId = foodId || null;
  closeModal();
  $('#modal-food-form').style.display = 'block';
  openModal();

  // Clear
  clearErrors('food');
  $('#food-name').value = '';
  $('#food-protein').value = '';
  $('#food-unit').value = '';
  document.querySelector('input[name="protein-mode"][value="per_unit"]').checked = true;
  $('#unit-name-group').style.display = 'block';

  if (editingFoodId) {
    const food = getFoods().find((f) => f.id === editingFoodId);
    if (food) {
      $('#food-form-title').textContent = 'ערוך מזון';
      $('#food-name').value = food.name;
      $('#food-protein').value = food.proteinValue;
      document.querySelector(
        `input[name="protein-mode"][value="${food.proteinMode}"]`
      ).checked = true;
      if (food.proteinMode === 'per_unit') {
        $('#food-unit').value = food.unitName || '';
        $('#unit-name-group').style.display = 'block';
      } else {
        $('#unit-name-group').style.display = 'none';
      }
    }
  } else {
    $('#food-form-title').textContent = 'הוסף מזון';
  }
}

// Toggle unit name field
$$('input[name="protein-mode"]').forEach((r) => {
  r.addEventListener('change', () => {
    $('#unit-name-group').style.display =
      r.value === 'per_unit' && r.checked ? 'block' : 'none';
  });
});

$('#btn-save-food').addEventListener('click', () => {
  clearErrors('food');
  let valid = true;

  const name = $('#food-name').value.trim();
  const mode = document.querySelector('input[name="protein-mode"]:checked').value;
  const proteinVal = parseFloat($('#food-protein').value);
  const unitName = $('#food-unit').value.trim();

  if (!name) {
    showError('food-name', 'שם המזון הוא שדה חובה');
    valid = false;
  }
  if (isNaN(proteinVal) || proteinVal <= 0) {
    showError('food-protein', 'ערך החלבון חייב להיות מספר חיובי');
    valid = false;
  }
  if (mode === 'per_unit' && !unitName) {
    showError('food-unit', 'שם היחידה הוא שדה חובה כאשר החישוב הוא ליחידה');
    valid = false;
  }

  if (!valid) return;

  const foods = getFoods();
  const now = new Date().toISOString();

  if (editingFoodId) {
    const idx = foods.findIndex((f) => f.id === editingFoodId);
    if (idx !== -1) {
      foods[idx] = {
        ...foods[idx],
        name,
        proteinMode: mode,
        proteinValue: proteinVal,
        unitName: mode === 'per_unit' ? unitName : null,
        updatedAt: now,
      };
    }
  } else {
    foods.push({
      id: uid(),
      name,
      proteinMode: mode,
      proteinValue: proteinVal,
      unitName: mode === 'per_unit' ? unitName : null,
      createdAt: now,
      updatedAt: now,
    });
  }

  saveFoods(foods);
  closeModal();
  renderFoods();
});

$('#btn-cancel-food').addEventListener('click', closeModal);

// ── Intake Form ────────────────────────────────────────────

let editingEntryId = null;

function openIntakeForm(entryId) {
  editingEntryId = entryId || null;
  closeModal();
  $('#modal-intake-form').style.display = 'block';
  openModal();

  clearErrors('intake');
  const foods = getFoods();

  if (foods.length === 0) {
    $('#intake-no-foods').style.display = 'block';
    $('#intake-form-fields').style.display = 'none';
    return;
  }

  $('#intake-no-foods').style.display = 'none';
  $('#intake-form-fields').style.display = 'block';

  // Populate select
  const select = $('#intake-food-select');
  select.innerHTML = '<option value="">-- בחר מזון --</option>';
  foods.forEach((f) => {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.name;
    select.appendChild(opt);
  });

  $('#intake-amount').value = '';
  $('#intake-amount-group').style.display = 'none';
  $('#intake-preview').style.display = 'none';

  if (editingEntryId) {
    const entry = getEntries().find((e) => e.id === editingEntryId);
    if (entry) {
      $('#intake-form-title').textContent = 'ערוך צריכה';
      select.value = entry.foodId;
      updateIntakeFormForFood(entry.foodId);
      $('#intake-amount').value = entry.amount;
      updateIntakePreview();
    }
  } else {
    $('#intake-form-title').textContent = 'הוסף צריכה';
  }
}

function updateIntakeFormForFood(foodId) {
  const food = getFoods().find((f) => f.id === foodId);
  if (!food) {
    $('#intake-amount-group').style.display = 'none';
    $('#intake-preview').style.display = 'none';
    return;
  }

  $('#intake-amount-group').style.display = 'block';

  if (food.proteinMode === 'per_unit') {
    $('#intake-amount-label').textContent = `מספר יחידות (${food.unitName})`;
    $('#intake-amount').placeholder = 'לדוגמה: 2';
  } else {
    $('#intake-amount-label').textContent = 'כמות בגרמים';
    $('#intake-amount').placeholder = 'לדוגמה: 200';
  }

  updateIntakePreview();
}

function updateIntakePreview() {
  const foodId = $('#intake-food-select').value;
  const amount = parseFloat($('#intake-amount').value);
  const food = getFoods().find((f) => f.id === foodId);

  if (!food || isNaN(amount) || amount <= 0) {
    $('#intake-preview').style.display = 'none';
    return;
  }

  let protein;
  if (food.proteinMode === 'per_unit') {
    protein = amount * food.proteinValue;
  } else {
    protein = (amount / 100) * food.proteinValue;
  }

  $('#intake-calc-protein').textContent = `${round(protein, 1)} גרם`;
  $('#intake-preview').style.display = 'flex';
}

$('#intake-food-select').addEventListener('change', (e) => {
  updateIntakeFormForFood(e.target.value);
});

$('#intake-amount').addEventListener('input', updateIntakePreview);

$('#btn-save-intake').addEventListener('click', () => {
  clearErrors('intake');
  let valid = true;

  const foodId = $('#intake-food-select').value;
  const amount = parseFloat($('#intake-amount').value);
  const food = getFoods().find((f) => f.id === foodId);

  if (!foodId || !food) {
    showError('intake-food', 'יש לבחור מזון');
    valid = false;
  }
  if (isNaN(amount) || amount <= 0) {
    showError('intake-amount', 'הכמות חייבת להיות מספר חיובי');
    valid = false;
  }

  if (!valid) return;

  let protein;
  if (food.proteinMode === 'per_unit') {
    protein = amount * food.proteinValue;
  } else {
    protein = (amount / 100) * food.proteinValue;
  }

  const entries = getEntries();
  const now = new Date().toISOString();

  if (editingEntryId) {
    const idx = entries.findIndex((e) => e.id === editingEntryId);
    if (idx !== -1) {
      entries[idx] = {
        ...entries[idx],
        foodId: food.id,
        foodNameSnapshot: food.name,
        amount,
        amountType: food.proteinMode === 'per_unit' ? 'units' : 'grams',
        calculatedProtein: protein,
        updatedAt: now,
      };
    }
  } else {
    entries.push({
      id: uid(),
      date: todayStr(),
      foodId: food.id,
      foodNameSnapshot: food.name,
      amount,
      amountType: food.proteinMode === 'per_unit' ? 'units' : 'grams',
      calculatedProtein: protein,
      createdAt: now,
      updatedAt: now,
    });
  }

  saveEntries(entries);
  closeModal();
  showScreen('home');
});

$('#btn-cancel-intake').addEventListener('click', closeModal);

$('#btn-goto-foods-from-intake').addEventListener('click', () => {
  closeModal();
  showScreen('foods');
});

// ── Delete Confirmation ────────────────────────────────────

let deleteTarget = { type: null, id: null };

function openDeleteConfirm(type, id) {
  deleteTarget = { type, id };
  closeModal();
  $('#modal-confirm').style.display = 'block';

  if (type === 'food') {
    const food = getFoods().find((f) => f.id === id);
    $('#confirm-message').textContent = `האם אתה בטוח שברצונך למחוק את "${food ? food.name : ''}"?`;
  } else {
    $('#confirm-message').textContent = 'האם אתה בטוח שברצונך למחוק רשומה זו?';
  }

  openModal();
}

$('#btn-confirm-delete').addEventListener('click', () => {
  if (deleteTarget.type === 'food') {
    const foods = getFoods().filter((f) => f.id !== deleteTarget.id);
    saveFoods(foods);
    closeModal();
    renderFoods();
  } else if (deleteTarget.type === 'entry') {
    const entries = getEntries().filter((e) => e.id !== deleteTarget.id);
    saveEntries(entries);
    closeModal();
    renderHome();
  }
});

$('#btn-confirm-cancel').addEventListener('click', closeModal);

// ── Error Helpers ──────────────────────────────────────────

function showError(fieldId, msg) {
  const errEl = $(`#error-${fieldId}`);
  if (errEl) errEl.textContent = msg;
  const input = $(`#${fieldId.replace('error-', '')}`);
  if (input) input.classList.add('has-error');
  // Try finding the input by constructing the id
  const inputEl = $(`#${fieldId.startsWith('food-') || fieldId.startsWith('intake-') ? fieldId : ''}`);
  if (inputEl) inputEl.classList.add('has-error');
}

function clearErrors(prefix) {
  $$(`[id^="error-${prefix}"]`).forEach((el) => (el.textContent = ''));
  if (prefix === 'food') {
    $('#food-name').classList.remove('has-error');
    $('#food-protein').classList.remove('has-error');
    $('#food-unit').classList.remove('has-error');
  }
  if (prefix === 'intake') {
    $('#intake-food-select').classList.remove('has-error');
    $('#intake-amount').classList.remove('has-error');
  }
}

function esc(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ── Init ───────────────────────────────────────────────────

showScreen('home');
