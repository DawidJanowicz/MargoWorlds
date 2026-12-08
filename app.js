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
  selectedWorld: "__ALL__",
  popPublic: [],
  popPrivate: [],
  bracketsPublic: [],
  bracketsPrivate: [],
  moby: {},
  collapsedBrackets: loadCollapsedBrackets(),
  livePlayers: null,
  liveWorld: null,
  liveLoading: false,
  liveError: null,
  trendChart: null,
  rankingChart: null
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

function getMergedPopulation() {
  const map = new Map();

  const addEntries = (entries) => {
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      if (!item || !item.data) continue;
      if (!map.has(item.data)) {
        map.set(item.data, { data: item.data, czy_weekend: item.czy_weekend, swiaty: {} });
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

function getAvailableWorlds(mergedPop) {
  const set = new Set();
  for (const row of mergedPop) {
    for (const w of Object.keys(row.swiaty)) {
      set.add(w);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function syncWorldSelects(worlds) {
  const topSelect = document.getElementById("worldSelect");
  const bottomSelect = document.getElementById("bracketsWorldSelect");
  const prev = state.selectedWorld;

  if (topSelect) {
    topSelect.innerHTML = '<option value="__ALL__">Wszystkie światy (suma)</option>';
  }
  if (bottomSelect) {
    bottomSelect.innerHTML = '<option value="__ALL__">Wybierz konkretny świat...</option>';
  }

  for (const w of worlds) {
    const label = capitalize(w);

    if (topSelect) {
      const optTop = document.createElement("option");
      optTop.value = w;
      optTop.textContent = label;
      topSelect.appendChild(optTop);
    }

    if (bottomSelect) {
      const optBottom = document.createElement("option");
      optBottom.value = w;
      optBottom.textContent = label;
      bottomSelect.appendChild(optBottom);
    }
  }

  if (prev !== "__ALL__" && worlds.includes(prev)) {
    if (topSelect) topSelect.value = prev;
    if (bottomSelect) bottomSelect.value = prev;
  } else {
    state.selectedWorld = "__ALL__";
    if (topSelect) topSelect.value = "__ALL__";
    if (bottomSelect) bottomSelect.value = "__ALL__";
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
        bestWorld = `${capitalize(w)} (${val})`;
      }
    }
  }

  if (state.selectedWorld !== "__ALL__") {
    const val = latest.swiaty[state.selectedWorld];
    lastOnlineEl.textContent = typeof val === "number" ? String(val) : "Brak (null)";
  } else {
    lastOnlineEl.textContent = String(totalLatest);
  }

  topWorldEl.textContent = bestWorld;
}

function renderTrendChart(mergedPop) {
  const ctx = document.getElementById("trendChart");
  const badge = document.getElementById("trendBadge");
  if (!ctx || typeof Chart === "undefined") return;

  const labels = mergedPop.map((r) => r.data);
  const values = mergedPop.map((r) => {
    if (state.selectedWorld !== "__ALL__") {
      const v = r.swiaty[state.selectedWorld];
      return typeof v === "number" ? v : null;
    }
    let sum = 0;
    let hasAny = false;
    for (const v of Object.values(r.swiaty)) {
      if (typeof v === "number") {
        sum += v;
        hasAny = true;
      }
    }
    return hasAny ? sum : null;
  });

  if (badge) {
    badge.textContent = state.selectedWorld === "__ALL__" ? "Suma zakresu" : capitalize(state.selectedWorld);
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
          pointRadius: labels.length > 40 ? 1.5 : 3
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
          ticks: { color: "#94a3b8", maxTicksLimit: 8 },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        },
        y: {
          beginAtZero: true,
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        }
      }
    }
  });
}

