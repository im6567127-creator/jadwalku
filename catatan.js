DB.ready().then(async () => {
  const list = $('#notes-list');
  const count = $('#notes-count');
  const form = $('#note-form');
  const sheet = $('#note-sheet');
  const message = $('#note-message');
  const deleteButton = $('#delete-note');
  const titleField = $('#note-title');
  const contentField = $('#note-content');
  const tagField = $('#note-tag');
  const pinnedField = $('#note-pinned');
  let notes = [];
  let activeTag = '';
  let searchTerm = '';

  function showMessage(text, type = '') {
    message.textContent = text;
    message.className = `form-message${type ? ` ${type}` : ''}`;
  }

  function openNewNote() {
    form.reset();
    $('#note-id').value = '';
    $('#note-sheet-title').textContent = 'Catatan baru';
    deleteButton.hidden = true;
    showMessage('');
    window.openAppSheet('note-sheet');
  }

  function openEditNote(note) {
    form.reset();
    $('#note-id').value = note.id;
    titleField.value = note.title;
    contentField.value = note.content;
    tagField.value = note.tag;
    pinnedField.checked = note.pinned;
    $('#note-sheet-title').textContent = 'Edit catatan';
    deleteButton.hidden = false;
    showMessage('');
    window.openAppSheet('note-sheet');
  }

  function render() {
    const query = searchTerm.toLocaleLowerCase('id-ID');
    const visible = notes.filter(note =>
      (!activeTag || note.tag === activeTag) &&
      (!query || `${note.title}\n${note.content}`.toLocaleLowerCase('id-ID').includes(query))
    ).sort((left, right) =>
      Number(right.pinned) - Number(left.pinned) ||
      String(right.updatedAt).localeCompare(String(left.updatedAt))
    );

    count.textContent = `${visible.length} dari ${notes.length} catatan`;
    if (!notes.length) {
      list.innerHTML = `<div class="empty-state">
        <span class="empty-state-icon" aria-hidden="true">✎</span>
        <div class="empty-state-copy"><strong>Simpan ide sebelum lupa</strong><p>Catatan kecil hari ini bisa jadi langkah besar nanti.</p></div>
        <button class="empty-state-action" type="button" data-note-new>Buat catatan</button>
      </div>`;
      return;
    }
    if (!visible.length) {
      list.innerHTML = `<div class="empty-state">
        <span class="empty-state-icon" aria-hidden="true">⌕</span>
        <div class="empty-state-copy"><strong>Belum menemukan catatan</strong><p>Coba kata kunci atau tag yang berbeda.</p></div>
      </div>`;
      return;
    }
    list.innerHTML = visible.map(note => `<article class="note-card${note.pinned ? ' is-pinned' : ''}">
      <div class="note-card-head">
        <span class="note-tag">${escapeHTML(note.tag)}</span>
        <button class="note-pin${note.pinned ? ' active' : ''}" type="button" data-note-pin="${escapeHTML(note.id)}" aria-pressed="${note.pinned}" aria-label="${note.pinned ? 'Lepas sematan' : 'Sematkan'}">${note.pinned ? '★ Disematkan' : '☆ Sematkan'}</button>
      </div>
      <button class="note-open" type="button" data-note-edit="${escapeHTML(note.id)}">
        <span class="note-title">${escapeHTML(note.title)}</span>
        <span class="note-content">${note.content ? escapeHTML(note.content).replace(/\n/g, '<br>') : '<span class="note-placeholder">Belum ada isi tambahan.</span>'}</span>
      </button>
      <div class="note-card-foot">
        <span class="note-updated">Diperbarui ${escapeHTML(formatDate(String(note.updatedAt).slice(0, 10)))}</span>
        <div class="note-actions">
          <a class="note-convert" href="jadwal.html?fromNote=${encodeURIComponent(note.id)}">Jadikan Jadwal</a>
          <button class="icon-action" type="button" data-note-edit="${escapeHTML(note.id)}">Edit</button>
          <button class="icon-action danger" type="button" data-note-delete="${escapeHTML(note.id)}">Hapus</button>
        </div>
      </div>
    </article>`).join('');
  }

  async function refresh() {
    notes = await DB.getAll('notes');
    render();
  }

  $('#note-search').addEventListener('input', event => {
    searchTerm = event.target.value.trim();
    render();
  });

  $('#note-filters').addEventListener('click', event => {
    const button = event.target.closest('[data-note-tag]');
    if (!button) return;
    activeTag = button.dataset.noteTag;
    $('#note-filters').querySelectorAll('[data-note-tag]').forEach(filter => {
      filter.classList.toggle('active', filter === button);
      filter.setAttribute('aria-pressed', String(filter === button));
    });
    render();
  });

  document.addEventListener('click', async event => {
    const newButton = event.target.closest('[data-note-new]');
    if (newButton) {
      openNewNote();
      return;
    }

    const editButton = event.target.closest('[data-note-edit]');
    if (editButton) {
      const note = notes.find(item => item.id === editButton.dataset.noteEdit);
      if (note) openEditNote(note);
      return;
    }

    const pinButton = event.target.closest('[data-note-pin]');
    if (pinButton) {
      const note = notes.find(item => item.id === pinButton.dataset.notePin);
      if (!note) return;
      try {
        await DB.update('notes', note.id, { pinned: !note.pinned });
        await refresh();
      } catch (error) {
        DB.showError(error);
      }
      return;
    }

    const removeButton = event.target.closest('[data-note-delete]');
    if (removeButton) {
      const note = notes.find(item => item.id === removeButton.dataset.noteDelete);
      if (!note || !confirm(`Hapus catatan "${note.title}"?`)) return;
      try {
        await DB.delete('notes', note.id);
        await refresh();
      } catch (error) {
        DB.showError(error);
      }
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const id = $('#note-id').value;
    const value = {
      title: titleField.value.trim(),
      content: contentField.value.trim(),
      tag: tagField.value,
      pinned: pinnedField.checked
    };
    if (!value.title) {
      showMessage('Judul catatan wajib diisi.', 'error');
      titleField.focus();
      return;
    }
    try {
      if (id) await DB.update('notes', id, value);
      else await DB.add('notes', value);
      sheet.close();
      await refresh();
    } catch (error) {
      showMessage(error.message || 'Catatan tidak dapat disimpan.', 'error');
    }
  });

  deleteButton.addEventListener('click', async () => {
    const id = $('#note-id').value;
    const note = notes.find(item => item.id === id);
    if (!note || !confirm(`Hapus catatan "${note.title}"?`)) return;
    try {
      await DB.delete('notes', id);
      sheet.close();
      await refresh();
    } catch (error) {
      showMessage(error.message || 'Catatan tidak dapat dihapus.', 'error');
    }
  });

  sheet.addEventListener('close', () => {
    form.reset();
    $('#note-id').value = '';
    showMessage('');
  });

  document.addEventListener('jadwalku:data-changed', () => {
    refresh().catch(error => DB.showError(error));
  });
  await Reminder.start();
  await refresh();
}).catch(error => DB.showError(error));
