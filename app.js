const PROFESJE = {
  w: "Wojownik",
  p: "Paladyn",
  b: "Tancerz Ostrzy",
  h: "Łowca",
  t: "Tropiciel",
  m: "Mag"
};

const KATEGORIE_MOBOW = [
  { klucz: "elita_ii", nazwa: "Elity II", klasa: "mob-cat-e2" },
  { klucz: "herosi", nazwa: "Herosi", klasa: "mob-cat-heros" },
  { klucz: "kolosi", nazwa: "Kolosi", klasa: "mob-cat-kolos" },
  { klucz: "tytani", nazwa: "Tytani", klasa: "mob-cat-tytan" }
];

const DOMYSLNE_PRYWATNE = new Set([
  "hades", "helios", "inferno", "legion", "mordor",
  "nexos", "orchidea", "pandora", "syberia", "unia", "valhalla"
]);

const SWIATY_NONPVP = new Set(["majuna"]);
const SWIATY_PVP = new Set(["berufs", "brutal", "perkun"]);
const SWIATY_RP = new Set(["nerthus"]);

const RANKING_COLLAPSED_LIMIT = 12;
const STORAGE_COLLAPSED_KEY = "margoworlds_collapsed_brackets";
const STORAGE_WATCHLIST_KEY = "margoworlds_watchlist";
const STORAGE_TREND_RANGE_KEY = "margoworlds_trend_range";

const TREND_RANGES = { "7d": 7, "30d": 30, all: null };
const COMPARE_MAX_WORLDS = 3;
const COMPARE_COLORS = ["#38bdf8", "#fbbf24", "#c084fc"];
const PROF_ORDER = ["w", "p", "b", "h", "t", "m"];
const WATCHLIST_CODE_PREFIX = "MW1:";
const MOB_QUIET_TOP = 3;
const MOB_MIN_SAMPLES_PER_HOUR = 3;

function loadTrendRange() {
  try {
    const raw = localStorage.getItem(STORAGE_TREND_RANGE_KEY);
    return raw && Object.prototype.hasOwnProperty.call(TREND_RANGES, raw) ? raw : "7d";
  } catch {
    return "7d";
  }
}

function saveTrendRange(value) {
  try {
    localStorage.setItem(STORAGE_TREND_RANGE_KEY, value);
  } catch {
  }
}

