const DB_NAME = 'JadwalKuDatabase';
const DB_VERSION = 4;
const DB_STORES = ['schedules', 'transactions', 'savings', 'business_projects', 'monthly_recaps', 'notes', 'tasks'];
const DB_METADATA_STORE = 'metadata';
const RINGTONE_METADATA_KEY = 'reminder-ringtone';
const MAX_CUSTOM_RINGTONE_SIZE = 3 * 1024 * 1024;
const DB_MIRROR_KEY = 'jadwalku_mirror_v2';
const DB_OLD_KEYS = ['jadwalku_v1'];
const DB_IGNORED_KEYS = ['keuanganku_v1', 'keuanganku'];
const EVENT_CATEGORIES = ['kuliah', 'kerja', 'bisnis', 'lainnya'];
const NOTE_TAGS = ['Ide', 'Kuliah', 'Kerja', 'Bisnis', 'Rencana'];
const TASK_CATEGORIES = ['kuliah', 'kerja', 'bisnis', 'lainnya'];
const $ = (selector, root = document) => root.querySelector(selector);
const makeId = () => globalThis.crypto?.randomUUID?.() || `jk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
const localDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = () => localDate(new Date());
const currentPeriod = () => today().slice(0, 7);
const periodOf = value => String(value || '').slice(0, 7);
const periodCycleId = period => `${period}:0`;
const formatDate = value => {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? String(value || '') : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};
const formatMoney = value => `Rp ${Math.round(Number(value) || 0).toLocaleString('id-ID')}`;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const totalOf = (items, select) => items.reduce((sum, item) => sum + (Number(select(item)) || 0), 0);

function metadata(record) {
  const now = new Date().toISOString();
  return {
    ...record,
    id: String(record.id || makeId()),
    createdAt: record.createdAt || now,
    updatedAt: record.updatedAt || now
  };
}

function normalizeSchedule(record) {
  const categories = { Kuliah: 'kuliah', Kerja: 'kerja', Bisnis: 'bisnis', Lainnya: 'lainnya' };
  const category = categories[record.category] || record.category;
  return metadata({
    id: record.id,
    cycleId: String(record.cycleId || ''),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    title: String(record.title || record.name || ''),
    category: EVENT_CATEGORIES.includes(category) ? category : 'lainnya',
    date: String(record.date || today()),
    startTime: String(record.startTime || record.start || '09:00'),
    endTime: String(record.endTime || record.end || ''),
    location: String(record.location || ''),
    notes: String(record.notes || record.note || ''),
    reminderMinutes: record.remind === false
      ? null
      : record.reminderMinutes == null
        ? record.remind === true ? 0 : null
        : Math.max(0, Number(record.reminderMinutes)),
    reminderSentFor: String(record.reminderSentFor || ''),
    isDone: Boolean(record.isDone ?? record.done)
  });
}

function normalizeTransaction(record, defaultScope = 'pribadi') {
  const type = record.type === 'income' || record.type === 'in' ? 'income' : 'expense';
  return metadata({
    id: record.id,
    cycleId: String(record.cycleId || ''),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    type,
    scope: record.scope === 'bisnis' || defaultScope === 'bisnis' ? 'bisnis' : 'pribadi',
    category: String(record.category || record.cat || 'Lainnya'),
    amount: Math.max(0, Number(record.amount ?? record.amt) || 0),
    date: String(record.date || today()),
    note: String(record.note || '')
  });
}

function normalizeSaving(record) {
  const mutations = (Array.isArray(record.mutations) ? record.mutations : Array.isArray(record.mut) ? record.mut : [])
    .map(item => {
      const oldAmount = Number(item.amount ?? item.amt) || 0;
      const type = item.type === 'withdraw' || oldAmount < 0 ? 'withdraw' : 'deposit';
      return {
        id: String(item.id || makeId()),
        cycleId: String(item.cycleId || ''),
        type,
        amount: Math.max(0, Number(item.amount) || Math.abs(oldAmount)),
        date: String(item.date || today()),
        note: String(item.note || '')
      };
    });
  const currentAmount = record.currentAmount === undefined
    ? totalOf(mutations, item => item.type === 'withdraw' ? -item.amount : item.amount)
    : Number(record.currentAmount) || 0;
  return metadata({
    id: record.id,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    goalName: String(record.goalName || record.name || 'Target tabungan'),
    targetAmount: Math.max(0, Number(record.targetAmount ?? record.target) || 0),
    currentAmount: Math.max(0, currentAmount),
    mutations
  });
}

function normalizeProject(record) {
  const statuses = { Berjalan: 'berjalan', Selesai: 'selesai', Menunggu: 'tertunda', Tertunda: 'tertunda' };
  const rawStatus = statuses[record.status] || record.status;
  return metadata({
    id: record.id,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    projectName: String(record.projectName || record.name || 'Proyek bisnis'),
    clientOrType: String(record.clientOrType || record.client || 'Bisnis'),
    status: ['berjalan', 'selesai', 'tertunda'].includes(rawStatus) ? rawStatus : 'berjalan',
    progress: Math.max(0, Math.min(100, Number(record.progress) || 0)),
    deadline: String(record.deadline || ''),
    income: Math.max(0, Number(record.income ?? record.value) || 0),
    expense: Math.max(0, Number(record.expense) || 0),
    notes: String(record.notes || '')
  });
}

function normalizeNote(record) {
  const tag = String(record.tag || 'Ide');
  return metadata({
    id: record.id,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : undefined,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
    title: String(record.title || ''),
    content: String(record.content || ''),
    tag: NOTE_TAGS.includes(tag) ? tag : 'Ide',
    pinned: Boolean(record.pinned)
  });
}

function normalizeTask(record) {
  const categories = { Kuliah: 'kuliah', Kerja: 'kerja', Bisnis: 'bisnis', Lainnya: 'lainnya' };
  const category = categories[record.category] || record.category;
  const parsedReminderMinutes = Number(record.reminderMinutes);
  const reminderMinutes = record.reminderMinutes === '' || record.reminderMinutes == null ||
    !Number.isFinite(parsedReminderMinutes)
    ? null
    : Math.max(0, parsedReminderMinutes);
  return metadata({
    id: record.id,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    title: String(record.title || ''),
    category: TASK_CATEGORIES.includes(category) ? category : 'lainnya',
    notes: String(record.notes || record.note || ''),
    dueDate: String(record.dueDate || record.submissionDate || today()),
    dueTime: String(record.dueTime || record.submissionTime || '23:59'),
    reminderMinutes,
    reminderSentFor: String(record.reminderSentFor || ''),
    status: record.status === 'selesai' || record.completed === true || record.isDone === true ? 'selesai' : 'belum'
  });
}

function emptyRecapSummary() {
  return {
    income: 0,
    expense: 0,
    net: 0,
    savingsDeposits: 0,
    savingsWithdrawals: 0,
    savingsMovements: 0,
    savings: 0,
    businessIncome: 0,
    businessExpense: 0,
    businessProfit: 0,
    completedSchedules: 0
  };
}

function normalizeRecap(record) {
  const period = /^\d{4}-\d{2}$/.test(String(record.period || '')) ? String(record.period) : '';
  if (!period) throw new Error('Periode rekapan tidak valid.');
  const raw = record.summary && typeof record.summary === 'object' ? record.summary : {};
  const summary = { ...emptyRecapSummary() };
  Object.keys(summary).forEach(key => {
    summary[key] = Number(raw[key]) || 0;
  });
  summary.net = summary.income - summary.expense;
  summary.savingsMovements = summary.savingsDeposits + summary.savingsWithdrawals;
  summary.savings = summary.savingsDeposits - summary.savingsWithdrawals;
  summary.businessProfit = summary.businessIncome - summary.businessExpense;
  return {
    period,
    year: period.slice(0, 4),
    month: period.slice(5, 7),
    summary,
    archivedAt: String(record.archivedAt || new Date().toISOString())
  };
}

function normalizeData(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const activePeriod = /^\d{4}-\d{2}$/.test(String(source.activePeriod || ''))
    ? String(source.activePeriod)
    : currentPeriod();
  const activeCycleId = String(source.activeCycleId || periodCycleId(activePeriod));
  const cycleForDate = period => period === activePeriod ? activeCycleId : periodCycleId(period);
  const schedules = Array.isArray(source.schedules) ? source.schedules : Array.isArray(source.events) ? source.events : [];
  const savings = Array.isArray(source.savings) ? source.savings : Array.isArray(source.goals) ? source.goals : [];
  const projects = Array.isArray(source.business_projects) ? source.business_projects : Array.isArray(source.jobs) ? source.jobs : [];
  let transactions;
  if (Array.isArray(source.transactions)) {
    transactions = source.transactions.map(item => normalizeTransaction(item));
  } else {
    transactions = [
      ...(Array.isArray(source.tx) ? source.tx.map(item => normalizeTransaction(item, 'pribadi')) : []),
      ...(Array.isArray(source.cash) ? source.cash.map(item => normalizeTransaction(item, 'bisnis')) : [])
    ];
  }
  const data = {
    version: 5,
    activePeriod,
    activeCycleId,
    activeCycleStartedAt: String(source.activeCycleStartedAt || `${activePeriod}-01T00:00:00.000Z`),
    schedules: schedules.map(item => {
      const record = normalizeSchedule(item);
      record.cycleId = record.cycleId || cycleForDate(periodOf(record.date));
      return record;
    }),
    transactions: transactions.map(item => {
      const record = normalizeTransaction(item);
      record.cycleId = record.cycleId || cycleForDate(periodOf(record.date));
      return record;
    }),
    savings: savings.map(item => {
      const record = normalizeSaving(item);
      record.mutations = record.mutations.map(mutation => ({
        ...mutation,
        cycleId: mutation.cycleId || cycleForDate(periodOf(mutation.date))
      }));
      return record;
    }),
    business_projects: projects.map(normalizeProject),
    monthly_recaps: (Array.isArray(source.monthly_recaps) ? source.monthly_recaps : [])
      .map(normalizeRecap),
    notes: (Array.isArray(source.notes) ? source.notes : []).map(normalizeNote),
    tasks: (Array.isArray(source.tasks) ? source.tasks : Array.isArray(source.tugas) ? source.tugas : [])
      .map(normalizeTask)
  };
  return data;
}

function removeKnownSampleData(data) {
  const sampleSchedules = [
    ['Kelas / fokus belajar', 'Ruang belajar', 'Siapkan materi dan catatan'],
    ['Sesi kerja fokus', 'Workspace', 'Selesaikan prioritas hari ini'],
    ['Diskusi proyek bisnis', 'Online', 'Bahas langkah berikutnya']
  ];
  const sampleTransactions = [
    ['income', 'pribadi', 'Gaji', 6500000, 'Pemasukan bulanan'],
    ['expense', 'pribadi', 'Kebutuhan', 850000, 'Belanja kebutuhan'],
    ['income', 'bisnis', 'Proyek', 1750000, 'Uang muka proyek'],
    ['expense', 'bisnis', 'Operasional', 250000, 'Biaya operasional']
  ];
  data.schedules = data.schedules.filter(item => !sampleSchedules.some(sample =>
    item.title === sample[0] && item.location === sample[1] && item.notes === sample[2]
  ));
  data.transactions = data.transactions.filter(item => !sampleTransactions.some(sample =>
    item.type === sample[0] && item.scope === sample[1] && item.category === sample[2] &&
    item.amount === sample[3] && item.note === sample[4]
  ));
  data.savings = data.savings.filter(item => !(
    item.goalName === 'Dana darurat' &&
    item.targetAmount === 12000000 &&
    item.currentAmount === 3200000 &&
    item.mutations.length === 2 &&
    item.mutations.some(mutation => mutation.type === 'deposit' && mutation.amount === 2000000 && mutation.note === 'Setoran awal') &&
    item.mutations.some(mutation => mutation.type === 'deposit' && mutation.amount === 1200000 && mutation.note === 'Setoran rutin')
  ));
  data.business_projects = data.business_projects.filter(item => !(
    (item.projectName === 'Website toko kopi' && item.clientOrType === 'Kopi Senja' && item.notes === 'Rancang halaman utama dan katalog') ||
    (item.projectName === 'Identitas visual UMKM' && item.clientOrType === 'Dapur Mama' && item.notes === 'Menunggu persetujuan konsep')
  ));
  return data;
}

function emptyData(period = currentPeriod()) {
  return normalizeData({
    activePeriod: period,
    activeCycleId: periodCycleId(period),
    schedules: [],
    transactions: [],
    savings: [],
    business_projects: [],
    monthly_recaps: [],
    notes: [],
    tasks: []
  });
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Permintaan IndexedDB gagal.'));
  });
}

const DB = {
  mode: 'initializing',
  _database: null,
  _fallbackData: null,
  _ready: null,
  ready() {
    if (!this._ready) this._ready = this._initialize();
    return this._ready;
  },
  async _openIndexedDB() {
    if (!('indexedDB' in window)) throw new Error('IndexedDB tidak tersedia pada browser ini.');
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    return new Promise((resolve, reject) => {
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('schedules')) {
          const store = database.createObjectStore('schedules', { keyPath: 'id' });
          store.createIndex('date', 'date');
          store.createIndex('category', 'category');
        }
        if (!database.objectStoreNames.contains('transactions')) {
          const store = database.createObjectStore('transactions', { keyPath: 'id' });
          store.createIndex('date', 'date');
          store.createIndex('scope', 'scope');
        }
        if (!database.objectStoreNames.contains('savings')) database.createObjectStore('savings', { keyPath: 'id' });
        if (!database.objectStoreNames.contains('business_projects')) {
          const store = database.createObjectStore('business_projects', { keyPath: 'id' });
          store.createIndex('status', 'status');
        }
        if (!database.objectStoreNames.contains('monthly_recaps')) {
          const store = database.createObjectStore('monthly_recaps', { keyPath: 'period' });
          store.createIndex('year', 'year');
        }
        if (!database.objectStoreNames.contains('notes')) {
          const store = database.createObjectStore('notes', { keyPath: 'id' });
          store.createIndex('tag', 'tag');
          store.createIndex('pinned', 'pinned');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!database.objectStoreNames.contains('tasks')) {
          const store = database.createObjectStore('tasks', { keyPath: 'id' });
          store.createIndex('dueDate', 'dueDate');
          store.createIndex('category', 'category');
          store.createIndex('status', 'status');
        }
        if (!database.objectStoreNames.contains(DB_METADATA_STORE)) {
          database.createObjectStore(DB_METADATA_STORE, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error || new Error('Gagal membuka IndexedDB.'));
      request.onblocked = () => reject(new Error('Database JadwalKu sedang diblokir oleh tab lain.'));
    });
  },
  async _readIndexedSnapshot() {
    const transaction = this._database.transaction([...DB_STORES, DB_METADATA_STORE], 'readonly');
    const requests = DB_STORES.map(name => requestResult(transaction.objectStore(name).getAll()));
    const metadataRequest = requestResult(transaction.objectStore(DB_METADATA_STORE).get('state'));
    const [values, state] = await Promise.all([Promise.all(requests), metadataRequest]);
    return {
      ...Object.fromEntries(DB_STORES.map((name, index) => [name, values[index]])),
      activePeriod: state?.activePeriod,
      activeCycleId: state?.activeCycleId,
      activeCycleStartedAt: state?.activeCycleStartedAt
    };
  },
  _readLocalBootstrap() {
    for (const key of [DB_MIRROR_KEY, ...DB_OLD_KEYS]) {
      let raw;
      try {
        raw = localStorage.getItem(key);
      } catch (error) {
        console.warn('JadwalKu tidak dapat membaca localStorage.', error);
        return { found: false, data: null, error };
      }
      if (raw === null) continue;
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          console.warn(`Format data ${key} tidak dikenali. Sumber lama tetap dipertahankan.`);
          continue;
        }
        return { found: true, data: normalizeData(parsed), source: key };
      } catch (error) {
        console.warn(`Data dari ${key} tidak dapat dimigrasikan. Sumber lama tetap dipertahankan.`, error);
      }
    }
    return { found: false, data: null };
  },
  _clearIgnoredLegacyKeys() {
    try {
      DB_IGNORED_KEYS.forEach(key => localStorage.removeItem(key));
    } catch (error) {
      console.warn('Data lama JadwalKu di localStorage tidak dapat dibersihkan; data tersebut tetap diabaikan.', error);
    }
  },
  async _writeMirror(snapshot, required = false) {
    try {
      localStorage.setItem(DB_MIRROR_KEY, JSON.stringify(snapshot));
    } catch (error) {
      if (required) {
        console.error('JadwalKu tidak dapat menyimpan fallback localStorage.', error);
        throw new Error('Penyimpanan browser tidak tersedia. Izinkan penyimpanan lokal untuk menggunakan aplikasi.');
      }
      console.warn('Data utama tersimpan, tetapi mirror localStorage gagal diperbarui.', error);
    }
  },
  async _writeIndexedSnapshot(snapshot) {
    const transaction = this._database.transaction([...DB_STORES, DB_METADATA_STORE], 'readwrite');
    DB_STORES.forEach(name => {
      const store = transaction.objectStore(name);
      store.clear();
      (snapshot[name] || []).forEach(record => store.put(record));
    });
    transaction.objectStore(DB_METADATA_STORE).put({
      key: 'state',
      activePeriod: snapshot.activePeriod,
      activeCycleId: snapshot.activeCycleId,
      activeCycleStartedAt: snapshot.activeCycleStartedAt
    });
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Gagal menyimpan database IndexedDB.'));
      transaction.onabort = () => reject(transaction.error || new Error('Penyimpanan IndexedDB dibatalkan.'));
    });
  },
  async _persistSnapshot(snapshot, localRequired = false) {
    const normalized = normalizeData(snapshot);
    if (this.mode === 'indexeddb') await this._writeIndexedSnapshot(normalized);
    this._fallbackData = normalized;
    await this._writeMirror(normalized, localRequired || this.mode === 'localStorage');
    this._notifyDataChanged();
  },
  _notifyDataChanged() {
    document.dispatchEvent(new Event('jadwalku:data-changed'));
  },
  _calculatePeriodSummary(data, period, cycleId = null) {
    const matches = record => periodOf(record.date) === period && (!cycleId || record.cycleId === cycleId);
    const transactions = data.transactions.filter(matches);
    const personal = transactions.filter(item => item.scope === 'pribadi');
    const business = transactions.filter(item => item.scope === 'bisnis');
    const income = totalOf(personal.filter(item => item.type === 'income'), item => item.amount);
    const expense = totalOf(personal.filter(item => item.type === 'expense'), item => item.amount);
    const businessIncome = totalOf(business.filter(item => item.type === 'income'), item => item.amount);
    const businessExpense = totalOf(business.filter(item => item.type === 'expense'), item => item.amount);
    const mutations = data.savings.flatMap(goal => goal.mutations).filter(matches);
    const savingsDeposits = totalOf(mutations.filter(item => item.type === 'deposit'), item => item.amount);
    const savingsWithdrawals = totalOf(mutations.filter(item => item.type === 'withdraw'), item => item.amount);
    return {
      income,
      expense,
      net: income - expense,
      savingsDeposits,
      savingsWithdrawals,
      savingsMovements: savingsDeposits + savingsWithdrawals,
      savings: savingsDeposits - savingsWithdrawals,
      businessIncome,
      businessExpense,
      businessProfit: businessIncome - businessExpense,
      completedSchedules: data.schedules.filter(item => matches(item) && item.isDone).length
    };
  },
  _mergeSummaries(left, right) {
    const summary = emptyRecapSummary();
    ['income', 'expense', 'savingsDeposits', 'savingsWithdrawals', 'businessIncome', 'businessExpense', 'completedSchedules']
      .forEach(key => { summary[key] = (Number(left?.[key]) || 0) + (Number(right?.[key]) || 0); });
    summary.net = summary.income - summary.expense;
    summary.savingsMovements = summary.savingsDeposits + summary.savingsWithdrawals;
    summary.savings = summary.savingsDeposits - summary.savingsWithdrawals;
    summary.businessProfit = summary.businessIncome - summary.businessExpense;
    return summary;
  },
  _archiveCycle(data, period, cycleId, archivedAt = new Date().toISOString()) {
    const currentSummary = this._calculatePeriodSummary(data, period, cycleId);
    const existingIndex = data.monthly_recaps.findIndex(item => item.period === period);
    const existing = existingIndex < 0 ? null : data.monthly_recaps[existingIndex];
    const recap = normalizeRecap({
      period,
      summary: this._mergeSummaries(existing?.summary, currentSummary),
      archivedAt
    });
    if (existingIndex < 0) data.monthly_recaps.push(recap);
    else data.monthly_recaps[existingIndex] = recap;
    return recap;
  },
  _backfillHistoricalRecaps(data) {
    const periods = new Set([
      ...data.schedules.map(item => periodOf(item.date)),
      ...data.transactions.map(item => periodOf(item.date)),
      ...data.savings.flatMap(goal => goal.mutations.map(item => periodOf(item.date)))
    ].filter(period => /^\d{4}-\d{2}$/.test(period) && period < data.activePeriod));
    periods.forEach(period => {
      if (data.monthly_recaps.some(item => item.period === period)) return;
      const recap = normalizeRecap({
        period,
        summary: this._calculatePeriodSummary(data, period),
        archivedAt: new Date().toISOString()
      });
      data.monthly_recaps.push(recap);
    });
  },
  _rolloverData(data, nextPeriod) {
    if (data.activePeriod === nextPeriod) return false;
    this._archiveCycle(data, data.activePeriod, data.activeCycleId);
    data.activePeriod = nextPeriod;
    data.activeCycleId = periodCycleId(nextPeriod);
    data.activeCycleStartedAt = new Date().toISOString();
    data.schedules.forEach(item => {
      if (periodOf(item.date) === nextPeriod) item.cycleId = data.activeCycleId;
    });
    data.transactions.forEach(item => {
      if (periodOf(item.date) === nextPeriod) item.cycleId = data.activeCycleId;
    });
    data.savings.forEach(goal => goal.mutations.forEach(item => {
      if (periodOf(item.date) === nextPeriod) item.cycleId = data.activeCycleId;
    }));
    return true;
  },
  async _initialize() {
    let indexedSnapshot = null;
    try {
      this._database = await this._openIndexedDB();
      this.mode = 'indexeddb';
      indexedSnapshot = await this._readIndexedSnapshot();
    } catch (error) {
      console.warn('IndexedDB tidak dapat digunakan; JadwalKu beralih ke localStorage.', error);
      if (this._database) this._database.close();
      this._database = null;
      this.mode = 'localStorage';
    }

    const indexedHasData = indexedSnapshot && (
      DB_STORES.some(name => indexedSnapshot[name].length > 0) || indexedSnapshot.activePeriod
    );
    let initialData;
    if (indexedHasData) {
      initialData = normalizeData(indexedSnapshot);
    } else {
      const bootstrap = this._readLocalBootstrap();
      if (bootstrap.found) {
        initialData = bootstrap.data;
        if (bootstrap.source !== DB_MIRROR_KEY) console.info(`Data berhasil dimigrasikan dari ${bootstrap.source}.`);
      } else if (bootstrap.error && this.mode === 'localStorage') {
        throw new Error('IndexedDB dan localStorage tidak tersedia; data tidak dapat disimpan.');
      } else {
        initialData = emptyData();
      }
    }

    initialData = removeKnownSampleData(normalizeData(initialData));
    this._backfillHistoricalRecaps(initialData);
    this._rolloverData(initialData, currentPeriod());
    this._clearIgnoredLegacyKeys();
    await this._persistSnapshot(initialData, this.mode === 'localStorage');
  },
  _assertStore(name) {
    if (!DB_STORES.includes(name)) throw new Error(`Store "${name}" tidak dikenal.`);
  },
  _recordKey(name, item) {
    return name === 'monthly_recaps' ? item.period : item.id;
  },
  _cycleForDate(date) {
    const period = periodOf(date);
    return period === this._fallbackData.activePeriod
      ? this._fallbackData.activeCycleId
      : periodCycleId(period);
  },
  async _getAll(name) {
    this._assertStore(name);
    await this.ready();
    if (this.mode === 'localStorage') {
      const local = this._readLocalBootstrap();
      if (local.found && local.source === DB_MIRROR_KEY) this._fallbackData = local.data;
      return this._fallbackData[name].map(item => ({ ...item }));
    }
    return requestResult(this._database.transaction(name, 'readonly').objectStore(name).getAll());
  },
  async getAll(name) {
    return this._getAll(name);
  },
  async getCurrentAll(name) {
    const records = await this.getAll(name);
    const { activePeriod, activeCycleId } = this._fallbackData;
    return records.filter(item => periodOf(item.date) === activePeriod && item.cycleId === activeCycleId);
  },
  async getCurrentCycleId() {
    await this.ready();
    return this._fallbackData.activeCycleId;
  },
  async getCycleForDate(date) {
    await this.ready();
    return this._cycleForDate(date);
  },
  async _syncMirror() {
    if (this.mode !== 'indexeddb') return;
    try {
      this._fallbackData = normalizeData(await this._readIndexedSnapshot());
      await this._writeMirror(this._fallbackData);
    } catch (error) {
      console.warn('Database IndexedDB berubah, tetapi mirror localStorage belum tersinkron.', error);
    }
  },
  async _writeOne(name, method, record) {
    const transaction = this._database.transaction(name, 'readwrite');
    transaction.objectStore(name)[method](record);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Gagal menulis ke IndexedDB.'));
      transaction.onabort = () => reject(transaction.error || new Error('Penulisan IndexedDB dibatalkan.'));
    });
  },
  async _getRingtoneRecord() {
    if (this.mode !== 'indexeddb') return null;
    const transaction = this._database.transaction(DB_METADATA_STORE, 'readonly');
    return requestResult(transaction.objectStore(DB_METADATA_STORE).get(RINGTONE_METADATA_KEY));
  },
  async _putRingtoneRecord(record) {
    const transaction = this._database.transaction(DB_METADATA_STORE, 'readwrite');
    transaction.objectStore(DB_METADATA_STORE).put(record);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Nada dering tidak dapat disimpan ke IndexedDB.'));
      transaction.onabort = () => reject(transaction.error || new Error('Penyimpanan nada dering dibatalkan.'));
    });
  },
  async getReminderRingtone() {
    await this.ready();
    const record = await this._getRingtoneRecord();
    const hasCustomAudio = Boolean(record?.audio && typeof record.audio.size === 'number' && record.audio.size > 0);
    return {
      preference: record?.preference === 'custom' && hasCustomAudio ? 'custom' : 'default',
      audio: hasCustomAudio ? record.audio : null,
      hasCustomAudio,
      fileName: String(record?.fileName || ''),
      mimeType: String(record?.mimeType || ''),
      size: Number(record?.size) || 0
    };
  },
  async saveCustomRingtone(file) {
    await this.ready();
    if (!(file instanceof Blob)) throw new Error('Pilih file audio yang valid.');
    if (!file.type.toLowerCase().startsWith('audio/')) throw new Error('File harus memiliki format audio.');
    if (file.size <= 0) throw new Error('File audio kosong.');
    if (file.size > MAX_CUSTOM_RINGTONE_SIZE) throw new Error('Ukuran nada dering maksimal 3 MB.');
    if (this.mode !== 'indexeddb') throw new Error('Unggah nada dering memerlukan IndexedDB yang aktif di browser ini.');

    await this._putRingtoneRecord({
      key: RINGTONE_METADATA_KEY,
      preference: 'custom',
      audio: file.slice(0, file.size, file.type),
      fileName: String(file.name || 'Nada dering kustom'),
      mimeType: file.type,
      size: file.size,
      updatedAt: new Date().toISOString()
    });
    return this.getReminderRingtone();
  },
  async setReminderRingtonePreference(preference) {
    await this.ready();
    if (!['default', 'custom'].includes(preference)) throw new Error('Pilihan nada dering tidak valid.');
    if (this.mode !== 'indexeddb') {
      if (preference === 'custom') throw new Error('Nada dering kustom memerlukan IndexedDB yang aktif di browser ini.');
      return this.getReminderRingtone();
    }

    const record = await this._getRingtoneRecord();
    if (preference === 'custom' && !(record?.audio && record.audio.size > 0)) {
      throw new Error('Unggah nada dering kustom terlebih dahulu.');
    }
    await this._putRingtoneRecord({
      ...(record || {}),
      key: RINGTONE_METADATA_KEY,
      preference,
      updatedAt: new Date().toISOString()
    });
    return this.getReminderRingtone();
  },
  async removeCustomRingtone() {
    await this.ready();
    if (this.mode !== 'indexeddb') return this.getReminderRingtone();
    await this._putRingtoneRecord({
      key: RINGTONE_METADATA_KEY,
      preference: 'default',
      fileName: '',
      mimeType: '',
      size: 0,
      updatedAt: new Date().toISOString()
    });
    return this.getReminderRingtone();
  },
  async add(name, value) {
    this._assertStore(name);
    await this.ready();
    const normalizers = {
      schedules: normalizeSchedule,
      transactions: normalizeTransaction,
      savings: normalizeSaving,
      business_projects: normalizeProject,
      monthly_recaps: normalizeRecap,
      notes: normalizeNote,
      tasks: normalizeTask
    };
    const now = new Date().toISOString();
    const input = { ...value, id: value.id || makeId(), createdAt: now, updatedAt: now };
    if (name === 'schedules' || name === 'transactions') input.cycleId = value.cycleId || this._cycleForDate(value.date);
    const record = normalizers[name](input);
    const key = this._recordKey(name, record);
    if (this.mode === 'localStorage') {
      if (this._fallbackData[name].some(item => this._recordKey(name, item) === key)) throw new Error('Data dengan kunci tersebut sudah ada.');
      this._fallbackData[name].push(record);
      await this._writeMirror(this._fallbackData, true);
    } else {
      await this._writeOne(name, 'add', record);
      await this._syncMirror();
    }
    this._notifyDataChanged();
    return record;
  },
  async update(name, id, changes) {
    this._assertStore(name);
    await this.ready();
    const key = String(id);
    const records = await this._getAll(name);
    const existing = records.find(item => String(this._recordKey(name, item)) === key);
    if (!existing) throw new Error(`Data ${id} tidak ditemukan di ${name}.`);
    const normalizers = {
      schedules: normalizeSchedule,
      transactions: normalizeTransaction,
      savings: normalizeSaving,
      business_projects: normalizeProject,
      monthly_recaps: normalizeRecap,
      notes: normalizeNote,
      tasks: normalizeTask
    };
    const input = {
      ...existing,
      ...changes,
      updatedAt: new Date().toISOString()
    };
    if (name !== 'monthly_recaps') {
      input.id = existing.id;
      input.createdAt = existing.createdAt;
    }
    if ((name === 'schedules' || name === 'transactions') && changes.date && changes.date !== existing.date) {
      input.cycleId = this._cycleForDate(changes.date);
    }
    if (name === 'savings') {
      input.mutations = input.mutations.map(item => ({
        ...item,
        cycleId: item.cycleId || this._cycleForDate(item.date)
      }));
    }
    const updated = normalizers[name](input);
    if (this.mode === 'localStorage') {
      this._fallbackData[name] = this._fallbackData[name].map(item =>
        String(this._recordKey(name, item)) === key ? updated : item
      );
      await this._writeMirror(this._fallbackData, true);
    } else {
      await this._writeOne(name, 'put', updated);
      await this._syncMirror();
    }
    this._notifyDataChanged();
    return updated;
  },
  async delete(name, id) {
    this._assertStore(name);
    await this.ready();
    const key = String(id);
    const existing = (await this._getAll(name)).some(item => String(this._recordKey(name, item)) === key);
    if (!existing) return false;
    if (this.mode === 'localStorage') {
      this._fallbackData[name] = this._fallbackData[name].filter(item => String(this._recordKey(name, item)) !== key);
      await this._writeMirror(this._fallbackData, true);
    } else {
      const transaction = this._database.transaction(name, 'readwrite');
      transaction.objectStore(name).delete(key);
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error('Gagal menghapus data IndexedDB.'));
        transaction.onabort = () => reject(transaction.error || new Error('Penghapusan IndexedDB dibatalkan.'));
      });
      await this._syncMirror();
    }
    this._notifyDataChanged();
    return true;
  },
  async getSummary() {
    await this.ready();
    const [schedules, transactions, savings, projects] = await Promise.all([
      this.getAll('schedules'),
      this.getAll('transactions'),
      this.getAll('savings'),
      this.getAll('business_projects')
    ]);
    const activeTransactions = transactions.filter(item =>
      periodOf(item.date) === this._fallbackData.activePeriod && item.cycleId === this._fallbackData.activeCycleId
    );
    const personal = activeTransactions.filter(item => item.scope === 'pribadi');
    const business = activeTransactions.filter(item => item.scope === 'bisnis');
    const income = totalOf(personal.filter(item => item.type === 'income'), item => item.amount);
    const expense = totalOf(personal.filter(item => item.type === 'expense'), item => item.amount);
    const businessIncome = totalOf(business.filter(item => item.type === 'income'), item => item.amount);
    const businessExpense = totalOf(business.filter(item => item.type === 'expense'), item => item.amount);
    return {
      todayCount: schedules.filter(item =>
        item.date === today() && item.cycleId === this._fallbackData.activeCycleId && !item.isDone
      ).length,
      personalBalance: income - expense,
      income,
      expense,
      savings: totalOf(savings, item => item.currentAmount),
      savingsTarget: totalOf(savings, item => item.targetAmount),
      businessIncome,
      businessExpense,
      businessProfit: businessIncome - businessExpense,
      activeProjects: projects.filter(item => item.status !== 'selesai').length
    };
  },
  async getYearlyRecap(year = currentPeriod().slice(0, 4)) {
    await this.ready();
    const selectedYear = /^\d{4}$/.test(String(year)) ? String(year) : currentPeriod().slice(0, 4);
    const data = this.mode === 'indexeddb' ? normalizeData(await this._readIndexedSnapshot()) : this._fallbackData;
    const summaries = new Map(
      data.monthly_recaps
        .filter(item => item.year === selectedYear)
        .map(item => [item.period, item.summary])
    );
    const current = data;
    if (current.activePeriod.slice(0, 4) === selectedYear) {
      const activeSummary = this._calculatePeriodSummary(current, current.activePeriod, current.activeCycleId);
      summaries.set(current.activePeriod, this._mergeSummaries(summaries.get(current.activePeriod), activeSummary));
    }
    const monthly = Array.from({ length: 12 }, (_, index) => {
      const month = String(index + 1).padStart(2, '0');
      const period = `${selectedYear}-${month}`;
      return {
        period,
        year: selectedYear,
        month,
        active: period === current.activePeriod,
        archived: data.monthly_recaps.some(item => item.period === period),
        summary: summaries.get(period) || emptyRecapSummary()
      };
    });
    const total = monthly.reduce((summary, item) => this._mergeSummaries(summary, item.summary), emptyRecapSummary());
    return { year: selectedYear, monthly, total };
  },
  async closeActivePeriod() {
    await this.ready();
    const data = this.mode === 'indexeddb' ? normalizeData(await this._readIndexedSnapshot()) : normalizeData(this._fallbackData);
    const period = data.activePeriod;
    const recap = this._archiveCycle(data, period, data.activeCycleId);
    data.activeCycleId = `${period}:${makeId()}`;
    data.activeCycleStartedAt = new Date().toISOString();
    await this._persistSnapshot(data);
    return recap;
  },
  async exportAllData() {
    await this.ready();
    const data = this.mode === 'indexeddb' ? normalizeData(await this._readIndexedSnapshot()) : this._fallbackData;
    return {
      version: 5,
      exportedAt: new Date().toISOString(),
      activePeriod: data.activePeriod,
      activeCycleId: data.activeCycleId,
      activeCycleStartedAt: data.activeCycleStartedAt,
      ...Object.fromEntries(DB_STORES.map(name => [name, data[name]]))
    };
  },
  async importAllData(value) {
    await this.ready();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('File backup tidak berisi objek JadwalKu.');
    const requiredStores = ['schedules', 'transactions', 'savings', 'business_projects'];
    const modern = requiredStores.every(name => Array.isArray(value[name]));
    const legacy = Array.isArray(value.events) || Array.isArray(value.tx) || Array.isArray(value.goals) || Array.isArray(value.jobs);
    if (!modern && !legacy) throw new Error('Format backup tidak dikenali.');
    const imported = normalizeData(value);
    this._backfillHistoricalRecaps(imported);
    this._rolloverData(imported, currentPeriod());
    await this._persistSnapshot(imported);
  },
  async resetAllData() {
    await this.ready();
    await this._persistSnapshot(emptyData());
    this._clearIgnoredLegacyKeys();
  },
  showError(error) {
    console.error('JadwalKu mengalami masalah saat memuat atau menyimpan data.', error);
    const main = document.querySelector('main');
    if (!main || main.querySelector('.app-error')) return;
    const message = document.createElement('p');
    message.className = 'card app-error';
    message.setAttribute('role', 'alert');
    message.textContent = error.message || 'Data gagal diproses. Muat ulang aplikasi atau pulihkan backup.';
    main.prepend(message);
  }
};
