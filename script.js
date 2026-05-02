// ===== STATE =====
let tasks = JSON.parse(localStorage.getItem('tasks')) || [];
let currentFilter = 'all';
let currentPriority = 'all';
let currentTag = null;
let currentSort = 'newest';
let searchQuery = '';
let editingId = null;
let undoStack = null;
let toastTimer = null;

// ===== DOM REFS =====
const taskList       = document.getElementById('task-list');
const emptyState     = document.getElementById('empty-state');
const addBtn         = document.getElementById('add-task-btn');
const titleInput     = document.getElementById('task-title');
const descInput      = document.getElementById('task-desc');
const dateInput      = document.getElementById('task-date');
const priorityInput  = document.getElementById('task-priority');
const tagsInput      = document.getElementById('task-tags');
const filterBtns     = document.querySelectorAll('.filter-btn[data-filter]');
const priorityBtns   = document.querySelectorAll('.filter-btn[data-priority]');
const tagFilterList  = document.getElementById('tag-filter-list');
const sortSelect     = document.getElementById('sort-select');
const searchInput    = document.getElementById('search-input');
const modalOverlay   = document.getElementById('modal-overlay');
const modalClose     = document.getElementById('modal-close');
const modalCancel    = document.getElementById('modal-cancel');
const modalSave      = document.getElementById('modal-save');
const editTitle      = document.getElementById('edit-title');
const editDesc       = document.getElementById('edit-desc');
const editDate       = document.getElementById('edit-date');
const editPriority   = document.getElementById('edit-priority');
const editTags       = document.getElementById('edit-tags');
const tasksTitle     = document.getElementById('tasks-title');
const tasksCount     = document.getElementById('tasks-count');
const statTotal      = document.getElementById('stat-total');
const statDone       = document.getElementById('stat-done');
const statPending    = document.getElementById('stat-pending');
const exportBtn      = document.getElementById('export-btn');
const importFile     = document.getElementById('import-file');
const toast          = document.getElementById('toast');
const toastMsg       = document.getElementById('toast-msg');
const toastUndo      = document.getElementById('toast-undo');

// ===== STORAGE =====
function saveTasks() {
  localStorage.setItem('tasks', JSON.stringify(tasks));
}