function loadCollapsedBrackets() {
  try {
    const raw = localStorage.getItem(STORAGE_COLLAPSED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function saveCollapsedBrackets(set) {
  try {
    localStorage.setItem(STORAGE_COLLAPSED_KEY, JSON.stringify(Array.from(set)));
  } catch {
  }
}

function loadWatchlist() {
  const map = new Map();
  try {
    const raw = localStorage.getItem(STORAGE_WATCHLIST_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const nick of parsed) {
        const clean = String(nick || "").trim();
        if (clean) {
          map.set(clean.toLowerCase(), clean);
        }
      }
    }
  } catch {
  }
  return map;
}

function saveWatchlist(map) {
  try {
    localStorage.setItem(STORAGE_WATCHLIST_KEY, JSON.stringify(Array.from(map.values())));
  } catch {
  }
}

const state = {
  scope: "all",
  chartWorld: "__ALL__",
  trendRange: loadTrendRange(),
  compareWorlds: [],
  bracketsWorld: "__ALL__",
  rankingSort: "avg_desc",
  rankingExpanded: false,
  popPublic: [],
  popPrivate: [],
  bracketsPublic: [],
  bracketsPrivate: [],
  hourlyProfile: null,
  privateWorldSet: new Set(DOMYSLNE_PRYWATNE),
  moby: {},
  collapsedBrackets: loadCollapsedBrackets(),
  watchlist: loadWatchlist(),
  liveSearch: "",
  liveProfFilter: "all",
  liveOnlyWatchlist: false,
  highlightedBracket: null,
  livePlayers: null,
  liveWorld: null,
  liveLoading: false,
  liveError: null,
  trendChart: null,
  activityChart: null,
  mobWorld: "__AUTO__",
  mobKey: "",
  mobSkipNight: true,
  mobChart: null
};

async function fetchJsonSafe(path, fallback) {
  try {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) return fallback;
    return await res.json();
  } catch {
    return fallback;
  }
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : "";
}

function formatWorldName(world) {
  if (!world) return "";
  const lower = world.toLowerCase();
  const base = capitalize(world);
  return lower === "luvia" ? `${base}*` : base;
}

function getWorldCategory(world) {
  const w = world.toLowerCase();
  if (state.privateWorldSet.has(w)) {
    return { key: "private", label: "Prywatny", cssClass: "world-private" };
  }
  if (SWIATY_PVP.has(w)) {
    return { key: "pvp", label: "Pełne PvP", cssClass: "world-pvp" };
  }
  if (SWIATY_RP.has(w)) {
    return { key: "rp", label: "Świat fabularny", cssClass: "world-rp" };
  }
  if (SWIATY_NONPVP.has(w)) {
    return { key: "nonpvp", label: "Bez PvP", cssClass: "world-nonpvp" };
  }
  return { key: "normal", label: "Zwykły publiczny", cssClass: "world-normal" };
}

function isWorldInCurrentScope(world) {
  const isPriv = state.privateWorldSet.has(world.toLowerCase());
  if (state.scope === "public") return !isPriv;
  if (state.scope === "private") return isPriv;
  return true;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseBracketRange(key) {
  if (key.endsWith("+")) {
    const min = parseInt(key.replace("+", ""), 10);
    return [min, 999];
  }
  const parts = key.split("-").map(Number);
  return [parts[0] || 1, parts[1] || 999];
}

function getBracketKeyForLevel(lvl) {
  if (lvl <= 50) return "1-50";
  if (lvl <= 100) return "51-100";
  if (lvl <= 150) return "101-150";
  if (lvl <= 200) return "151-200";
  if (lvl <= 250) return "201-250";
  if (lvl <= 299) return "251-299";
  return "300+";
}

function extractHour(dateStr) {
  const match = String(dateStr || "").match(/(\d{2}):\d{2}/);
  return match ? parseInt(match[1], 10) : null;
}

function isCompactedRow(row) {
  if (!row || typeof row !== "object") return false;
  if (row.skompresowane === true) return true;
  return String(row.data || "").endsWith(" 12:00");
}

// Starsze wpisy mają format { data: "2026-12-07", godzina: "15:37" },
// nowsze { data: "2026-12-07 15:37" } — sprowadzamy oba do "RRRR-MM-DD GG:MM".
function getRowDateKey(item) {
  const data = String((item && item.data) || "").trim();
  if (!data) return "";
  if (/\d{2}:\d{2}$/.test(data)) return data;
  const godzina = String((item && item.godzina) || "").trim();
  return godzina ? `${data} ${godzina}` : data;
}

function getRowValueForChartWorld(row) {
  if (state.chartWorld !== "__ALL__") {
    const v = row.swiaty[state.chartWorld];
    return typeof v === "number" ? v : null;
  }
  let sum = 0;
  let hasAny = false;
  for (const v of Object.values(row.swiaty)) {
    if (typeof v === "number") {
      sum += v;
      hasAny = true;
    }
  }
  return hasAny ? sum : null;
}

function getMergedPopulation() {
  const map = new Map();

  const addEntries = (entries) => {
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      if (!item || !item.data) continue;
      const key = getRowDateKey(item);
      if (!map.has(key)) {
        map.set(key, {
          data: key,
          czy_weekend: Boolean(item.czy_weekend),
          skompresowane: Boolean(item.skompresowane),
          swiaty: {}
        });
      }
      const existing = map.get(key);
      if (item.skompresowane) existing.skompresowane = true;
      Object.assign(existing.swiaty, item.swiaty || {});
    }
  };

  if (state.scope === "all" || state.scope === "public") {
    addEntries(state.popPublic);
  }
  if (state.scope === "all" || state.scope === "private") {
    addEntries(state.popPrivate);
  }

  return Array.from(map.values()).sort((a, b) => a.data.localeCompare(b.data));
}

function getAllKnownWorlds() {
  const set = new Set();
  for (const arr of [state.popPublic, state.popPrivate]) {
    if (!Array.isArray(arr)) continue;
    for (const row of arr) {
      if (!row || !row.swiaty) continue;
      for (const w of Object.keys(row.swiaty)) {
        set.add(w);
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function getScopedWorlds(mergedPop) {
  const set = new Set();
  for (const row of mergedPop) {
    for (const w of Object.keys(row.swiaty)) {
      set.add(w);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function syncChartWorldSelect(scopedWorlds) {
  const topSelect = document.getElementById("worldSelect");
  const prev = state.chartWorld;

  if (topSelect) {
    topSelect.innerHTML = '<option value="__ALL__">Wszystkie światy (suma)</option>';
    for (const w of scopedWorlds) {
      const opt = document.createElement("option");
      opt.value = w;
      opt.textContent = formatWorldName(w);
      topSelect.appendChild(opt);
    }
  }

  if (prev !== "__ALL__" && scopedWorlds.includes(prev)) {
    if (topSelect) topSelect.value = prev;
  } else {
    state.chartWorld = "__ALL__";
    if (topSelect) topSelect.value = "__ALL__";
  }

  const clearBtn = document.getElementById("clearChartWorldBtn");
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", state.chartWorld === "__ALL__");
  }

  const syncBtn = document.getElementById("syncBracketsWorldBtn");
  if (syncBtn) {
    const showSync = state.chartWorld !== "__ALL__" && state.chartWorld !== state.bracketsWorld;
    syncBtn.classList.toggle("hidden", !showSync);
    if (showSync) {
      syncBtn.textContent = `Wczytaj ${formatWorldName(state.chartWorld)} do tabeli`;
    }
  }
}

function populateBracketsWorldSelect(allWorlds) {
  const bottomSelect = document.getElementById("bracketsWorldSelect");
  if (!bottomSelect) return;

  const prev = state.bracketsWorld;
  bottomSelect.innerHTML = '<option value="__ALL__">Wybierz świat...</option>';

  for (const w of allWorlds) {
    const opt = document.createElement("option");
    opt.value = w;
    opt.textContent = formatWorldName(w);
    bottomSelect.appendChild(opt);
  }

  if (prev !== "__ALL__" && allWorlds.includes(prev)) {
    bottomSelect.value = prev;
  } else {
    state.bracketsWorld = "__ALL__";
    bottomSelect.value = "__ALL__";
  }
}

function normalizeLivePlayer(p) {
  const code = (p.p || p.prof || "").toLowerCase();
  const rawLvl = p.l !== undefined ? p.l : (p.lvl !== undefined ? p.lvl : p.level);
  const nick = p.n || p.nick || p.name || "-";
  return {
    nick,
    nickLower: nick.toLowerCase(),
    lvl: parseInt(rawLvl, 10),
    profCode: code,
    prof: PROFESJE[code] || code || "-",
    profClass: PROFESJE[code] ? `prof-${code}` : ""
  };
}

async function fetchLivePlayers(world, force) {
  if (world === "__ALL__") {
    state.livePlayers = null;
    state.liveWorld = null;
    state.liveError = null;
    renderWatchlistBar();
    return;
  }

  if (!force && state.liveWorld === world && Array.isArray(state.livePlayers)) {
    renderWatchlistBar();
    return;
  }

  state.liveLoading = true;
  state.liveError = null;
  state.liveWorld = world;
  renderWatchlistBar();
  renderBracketsTable();

  try {
    const res = await fetch(`https://staticinfo.margonem.pl/online/${encodeURIComponent(world)}.json`, {
      cache: "no-store"
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    state.livePlayers = Array.isArray(data) ? data.map(normalizeLivePlayer) : [];

    // Uaktualnij wielkość liter nicków na liście obserwowanych zgodnie z API
    let watchlistChanged = false;
    for (const p of state.livePlayers) {
      if (state.watchlist.has(p.nickLower) && state.watchlist.get(p.nickLower) !== p.nick) {
        state.watchlist.set(p.nickLower, p.nick);
        watchlistChanged = true;
      }
    }
    if (watchlistChanged) {
      saveWatchlist(state.watchlist);
    }
  } catch {
    state.livePlayers = null;
    state.liveError = "Nie udało się pobrać listy graczy na żywo (brak połączenia lub blokada CORS przeglądarki).";
  } finally {
    state.liveLoading = false;
    renderWatchlistBar();
    renderBracketsTable();
  }
}

function renderKPIs(mergedPop) {
  const lastDateEl = document.getElementById("kpiLastDate");
  const lastOnlineEl = document.getElementById("kpiLastOnline");
  const topWorldEl = document.getElementById("kpiTopWorld");
  const samplesEl = document.getElementById("kpiSamples");

  if (!mergedPop.length) {
    lastDateEl.textContent = "Brak danych";
    lastOnlineEl.textContent = "-";
    topWorldEl.textContent = "-";
    samplesEl.textContent = "0";
    return;
  }

  const latest = mergedPop[mergedPop.length - 1];
  lastDateEl.textContent = latest.data;
  samplesEl.textContent = String(mergedPop.length);

  let totalLatest = 0;
  let bestWorld = "-";
  let bestCount = -1;

  for (const [w, val] of Object.entries(latest.swiaty)) {
    if (typeof val === "number") {
      totalLatest += val;
      if (val > bestCount) {
        bestCount = val;
        bestWorld = `${formatWorldName(w)} (${val})`;
      }
    }
  }

  if (state.chartWorld !== "__ALL__") {
    const val = latest.swiaty[state.chartWorld];
    lastOnlineEl.textContent = typeof val === "number" ? String(val) : "Brak (null)";
  } else {
    lastOnlineEl.textContent = String(totalLatest);
  }

  topWorldEl.textContent = bestWorld;
}

function renderRankingList(mergedPop) {
  const container = document.getElementById("rankingList");
  const toggleBtn = document.getElementById("toggleRankingBtn");
  if (!container) return;

  const sums = {};
  const counts = {};

  for (const row of mergedPop) {
    for (const [w, val] of Object.entries(row.swiaty)) {
      if (typeof val === "number") {
        sums[w] = (sums[w] || 0) + val;
        counts[w] = (counts[w] || 0) + 1;
      }
    }
  }

  const entries = Object.keys(sums).map((w) => {
    const avg = sums[w] / counts[w];
    const cat = getWorldCategory(w);
    return {
      world: w,
      displayName: formatWorldName(w),
      avg,
      avgFormatted: avg.toFixed(1),
      cat
    };
  });

  if (!entries.length) {
    container.innerHTML = '<div class="empty-cell">Brak danych do wyświetlenia rankingu.</div>';
    if (toggleBtn) toggleBtn.classList.add("hidden");
    return;
  }

  const maxAvg = Math.max(...entries.map((e) => e.avg), 1);

  entries.sort((a, b) => {
    switch (state.rankingSort) {
      case "avg_asc":
        return a.avg - b.avg || a.world.localeCompare(b.world);
      case "name_asc":
        return a.world.localeCompare(b.world);
      case "avg_desc":
      default:
        return b.avg - a.avg || a.world.localeCompare(b.world);
    }
  });

  const hasOverflow = entries.length > RANKING_COLLAPSED_LIMIT;
  if (toggleBtn) {
    toggleBtn.classList.toggle("hidden", !hasOverflow);
    if (hasOverflow) {
      toggleBtn.textContent = state.rankingExpanded
        ? `Zwiń do Top ${RANKING_COLLAPSED_LIMIT}`
        : `Pokaż wszystkie światy (${entries.length})`;
    }
  }

  const visibleEntries =
    hasOverflow && !state.rankingExpanded
      ? entries.slice(0, RANKING_COLLAPSED_LIMIT)
      : entries;

  container.innerHTML = visibleEntries
    .map((item, idx) => {
      const pct = Math.max(2, Math.round((item.avg / maxAvg) * 100));
      const isSelected = state.chartWorld === item.world;
      const rankNum = String(idx + 1).padStart(2, "0");

      return `
        <button
          type="button"
          role="listitem"
          class="ranking-row${isSelected ? " is-selected" : ""}"
          data-world="${escapeHtml(item.world)}"
          title="${escapeHtml(item.displayName)} (${item.cat.label}) — średnia: ${item.avgFormatted}"
        >
          <span class="rank-pos">${rankNum}</span>
          <span class="rank-name ${item.cat.cssClass}">${escapeHtml(item.displayName)}</span>
          <span class="rank-bar-track">
            <span class="rank-bar-fill" style="width: ${pct}%"></span>
          </span>
          <span class="rank-val">${item.avgFormatted}</span>
        </button>
      `;
    })
    .join("");
}

/* Zakres czasu wykresu głównego */
function parseRowDate(dateStr) {
  const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] || 0),
    Number(m[5] || 0)
  );
}

function filterByTrendRange(rows) {
  const days = TREND_RANGES[state.trendRange];
  if (!days || !rows.length) return rows;

  // Punkt odniesienia to ostatni pomiar (nie zegar przeglądarki), dzięki czemu wykres
  // nie robi się pusty, gdy zbieranie danych stoi przez kilka dni.
  const last = parseRowDate(rows[rows.length - 1].data);
  if (!last) return rows;
  const cutoff = last.getTime() - days * 24 * 60 * 60 * 1000;

  return rows.filter((r) => {
    const d = parseRowDate(r.data);
    return d !== null && d.getTime() >= cutoff;
  });
}

function syncTrendRangeSwitch() {
  document.querySelectorAll("#trendRangeSwitch button[data-range]").forEach((btn) => {
    const isActive = btn.dataset.range === state.trendRange;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  });
}

/* Porównywarka światów */
function pruneCompareWorlds(scopedWorlds) {
  const allowed = new Set(scopedWorlds);
  state.compareWorlds = state.compareWorlds.filter((w) => allowed.has(w));
}

function addCompareWorld(world) {
  if (!world || state.compareWorlds.includes(world)) return;
  if (state.compareWorlds.length >= COMPARE_MAX_WORLDS) return;

  // Przy pierwszym dodaniu dołącz aktualnie wybrany świat wykresu jako punkt odniesienia
  if (
    !state.compareWorlds.length &&
    state.chartWorld !== "__ALL__" &&
    state.chartWorld !== world
  ) {
    state.compareWorlds.push(state.chartWorld);
  }
  if (state.compareWorlds.length < COMPARE_MAX_WORLDS) {
    state.compareWorlds.push(world);
  }
  renderChartsSection();
}

function removeCompareWorld(world) {
  state.compareWorlds = state.compareWorlds.filter((w) => w !== world);
  renderChartsSection();
}

function renderCompareControls(scopedWorlds) {
  const select = document.getElementById("compareWorldSelect");
  const chips = document.getElementById("compareChips");
  const clearBtn = document.getElementById("clearCompareBtn");
  if (!select || !chips) return;

  const isFull = state.compareWorlds.length >= COMPARE_MAX_WORLDS;
  const available = scopedWorlds.filter((w) => !state.compareWorlds.includes(w));

  select.innerHTML = isFull
    ? `<option value="">Limit ${COMPARE_MAX_WORLDS} światów</option>`
    : '<option value="">+ Porównaj świat...</option>';
  if (!isFull) {
    for (const w of available) {
      const opt = document.createElement("option");
      opt.value = w;
      opt.textContent = formatWorldName(w);
      select.appendChild(opt);
    }
  }
  select.disabled = isFull;
  select.value = "";

  chips.innerHTML = state.compareWorlds
    .map((w, idx) => {
      const color = COMPARE_COLORS[idx % COMPARE_COLORS.length];
      return `
        <span class="compare-chip" style="--chip-color: ${color}">
          <i class="compare-dot"></i>
          <span>${escapeHtml(formatWorldName(w))}</span>
          <button type="button" class="watch-remove-btn" data-remove-compare="${escapeHtml(w)}" title="Usuń z porównania" aria-label="Usuń ${escapeHtml(formatWorldName(w))} z porównania">×</button>
        </span>
      `;
    })
    .join("");

  if (clearBtn) {
    clearBtn.classList.toggle("hidden", state.compareWorlds.length === 0);
  }
}

function buildTrendDatasets(rows) {
  const pointRadius = rows.length > 40 ? 0 : 3;

  if (state.compareWorlds.length) {
    return state.compareWorlds.map((w, idx) => {
      const color = COMPARE_COLORS[idx % COMPARE_COLORS.length];
      return {
        label: formatWorldName(w),
        data: rows.map((r) => {
          const v = r.swiaty[w];
          return typeof v === "number" ? v : null;
        }),
        borderColor: color,
        backgroundColor: color,
        fill: false,
        borderWidth: 2,
        tension: 0.22,
        spanGaps: true,
        pointRadius,
        pointHoverRadius: 4,
        pointBackgroundColor: color
      };
    });
  }

  return [
    {
      label: state.chartWorld === "__ALL__" ? "Suma graczy online" : formatWorldName(state.chartWorld),
      data: rows.map((r) => getRowValueForChartWorld(r)),
      borderColor: "#38bdf8",
      backgroundColor: "rgba(56, 189, 248, 0.14)",
      fill: true,
      tension: 0.22,
      spanGaps: true,
      pointRadius: rows.length > 40 ? 1.5 : 3,
      pointBackgroundColor: "#38bdf8"
    }
  ];
}

function renderTrendChart(mergedPop) {
  const ctx = document.getElementById("trendChart");
  const badge = document.getElementById("trendBadge");
  if (!ctx || typeof Chart === "undefined") return;

  const rows = filterByTrendRange(mergedPop);
  const labels = rows.map((r) => r.data);
  const datasets = buildTrendDatasets(rows);
  const isCompare = state.compareWorlds.length > 0;

  if (badge) {
    if (isCompare) {
      badge.textContent = `Porównanie (${state.compareWorlds.length})`;
    } else {
      badge.textContent =
        state.chartWorld === "__ALL__" ? "Suma zakresu" : formatWorldName(state.chartWorld);
    }
  }

  if (state.trendChart) {
    state.trendChart.destroy();
  }

  state.trendChart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: isCompare,
          labels: {
            color: "#f1f5f9",
            boxWidth: 12,
            font: { family: "IBM Plex Sans", weight: "600", size: 11 }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: "#94a3b8", maxTicksLimit: 6, font: { family: "IBM Plex Mono", size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        },
        y: {
          beginAtZero: true,
          ticks: { color: "#94a3b8", font: { family: "IBM Plex Mono", size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        }
      }
    }
  });
}

function renderActivityChart(mergedPop) {
  const ctx = document.getElementById("activityChart");
  const peakBadge = document.getElementById("peakHourBadge");
  const quietBadge = document.getElementById("quietHourBadge");
  if (!ctx || typeof Chart === "undefined") return;

  // Agregujemy osobno na świat i godzinę (archiwum profil_godzinowy.json + bieżące nieskompresowane próbki)
  const worldStats = new Map();
  const ensureWorldHours = (w) => {
    if (!worldStats.has(w)) {
      worldStats.set(w, {
        wdSum: new Array(24).fill(0),
        wdCnt: new Array(24).fill(0),
        weSum: new Array(24).fill(0),
        weCnt: new Array(24).fill(0)
      });
    }
    return worldStats.get(w);
  };

  const addArchivedBucket = (bucket, isWeekend) => {
    if (!bucket || typeof bucket !== "object") return;
    for (const [w, hoursObj] of Object.entries(bucket)) {
      if (state.chartWorld !== "__ALL__" && w !== state.chartWorld) continue;
      if (state.chartWorld === "__ALL__" && !isWorldInCurrentScope(w)) continue;
      if (!hoursObj || typeof hoursObj !== "object") continue;

      const entry = ensureWorldHours(w);
      for (const [hKey, slot] of Object.entries(hoursObj)) {
        const h = parseInt(hKey, 10);
        if (Number.isNaN(h) || h < 0 || h > 23 || !slot) continue;
        const s = Number(slot.suma || 0);
        const c = Number(slot.probki || 0);
        if (c > 0) {
          if (isWeekend) {
            entry.weSum[h] += s;
            entry.weCnt[h] += c;
          } else {
            entry.wdSum[h] += s;
            entry.wdCnt[h] += c;
          }
        }
      }
    }
  };

  if (state.hourlyProfile) {
    addArchivedBucket(state.hourlyProfile.dni_robocze, false);
    addArchivedBucket(state.hourlyProfile.weekendy, true);
  }

  for (const row of mergedPop) {
    if (isCompactedRow(row)) continue;
    const hour = extractHour(row.data);
    if (hour === null || hour < 0 || hour > 23) continue;

    for (const [w, val] of Object.entries(row.swiaty || {})) {
      if (typeof val !== "number") continue;
      if (state.chartWorld !== "__ALL__" && w !== state.chartWorld) continue;

      const entry = ensureWorldHours(w);
      if (row.czy_weekend) {
        entry.weSum[hour] += val;
        entry.weCnt[hour] += 1;
      } else {
        entry.wdSum[hour] += val;
        entry.wdCnt[hour] += 1;
      }
    }
  }

  const weekdayAvg = new Array(24).fill(null);
  const weekendAvg = new Array(24).fill(null);
  const combinedAvg = new Array(24).fill(null);

  for (let h = 0; h < 24; h += 1) {
    let wdTotal = 0;
    let wdHas = false;
    let weTotal = 0;
    let weHas = false;
    let allSum = 0;
    let allProbki = 0;

    for (const entry of worldStats.values()) {
      if (entry.wdCnt[h] > 0) {
        wdTotal += entry.wdSum[h] / entry.wdCnt[h];
        wdHas = true;
      }
      if (entry.weCnt[h] > 0) {
        weTotal += entry.weSum[h] / entry.weCnt[h];
        weHas = true;
      }
      const wTotalProbki = entry.wdCnt[h] + entry.weCnt[h];
      if (wTotalProbki > 0) {
        allSum += (entry.wdSum[h] + entry.weSum[h]) / wTotalProbki;
        allProbki += 1;
      }
    }

    if (wdHas) weekdayAvg[h] = Math.round(wdTotal * 10) / 10;
    if (weHas) weekendAvg[h] = Math.round(weTotal * 10) / 10;
    if (allProbki > 0) combinedAvg[h] = allSum;
  }

  let peakHour = null;
  let peakVal = -1;
  let quietHour = null;
  let quietVal = Infinity;

  for (let h = 0; h < 24; h += 1) {
    const avg = combinedAvg[h];
    if (avg !== null) {
      if (avg > peakVal) {
        peakVal = avg;
        peakHour = h;
      }
      if (avg < quietVal) {
        quietVal = avg;
        quietHour = h;
      }
    }
  }

  if (peakBadge) {
    peakBadge.textContent =
      peakHour !== null
        ? `Szczyt: ${String(peakHour).padStart(2, "0")}:00 (${peakVal.toFixed(1)})`
        : "Szczyt: -";
  }

  if (quietBadge) {
    quietBadge.textContent =
      quietHour !== null
        ? `Najciszej: ${String(quietHour).padStart(2, "0")}:00 (${quietVal.toFixed(1)})`
        : "Najciszej: -";
  }

  const labels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

  if (state.activityChart) {
    state.activityChart.destroy();
  }

  state.activityChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Dni robocze",
          data: weekdayAvg,
          backgroundColor: "#38bdf8",
          borderRadius: 4
        },
        {
          label: "Weekendy",
          data: weekendAvg,
          backgroundColor: "#fbbf24",
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: "#f1f5f9", font: { family: "IBM Plex Sans", weight: "600", size: 11 } }
        }
      },
      scales: {
        x: {
          ticks: { color: "#94a3b8", maxTicksLimit: 12, font: { family: "IBM Plex Mono", size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.35)" }
        },
        y: {
          beginAtZero: true,
          ticks: { color: "#94a3b8", font: { family: "IBM Plex Mono", size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        }
      }
    }
  });
}

/* Watchlist */
function addWatchlistNick(rawNick) {
  const clean = String(rawNick || "").trim();
  if (!clean) return;
  const key = clean.toLowerCase();

  if (Array.isArray(state.livePlayers)) {
    const found = state.livePlayers.find((p) => p.nickLower === key);
    state.watchlist.set(key, found ? found.nick : clean);
  } else {
    state.watchlist.set(key, clean);
  }

  saveWatchlist(state.watchlist);
  renderWatchlistBar();
  renderBracketsTable();
}

function removeWatchlistNick(nickLower) {
  state.watchlist.delete(nickLower);
  saveWatchlist(state.watchlist);
  renderWatchlistBar();
  renderBracketsTable();
}

function toggleWatchlistNick(nick) {
  const key = String(nick || "").trim().toLowerCase();
  if (!key) return;
  if (state.watchlist.has(key)) {
    removeWatchlistNick(key);
  } else {
    addWatchlistNick(nick);
  }
}

function renderWatchlistBar() {
  const chipsContainer = document.getElementById("watchlistChips");
  const countTag = document.getElementById("watchlistCountTag");
  if (!chipsContainer || !countTag) return;

  const total = state.watchlist.size;
  if (!total) {
    countTag.textContent = "0 zapisanych";
    chipsContainer.innerHTML = "";
    return;
  }

  const onlineByNick = new Map();
  if (state.bracketsWorld !== "__ALL__" && Array.isArray(state.livePlayers)) {
    for (const p of state.livePlayers) {
      onlineByNick.set(p.nickLower, p);
    }
  }

  const entries = Array.from(state.watchlist.entries()).map(([key, displayNick]) => {
    const live = onlineByNick.get(key) || null;
    return { key, displayNick, live };
  });

  // Sortuj: najpierw online według poziomu, potem offline alfabetycznie
  entries.sort((a, b) => {
    if (a.live && !b.live) return -1;
    if (!a.live && b.live) return 1;
    if (a.live && b.live) return a.live.lvl - b.live.lvl || a.displayNick.localeCompare(b.displayNick);
    return a.displayNick.localeCompare(b.displayNick);
  });

  const onlineCount = entries.filter((e) => e.live !== null).length;
  if (state.bracketsWorld !== "__ALL__" && Array.isArray(state.livePlayers)) {
    countTag.textContent = `${onlineCount}/${total} online (${formatWorldName(state.bracketsWorld)})`;
  } else {
    countTag.textContent = `${total} zapisanych`;
  }

  chipsContainer.innerHTML = entries
    .map((item) => {
      if (item.live) {
        const bKey = !Number.isNaN(item.live.lvl) ? getBracketKeyForLevel(item.live.lvl) : "";
        const meta = !Number.isNaN(item.live.lvl) ? `${item.live.lvl} ${item.live.prof}` : "online";
        return `
          <div class="watch-chip is-online">
            <button type="button" class="watch-chip-jump" data-jump-bracket="${escapeHtml(bKey)}" title="Przejdź do przedziału ${escapeHtml(bKey)}">
              <span class="watch-status-dot"></span>
              <span class="watch-nick">${escapeHtml(item.displayNick)}</span>
              <span class="watch-meta">${escapeHtml(meta)}</span>
            </button>
            <button type="button" class="watch-remove-btn" data-remove-watch="${escapeHtml(item.key)}" title="Usuń z obserwowanych" aria-label="Usuń z obserwowanych">×</button>
          </div>
        `;
      }

      const offlineLabel = state.bracketsWorld !== "__ALL__" && !state.liveLoading ? "offline" : "zapisany";
      return `
        <div class="watch-chip">
          <span class="watch-status-dot"></span>
          <span class="watch-nick">${escapeHtml(item.displayNick)}</span>
          <span class="watch-meta">${offlineLabel}</span>
          <button type="button" class="watch-remove-btn" data-remove-watch="${escapeHtml(item.key)}" title="Usuń z obserwowanych" aria-label="Usuń z obserwowanych">×</button>
        </div>
      `;
    })
    .join("");
}

function jumpToBracket(bKey) {
  if (!bKey) return;
  if (state.collapsedBrackets.has(bKey)) {
    state.collapsedBrackets.delete(bKey);
    saveCollapsedBrackets(state.collapsedBrackets);
  }
  state.highlightedBracket = bKey;
  renderBracketsTable();

  const rowEl = document.querySelector(`tr[data-bracket-row="${CSS.escape(bKey)}"]`);
  if (rowEl) {
    rowEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  window.setTimeout(() => {
    if (state.highlightedBracket === bKey) {
      state.highlightedBracket = null;
      renderBracketsTable();
    }
  }, 2200);
}

/* Eksport / import Watchlisty (PC <-> telefon) */
function encodeWatchlistCode(nicks) {
  const json = JSON.stringify(nicks);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return WATCHLIST_CODE_PREFIX + btoa(binary);
}

// Przyjmuje: kod "MW1:...", tablicę JSON albo zwykłą listę nicków (przecinki / spacje / nowe linie)
function decodeWatchlistInput(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];

  if (text.startsWith(WATCHLIST_CODE_PREFIX)) {
    const b64 = text.slice(WATCHLIST_CODE_PREFIX.length).replace(/\s+/g, "");
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(parsed)) throw new Error("Kod nie zawiera listy nicków.");
    return parsed.map((n) => String(n || "").trim()).filter(Boolean);
  }

  if (text.startsWith("[")) {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error("JSON musi być tablicą nicków.");
    return parsed.map((n) => String(n || "").trim()).filter(Boolean);
  }

  return text
    .split(/[\n,;]+/)
    .map((n) => n.trim())
    .filter(Boolean);
}

function setWatchlistSyncStatus(message, isError) {
  const el = document.getElementById("watchlistSyncStatus");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("is-error", Boolean(isError));
  el.classList.toggle("hidden", !message);
}

function openWatchlistSyncPanel(mode) {
  const panel = document.getElementById("watchlistSyncPanel");
  const textarea = document.getElementById("watchlistSyncText");
  const applyBtn = document.getElementById("watchlistImportApplyBtn");
  if (!panel || !textarea || !applyBtn) return;

  panel.classList.remove("hidden");
  panel.dataset.mode = mode;
  setWatchlistSyncStatus("", false);

  if (mode === "export") {
    const nicks = Array.from(state.watchlist.values());
    if (!nicks.length) {
      textarea.value = "";
      applyBtn.classList.add("hidden");
      setWatchlistSyncStatus("Lista obserwowanych jest pusta — nie ma czego eksportować.", true);
      return;
    }
    const code = encodeWatchlistCode(nicks);
    textarea.value = code;
    textarea.readOnly = true;
    applyBtn.classList.add("hidden");
    textarea.select();

    const done = () => setWatchlistSyncStatus(`Skopiowano kod (${nicks.length} nick.) — wklej go na drugim urządzeniu przez „Importuj”.`, false);
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(code).then(done, () =>
        setWatchlistSyncStatus("Skopiuj kod ręcznie (przeglądarka zablokowała schowek).", false)
      );
    } else {
      setWatchlistSyncStatus("Skopiuj kod ręcznie (schowek dostępny tylko przez HTTPS).", false);
    }
  } else {
    textarea.value = "";
    textarea.readOnly = false;
    textarea.placeholder = "Wklej kod MW1:... albo listę nicków oddzielonych przecinkami";
    applyBtn.classList.remove("hidden");
    textarea.focus();
  }
}

