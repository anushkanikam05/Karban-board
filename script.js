/* =========================================================
   Kanban Board — script.js
   Vanilla JS, HTML5 Drag & Drop, LocalStorage persistence
========================================================= */

const STORAGE_KEY = 'kanban-board-state-v1';
const STATUSES = ['todo', 'doing', 'done'];

let state = {
  tasks: [] // { id, title, status, order, createdAt }
};

let draggedTaskId = null;
let deleteTargetId = null;
let pendingAddStatus = 'todo';

/* ---------------------------------------------------------
   Persistence
--------------------------------------------------------- */
function saveBoard() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to save board:', err);
  }
}

function loadBoard() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tasks)) {
        state = parsed;
        return;
      }
    }
  } catch (err) {
    console.error('Failed to load board:', err);
  }
  // Seed with a few sample tasks on first run
  state = {
    tasks: [
      { id: uid(), title: 'Welcome to your Kanban board', status: 'todo', order: 0, createdAt: Date.now() },
      { id: uid(), title: 'Drag cards between columns', status: 'doing', order: 0, createdAt: Date.now() },
      { id: uid(), title: 'Try adding your own task', status: 'todo', order: 1, createdAt: Date.now() }
    ]
  };
}

function uid() {
  return 'task-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

/* ---------------------------------------------------------
   Task operations
--------------------------------------------------------- */
function createTask(title, status) {
  const columnTasks = state.tasks.filter(t => t.status === status);
  const maxOrder = columnTasks.reduce((max, t) => Math.max(max, t.order), -1);
  const task = {
    id: uid(),
    title: title.trim(),
    status,
    order: maxOrder + 1,
    createdAt: Date.now()
  };
  state.tasks.push(task);
  saveBoard();
  renderBoard();
  showToast(`Added to ${statusLabel(status)}`, 'success');
}

function deleteTask(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  const cardEl = document.querySelector(`[data-task-id="${taskId}"]`);
  if (cardEl) {
    cardEl.classList.add('removing');
    setTimeout(() => {
      state.tasks = state.tasks.filter(t => t.id !== taskId);
      saveBoard();
      renderBoard();
      if (task) showToast('Task deleted', 'danger');
    }, 200);
  } else {
    state.tasks = state.tasks.filter(t => t.id !== taskId);
    saveBoard();
    renderBoard();
  }
}

function moveTask(taskId, newStatus, newOrder) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  const oldStatus = task.status;

  // Remove from old column ordering
  task.status = newStatus;
  task.order = newOrder;

  normalizeColumnOrders(oldStatus);
  normalizeColumnOrders(newStatus);

  saveBoard();
  renderBoard();

  if (oldStatus !== newStatus) {
    showToast(`Moved to ${statusLabel(newStatus)}`, 'success');
  }
}

function normalizeColumnOrders(status) {
  const columnTasks = state.tasks
    .filter(t => t.status === status)
    .sort((a, b) => a.order - b.order);
  columnTasks.forEach((t, i) => { t.order = i; });
}

function statusLabel(status) {
  return { todo: 'To Do', doing: 'Doing', done: 'Done' }[status] || status;
}

/* ---------------------------------------------------------
   Rendering
--------------------------------------------------------- */
function renderBoard() {
  STATUSES.forEach(status => {
    const listEl = document.getElementById(`list-${status}`);
    const columnTasks = state.tasks
      .filter(t => t.status === status)
      .sort((a, b) => a.order - b.order);

    listEl.innerHTML = '';

    if (columnTasks.length === 0) {
      listEl.appendChild(buildEmptyState());
    } else {
      columnTasks.forEach(task => {
        listEl.appendChild(buildTaskCard(task));
      });
    }
  });

  updateCounters();
  enableDragDrop();
}

function buildEmptyState() {
  const div = document.createElement('div');
  div.className = 'empty-state';
  div.innerHTML = `
    <span class="emoji" aria-hidden="true">📭</span>
    <span class="label">No tasks yet</span>
  `;
  return div;
}

function buildTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'task-card';
  card.setAttribute('draggable', 'true');
  card.setAttribute('data-task-id', task.id);
  card.setAttribute('tabindex', '0');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', `Task: ${task.title}`);

  card.innerHTML = `
    <div class="task-card-top">
      <span class="task-title"></span>
      <button class="task-delete-btn" aria-label="Delete task: ${escapeAttr(task.title)}">
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
          <path d="M2.5 4H12.5M5.5 4V2.5C5.5 2.22386 5.72386 2 6 2H9C9.27614 2 9.5 2.22386 9.5 2.5V4M6.5 7V10.5M8.5 7V10.5M3.5 4L4 12C4 12.5523 4.44772 13 5 13H10C10.5523 13 11 12.5523 11 12L11.5 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
    <span class="task-meta"></span>
  `;

  // Set text content safely (avoids HTML injection from task titles)
  card.querySelector('.task-title').textContent = task.title;
  card.querySelector('.task-meta').textContent = formatDate(task.createdAt);

  card.querySelector('.task-delete-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    openDeleteModal(task.id, task.title);
  });

  return card;
}

function escapeAttr(str) {
  return String(str).replace(/"/g, '&quot;');
}

function formatDate(timestamp) {
  const d = new Date(timestamp);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function updateCounters() {
  STATUSES.forEach(status => {
    const count = state.tasks.filter(t => t.status === status).length;
    document.getElementById(`counter-${status}`).textContent = count;
  });
}

/* ---------------------------------------------------------
   Drag & Drop (HTML5 native API)
--------------------------------------------------------- */
function enableDragDrop() {
  const cards = document.querySelectorAll('.task-card');
  const lists = document.querySelectorAll('.task-list');
  const columns = document.querySelectorAll('.column');

  cards.forEach(card => {
    card.addEventListener('dragstart', handleDragStart);
    card.addEventListener('dragend', handleDragEnd);
  });

  lists.forEach(list => {
    list.addEventListener('dragover', handleDragOver);
    list.addEventListener('drop', handleDrop);
  });

  columns.forEach(col => {
    col.addEventListener('dragenter', () => col.classList.add('drag-over'));
    col.addEventListener('dragleave', (e) => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    });
  });
}

function handleDragStart(e) {
  draggedTaskId = e.currentTarget.getAttribute('data-task-id');
  e.currentTarget.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  try {
    e.dataTransfer.setData('text/plain', draggedTaskId);
  } catch (err) { /* Safari fallback not required */ }
}

function handleDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
  document.querySelectorAll('.column').forEach(c => c.classList.remove('drag-over'));
  draggedTaskId = null;
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';

  const list = e.currentTarget;
  const afterElement = getDragAfterElement(list, e.clientY);
  const draggingCard = document.querySelector('.task-card.dragging');
  if (!draggingCard) return;

  // Remove empty-state if present while dragging over
  const emptyState = list.querySelector('.empty-state');
  if (emptyState) emptyState.remove();

  if (afterElement == null) {
    list.appendChild(draggingCard);
  } else {
    list.insertBefore(draggingCard, afterElement);
  }

  autoScrollList(list, e.clientY);
}

function getDragAfterElement(list, y) {
  const cards = [...list.querySelectorAll('.task-card:not(.dragging)')];
  return cards.reduce((closest, card) => {
    const box = card.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset, element: card };
    }
    return closest;
  }, { offset: Number.NEGATIVE_INFINITY, element: null }).element;
}

function autoScrollList(list, y) {
  const rect = list.getBoundingClientRect();
  const threshold = 40;
  if (y - rect.top < threshold) {
    list.scrollTop -= 12;
  } else if (rect.bottom - y < threshold) {
    list.scrollTop += 12;
  }
}