// ===== ID =====
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ===== DATE UTILS =====
function formatDate(dateStr) {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(month) - 1]} ${parseInt(day)}, ${year}`;
}

function isOverdue(dateStr) {
  if (!dateStr) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(dateStr + 'T00:00:00') < today;
}

// ===== PARSE TAGS =====
function parseTags(str) {
  return str.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
}

// ===== PRIORITY ORDER =====
const PRIO_ORDER = { high: 0, medium: 1, low: 2 };

// ===== STATS =====
function updateStats() {
  const total   = tasks.length;
  const done    = tasks.filter(t => t.completed).length;
  statTotal.textContent   = total;
  statDone.textContent    = done;
  statPending.textContent = total - done;
}

// ===== ALL TAGS =====
function getAllTags() {
  const set = new Set();
  tasks.forEach(t => (t.tags || []).forEach(tag => set.add(tag)));
  return [...set].sort();
}

function renderTagFilters() {
  const tags = getAllTags();
  if (tags.length === 0) {
    tagFilterList.innerHTML = '<span class="tag-filter-empty">No tags yet</span>';
    return;
  }
  tagFilterList.innerHTML = tags.map(tag =>
    `<button class="tag-chip${currentTag === tag ? ' active' : ''}" data-tag="${tag}">${tag}</button>`
  ).join('');

  tagFilterList.querySelectorAll('.tag-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      currentTag = currentTag === btn.dataset.tag ? null : btn.dataset.tag;
      renderTagFilters();
      render();
    });
  });
}

// ===== GET FILTERED + SORTED TASKS =====
function getVisibleTasks() {
  let list = [...tasks];

  // Status filter
  if (currentFilter === 'completed') list = list.filter(t => t.completed);
  if (currentFilter === 'pending')   list = list.filter(t => !t.completed);

  // Priority filter
  if (currentPriority !== 'all') list = list.filter(t => t.priority === currentPriority);

  // Tag filter
  if (currentTag) list = list.filter(t => (t.tags || []).includes(currentTag));

  // Search
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(t =>
      t.title.toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q) ||
      (t.tags || []).some(tag => tag.includes(q))
    );
  }

  // Sort
  list.sort((a, b) => {
    switch (currentSort) {
      case 'oldest':   return new Date(a.createdAt) - new Date(b.createdAt);
      case 'due':
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return new Date(a.dueDate) - new Date(b.dueDate);
      case 'priority': return PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority];
      case 'alpha':    return a.title.localeCompare(b.title);
      default:         return new Date(b.createdAt) - new Date(a.createdAt);
    }
  });

  return list;
}

// ===== RENDER =====
function render() {
  const filtered = getVisibleTasks();

  const labels = { all: 'All Tasks', pending: 'Pending Tasks', completed: 'Completed Tasks' };
  let title = labels[currentFilter];
  if (searchQuery) title = `Results for "${searchQuery}"`;
  tasksTitle.textContent = title;
  tasksCount.textContent = `${filtered.length} task${filtered.length !== 1 ? 's' : ''}`;

  // Remove old cards
  Array.from(taskList.children).forEach(child => {
    if (child.id !== 'empty-state') child.remove();
  });

  if (filtered.length === 0) {
    emptyState.style.display = 'flex';
    emptyState.querySelector('.empty-text').textContent =
      searchQuery ? 'No matching tasks.' : 'No tasks here yet.';
    emptyState.querySelector('.empty-sub').textContent =
      searchQuery ? 'Try a different search term.' : 'Add your first task using the form.';
    return;
  }

  emptyState.style.display = 'none';
  filtered.forEach(task => taskList.appendChild(buildCard(task)));
  updateStats();
  renderTagFilters();
}

// ===== BUILD CARD =====
function buildCard(task) {
  const card = document.createElement('div');
  const prio = task.priority || 'medium';
  card.className = `task-card priority-${prio}${task.completed ? ' completed' : ''}`;
  card.dataset.id = task.id;

  const overdueClass = (!task.completed && task.dueDate && isOverdue(task.dueDate)) ? ' overdue' : '';
  const dueDateHtml = task.dueDate
    ? `<span class="task-due${overdueClass}">📅 ${overdueClass ? '⚠ ' : ''}${formatDate(task.dueDate)}</span>`
    : '';

  const tagsHtml = (task.tags || []).length
    ? `<div class="task-tags">${task.tags.map(t => `<span class="task-tag">#${t}</span>`).join('')}</div>`
    : '';

  const prioLabel = { high: 'High', medium: 'Medium', low: 'Low' }[prio];

  card.innerHTML = `
    <div class="task-body">
      <div class="task-top">
        <span class="task-title">${escapeHtml(task.title)}</span>
        <span class="task-badge status-${task.completed ? 'completed' : 'pending'}">
          ${task.completed ? '✓ Done' : '● Pending'}
        </span>
        <span class="task-badge prio-${prio}">${prioLabel}</span>
      </div>
      ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}
      <div class="task-meta">
        ${dueDateHtml}
        ${tagsHtml}
      </div>
    </div>
    <div class="task-actions">
      <button class="action-btn complete-btn">${task.completed ? '↺ Undo' : '✓ Done'}</button>
      <button class="action-btn edit-btn">✎ Edit</button>
      <button class="action-btn delete-btn">✕ Delete</button>
    </div>
  `;

  card.querySelector('.complete-btn').addEventListener('click', () => toggleComplete(task.id));
  card.querySelector('.edit-btn').addEventListener('click', () => openEdit(task.id));
  card.querySelector('.delete-btn').addEventListener('click', () => deleteTask(task.id));
  return card;
}

// ===== ESCAPE HTML =====
function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

// ===== ADD TASK =====
function addTask() {
  const title = titleInput.value.trim();
  if (!title) {
    shake(titleInput);
    return;
  }
  const task = {
    id: generateId(),
    title,
    description: descInput.value.trim(),
    dueDate: dateInput.value || null,
    priority: priorityInput.value,
    tags: parseTags(tagsInput.value),
    completed: false,
    createdAt: new Date().toISOString()
  };
  tasks.unshift(task);
  saveTasks();
  titleInput.value = '';
  descInput.value = '';
  dateInput.value = '';
  tagsInput.value = '';
  priorityInput.value = 'medium';
  render();
  updateStats();
  renderTagFilters();
  showToast('Task added ✓');
}

// ===== TOGGLE =====
function toggleComplete(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  saveTasks();
  render();
  updateStats();
  showToast(task.completed ? 'Marked as done ✓' : 'Marked as pending');
}

// ===== DELETE =====
function deleteTask(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  const snapshot = [...tasks];
  const card = taskList.querySelector(`[data-id="${id}"]`);
  if (card) {
    card.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
    card.style.opacity = '0';
    card.style.transform = 'translateX(20px)';
  }
  setTimeout(() => {
    tasks = tasks.filter(t => t.id !== id);
    saveTasks();
    render();
    updateStats();
    renderTagFilters();
    // Undo support
    undoStack = snapshot;
    showToast('Task deleted', true);
  }, 180);
}

// ===== EDIT =====
function openEdit(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  editingId = id;
  editTitle.value    = task.title;
  editDesc.value     = task.description;
  editDate.value     = task.dueDate || '';
  editPriority.value = task.priority || 'medium';
  editTags.value     = (task.tags || []).join(', ');
  modalOverlay.classList.add('active');
  setTimeout(() => editTitle.focus(), 100);
}

function closeModal() {
  modalOverlay.classList.remove('active');
  editingId = null;
}

function saveEdit() {
  const title = editTitle.value.trim();
  if (!title) { shake(editTitle); return; }
  const task = tasks.find(t => t.id === editingId);
  if (!task) return;
  task.title       = title;
  task.description = editDesc.value.trim();
  task.dueDate     = editDate.value || null;
  task.priority    = editPriority.value;
  task.tags        = parseTags(editTags.value);
  saveTasks();
  closeModal();
  render();
  renderTagFilters();
  showToast('Task updated ✓');
}

// ===== SHAKE =====
function shake(el) {
  el.focus();
  el.style.borderColor = 'var(--danger)';
  el.animate([
    { transform: 'translateX(0)' },
    { transform: 'translateX(-6px)' },
    { transform: 'translateX(6px)' },
    { transform: 'translateX(-4px)' },
    { transform: 'translateX(0)' }
  ], { duration: 300, easing: 'ease' });
  setTimeout(() => el.style.borderColor = '', 1500);
}

// ===== TOAST =====
function showToast(msg, withUndo = false) {
  clearTimeout(toastTimer);
  toastMsg.textContent = msg;
  toastUndo.style.display = withUndo ? 'inline-block' : 'none';
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), withUndo ? 5000 : 2500);
}

toastUndo.addEventListener('click', () => {
  if (undoStack) {
    tasks = undoStack;
    undoStack = null;
    saveTasks();
    render();
    updateStats();
    renderTagFilters();
    toast.classList.remove('show');
    showToast('Restored ✓');
  }
});

// ===== EXPORT =====
exportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `tasks-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported successfully ✓');
});