function closeWatchlistSyncPanel() {
  const panel = document.getElementById("watchlistSyncPanel");
  if (panel) panel.classList.add("hidden");
}

function applyWatchlistImport() {
  const textarea = document.getElementById("watchlistSyncText");
  if (!textarea) return;

  let nicks;
  try {
    nicks = decodeWatchlistInput(textarea.value);
  } catch {
    setWatchlistSyncStatus("Nie udało się odczytać kodu. Upewnij się, że wkleiłeś go w całości.", true);
    return;
  }

  if (!nicks.length) {
    setWatchlistSyncStatus("Nie znaleziono żadnych nicków do zaimportowania.", true);
    return;
  }

  let added = 0;
  for (const nick of nicks.slice(0, 500)) {
    const clean = nick.slice(0, 40);
    const key = clean.toLowerCase();
    if (!state.watchlist.has(key)) {
      state.watchlist.set(key, clean);
      added += 1;
    }
  }

  saveWatchlist(state.watchlist);
  renderWatchlistBar();
  renderBracketsTable();
  textarea.value = "";
  setWatchlistSyncStatus(
    added
      ? `Dodano ${added} now${added === 1 ? "y nick" : "e nicki"} (pominięto ${nicks.length - added} już zapisanych).`
      : "Wszystkie nicki z kodu były już na liście.",
    false
  );
}