function renderRankingChart(mergedPop) {
  const ctx = document.getElementById("rankingChart");
  const badge = document.getElementById("rankingBadge");
  if (!ctx || typeof Chart === "undefined") return;

  const scopeLabels = { all: "Wszystkie", public: "Publiczne", private: "Prywatne" };
  if (badge) {
    badge.textContent = scopeLabels[state.scope];
  }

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

  const ranking = Object.keys(sums)
    .map((w) => ({
      world: w,
      avg: Math.round((sums[w] / counts[w]) * 10) / 10
    }))
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 15);

  if (state.rankingChart) {
    state.rankingChart.destroy();
  }

  state.rankingChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: ranking.map((r) => capitalize(r.world)),
      datasets: [
        {
          label: "Średnia online",
          data: ranking.map((r) => r.avg),
          backgroundColor: ranking.map((r) =>
            r.world === state.selectedWorld ? "#facc15" : "#38bdf8"
          ),
          borderRadius: 5
        }
      ]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(51, 65, 85, 0.45)" }
        },
        y: {
          ticks: { color: "#f1f5f9" },
          grid: { display: false }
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
    <span class="mob-tooltip-trigger" tabindex="0">
      Moby (${totalMatched})
      <div class="mob-tooltip">${groups.join("")}</div>
    </span>
  `;
}

function getLivePlayersInRange(minLvl, maxLvl) {
  if (!Array.isArray(state.livePlayers)) {
    return null;
  }

  return state.livePlayers
    .map((p) => {
      const code = p.p || "";
      return {
        nick: p.n || "-",
        lvl: parseInt(p.l, 10),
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

  if (state.selectedWorld === "__ALL__") {
    if (refreshBtn) refreshBtn.classList.add("hidden");
    if (expandAllBtn) expandAllBtn.classList.add("hidden");
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Wybierz konkretny świat z listy po prawej lub u góry, aby zobaczyć przedziały i graczy online.</td></tr>';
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
    const worldData = entry && entry.swiaty ? entry.swiaty[state.selectedWorld] : null;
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
            ? ` · Online teraz: ${matchedLive.length}`
            : "";

        return `
          <tr class="row-collapsed">
            <td class="bracket-cell">
              <div class="bracket-wrap">
                <button type="button" class="collapse-btn" data-bracket="${escapeHtml(bKey)}" title="Rozwiń przedział" aria-label="Rozwiń przedział">+</button>
                <strong>${escapeHtml(bKey)}</strong>
              </div>
            </td>
            <td colspan="4" class="collapsed-summary">Przedział zwinięty (Śr. graczy: ${avg}${liveSummary})</td>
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
          ? `<strong>${matchedLive.length}</strong>`
          : '<span class="mob-lvl">-</span>';
      const playersHtml = buildLivePlayersHtml(matchedLive);

      return `
        <tr>
          <td class="bracket-cell">
            <div class="bracket-wrap">
              <button type="button" class="collapse-btn" data-bracket="${escapeHtml(bKey)}" title="Zwiń przedział" aria-label="Zwiń przedział">–</button>
              <strong>${escapeHtml(bKey)}</strong>
              ${mobsTooltip}
            </div>
          </td>
          <td>${avg}</td>
          <td>${escapeHtml(topProf)}</td>
          <td>${liveCountHtml}</td>
          <td>${playersHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function selectWorld(world) {
  state.selectedWorld = world;
  const topSelect = document.getElementById("worldSelect");
  const bottomSelect = document.getElementById("bracketsWorldSelect");
  if (topSelect) topSelect.value = world;
  if (bottomSelect) bottomSelect.value = world;
  renderAll();
  fetchLivePlayers(world, false);
}

function renderAll() {
  const mergedPop = getMergedPopulation();
  const worlds = getAvailableWorlds(mergedPop);
  syncWorldSelects(worlds);
  renderKPIs(mergedPop);
  renderTrendChart(mergedPop);
  renderRankingChart(mergedPop);
  renderBracketsTable();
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

  const scopeSwitch = document.getElementById("scopeSwitch");
  if (scopeSwitch) {
    scopeSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-scope]");
      if (!btn) return;
      document.querySelectorAll("#scopeSwitch button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.scope = btn.dataset.scope;
      renderAll();
      if (state.selectedWorld !== "__ALL__") {
        fetchLivePlayers(state.selectedWorld, false);
      }
    });
  }

  const worldSelect = document.getElementById("worldSelect");
  if (worldSelect) {
    worldSelect.addEventListener("change", (e) => {
      selectWorld(e.target.value);
    });
  }

  const bracketsWorldSelect = document.getElementById("bracketsWorldSelect");
  if (bracketsWorldSelect) {
    bracketsWorldSelect.addEventListener("change", (e) => {
      selectWorld(e.target.value);
    });
  }

  const refreshLiveBtn = document.getElementById("refreshLiveBtn");
  if (refreshLiveBtn) {
    refreshLiveBtn.addEventListener("click", () => {
      if (state.selectedWorld !== "__ALL__") {
        fetchLivePlayers(state.selectedWorld, true);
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
      const btn = e.target.closest("button.collapse-btn[data-bracket]");
      if (!btn) return;
      toggleBracketCollapse(btn.dataset.bracket);
    });
  }

  renderAll();
}

init();