// ===== IMPORT =====
importFile.addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (!Array.isArray(imported)) throw new Error('Not an array');
      // Merge: skip duplicates by id
      const existingIds = new Set(tasks.map(t => t.id));
      const newTasks = imported.filter(t => t.id && t.title && !existingIds.has(t.id));
      tasks = [...newTasks, ...tasks];
      saveTasks();
      render();
      updateStats();
      renderTagFilters();
      showToast(`Imported ${newTasks.length} task(s) ✓`);
    } catch {
      showToast('Invalid JSON file');
    }
    importFile.value = '';
  };
  reader.readAsText(file);
});

// ===== FILTERS =====
filterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    currentFilter = btn.dataset.filter;
    filterBtns.forEach(b => b.classList.toggle('active', b === btn));
    render();
  });
});

priorityBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    currentPriority = btn.dataset.priority;
    priorityBtns.forEach(b => b.classList.toggle('active', b === btn));
    render();
  });
});

sortSelect.addEventListener('change', () => {
  currentSort = sortSelect.value;
  render();
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value.trim();
  render();
});

// ===== MODAL EVENTS =====
modalClose.addEventListener('click', closeModal);
modalCancel.addEventListener('click', closeModal);
modalSave.addEventListener('click', saveEdit);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });

// ===== KEYBOARD SHORTCUTS =====
document.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  // Escape
  if (e.key === 'Escape') {
    if (modalOverlay.classList.contains('active')) { closeModal(); return; }
    if (searchInput === document.activeElement) { searchInput.blur(); searchInput.value = ''; searchQuery = ''; render(); return; }
  }

  // / → focus search
  if (e.key === '/' && !isTyping) {
    e.preventDefault();
    searchInput.focus();
    return;
  }

  // N → focus title (new task)
  if ((e.key === 'n' || e.key === 'N') && !isTyping && !modalOverlay.classList.contains('active')) {
    e.preventDefault();
    titleInput.focus();
    titleInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // Enter in title field → add task
  if (e.key === 'Enter' && document.activeElement === titleInput) {
    addTask();
    return;
  }

  // Enter in modal fields → save
  if (e.key === 'Enter' && modalOverlay.classList.contains('active') && tag === 'INPUT') {
    saveEdit();
  }
});

// ===== ADD BUTTON =====
addBtn.addEventListener('click', addTask);

// ===== INIT =====
updateStats();
renderTagFilters();
render();