/* Kalkulator „Kiedy najluźniej na moba” */
function getAllMobs() {
  const list = [];
  for (const cat of KATEGORIE_MOBOW) {
    const mobs = Array.isArray(state.moby[cat.klucz]) ? state.moby[cat.klucz] : [];
    mobs.forEach((m, idx) => {
      if (m && typeof m.poziom === "number" && m.nazwa) {
        list.push({ key: `${cat.klucz}:${idx}`, cat, nazwa: m.nazwa, poziom: m.poziom });
      }
    });
  }
  return list;
}

function getBracketWorlds() {
  const set = new Set();
  for (const arr of [state.bracketsPublic, state.bracketsPrivate]) {
    if (!Array.isArray(arr)) continue;
    for (const row of arr) {
      if (row && row.swiaty) Object.keys(row.swiaty).forEach((w) => set.add(w));
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function getEffectiveMobWorld() {
  if (state.mobWorld !== "__AUTO__") return state.mobWorld;
  if (state.bracketsWorld !== "__ALL__") return state.bracketsWorld;
  if (state.chartWorld !== "__ALL__") return state.chartWorld;
  return null;
}

function populateMobControls() {
  const worldSelect = document.getElementById("mobWorldSelect");
  const mobSelect = document.getElementById("mobSelect");
  if (!worldSelect || !mobSelect) return;

  worldSelect.innerHTML = '<option value="__AUTO__">Świat z tabeli / wykresu</option>';
  for (const w of getBracketWorlds()) {
    const opt = document.createElement("option");
    opt.value = w;
    opt.textContent = formatWorldName(w);
    worldSelect.appendChild(opt);
  }
  worldSelect.value = state.mobWorld;

  const mobs = getAllMobs();
  mobSelect.innerHTML = '<option value="">Wybierz moba...</option>';
  for (const cat of KATEGORIE_MOBOW) {
    const group = document.createElement("optgroup");
    group.label = cat.nazwa;
    mobs
      .filter((m) => m.cat.klucz === cat.klucz)
      .sort((a, b) => a.poziom - b.poziom || a.nazwa.localeCompare(b.nazwa))
      .forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.key;
        opt.textContent = `${m.nazwa} (${m.poziom} lvl)`;
        group.appendChild(opt);
      });
    if (group.children.length) mobSelect.appendChild(group);
  }
  mobSelect.value = state.mobKey;
}

function computeBracketHourly(world, bKey) {
  const wdSum = new Array(24).fill(0);
  const wdCnt = new Array(24).fill(0);
  const weSum = new Array(24).fill(0);
  const weCnt = new Array(24).fill(0);

  for (const arr of [state.bracketsPublic, state.bracketsPrivate]) {
    if (!Array.isArray(arr)) continue;
    for (const row of arr) {
      if (!row || !row.swiaty || isCompactedRow(row)) continue;
      const worldData = row.swiaty[world];
      if (!worldData || typeof worldData !== "object") continue;
      const hour = extractHour(getRowDateKey(row));
      if (hour === null || hour < 0 || hour > 23) continue;

      const slot = worldData[bKey];
      const val = slot && typeof slot.suma === "number" ? slot.suma : 0;
      if (row.czy_weekend) {
        weSum[hour] += val;
        weCnt[hour] += 1;
      } else {
        wdSum[hour] += val;
        wdCnt[hour] += 1;
      }
    }
  }

  const toAvg = (sum, cnt) => sum.map((s, h) => (cnt[h] > 0 ? Math.round((s / cnt[h]) * 10) / 10 : null));
  return {
    weekday: toAvg(wdSum, wdCnt),
    weekend: toAvg(weSum, weCnt),
    weekdayCnt: wdCnt,
    weekendCnt: weCnt
  };
}

function pickQuietHours(avgs, counts) {
  const candidates = [];
  for (let h = 0; h < 24; h += 1) {
    if (avgs[h] === null) continue;
    if (state.mobSkipNight && h < 8) continue;
    candidates.push({ hour: h, avg: avgs[h], samples: counts[h] });
  }
  candidates.sort((a, b) => a.avg - b.avg || a.hour - b.hour);
  return candidates.slice(0, MOB_QUIET_TOP);
}

function buildQuietListHtml(title, items, cssClass) {
  if (!items.length) {
    return `
      <div class="mob-quiet-col">
        <h3 class="${cssClass}">${title}</h3>
        <p class="mob-lvl">Brak pomiarów dla tego typu dnia.</p>
      </div>
    `;
  }
  const rows = items
    .map((it, idx) => {
      const lowData = it.samples < MOB_MIN_SAMPLES_PER_HOUR;
      return `
        <li>
          <span class="quiet-rank">${idx + 1}.</span>
          <strong class="mono">${String(it.hour).padStart(2, "0")}:00</strong>
          <span class="quiet-val mono">${it.avg.toFixed(1)} graczy</span>
          ${lowData ? `<span class="quiet-warn" title="Tylko ${it.samples} pomiar(y) o tej godzinie">mało danych</span>` : ""}
        </li>
      `;
    })
    .join("");
  return `
    <div class="mob-quiet-col">
      <h3 class="${cssClass}">${title}</h3>
      <ol class="quiet-list">${rows}</ol>
    </div>
  `;
}

function renderMobCalculator() {
  const result = document.getElementById("mobResult");
  const chartWrap = document.getElementById("mobChartWrap");
  const ctx = document.getElementById("mobChart");
  if (!result || !chartWrap) return;

  const destroyChart = () => {
    if (state.mobChart) {
      state.mobChart.destroy();
      state.mobChart = null;
    }
  };

  const world = getEffectiveMobWorld();
  const mob = getAllMobs().find((m) => m.key === state.mobKey) || null;

  if (!world || !mob) {
    destroyChart();
    chartWrap.classList.add("hidden");
    result.innerHTML = `<p class="empty-cell">${
      !world
        ? "Wybierz świat (tutaj, w tabeli przedziałów albo na wykresie) oraz moba z listy."
        : "Wybierz moba z listy, aby zobaczyć najluźniejsze godziny."
    }</p>`;
    return;
  }

  const bKey = getBracketKeyForLevel(mob.poziom);
  const hourly = computeBracketHourly(world, bKey);
  const totalSamples =
    hourly.weekdayCnt.reduce((a, b) => a + b, 0) + hourly.weekendCnt.reduce((a, b) => a + b, 0);

  if (!totalSamples) {
    destroyChart();
    chartWrap.classList.add("hidden");
    result.innerHTML = `<p class="empty-cell">Brak zapisanych danych przedziałów dla świata ${escapeHtml(formatWorldName(world))}.</p>`;
    return;
  }

  const quietWd = pickQuietHours(hourly.weekday, hourly.weekdayCnt);
  const quietWe = pickQuietHours(hourly.weekend, hourly.weekendCnt);

  result.innerHTML = `
    <p class="mob-summary">
      <span class="${mob.cat.klasa}">${escapeHtml(mob.nazwa)}</span>
      <span class="mob-lvl">(${mob.poziom} lvl, ${escapeHtml(mob.cat.nazwa)})</span>
      → przedział <strong class="mono">${escapeHtml(bKey)}</strong>
      na świecie <strong>${escapeHtml(formatWorldName(world))}</strong>
      <span class="mob-lvl">· ${totalSamples} pomiarów z ostatnich 30 dni</span>
    </p>
    <div class="mob-quiet-grid">
      ${buildQuietListHtml("Dni robocze", quietWd, "quiet-wd")}
      ${buildQuietListHtml("Weekendy", quietWe, "quiet-we")}
    </div>
  `;

  chartWrap.classList.remove("hidden");
  if (!ctx || typeof Chart === "undefined") return;
  destroyChart();

  const labels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
  state.mobChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Dni robocze", data: hourly.weekday, backgroundColor: "#38bdf8", borderRadius: 3 },
        { label: "Weekendy", data: hourly.weekend, backgroundColor: "#fbbf24", borderRadius: 3 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: "#f1f5f9", font: { family: "IBM Plex Sans", weight: "600", size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: (item) => `${item.dataset.label}: ${item.raw === null ? "brak danych" : `${item.raw} graczy w ${bKey}`}`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: "#94a3b8", maxTicksLimit: 12, font: { family: "IBM Plex Mono", size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.35)" }
        },
        y: {
          beginAtZero: true,
          ticks: { color: "#94a3b8", font: { family: "IBM Plex Mono", size: 10 } },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        }
      }
    }
  });
}