function handleDrop(e) {
  e.preventDefault();
  const list = e.currentTarget;
  const newStatus = list.getAttribute('data-status');
  const column = list.closest('.column');
  if (column) column.classList.remove('drag-over');

  if (!draggedTaskId) return;

  // Determine new order based on current DOM position within the list
  const cardEls = [...list.querySelectorAll('.task-card')];
  const newOrder = cardEls.findIndex(el => el.getAttribute('data-task-id') === draggedTaskId);

  moveTask(draggedTaskId, newStatus, newOrder === -1 ? cardEls.length : newOrder);
}

/* ---------------------------------------------------------
   Add Task Modal
--------------------------------------------------------- */
const modalOverlay = document.getElementById('modalOverlay');
const taskInput = document.getElementById('taskInput');
const inputError = document.getElementById('inputError');
const modalSubtitle = document.getElementById('modalSubtitle');

function openAddModal(status) {
  pendingAddStatus = status;
  modalSubtitle.textContent = `Adding to ${statusLabel(status)}`;
  taskInput.value = '';
  taskInput.classList.remove('error');
  inputError.classList.remove('visible');
  modalOverlay.classList.add('open');
  modalOverlay.setAttribute('aria-hidden', 'false');
  setTimeout(() => taskInput.focus(), 60);
}

function closeAddModal() {
  modalOverlay.classList.remove('open');
  modalOverlay.setAttribute('aria-hidden', 'true');
}

function submitAddTask() {
  const value = taskInput.value.trim();
  if (!value) {
    taskInput.classList.add('error');
    inputError.classList.add('visible');
    taskInput.focus();
    return;
  }
  createTask(value, pendingAddStatus);
  closeAddModal();
}

document.querySelectorAll('.add-task-btn').forEach(btn => {
  btn.addEventListener('click', () => openAddModal(btn.getAttribute('data-status')));
});

document.getElementById('confirmAddBtn').addEventListener('click', submitAddTask);
document.getElementById('cancelBtn').addEventListener('click', closeAddModal);

taskInput.addEventListener('input', () => {
  taskInput.classList.remove('error');
  inputError.classList.remove('visible');
});

taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitAddTask();
});

modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeAddModal();
});

/* ---------------------------------------------------------
   Delete Confirm Modal
--------------------------------------------------------- */
const deleteOverlay = document.getElementById('deleteOverlay');
const deleteTaskName = document.getElementById('deleteTaskName');

function openDeleteModal(taskId, title) {
  deleteTargetId = taskId;
  deleteTaskName.textContent = `"${title}"`;
  deleteOverlay.classList.add('open');
  deleteOverlay.setAttribute('aria-hidden', 'false');
}

function closeDeleteModal() {
  deleteOverlay.classList.remove('open');
  deleteOverlay.setAttribute('aria-hidden', 'true');
  deleteTargetId = null;
}

document.getElementById('confirmDeleteBtn').addEventListener('click', () => {
  if (deleteTargetId) deleteTask(deleteTargetId);
  closeDeleteModal();
});
document.getElementById('cancelDeleteBtn').addEventListener('click', closeDeleteModal);
deleteOverlay.addEventListener('click', (e) => {
  if (e.target === deleteOverlay) closeDeleteModal();
});

/* ---------------------------------------------------------
   Global ESC key closes any open modal
--------------------------------------------------------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (modalOverlay.classList.contains('open')) closeAddModal();
    if (deleteOverlay.classList.contains('open')) closeDeleteModal();
  }
});

/* ---------------------------------------------------------
   Toast notifications
--------------------------------------------------------- */
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('leaving');
    setTimeout(() => toast.remove(), 260);
  }, 2200);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/* ---------------------------------------------------------
   Header date
--------------------------------------------------------- */
function renderCurrentDate() {
  const el = document.getElementById('currentDate');
  const now = new Date();
  el.textContent = now.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  });
}

/* ---------------------------------------------------------
   Init
--------------------------------------------------------- */
function init() {
  renderCurrentDate();
  loadBoard();
  renderBoard();
}

document.addEventListener('DOMContentLoaded', init);
