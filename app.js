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

const state = {
  scope: "all",
  chartWorld: "__ALL__",
  bracketsWorld: "__ALL__",
  rankingSort: "avg_desc",
  rankingExpanded: false,
  popPublic: [],
  popPrivate: [],
  bracketsPublic: [],
  bracketsPrivate: [],
  privateWorldSet: new Set(DOMYSLNE_PRYWATNE),
  moby: {},
  collapsedBrackets: loadCollapsedBrackets(),
  livePlayers: null,
  liveWorld: null,
  liveLoading: false,
  liveError: null,
  trendChart: null,
  activityChart: null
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

function extractHour(dateStr) {
  const match = String(dateStr || "").match(/(\d{2}):\d{2}/);
  return match ? parseInt(match[1], 10) : null;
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
      if (!map.has(item.data)) {
        map.set(item.data, { data: item.data, czy_weekend: Boolean(item.czy_weekend), swiaty: {} });
      }
      Object.assign(map.get(item.data).swiaty, item.swiaty || {});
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

async function fetchLivePlayers(world, force) {
  if (world === "__ALL__") {
    state.livePlayers = null;
    state.liveWorld = null;
    state.liveError = null;
    return;
  }

  if (!force && state.liveWorld === world && Array.isArray(state.livePlayers)) {
    return;
  }

  state.liveLoading = true;
  state.liveError = null;
  state.liveWorld = world;
  renderBracketsTable();

  try {
    const res = await fetch(`https://staticinfo.margonem.pl/online/${encodeURIComponent(world)}.json`, {
      cache: "no-store"
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    state.livePlayers = Array.isArray(data) ? data : [];
  } catch {
    state.livePlayers = null;
    state.liveError = "Nie udało się pobrać listy graczy na żywo (brak połączenia lub blokada CORS przeglądarki).";
  } finally {
    state.liveLoading = false;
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

function renderTrendChart(mergedPop) {
  const ctx = document.getElementById("trendChart");
  const badge = document.getElementById("trendBadge");
  if (!ctx || typeof Chart === "undefined") return;

  const labels = mergedPop.map((r) => r.data);
  const values = mergedPop.map((r) => getRowValueForChartWorld(r));

  if (badge) {
    badge.textContent =
      state.chartWorld === "__ALL__" ? "Suma zakresu" : formatWorldName(state.chartWorld);
  }

  if (state.trendChart) {
    state.trendChart.destroy();
  }

  state.trendChart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Graczy online",
          data: values,
          borderColor: "#38bdf8",
          backgroundColor: "rgba(56, 189, 248, 0.14)",
          fill: true,
          tension: 0.22,
          spanGaps: true,
          pointRadius: labels.length > 40 ? 1.5 : 3,
          pointBackgroundColor: "#38bdf8"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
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

  const weekdaySums = new Array(24).fill(0);
  const weekdayCounts = new Array(24).fill(0);
  const weekendSums = new Array(24).fill(0);
  const weekendCounts = new Array(24).fill(0);
  const totalSums = new Array(24).fill(0);
  const totalCounts = new Array(24).fill(0);

  for (const row of mergedPop) {
    const hour = extractHour(row.data);
    if (hour === null || hour < 0 || hour > 23) continue;
    const val = getRowValueForChartWorld(row);
    if (val === null) continue;

    totalSums[hour] += val;
    totalCounts[hour] += 1;

    if (row.czy_weekend) {
      weekendSums[hour] += val;
      weekendCounts[hour] += 1;
    } else {
      weekdaySums[hour] += val;
      weekdayCounts[hour] += 1;
    }
  }

  const labels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
  const weekdayAvg = weekdaySums.map((s, h) =>
    weekdayCounts[h] > 0 ? Math.round((s / weekdayCounts[h]) * 10) / 10 : null
  );
  const weekendAvg = weekendSums.map((s, h) =>
    weekendCounts[h] > 0 ? Math.round((s / weekendCounts[h]) * 10) / 10 : null
  );

  let peakHour = null;
  let peakVal = -1;
  let quietHour = null;
  let quietVal = Infinity;

  for (let h = 0; h < 24; h += 1) {
    if (totalCounts[h] > 0) {
      const avg = totalSums[h] / totalCounts[h];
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

function getLivePlayersInRange(minLvl, maxLvl) {
  if (!Array.isArray(state.livePlayers)) {
    return null;
  }

  return state.livePlayers
    .map((p) => {
      const code = (p.p || p.prof || "").toLowerCase();
      const rawLvl = p.l !== undefined ? p.l : (p.lvl !== undefined ? p.lvl : p.level);
      return {
        nick: p.n || p.nick || p.name || "-",
        lvl: parseInt(rawLvl, 10),
        prof: PROFESJE[code] || code || "-",
        profClass: PROFESJE[code] ? `prof-${code}` : ""
      };
    })
    .filter((p) => !Number.isNaN(p.lvl) && p.lvl >= minLvl && p.lvl <= maxLvl)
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
    .map(
      (p) =>
        `<span class="player-chip"><span class="player-nick">${escapeHtml(p.nick)}</span> <span class="player-lvl">${p.lvl}</span> <span class="player-prof ${p.profClass}">${escapeHtml(p.prof)}</span></span>`
    )
    .join("");

  return `<div class="players-list">${chips}</div>`;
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

  if (!tbody) return;

  if (state.bracketsWorld === "__ALL__") {
    if (refreshBtn) refreshBtn.classList.add("hidden");
    if (expandAllBtn) expandAllBtn.classList.add("hidden");
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Wybierz świat w przycisku „Świat tabeli” po prawej stronie, aby wczytać przedziały i listę graczy na żywo.</td></tr>';
    return;
  }

  if (refreshBtn) refreshBtn.classList.remove("hidden");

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
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Brak zapisanych danych przedziałów dla tego świata.</td></tr>';
    return;
  }

  keys.sort((a, b) => parseBracketRange(a)[0] - parseBracketRange(b)[0]);

  const hasCollapsed = keys.some((k) => state.collapsedBrackets.has(k));
  if (expandAllBtn) {
    expandAllBtn.classList.toggle("hidden", !hasCollapsed);
  }

  tbody.innerHTML = keys
    .map((bKey) => {
      const total = sumByBracket[bKey];
      const avg = (total / samples).toFixed(1);
      const [minLvl, maxLvl] = parseBracketRange(bKey);
      const matchedLive = getLivePlayersInRange(minLvl, maxLvl);
      const isCollapsed = state.collapsedBrackets.has(bKey);

      if (isCollapsed) {
        const liveSummary =
          !state.liveLoading && Array.isArray(matchedLive)
            ? ` · Online: ${matchedLive.length}`
            : "";

        return `
          <tr class="row-collapsed">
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
        `;
      }

      let topProf = "-";
      if (total > 0) {
        const pStats = profByBracket[bKey];
        const bestCode = Object.keys(PROFESJE).reduce((a, b) =>
          (pStats[a] || 0) >= (pStats[b] || 0) ? a : b
        );
        const pct = (((pStats[bestCode] || 0) / total) * 100).toFixed(1);
        topProf = `${PROFESJE[bestCode]} (${pct}%)`;
      }

      const mobsTooltip = buildMobsTooltipHtml(minLvl, maxLvl);
      const liveCountHtml =
        !state.liveLoading && Array.isArray(matchedLive)
          ? `<strong class="mono">${matchedLive.length}</strong>`
          : '<span class="mob-lvl">-</span>';
      const playersHtml = buildLivePlayersHtml(matchedLive);

      return `
        <tr>
          <td class="bracket-cell">
            <div class="bracket-wrap">
              <button type="button" class="collapse-btn" data-bracket="${escapeHtml(bKey)}" title="Zwiń przedział" aria-label="Zwiń przedział">-</button>
              <strong class="mono">${escapeHtml(bKey)}</strong>
              ${mobsTooltip}
            </div>
            <div class="mobile-bracket-meta">Śr.: ${avg} · ${escapeHtml(topProf)}</div>
          </td>
          <td class="col-hist-avg mono">${avg}</td>
          <td class="col-hist-prof">${escapeHtml(topProf)}</td>
          <td>${liveCountHtml}</td>
          <td>${playersHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function selectChartWorld(world) {
  state.chartWorld = world;
  renderChartsSection();
}

function selectBracketsWorld(world) {
  state.bracketsWorld = world;
  const bottomSelect = document.getElementById("bracketsWorldSelect");
  if (bottomSelect) bottomSelect.value = world;
  renderChartsSection();
  fetchLivePlayers(world, false);
}

function renderChartsSection() {
  const mergedPop = getMergedPopulation();
  const scopedWorlds = getScopedWorlds(mergedPop);
  syncChartWorldSelect(scopedWorlds);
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

  const [popPub, popPriv, brPub, brPriv, moby] = await Promise.all([
    fetchJsonSafe("./data/historia_populacji.json", []),
    fetchJsonSafe("./data/historia_populacji_prywatne.json", []),
    fetchJsonSafe("./data/historia_przedzialow.json", []),
    fetchJsonSafe("./data/historia_przedzialow_prywatne.json", []),
    fetchJsonSafe("./data/moby.json", {})
  ]);

  state.popPublic = popPub;
  state.popPrivate = popPriv;
  state.bracketsPublic = brPub;
  state.bracketsPrivate = brPriv;
  state.moby = moby;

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

  const bracketsBody = document.getElementById("bracketsBody");
  if (bracketsBody) {
    bracketsBody.addEventListener("click", (e) => {
      const mobBtn = e.target.closest("button.mob-tooltip-trigger");
      if (mobBtn) {
        e.stopPropagation();
        toggleMobTooltip(mobBtn);
        return;
      }
      const btn = e.target.closest("button.collapse-btn[data-bracket]");
      if (!btn) return;
      toggleBracketCollapse(btn.dataset.bracket);
    });
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".mob-tooltip-trigger")) {
      closeAllMobTooltips();
    }
  });

  renderChartsSection();
  renderBracketsTable();
}

init();