/* Mobs tooltip */
function buildMobsTooltipHtml(minLvl, maxLvl) {
  const groups = [];
  let totalMatched = 0;

  for (const cat of KATEGORIE_MOBOW) {
    const list = Array.isArray(state.moby[cat.klucz]) ? state.moby[cat.klucz] : [];
    const matched = list.filter(
      (m) => typeof m.poziom === "number" && m.poziom >= minLvl && m.poziom <= maxLvl
    );
    if (matched.length) {
      totalMatched += matched.length;
      const itemsHtml = matched
        .map((m) => `<span class="${cat.klasa}">${escapeHtml(m.nazwa)}</span> <span class="mob-lvl">(${m.poziom})</span>`)
        .join(", ");
      groups.push(`<div class="mob-group"><span class="${cat.klasa}">${cat.nazwa}:</span> ${itemsHtml}</div>`);
    }
  }

  if (!totalMatched) {
    return "";
  }

  return `
    <button type="button" class="mob-tooltip-trigger" aria-expanded="false">
      Moby (${totalMatched})
      <div class="mob-tooltip">${groups.join("")}</div>
    </button>
  `;
}

function closeAllMobTooltips() {
  document.querySelectorAll(".mob-tooltip-trigger.is-open").forEach((el) => {
    el.classList.remove("is-open");
    el.setAttribute("aria-expanded", "false");
  });
  const backdrop = document.getElementById("mobTooltipBackdrop");
  if (backdrop) {
    backdrop.remove();
  }
}

function toggleMobTooltip(trigger) {
  const wasOpen = trigger.classList.contains("is-open");
  closeAllMobTooltips();
  if (!wasOpen) {
    trigger.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    if (window.matchMedia("(max-width: 768px)").matches) {
      const backdrop = document.createElement("div");
      backdrop.id = "mobTooltipBackdrop";
      backdrop.className = "mob-tooltip-backdrop";
      backdrop.addEventListener("click", closeAllMobTooltips);
      document.body.appendChild(backdrop);
    }
  }
}

/* Live Players & Search Filtering */
function hasActiveLiveFilter() {
  return (
    state.liveSearch.trim() !== "" ||
    state.liveProfFilter !== "all" ||
    state.liveOnlyWatchlist
  );
}

function matchesLiveFilter(player) {
  if (state.liveOnlyWatchlist && !state.watchlist.has(player.nickLower)) {
    return false;
  }
  if (state.liveProfFilter !== "all" && player.profCode !== state.liveProfFilter) {
    return false;
  }
  const q = state.liveSearch.trim().toLowerCase();
  if (!q) return true;

  return (
    player.nickLower.includes(q) ||
    String(player.lvl).includes(q) ||
    player.prof.toLowerCase().includes(q)
  );
}

function getLivePlayersInRange(minLvl, maxLvl) {
  if (!Array.isArray(state.livePlayers)) {
    return null;
  }

  return state.livePlayers
    .filter((p) => !Number.isNaN(p.lvl) && p.lvl >= minLvl && p.lvl <= maxLvl && matchesLiveFilter(p))
    .sort((a, b) => a.lvl - b.lvl || a.nick.localeCompare(b.nick));
}

function buildLivePlayersHtml(matched) {
  if (state.liveLoading) {
    return '<span class="mob-lvl">Pobieranie listy graczy...</span>';
  }

  if (state.liveError) {
    return `<span class="mob-lvl">${escapeHtml(state.liveError)}</span>`;
  }

  if (!Array.isArray(matched)) {
    return '<span class="mob-lvl">-</span>';
  }

  if (Array.isArray(state.livePlayers) && state.livePlayers.length === 0) {
    return '<span class="mob-lvl">0 graczy online na świecie (możliwa przerwa techniczna)</span>';
  }

  if (!matched.length) {
    return '<span class="mob-lvl">Brak graczy w przedziale</span>';
  }

  const chips = matched
    .map((p) => {
      const isWatched = state.watchlist.has(p.nickLower);
      const starHtml = isWatched ? '<span class="watch-star">★</span>' : "";
      const title = isWatched
        ? `${p.nick} jest na liście obserwowanych (kliknij, aby usunąć)`
        : `Kliknij, aby dodać ${p.nick} do obserwowanych`;

      return `<button type="button" class="player-chip${isWatched ? " is-watched" : ""}" data-toggle-watch="${escapeHtml(p.nick)}" title="${escapeHtml(title)}">${starHtml}<span class="player-nick">${escapeHtml(p.nick)}</span> <span class="player-lvl">${p.lvl}</span> <span class="player-prof ${p.profClass}">${escapeHtml(p.prof)}</span></button>`;
    })
    .join("");

  return `<div class="players-list">${chips}</div>`;
}

/* Rozkład 6 profesji w przedziale */
function buildProfBreakdownHtml(pStats, total) {
  if (!total || !pStats) {
    return '<span class="mob-lvl">-</span>';
  }

  const parts = PROF_ORDER.map((code) => {
    const val = pStats[code] || 0;
    return { code, name: PROFESJE[code], val, pct: (val / total) * 100 };
  });
  const best = parts.reduce((a, b) => (b.val > a.val ? b : a));

  const segments = parts
    .filter((p) => p.pct > 0)
    .map(
      (p) =>
        `<span class="prof-seg prof-bg-${p.code}" style="width: ${p.pct.toFixed(2)}%" title="${escapeHtml(p.name)}: ${p.pct.toFixed(1)}%"></span>`
    )
    .join("");

  const rows = [...parts]
    .sort((a, b) => b.val - a.val)
    .map(
      (p) => `
        <li>
          <i class="swatch prof-bg-${p.code}"></i>
          <span class="prof-${p.code}">${escapeHtml(p.name)}</span>
          <span class="mono">${p.pct.toFixed(1)}%</span>
        </li>
      `
    )
    .join("");

  return `
    <details class="prof-details">
      <summary title="Kliknij, aby zobaczyć dokładny rozkład profesji">
        <span class="prof-bar" role="img" aria-label="Rozkład profesji, dominuje ${escapeHtml(best.name)} ${best.pct.toFixed(1)}%">${segments}</span>
        <span class="prof-top"><span class="prof-${best.code}">${escapeHtml(best.name)}</span> <span class="mono">${best.pct.toFixed(1)}%</span></span>
      </summary>
      <ul class="prof-list">${rows}</ul>
    </details>
  `;
}

function toggleBracketCollapse(bKey) {
  if (state.collapsedBrackets.has(bKey)) {
    state.collapsedBrackets.delete(bKey);
  } else {
    state.collapsedBrackets.add(bKey);
  }
  saveCollapsedBrackets(state.collapsedBrackets);
  renderBracketsTable();
}

function renderBracketsTable() {
  const tbody = document.getElementById("bracketsBody");
  const refreshBtn = document.getElementById("refreshLiveBtn");
  const expandAllBtn = document.getElementById("expandAllBracketsBtn");
  const searchToolbar = document.getElementById("liveSearchToolbar");
  const searchSummary = document.getElementById("liveSearchSummary");

  if (!tbody) return;

  if (state.bracketsWorld === "__ALL__") {
    if (refreshBtn) refreshBtn.classList.add("hidden");
    if (expandAllBtn) expandAllBtn.classList.add("hidden");
    if (searchToolbar) searchToolbar.classList.add("hidden");
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Wybierz świat w przycisku „Świat tabeli” po prawej stronie, aby wczytać przedziały i listę graczy na żywo.</td></tr>';
    return;
  }

  if (refreshBtn) refreshBtn.classList.remove("hidden");
  if (searchToolbar) searchToolbar.classList.remove("hidden");

  const allBrackets = [
    ...(Array.isArray(state.bracketsPublic) ? state.bracketsPublic : []),
    ...(Array.isArray(state.bracketsPrivate) ? state.bracketsPrivate : [])
  ];

  const sumByBracket = {};
  const profByBracket = {};
  let samples = 0;

  for (const entry of allBrackets) {
    const worldData = entry && entry.swiaty ? entry.swiaty[state.bracketsWorld] : null;
    if (!worldData || typeof worldData !== "object") continue;
    samples += 1;

    for (const [bKey, stats] of Object.entries(worldData)) {
      sumByBracket[bKey] = (sumByBracket[bKey] || 0) + (stats.suma || 0);
      if (!profByBracket[bKey]) profByBracket[bKey] = {};
      for (const pCode of Object.keys(PROFESJE)) {
        profByBracket[bKey][pCode] = (profByBracket[bKey][pCode] || 0) + (stats[pCode] || 0);
      }
    }
  }

  const keys = Object.keys(sumByBracket);
  if (!samples || !keys.length) {
    if (expandAllBtn) expandAllBtn.classList.add("hidden");
    if (searchSummary) searchSummary.classList.add("hidden");
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Brak zapisanych danych przedziałów dla tego świata.</td></tr>';
    return;
  }

  keys.sort((a, b) => parseBracketRange(a)[0] - parseBracketRange(b)[0]);

  const filterActive = hasActiveLiveFilter();
  const hasCollapsed = keys.some((k) => state.collapsedBrackets.has(k));
  if (expandAllBtn) {
    expandAllBtn.classList.toggle("hidden", !hasCollapsed || filterActive);
  }

  let totalMatchedPlayers = 0;
  const rowsHtml = [];

  for (const bKey of keys) {
    const total = sumByBracket[bKey];
    const avg = (total / samples).toFixed(1);
    const [minLvl, maxLvl] = parseBracketRange(bKey);
    const matchedLive = getLivePlayersInRange(minLvl, maxLvl);

    if (Array.isArray(matchedLive)) {
      totalMatchedPlayers += matchedLive.length;
    }

    // Gdy aktywny jest filtr wyszukiwania, ukryj puste przedziały
    if (filterActive && !state.liveLoading && Array.isArray(matchedLive) && matchedLive.length === 0) {
      continue;
    }

    const isCollapsed = !filterActive && state.collapsedBrackets.has(bKey);
    const isHighlighted = state.highlightedBracket === bKey;

    if (isCollapsed) {
      const liveSummary =
        !state.liveLoading && Array.isArray(matchedLive)
          ? ` · Online: ${matchedLive.length}`
          : "";

      rowsHtml.push(`
        <tr class="row-collapsed${isHighlighted ? " row-highlight" : ""}" data-bracket-row="${escapeHtml(bKey)}">
          <td class="bracket-cell">
            <div class="bracket-wrap">
              <button type="button" class="collapse-btn" data-bracket="${escapeHtml(bKey)}" title="Rozwiń przedział" aria-label="Rozwiń przedział">+</button>
              <strong class="mono">${escapeHtml(bKey)}</strong>
            </div>
          </td>
          <td class="col-hist-avg"></td>
          <td class="col-hist-prof"></td>
          <td colspan="2" class="collapsed-summary">Zwinięty (Śr.: ${avg}${liveSummary})</td>
        </tr>
      `);
      continue;
    }

    const profHtml = buildProfBreakdownHtml(profByBracket[bKey], total);

    const mobsTooltip = buildMobsTooltipHtml(minLvl, maxLvl);
    const liveCountHtml =
      !state.liveLoading && Array.isArray(matchedLive)
        ? `<strong class="mono">${matchedLive.length}</strong>`
        : '<span class="mob-lvl">-</span>';
    const playersHtml = buildLivePlayersHtml(matchedLive);

    rowsHtml.push(`
      <tr class="${isHighlighted ? "row-highlight" : ""}" data-bracket-row="${escapeHtml(bKey)}">
        <td class="bracket-cell">
          <div class="bracket-wrap">
            <button type="button" class="collapse-btn" data-bracket="${escapeHtml(bKey)}" title="Zwiń przedział" aria-label="Zwiń przedział">-</button>
            <strong class="mono">${escapeHtml(bKey)}</strong>
            ${mobsTooltip}
          </div>
          <div class="mobile-bracket-meta">Śr.: ${avg}${profHtml}</div>
        </td>
        <td class="col-hist-avg mono">${avg}</td>
        <td class="col-hist-prof">${profHtml}</td>
        <td>${liveCountHtml}</td>
        <td>${playersHtml}</td>
      </tr>
    `);
  }

  if (searchSummary) {
    if (filterActive && !state.liveLoading && Array.isArray(state.livePlayers)) {
      searchSummary.textContent = `Wyniki: ${totalMatchedPlayers}`;
      searchSummary.classList.remove("hidden");
    } else {
      searchSummary.classList.add("hidden");
    }
  }

  if (!rowsHtml.length) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Brak postaci online spełniających wybrane kryteria wyszukiwania.</td></tr>';
    return;
  }

  tbody.innerHTML = rowsHtml.join("");
}

function selectChartWorld(world) {
  state.chartWorld = world;
  renderChartsSection();
  if (state.mobWorld === "__AUTO__") renderMobCalculator();
}

function selectBracketsWorld(world) {
  state.bracketsWorld = world;
  const bottomSelect = document.getElementById("bracketsWorldSelect");
  if (bottomSelect) bottomSelect.value = world;
  renderChartsSection();
  fetchLivePlayers(world, false);
  if (state.mobWorld === "__AUTO__") renderMobCalculator();
}

function renderChartsSection() {
  const mergedPop = getMergedPopulation();
  const scopedWorlds = getScopedWorlds(mergedPop);
  syncChartWorldSelect(scopedWorlds);
  pruneCompareWorlds(scopedWorlds);
  renderCompareControls(scopedWorlds);
  syncTrendRangeSwitch();
  renderKPIs(mergedPop);
  renderRankingList(mergedPop);
  renderTrendChart(mergedPop);
  renderActivityChart(mergedPop);
}

async function init() {
  if (window.location.protocol === "file:") {
    const banner = document.getElementById("statusBanner");
    if (banner) {
      banner.textContent =
        "Otwarto plik lokalnie (file://). Aby przeglądarka mogła wczytać pliki JSON, uruchom serwer HTTP (np. python -m http.server) lub otwórz stronę przez GitHub Pages.";
      banner.classList.remove("hidden");
    }
  }

  const [popPub, popPriv, brPub, brPriv, moby, hourlyProfile] = await Promise.all([
    fetchJsonSafe("./data/historia_populacji.json", []),
    fetchJsonSafe("./data/historia_populacji_prywatne.json", []),
    fetchJsonSafe("./data/historia_przedzialow.json", []),
    fetchJsonSafe("./data/historia_przedzialow_prywatne.json", []),
    fetchJsonSafe("./data/moby.json", {}),
    fetchJsonSafe("./data/profil_godzinowy.json", null)
  ]);

  state.popPublic = popPub;
  state.popPrivate = popPriv;
  state.bracketsPublic = brPub;
  state.bracketsPrivate = brPriv;
  state.moby = moby;
  state.hourlyProfile = hourlyProfile;

  if (Array.isArray(popPriv)) {
    for (const row of popPriv) {
      if (row && row.swiaty) {
        for (const w of Object.keys(row.swiaty)) {
          state.privateWorldSet.add(w.toLowerCase());
        }
      }
    }
  }

  populateBracketsWorldSelect(getAllKnownWorlds());

  const scopeSwitch = document.getElementById("scopeSwitch");
  if (scopeSwitch) {
    scopeSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-scope]");
      if (!btn) return;
      document.querySelectorAll("#scopeSwitch button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.scope = btn.dataset.scope;
      renderChartsSection();
    });
  }

  const worldSelect = document.getElementById("worldSelect");
  if (worldSelect) {
    worldSelect.addEventListener("change", (e) => {
      selectChartWorld(e.target.value);
    });
  }

  const trendRangeSwitch = document.getElementById("trendRangeSwitch");
  if (trendRangeSwitch) {
    trendRangeSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-range]");
      if (!btn || btn.dataset.range === state.trendRange) return;
      state.trendRange = btn.dataset.range;
      saveTrendRange(state.trendRange);
      syncTrendRangeSwitch();
      renderTrendChart(getMergedPopulation());
    });
  }

  const compareWorldSelect = document.getElementById("compareWorldSelect");
  if (compareWorldSelect) {
    compareWorldSelect.addEventListener("change", (e) => {
      addCompareWorld(e.target.value);
    });
  }

  const compareChips = document.getElementById("compareChips");
  if (compareChips) {
    compareChips.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-remove-compare]");
      if (btn) removeCompareWorld(btn.dataset.removeCompare);
    });
  }

  const clearCompareBtn = document.getElementById("clearCompareBtn");
  if (clearCompareBtn) {
    clearCompareBtn.addEventListener("click", () => {
      state.compareWorlds = [];
      renderChartsSection();
    });
  }

  const clearChartWorldBtn = document.getElementById("clearChartWorldBtn");
  if (clearChartWorldBtn) {
    clearChartWorldBtn.addEventListener("click", () => {
      selectChartWorld("__ALL__");
    });
  }

  const rankingSort = document.getElementById("rankingSort");
  if (rankingSort) {
    rankingSort.addEventListener("change", (e) => {
      state.rankingSort = e.target.value;
      renderRankingList(getMergedPopulation());
    });
  }

  const toggleRankingBtn = document.getElementById("toggleRankingBtn");
  if (toggleRankingBtn) {
    toggleRankingBtn.addEventListener("click", () => {
      state.rankingExpanded = !state.rankingExpanded;
      renderRankingList(getMergedPopulation());
    });
  }

  const rankingList = document.getElementById("rankingList");
  if (rankingList) {
    rankingList.addEventListener("click", (e) => {
      const row = e.target.closest("button.ranking-row[data-world]");
      if (!row) return;
      const clickedWorld = row.dataset.world;
      selectChartWorld(state.chartWorld === clickedWorld ? "__ALL__" : clickedWorld);
    });
  }

  const bracketsWorldSelect = document.getElementById("bracketsWorldSelect");
  if (bracketsWorldSelect) {
    bracketsWorldSelect.addEventListener("change", (e) => {
      selectBracketsWorld(e.target.value);
    });
  }

  const syncBracketsWorldBtn = document.getElementById("syncBracketsWorldBtn");
  if (syncBracketsWorldBtn) {
    syncBracketsWorldBtn.addEventListener("click", () => {
      if (state.chartWorld !== "__ALL__") {
        selectBracketsWorld(state.chartWorld);
      }
    });
  }

  const refreshLiveBtn = document.getElementById("refreshLiveBtn");
  if (refreshLiveBtn) {
    refreshLiveBtn.addEventListener("click", () => {
      if (state.bracketsWorld !== "__ALL__") {
        fetchLivePlayers(state.bracketsWorld, true);
      }
    });
  }

  const expandAllBracketsBtn = document.getElementById("expandAllBracketsBtn");
  if (expandAllBracketsBtn) {
    expandAllBracketsBtn.addEventListener("click", () => {
      state.collapsedBrackets.clear();
      saveCollapsedBrackets(state.collapsedBrackets);
      renderBracketsTable();
    });
  }

  /* Watchlist events */
  const watchlistForm = document.getElementById("watchlistForm");
  const watchlistInput = document.getElementById("watchlistInput");
  if (watchlistForm && watchlistInput) {
    watchlistForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = watchlistInput.value.trim();
      if (val) {
        addWatchlistNick(val);
        watchlistInput.value = "";
      }
    });
  }

  const watchlistChips = document.getElementById("watchlistChips");
  if (watchlistChips) {
    watchlistChips.addEventListener("click", (e) => {
      const removeBtn = e.target.closest("button[data-remove-watch]");
      if (removeBtn) {
        removeWatchlistNick(removeBtn.dataset.removeWatch);
        return;
      }
      const jumpBtn = e.target.closest("button[data-jump-bracket]");
      if (jumpBtn) {
        jumpToBracket(jumpBtn.dataset.jumpBracket);
      }
    });
  }

  const watchlistExportBtn = document.getElementById("watchlistExportBtn");
  if (watchlistExportBtn) {
    watchlistExportBtn.addEventListener("click", () => openWatchlistSyncPanel("export"));
  }
  const watchlistImportBtn = document.getElementById("watchlistImportBtn");
  if (watchlistImportBtn) {
    watchlistImportBtn.addEventListener("click", () => openWatchlistSyncPanel("import"));
  }
  const watchlistImportApplyBtn = document.getElementById("watchlistImportApplyBtn");
  if (watchlistImportApplyBtn) {
    watchlistImportApplyBtn.addEventListener("click", applyWatchlistImport);
  }
  const watchlistSyncCloseBtn = document.getElementById("watchlistSyncCloseBtn");
  if (watchlistSyncCloseBtn) {
    watchlistSyncCloseBtn.addEventListener("click", closeWatchlistSyncPanel);
  }

  /* Mob calculator events */
  const mobWorldSelect = document.getElementById("mobWorldSelect");
  if (mobWorldSelect) {
    mobWorldSelect.addEventListener("change", (e) => {
      state.mobWorld = e.target.value;
      renderMobCalculator();
    });
  }
  const mobSelect = document.getElementById("mobSelect");
  if (mobSelect) {
    mobSelect.addEventListener("change", (e) => {
      state.mobKey = e.target.value;
      renderMobCalculator();
    });
  }
  const mobSkipNight = document.getElementById("mobSkipNight");
  if (mobSkipNight) {
    mobSkipNight.checked = state.mobSkipNight;
    mobSkipNight.addEventListener("change", (e) => {
      state.mobSkipNight = e.target.checked;
      renderMobCalculator();
    });
  }

  /* Live Search events */
  const livePlayerSearch = document.getElementById("livePlayerSearch");
  const clearLiveSearchBtn = document.getElementById("clearLiveSearchBtn");
  if (livePlayerSearch) {
    livePlayerSearch.addEventListener("input", (e) => {
      state.liveSearch = e.target.value;
      if (clearLiveSearchBtn) {
        clearLiveSearchBtn.classList.toggle("hidden", state.liveSearch.trim() === "");
      }
      renderBracketsTable();
    });
  }

  if (clearLiveSearchBtn && livePlayerSearch) {
    clearLiveSearchBtn.addEventListener("click", () => {
      state.liveSearch = "";
      livePlayerSearch.value = "";
      clearLiveSearchBtn.classList.add("hidden");
      renderBracketsTable();
      livePlayerSearch.focus();
    });
  }

  const liveProfFilter = document.getElementById("liveProfFilter");
  if (liveProfFilter) {
    liveProfFilter.addEventListener("change", (e) => {
      state.liveProfFilter = e.target.value;
      renderBracketsTable();
    });
  }

  const filterWatchlistBtn = document.getElementById("filterWatchlistBtn");
  if (filterWatchlistBtn) {
    filterWatchlistBtn.addEventListener("click", () => {
      state.liveOnlyWatchlist = !state.liveOnlyWatchlist;
      filterWatchlistBtn.classList.toggle("is-active", state.liveOnlyWatchlist);
      filterWatchlistBtn.setAttribute("aria-pressed", String(state.liveOnlyWatchlist));
      renderBracketsTable();
    });
  }

  const bracketsBody = document.getElementById("bracketsBody");
  if (bracketsBody) {
    bracketsBody.addEventListener("click", (e) => {
      const mobBtn = e.target.closest("button.mob-tooltip-trigger");
      if (mobBtn) {
        e.stopPropagation();
        toggleMobTooltip(mobBtn);
        return;
      }
      const collapseBtn = e.target.closest("button.collapse-btn[data-bracket]");
      if (collapseBtn) {
        toggleBracketCollapse(collapseBtn.dataset.bracket);
        return;
      }
      const watchBtn = e.target.closest("button.player-chip[data-toggle-watch]");
      if (watchBtn) {
        toggleWatchlistNick(watchBtn.dataset.toggleWatch);
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".mob-tooltip-trigger")) {
      closeAllMobTooltips();
    }
  });

  populateMobControls();
  renderChartsSection();
  renderWatchlistBar();
  renderBracketsTable();
  renderMobCalculator();
}

init();
