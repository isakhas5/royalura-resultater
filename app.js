/* Royalura Resultater – Client Application (2024–2026) */

const BREED_NAMES = {
  ES: "Engelsk setter",
  IS: "Irsk setter",
  P: "Pointer",
  GS: "Gordon setter",
  B: "Breton",
  KV: "Korthåret vorsteh",
  SV: "Strihåret vorsteh",
  KLM: "Kleiner Münsterländer",
  LV: "Langhåret vorsteh",
  GML: "Grosser Münsterländer",
  ISRH: "Irsk rød og hvit setter",
  BFP: "Braque Français Pyrénées",
  BB: "Braque du Bourbonnais",
  SLSV: "Slovakisk vorsteh",
  WK: "Weimaraner korthåret",
  WL: "Weimaraner langhåret",
  "": "Ikke oppgitt"
};

let DATA = { years: [], trials: [], results: [], qualityIssues: [], qualitySummary: {} };
let dogRegistry = new Map();
let dogNameIndex = [];

const state = {
  tab: "results",
  viewMode: "trials",
  q: "",
  year: "",
  gren: "",
  breed: "",
  cls: "",
  includeOwner: true,
  limit: 25,
  statsYear: "2026",
  statsGren: "",
  breederRole: "sire",
  dqFilter: "",
  parsedImport: [],
  pendingQueue: [
    {
      id: "q1",
      trialId: 0,
      breed: "ES",
      dog: "Royaluras U-Ginny Lime",
      sire: "Tuftahaugs Kniksen",
      dam: "Royaluras P-Tonic Island",
      reg: "NO38412/24",
      owner: "Roy Allan Skaret",
      prize: "1.AK",
      source: "Innsendt via skjema (arrangør)",
      matched: true,
      warning: ""
    },
    {
      id: "q2",
      trialId: 1,
      breed: "IS",
      dog: "US Lily",
      sire: "Bålholmen's Ti-T Lillebror",
      dam: "US Santa",
      reg: "NO45741/21",
      owner: "Mari Fragått Myrvollen",
      prize: "1.VK m/CK finale",
      source: "Innsendt via skjema (deltaker)",
      matched: true,
      warning: ""
    }
  ]
};

/* ==================== HELPERS ==================== */
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/['`´’]/g, "").replace(/\s+/g, " ").trim();
}

function splitPrizes(str) {
  return String(str || "").split("+").map(p => p.trim()).filter(Boolean);
}

function prizeClass(p) {
  const u = p.toUpperCase();
  if (u.includes("VK")) return "VK";
  if (u.includes("AK")) return "AK";
  if (u.includes("UK")) return "UK";
  return "OTHER";
}

function prizeBadges(prizeStr) {
  return splitPrizes(prizeStr).map(p => {
    const u = p.toUpperCase();
    let cls = "badge";
    if (u.includes("CACIT") || u.includes("CK")) cls = "badge badge-special";
    else if (u.includes("VK")) cls = "badge badge-vk";
    else if (u.includes("AK")) cls = "badge badge-ak";
    else if (u.includes("UK")) cls = "badge badge-uk";
    return `<span class="${cls}">${esc(p)}</span>`;
  }).join(" ");
}

function checkRegFormat(reg) {
  const r = (reg || "").trim();
  if (!r) return { ok: false, msg: "Mangler registreringsnummer." };
  if (/^NONO/i.test(r)) return { ok: false, msg: "Dobbel 'NO' oppdaget i reg.nr." };
  const mNordic = r.match(/^(NO|SE|DK|FI)(.+)$/i);
  if (mNordic && /[a-zA-Z]/.test(mNordic[2])) return { ok: false, msg: "Bokstav i talldelen av reg.nr." };
  if (!/^(NO|SE|DK|FI|N|S|LOE|CLP|LOSH|NHSB|VDH|KC|AKC|LOI|LOF|RRC|REG|EST|LV|LT|PKR|CMKU|HR|SLR|COR|DPSZ|RKF|UKU|LSVK|BSH|FCI)[A-Z0-9/\-\.\s]+$/i.test(r)) {
    return { ok: false, msg: "Uvanlig reg.nr-format (forventet f.eks. NO40682/18)." };
  }
  return { ok: true, msg: "Gyldig format." };
}

/* ==================== THEME ==================== */
function initTheme() {
  const saved = localStorage.getItem("royalura-theme");
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (prefersDark ? "dark" : "light"));

  document.getElementById("theme-toggle-btn").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    localStorage.setItem("royalura-theme", next);
    applyTheme(next);
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document.getElementById("icon-sun").classList.toggle("hidden", theme !== "dark");
  document.getElementById("icon-moon").classList.toggle("hidden", theme === "dark");
}

/* ==================== INDEXES ==================== */
function rebuildIndexes() {
  dogRegistry = new Map();
  const byNameFallback = new Map();
  for (const r of DATA.results) {
    const [, breed, dog, sire, dam, reg, owner] = r;
    const key = (reg || "").trim().toUpperCase();
    if (key && key.length >= 5) {
      if (!dogRegistry.has(key)) {
        dogRegistry.set(key, { breed, dog, sire, dam, reg: reg.trim(), owner });
      } else {
        const cur = dogRegistry.get(key);
        if (!cur.sire && sire) cur.sire = sire;
        if (!cur.dam && dam) cur.dam = dam;
        if (!cur.breed && breed) cur.breed = breed;
      }
    } else {
      const nk = norm(dog);
      if (nk && !byNameFallback.has(nk)) {
        byNameFallback.set(nk, { breed, dog, sire, dam, reg, owner });
      }
    }
  }
  dogNameIndex = [...dogRegistry.values(), ...byNameFallback.values()];
}

function updateHeaderTotals() {
  const totalPrizes = DATA.results.reduce((acc, r) => acc + splitPrizes(r[7]).length, 0);
  const trialsWithResults = new Set(DATA.results.map(r => r[0])).size;
  document.getElementById("hdr-prizes").textContent = totalPrizes.toLocaleString("nb-NO");
  document.getElementById("hdr-trials").textContent = trialsWithResults.toLocaleString("nb-NO");
  document.getElementById("hdr-dogs").textContent = dogNameIndex.length.toLocaleString("nb-NO");

  const badge = document.getElementById("admin-queue-badge");
  badge.textContent = state.pendingQueue.length;
  badge.classList.toggle("hidden", state.pendingQueue.length === 0);
}

function populateSelects() {
  const breedCounts = new Map();
  for (const r of DATA.results) {
    const b = r[1] || "";
    breedCounts.set(b, (breedCounts.get(b) || 0) + 1);
  }
  const sortedBreeds = [...breedCounts.entries()].sort((a, b) => b[1] - a[1]);
  document.getElementById("filter-breed").innerHTML =
    `<option value="">Alle raser (${sortedBreeds.length})</option>` +
    sortedBreeds.map(([b, cnt]) => {
      const label = BREED_NAMES[b] ? `${b || "?"} – ${BREED_NAMES[b]} (${cnt})` : `${b} (${cnt})`;
      return `<option value="${esc(b)}">${esc(label)}</option>`;
    }).join("");

  const trialOpts = DATA.trials
    .filter(t => t.y === 2026)
    .map(t => `<option value="${t.id}">[${esc(t.season)}] ${esc(t.name)}</option>`)
    .join("");
  document.getElementById("sub-trial").innerHTML = trialOpts;
  document.getElementById("imp-trial").innerHTML = trialOpts;

  const dqTypes = Object.entries(DATA.qualitySummary || {}).sort((a, b) => b[1] - a[1]);
  document.getElementById("dq-filter").innerHTML =
    `<option value="">Alle typer (${DATA.qualityIssues.length} vist)</option>` +
    dqTypes.map(([k, v]) => `<option value="${esc(k)}">${esc(k)} (${v})</option>`).join("");
}

/* ==================== TAB 1: RESULTS ==================== */
function getFilteredResults() {
  const q = norm(state.q);
  const tokens = q ? q.split(" ").filter(Boolean) : [];
  const trials = DATA.trials;
  const yr = state.year ? Number(state.year) : 0;

  return DATA.results.filter(r => {
    const trial = trials[r[0]];
    if (!trial) return false;
    if (yr && trial.y !== yr) return false;
    if (state.gren && trial.gren !== state.gren) return false;
    if (state.breed && r[1] !== state.breed) return false;
    if (state.cls) {
      const pu = r[7].toUpperCase();
      if (state.cls === "VK" && !pu.includes("VK")) return false;
      if (state.cls === "AK" && !pu.includes("AK")) return false;
      if (state.cls === "UK" && !pu.includes("UK")) return false;
      if (state.cls === "1PREMIE" && !/(^|\+\s*)1\./.test(pu)) return false;
      if (state.cls === "CK_CACIT" && !pu.includes("CK") && !pu.includes("CACIT")) return false;
    }
    if (tokens.length) {
      const hay = norm(
        `${r[1]} ${r[2]} ${r[3]} ${r[4]} ${r[5]} ${state.includeOwner ? r[6] : ""} ${r[7]} ${trial.name} ${trial.gren} ${trial.y}`
      );
      for (const tok of tokens) {
        if (!hay.includes(tok)) return false;
      }
    }
    return true;
  });
}

function renderResults() {
  const filtered = getFilteredResults();
  const totalPrizes = filtered.reduce((acc, r) => acc + splitPrizes(r[7]).length, 0);
  const uniqueTrials = new Set(filtered.map(r => r[0])).size;

  document.getElementById("results-summary").textContent =
    `${filtered.length.toLocaleString("nb-NO")} rader (${totalPrizes.toLocaleString("nb-NO")} premier) · ${uniqueTrials} prøver`;

  const hasFilters = Boolean(state.q || state.year || state.gren || state.breed || state.cls);
  document.getElementById("reset-filters-btn").classList.toggle("hidden", !hasFilters);
  const activeCount = [state.year, state.gren, state.breed, state.cls].filter(Boolean).length;
  document.getElementById("active-filter-count").textContent = activeCount ? `(${activeCount})` : "";

  const container = document.getElementById("results-container");
  const loadMoreWrap = document.getElementById("load-more-wrap");

  if (!filtered.length) {
    container.innerHTML = `
      <div class="card card-pad" style="text-align:center;padding:36px 20px;">
        <p style="margin:0;font-weight:600;">Ingen resultater matchet søket ditt</p>
        <p class="text-muted" style="margin:4px 0 0;font-size:12.5px;">Prøv et annet hundenavn, registreringsnummer eller nullstill filtrene.</p>
      </div>`;
    loadMoreWrap.classList.add("hidden");
    return;
  }

  if (state.viewMode === "trials") {
    const groups = new Map();
    for (const r of filtered) {
      if (!groups.has(r[0])) groups.set(r[0], []);
      groups.get(r[0]).push(r);
    }
    const entries = [...groups.entries()];
    const shown = entries.slice(0, state.limit);

    container.innerHTML = shown.map(([tid, rows]) => {
      const t = DATA.trials[tid];
      const pCount = rows.reduce((a, r) => a + splitPrizes(r[7]).length, 0);
      return `
        <article class="card card-overflow">
          <div class="card-header">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;">
              <span class="badge">${t.y} · ${esc(t.gren)}</span>
              <h3>${esc(t.name)}</h3>
            </div>
            <div style="display:flex;align-items:center;gap:8px;font-size:12px;" class="text-muted tabular">
              ${t.complete ? `<span class="badge badge-success">Fullstendig</span>` : `<span class="badge">Foreløpig</span>`}
              <span>${pCount} ${pCount === 1 ? "premie" : "premier"}</span>
            </div>
          </div>
          <div class="desktop-only table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:52px;">Rase</th>
                  <th>Hund</th>
                  <th>Far – Mor</th>
                  <th style="width:120px;">Reg.nr</th>
                  <th>Eier / fører</th>
                  <th class="text-right">Premie</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(r => renderDesktopRow(r, false)).join("")}
              </tbody>
            </table>
          </div>
          <div class="mobile-only mobile-list">
            ${rows.map(r => renderMobileCard(r, false)).join("")}
          </div>
        </article>`;
    }).join("");

    const remaining = entries.length - shown.length;
    loadMoreWrap.classList.toggle("hidden", remaining <= 0);
    if (remaining > 0) {
      document.getElementById("load-more-btn").textContent = `Vis flere prøver (${remaining} gjenstår)`;
    }
  } else {
    const maxRows = state.limit * 2;
    const shown = filtered.slice(0, maxRows);
    container.innerHTML = `
      <div class="card card-overflow">
        <div class="desktop-only table-wrap">
          <table class="data-table">
            <thead>
              <tr style="background:var(--surface-subtle);">
                <th style="width:52px;">Rase</th>
                <th>Hund</th>
                <th>Far – Mor</th>
                <th style="width:118px;">Reg.nr</th>
                <th>Prøve (år)</th>
                <th class="text-right">Premie</th>
              </tr>
            </thead>
            <tbody>
              ${shown.map(r => renderDesktopRow(r, true)).join("")}
            </tbody>
          </table>
        </div>
        <div class="mobile-only mobile-list">
          ${shown.map(r => renderMobileCard(r, true)).join("")}
        </div>
      </div>`;

    const remaining = filtered.length - shown.length;
    loadMoreWrap.classList.toggle("hidden", remaining <= 0);
    if (remaining > 0) {
      document.getElementById("load-more-btn").textContent = `Vis flere rader (${remaining} gjenstår)`;
    }
  }
}

function renderDesktopRow(r, showTrial) {
  const [tid, breed, dog, sire, dam, reg, owner, prize] = r;
  const t = DATA.trials[tid];
  const pedHtml = sire || dam
    ? `<button type="button" class="btn-link text-muted dog-link" data-dog="${esc(sire)}" data-reg="">${esc(sire || "?")}</button>
       <span class="text-muted"> – </span>
       <button type="button" class="btn-link text-muted dog-link" data-dog="${esc(dam)}" data-reg="">${esc(dam || "?")}</button>`
    : `<span class="text-muted"><em>Mangler</em></span>`;

  return `
    <tr>
      <td style="font-weight:600;" class="text-muted">${esc(breed || "–")}</td>
      <td style="font-weight:600;">
        <button type="button" class="btn-link dog-link" data-dog="${esc(dog)}" data-reg="${esc(reg)}">${esc(dog)}</button>
      </td>
      <td>${pedHtml}</td>
      <td class="mono text-muted" style="white-space:nowrap;">${esc(reg || "–")}</td>
      <td class="text-muted">${showTrial ? `${t.y} · ${esc(t.name)}` : esc(owner || "–")}</td>
      <td class="text-right" style="white-space:nowrap;">${prizeBadges(prize)}</td>
    </tr>`;
}

function renderMobileCard(r, showTrial) {
  const [tid, breed, dog, sire, dam, reg, owner, prize] = r;
  const t = DATA.trials[tid];
  return `
    <div>
      <div class="mobile-row-top">
        <div style="min-width:0;">
          <span class="text-muted" style="font-weight:600;font-size:12px;margin-right:6px;">${esc(breed || "–")}</span>
          <button type="button" class="btn-link dog-link" style="font-weight:600;font-size:13.5px;" data-dog="${esc(dog)}" data-reg="${esc(reg)}">${esc(dog)}</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;flex-shrink:0;">${prizeBadges(prize)}</div>
      </div>
      <div class="text-muted" style="font-size:12px;margin-top:3px;">
        ${sire || dam ? `${esc(sire || "?")} – ${esc(dam || "?")}` : `<em>Foreldre ikke oppgitt</em>`}
      </div>
      <div class="mobile-meta">
        <span class="mono">${esc(reg || "Uten reg.nr")}</span>
        <span>${esc(owner || "–")}</span>
      </div>
      ${showTrial ? `<div class="text-muted" style="font-size:12px;margin-top:3px;">${t.y} · ${esc(t.gren)} · ${esc(t.name)}</div>` : ""}
    </div>`;
}

/* ==================== DOG PROFILE MODAL ==================== */
function openDogModal(dogName, regNr) {
  if (!dogName && !regNr) return;
  const regUpper = (regNr || "").trim().toUpperCase();
  const nameNorm = norm(dogName);

  const ownResults = DATA.results.filter(r => {
    if (regUpper && r[5] && r[5].trim().toUpperCase() === regUpper) return true;
    if (nameNorm && norm(r[2]) === nameNorm) return true;
    return false;
  });

  const offspring = DATA.results.filter(r => {
    if (!nameNorm) return false;
    return norm(r[3]) === nameNorm || norm(r[4]) === nameNorm;
  });

  const first = ownResults[0];
  const displayDog = first ? first[2] : dogName;
  const displayBreed = first ? first[1] : (offspring[0] ? offspring[0][1] : "");
  const displayReg = first ? first[5] : regNr;
  const displaySire = first ? first[3] : "";
  const displayDam = first ? first[4] : "";
  const displayOwner = first ? first[6] : "";

  document.getElementById("modal-dog-breed").textContent =
    displayBreed ? `${displayBreed} · ${BREED_NAMES[displayBreed] || displayBreed}` : "Avlshund / profil";
  document.getElementById("modal-dog-title").textContent = displayDog;
  document.getElementById("modal-dog-reg").textContent =
    displayReg ? `Reg.nr: ${displayReg}` : "Ingen egne registrerte starter i 2024–2026";

  const offspringByDog = new Map();
  for (const r of offspring) {
    const k = (r[5] || norm(r[2])).toUpperCase();
    if (!offspringByDog.has(k)) offspringByDog.set(k, { breed: r[1], dog: r[2], reg: r[5], prizes: [] });
    offspringByDog.get(k).prizes.push(...splitPrizes(r[7]));
  }

  const ownPrizeCount = ownResults.reduce((a, r) => a + splitPrizes(r[7]).length, 0);
  const offPrizeCount = offspring.reduce((a, r) => a + splitPrizes(r[7]).length, 0);

  document.getElementById("modal-dog-body").innerHTML = `
    <div class="form-grid-2" style="font-size:12.5px;">
      <div class="lookup-box" style="padding:12px;">
        <div class="text-muted" style="font-weight:600;margin-bottom:4px;">Stamtavle</div>
        <div><span class="text-muted">Far:</span> ${displaySire ? `<button type="button" class="btn-link dog-link" data-dog="${esc(displaySire)}" data-reg="">${esc(displaySire)}</button>` : "Ikke oppgitt"}</div>
        <div style="margin-top:2px;"><span class="text-muted">Mor:</span> ${displayDam ? `<button type="button" class="btn-link dog-link" data-dog="${esc(displayDam)}" data-reg="">${esc(displayDam)}</button>` : "Ikke oppgitt"}</div>
      </div>
      <div class="lookup-box" style="padding:12px;">
        <div class="text-muted" style="font-weight:600;margin-bottom:4px;">Oppsummering (2024–2026)</div>
        <div><span class="text-muted">Eier / fører:</span> ${esc(displayOwner || "–")}</div>
        <div style="margin-top:2px;"><span class="text-muted">Egne premier:</span> <strong>${ownPrizeCount}</strong> · <span class="text-muted">Premierte avkom:</span> <strong>${offspringByDog.size}</strong></div>
      </div>
    </div>

    <div>
      <h3 style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;" class="text-muted">Egne premier 2024–2026 (${ownPrizeCount})</h3>
      ${ownResults.length ? `
        <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-md);overflow:hidden;">
          ${ownResults.map(r => {
            const t = DATA.trials[r[0]];
            return `
              <div class="list-item">
                <div style="min-width:0;">
                  <div style="font-weight:600;">${esc(t.name)}</div>
                  <div class="text-muted" style="font-size:12px;">${t.y} · ${esc(t.gren)}</div>
                </div>
                <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;flex-shrink:0;">${prizeBadges(r[7])}</div>
              </div>`;
          }).join("")}
        </div>` : `<p class="text-muted" style="margin:0;font-size:12.5px;">Ingen egne registrerte jaktprøvepremier i 2024–2026.</p>`}
    </div>

    <div>
      <h3 style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;" class="text-muted">Premierte avkom 2024–2026 (${offspringByDog.size} hunder · ${offPrizeCount} premier)</h3>
      ${offspringByDog.size ? `
        <div class="scroll-box" style="border:1px solid var(--border-subtle);border-radius:var(--radius-md);">
          ${[...offspringByDog.values()].map(o => `
            <div class="list-item">
              <div style="min-width:0;">
                <button type="button" class="btn-link dog-link" style="font-weight:600;" data-dog="${esc(o.dog)}" data-reg="${esc(o.reg)}">${esc(o.breed)} ${esc(o.dog)}</button>
                <div class="mono text-muted" style="font-size:11.5px;">${esc(o.reg || "–")}</div>
              </div>
              <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;flex-shrink:0;max-width:52%;">${prizeBadges(o.prizes.slice(0, 6).join(" + "))}${o.prizes.length > 6 ? `<span class="badge">+${o.prizes.length - 6}</span>` : ""}</div>
            </div>`).join("")}
        </div>` : `<p class="text-muted" style="margin:0;font-size:12.5px;">Ingen registrerte premierte avkom i 2024–2026.</p>`}
    </div>`;

  document.getElementById("dog-modal").classList.remove("hidden");
}

function closeDogModal() {
  document.getElementById("dog-modal").classList.add("hidden");
}

/* ==================== TAB 2: STATISTICS ==================== */
function renderStats() {
  const yr = state.statsYear ? Number(state.statsYear) : 0;
  const gren = state.statsGren;

  const rows = DATA.results.filter(r => {
    const t = DATA.trials[r[0]];
    if (yr && t.y !== yr) return false;
    if (gren && t.gren !== gren) return false;
    return true;
  });

  const trialIds = new Set(rows.map(r => r[0]));
  const uniqueDogs = new Set(rows.map(r => (r[5] || norm(r[2])).toUpperCase()));

  let totalPrizes = 0, vkCount = 0, ckCacit = 0;
  const byBreed = new Map();
  const byDog = new Map();
  const byBreeder = new Map();

  for (const r of rows) {
    const [, breed, dog, sire, dam, reg, owner, prizeStr] = r;
    const bKey = breed || "";
    if (!byBreed.has(bKey)) byBreed.set(bKey, { uk: 0, ak: 0, vk: 0, total: 0 });
    const bObj = byBreed.get(bKey);

    const dKey = (reg || norm(dog)).toUpperCase();
    if (!byDog.has(dKey)) byDog.set(dKey, { breed, dog, reg, owner, prizes: 0, vk: 0, firsts: 0 });
    const dObj = byDog.get(dKey);

    const prizes = splitPrizes(prizeStr);
    for (const p of prizes) {
      totalPrizes++;
      bObj.total++;
      dObj.prizes++;
      const pc = prizeClass(p);
      if (pc === "UK") bObj.uk++;
      else if (pc === "AK") bObj.ak++;
      else if (pc === "VK") { bObj.vk++; vkCount++; dObj.vk++; }
      if (/^1\./.test(p)) dObj.firsts++;
      if (/CK|CACIT/i.test(p)) ckCacit++;
    }

    const parentName = state.breederRole === "sire" ? sire : dam;
    const pNorm = norm(parentName);
    if (pNorm && pNorm.length > 2) {
      if (!byBreeder.has(pNorm)) byBreeder.set(pNorm, { name: parentName, breed, offspring: new Set(), prizes: 0 });
      const br = byBreeder.get(pNorm);
      br.offspring.add(dKey);
      br.prizes += prizes.length;
    }
  }

  const scopeLabel = `${yr || "2024–2026"} · ${gren || "alle grener"}`;
  document.getElementById("stats-kpis").innerHTML = [
    { label: "Prøver med resultater", val: trialIds.size.toLocaleString("nb-NO"), sub: scopeLabel },
    { label: "Enkeltpremier", val: totalPrizes.toLocaleString("nb-NO"), sub: `${rows.length.toLocaleString("nb-NO")} resultatrader` },
    { label: "Unike premierte hunder", val: uniqueDogs.size.toLocaleString("nb-NO"), sub: "Samlet på reg.nr" },
    { label: "VK-premier", val: vkCount.toLocaleString("nb-NO"), sub: `${ckCacit} med CK eller CACIT` }
  ].map(k => `
    <div class="kpi-card">
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-value tabular">${k.val}</div>
      <div class="kpi-sub">${k.sub}</div>
    </div>`).join("");

  // Year-over-Year table (respects gren filter)
  const yoyRows = [2026, 2025, 2024].map(y => {
    const yrRows = DATA.results.filter(r => {
      const t = DATA.trials[r[0]];
      return t.y === y && (!gren || t.gren === gren);
    });
    const tSet = new Set(yrRows.map(r => r[0]));
    const dSet = new Set(yrRows.map(r => (r[5] || norm(r[2])).toUpperCase()));
    let uk = 0, ak = 0, vk = 0, tot = 0;
    for (const r of yrRows) {
      for (const p of splitPrizes(r[7])) {
        tot++;
        const pc = prizeClass(p);
        if (pc === "UK") uk++; else if (pc === "AK") ak++; else if (pc === "VK") vk++;
      }
    }
    const highlight = yr === y ? 'style="font-weight:600;background:var(--surface-subtle);"' : "";
    return `
      <tr ${highlight}>
        <td style="font-weight:700;">${y}</td>
        <td class="text-right tabular">${tSet.size}</td>
        <td class="text-right tabular">${dSet.size.toLocaleString("nb-NO")}</td>
        <td class="text-right tabular text-muted">${uk.toLocaleString("nb-NO")}</td>
        <td class="text-right tabular text-muted">${ak.toLocaleString("nb-NO")}</td>
        <td class="text-right tabular text-muted">${vk.toLocaleString("nb-NO")}</td>
        <td class="text-right tabular" style="font-weight:700;">${tot.toLocaleString("nb-NO")}</td>
      </tr>`;
  }).join("");
  document.getElementById("stats-yoy-tbody").innerHTML = yoyRows;

  // Breed table
  const breedArr = [...byBreed.entries()].sort((a, b) => b[1].total - a[1].total);
  document.getElementById("stats-breed-tbody").innerHTML = breedArr.map(([b, s]) => {
    const pct = totalPrizes ? ((s.total / totalPrizes) * 100) : 0;
    return `
      <tr class="breed-stat-row" data-breed="${esc(b)}" style="cursor:pointer;">
        <td>
          <strong>${esc(BREED_NAMES[b] || b)}</strong>
          <span class="mono text-muted" style="margin-left:6px;font-size:11.5px;">${esc(b)}</span>
        </td>
        <td class="text-right tabular text-muted">${s.uk}</td>
        <td class="text-right tabular text-muted">${s.ak}</td>
        <td class="text-right tabular text-muted">${s.vk}</td>
        <td class="text-right tabular"><strong>${s.total}</strong></td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, pct).toFixed(1)}%;"></div></div>
            <span class="text-muted tabular" style="width:42px;text-align:right;font-size:12px;">${pct.toFixed(1)}%</span>
          </div>
        </td>
      </tr>`;
  }).join("");

  // Top 10 Dogs
  const topDogs = [...byDog.values()]
    .sort((a, b) => b.prizes - a.prizes || b.vk - a.vk || b.firsts - a.firsts)
    .slice(0, 10);
  document.getElementById("stats-top-dogs").innerHTML = topDogs.map((d, i) => `
    <div class="list-item">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <span class="text-muted tabular" style="width:20px;font-weight:700;flex-shrink:0;">${i + 1}.</span>
        <div style="min-width:0;">
          <button type="button" class="btn-link dog-link" style="font-weight:600;" data-dog="${esc(d.dog)}" data-reg="${esc(d.reg)}">${esc(d.breed)} ${esc(d.dog)}</button>
          <div class="text-muted" style="font-size:12px;">${esc(d.owner || d.reg)}</div>
        </div>
      </div>
      <div class="text-right tabular" style="flex-shrink:0;">
        <strong>${d.prizes} premier</strong>
        ${d.vk ? `<div class="text-muted" style="font-size:12px;">${d.vk} i VK</div>` : ""}
      </div>
    </div>`).join("");

  // Top 10 Breeders
  const topBreeders = [...byBreeder.values()]
    .sort((a, b) => b.offspring.size - a.offspring.size || b.prizes - a.prizes)
    .slice(0, 10);
  document.getElementById("stats-top-breeders").innerHTML = topBreeders.map((b, i) => `
    <div class="list-item">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <span class="text-muted tabular" style="width:20px;font-weight:700;flex-shrink:0;">${i + 1}.</span>
        <div style="min-width:0;">
          <button type="button" class="btn-link dog-link" style="font-weight:600;" data-dog="${esc(b.name)}" data-reg="">${esc(b.name)}</button>
          <div class="text-muted" style="font-size:12px;">${esc(BREED_NAMES[b.breed] || b.breed)}</div>
        </div>
      </div>
      <div class="text-right tabular" style="flex-shrink:0;">
        <strong>${b.offspring.size} avkom</strong>
        <div class="text-muted" style="font-size:12px;">${b.prizes} premier</div>
      </div>
    </div>`).join("");
}

function exportBreedCsv() {
  const breed = document.getElementById("export-breed-select").value;
  const yr = state.statsYear ? Number(state.statsYear) : 0;
  const gren = state.statsGren;
  const rows = DATA.results.filter(r => {
    const t = DATA.trials[r[0]];
    return (!breed || r[1] === breed) && (!yr || t.y === yr) && (!gren || t.gren === gren);
  });
  const header = ["År", "Gren", "Prøve", "Rase", "Hund", "Far", "Mor", "Reg.nr", "Eier/Fører", "Premie"];
  const lines = [header.join(";")].concat(rows.map(r => {
    const t = DATA.trials[r[0]];
    return [t.y, t.gren, t.name, r[1], r[2], r[3], r[4], r[5], r[6], r[7]]
      .map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";");
  }));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Royalura-${breed || "Alle"}-${yr || "2024-2026"}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ==================== TAB 3: SUBMIT LOOKUP ==================== */
function setupSubmitLookup() {
  const input = document.getElementById("sub-lookup");
  const box = document.getElementById("sub-lookup-results");

  function runLookup(val) {
    const q = norm(val);
    if (q.length < 2) {
      box.classList.add("hidden");
      return;
    }
    const matches = dogNameIndex.filter(d => norm(`${d.reg} ${d.dog} ${d.breed}`).includes(q)).slice(0, 8);
    if (!matches.length) {
      box.innerHTML = `<div style="padding:10px 12px;font-size:12px;" class="text-muted">Ingen treff i 2024–2026-registeret – fyll inn feltene manuelt under.</div>`;
    } else {
      box.innerHTML = matches.map((d, i) => `
        <button type="button" class="lookup-option" data-idx="${i}">
          <div style="min-width:0;">
            <div style="font-weight:600;">${esc(d.breed)} ${esc(d.dog)}</div>
            <div class="text-muted" style="font-size:12px;">${esc(d.sire || "?")} – ${esc(d.dam || "?")}</div>
          </div>
          <span class="mono text-muted" style="flex-shrink:0;">${esc(d.reg || "–")}</span>
        </button>`).join("");
      box.querySelectorAll(".lookup-option").forEach((btn, i) => {
        btn.addEventListener("click", () => {
          const d = matches[i];
          if (d.breed) document.getElementById("sub-breed").value = d.breed;
          document.getElementById("sub-dog").value = d.dog;
          document.getElementById("sub-reg").value = d.reg;
          document.getElementById("sub-sire").value = d.sire;
          document.getElementById("sub-dam").value = d.dam;
          document.getElementById("sub-owner").value = d.owner;
          input.value = `${d.breed} ${d.dog} (${d.reg})`;
          box.classList.add("hidden");
          validateRegInput();
        });
      });
    }
    box.classList.remove("hidden");
  }

  input.addEventListener("input", e => runLookup(e.target.value));
  document.addEventListener("click", e => {
    if (!box.contains(e.target) && e.target !== input) box.classList.add("hidden");
  });

  document.getElementById("demo-autofill-btn").addEventListener("click", () => {
    input.value = "NO40682/18";
    runLookup("NO40682/18");
    const first = box.querySelector(".lookup-option");
    if (first) first.click();
  });

  document.getElementById("sub-reg").addEventListener("input", validateRegInput);
}

function validateRegInput() {
  const val = document.getElementById("sub-reg").value;
  const hint = document.getElementById("sub-reg-hint");
  if (!val.trim()) { hint.classList.add("hidden"); return; }
  const chk = checkRegFormat(val);
  hint.classList.remove("hidden");
  hint.textContent = chk.msg;
  hint.style.color = chk.ok ? "var(--success-text)" : "var(--special-text)";
}

/* ==================== TAB 4: ADMIN & IMPORT ==================== */
function renderAdminQueue() {
  const wrap = document.getElementById("admin-queue-list");
  document.getElementById("approve-all-btn").classList.toggle("hidden", state.pendingQueue.length === 0);

  if (!state.pendingQueue.length) {
    wrap.innerHTML = `<div style="padding:24px;text-align:center;font-size:12.5px;" class="text-muted">Godkjenningskøen er tom – alle innsendte resultater er behandlet.</div>`;
    return;
  }

  wrap.innerHTML = state.pendingQueue.map(item => {
    const t = DATA.trials[item.trialId] || DATA.trials[0];
    return `
      <div class="list-item" style="flex-wrap:wrap;">
        <div style="min-width:0;flex:1 1 320px;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:13.5px;">${esc(item.breed)} ${esc(item.dog)}</strong>
            ${prizeBadges(item.prize)}
            ${item.matched ? `<span class="badge badge-success">Reg.nr matchet</span>` : `<span class="badge">Ny hund</span>`}
            ${item.warning ? `<span class="badge badge-error">${esc(item.warning)}</span>` : ""}
          </div>
          <div class="text-muted" style="margin-top:3px;">
            ${esc(item.sire || "?")} – ${esc(item.dam || "?")} · <span class="mono">${esc(item.reg || "–")}</span> · ${esc(item.owner)}
          </div>
          <div class="text-muted" style="font-size:12px;margin-top:2px;">${esc(t ? t.name : "")} · <em>${esc(item.source)}</em></div>
        </div>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          <button type="button" data-approve="${item.id}" class="btn btn-primary btn-sm approve-btn">Godkjenn</button>
          <button type="button" data-reject="${item.id}" class="btn btn-sm reject-btn">Avvis</button>
        </div>
      </div>`;
  }).join("");
}

function approveQueueItem(id) {
  const idx = state.pendingQueue.findIndex(x => x.id === id);
  if (idx === -1) return;
  const item = state.pendingQueue.splice(idx, 1)[0];
  DATA.results.unshift([item.trialId, item.breed, item.dog, item.sire, item.dam, item.reg, item.owner, item.prize]);
  rebuildIndexes();
  updateHeaderTotals();
  renderAdminQueue();
  renderResults();
  renderStats();
}

function parseRawEmailText() {
  const raw = document.getElementById("imp-textarea").value.trim();
  const preview = document.getElementById("imp-preview");
  const status = document.getElementById("imp-status");
  const commitBtn = document.getElementById("commit-import-btn");

  if (!raw) {
    status.textContent = "Lim inn minst én linje først.";
    preview.classList.add("hidden");
    commitBtn.classList.add("hidden");
    return;
  }

  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const parsed = [];

  for (const line of lines) {
    const parts = line.includes("\t") ? line.split("\t") :
                  line.includes(";") ? line.split(";") :
                  line.includes("|") ? line.split("|") : line.split(",");
    const cols = parts.map(p => p.trim()).filter(Boolean);
    if (cols.length < 2) continue;

    let breed = "", dog = "", sire = "", dam = "", reg = "", owner = "", prize = "";
    for (const c of cols) {
      if (!prize && /\b[1-6]\.\s*(UK|AK|VK)/i.test(c)) { prize = c; continue; }
      if (!reg && /\b(NO|SE|DK|FI|NONO)[0-9a-z]+\/\d{2,4}/i.test(c)) { reg = c; continue; }
      if (!dog) {
        const m = c.match(/^(ES|IS|GS|P|B|KV|SV|KLM|LV|GML|ISRH)\s+(.+)$/i);
        if (m) { breed = m[1].toUpperCase(); dog = m[2].trim(); }
        else { dog = c; }
        continue;
      }
      if (!sire && c.includes(" - ")) {
        [sire, dam] = c.split(" - ").map(x => x.trim());
        continue;
      }
      if (!owner) { owner = c; }
    }

    const notes = [];
    const cleanReg = reg.replace(/^NONO/i, "NO");
    if (reg && /^NONO/i.test(reg)) notes.push("Auto-rettet dobbel NO i reg.nr");
    const regChk = checkRegFormat(cleanReg);
    if (!regChk.ok) notes.push(regChk.msg);

    const known = dogRegistry.get(cleanReg.toUpperCase()) ||
                  dogNameIndex.find(d => norm(d.dog) === norm(dog));
    if (known) {
      if (!breed && known.breed) breed = known.breed;
      if (!sire && known.sire) { sire = known.sire; dam = known.dam; notes.push("Foreldre fylt inn fra registeret"); }
      if (!cleanReg && known.reg) { reg = known.reg; notes.push("Reg.nr fylt inn automatisk"); }
    } else {
      notes.push("Ny hund");
    }

    parsed.push({
      breed: breed || "ES",
      dog, sire, dam,
      reg: cleanReg || reg,
      owner,
      prize: prize || "Ukjent",
      note: notes.join(" · "),
      hasWarn: !regChk.ok
    });
  }

  state.parsedImport = parsed;
  if (!parsed.length) {
    status.textContent = "Fant ingen tolkbare rader. Skill feltene med semikolon, komma eller tab.";
    preview.classList.add("hidden");
    commitBtn.classList.add("hidden");
    return;
  }

  status.textContent = `Tolket ${parsed.length} rader klare for publisering.`;
  commitBtn.classList.remove("hidden");
  preview.classList.remove("hidden");
  preview.innerHTML = `
    <table class="data-table">
      <thead>
        <tr style="background:var(--surface-subtle);">
          <th>Hund</th>
          <th>Far – Mor</th>
          <th>Reg.nr</th>
          <th>Eier</th>
          <th>Premie</th>
          <th>Automatisk kontroll</th>
        </tr>
      </thead>
      <tbody>
        ${parsed.map(p => `
          <tr>
            <td><strong>${esc(p.breed)} ${esc(p.dog)}</strong></td>
            <td class="text-muted">${esc(p.sire || "?")} – ${esc(p.dam || "?")}</td>
            <td class="mono">${esc(p.reg || "–")}</td>
            <td class="text-muted">${esc(p.owner || "–")}</td>
            <td>${prizeBadges(p.prize)}</td>
            <td><span class="badge ${p.hasWarn ? "badge-error" : "badge-success"}">${esc(p.note)}</span></td>
          </tr>`).join("")}
      </tbody>
    </table>`;
}

function renderDataQuality() {
  const summary = DATA.qualitySummary || {};
  document.getElementById("dq-summary-chips").innerHTML = Object.entries(summary)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<span class="badge"><strong>${v}</strong>&nbsp;${esc(k)}</span>`)
    .join("");

  const filtered = (DATA.qualityIssues || []).filter(q => !state.dqFilter || q.type === state.dqFilter);
  document.getElementById("dq-list").innerHTML = filtered.map(q => `
    <div class="list-item" style="flex-wrap:wrap;">
      <div style="min-width:0;">
        <span class="badge badge-special" style="margin-right:6px;">${esc(q.type)}</span>
        <span>${esc(q.detail)}</span>
      </div>
      <div class="text-muted" style="font-size:12px;">${esc(q.file)} · ${esc(q.trial)}</div>
    </div>`).join("");
}

/* ==================== NAVIGATION & INIT ==================== */
function switchTab(tabName) {
  state.tab = tabName;
  ["results", "stats", "submit", "admin"].forEach(t => {
    document.getElementById(`panel-${t}`).classList.toggle("hidden", t !== tabName);
    document.getElementById(`tab-${t}`).setAttribute("aria-selected", t === tabName ? "true" : "false");
  });
  if (tabName === "stats") renderStats();
  if (tabName === "admin") { renderAdminQueue(); renderDataQuality(); }
}

function wireEvents() {
  document.querySelectorAll("[data-tab]").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("toggle-filters-btn").addEventListener("click", () => {
    document.getElementById("filter-controls").classList.toggle("hidden");
  });

  const vTrials = document.getElementById("view-trials-btn");
  const vTable = document.getElementById("view-table-btn");
  function setView(mode) {
    state.viewMode = mode;
    state.limit = 25;
    vTrials.classList.toggle("active", mode === "trials");
    vTable.classList.toggle("active", mode === "table");
    renderResults();
  }
  vTrials.addEventListener("click", () => setView("trials"));
  vTable.addEventListener("click", () => setView("table"));

  let timer;
  document.getElementById("search-input").addEventListener("input", e => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value; state.limit = 25; renderResults(); }, 90);
  });
  document.getElementById("filter-year").addEventListener("change", e => { state.year = e.target.value; state.limit = 25; renderResults(); });
  document.getElementById("filter-gren").addEventListener("change", e => { state.gren = e.target.value; state.limit = 25; renderResults(); });
  document.getElementById("filter-breed").addEventListener("change", e => { state.breed = e.target.value; state.limit = 25; renderResults(); });
  document.getElementById("filter-class").addEventListener("change", e => { state.cls = e.target.value; state.limit = 25; renderResults(); });
  document.getElementById("filter-include-owner").addEventListener("change", e => { state.includeOwner = e.target.checked; renderResults(); });

  document.getElementById("reset-filters-btn").addEventListener("click", () => {
    state.q = ""; state.year = ""; state.gren = ""; state.breed = ""; state.cls = ""; state.limit = 25;
    document.getElementById("search-input").value = "";
    document.getElementById("filter-year").value = "";
    document.getElementById("filter-gren").value = "";
    document.getElementById("filter-breed").value = "";
    document.getElementById("filter-class").value = "";
    renderResults();
  });

  document.querySelectorAll(".quick-q").forEach(btn => {
    btn.addEventListener("click", () => {
      state.q = btn.dataset.q;
      document.getElementById("search-input").value = state.q;
      state.limit = 25;
      renderResults();
    });
  });

  document.getElementById("load-more-btn").addEventListener("click", () => {
    state.limit += 25;
    renderResults();
  });

  document.addEventListener("click", e => {
    const dogBtn = e.target.closest(".dog-link");
    if (dogBtn) { openDogModal(dogBtn.dataset.dog, dogBtn.dataset.reg); return; }

    const breedRow = e.target.closest(".breed-stat-row");
    if (breedRow) {
      state.breed = breedRow.dataset.breed;
      state.year = state.statsYear;
      state.gren = state.statsGren;
      document.getElementById("filter-breed").value = state.breed;
      document.getElementById("filter-year").value = state.year;
      document.getElementById("filter-gren").value = state.gren;
      state.limit = 25;
      switchTab("results");
      renderResults();
      return;
    }

    const appBtn = e.target.closest(".approve-btn");
    if (appBtn) { approveQueueItem(appBtn.dataset.approve); return; }

    const rejBtn = e.target.closest(".reject-btn");
    if (rejBtn) {
      state.pendingQueue = state.pendingQueue.filter(x => x.id !== rejBtn.dataset.reject);
      updateHeaderTotals();
      renderAdminQueue();
    }
  });

  document.getElementById("close-modal-btn").addEventListener("click", closeDogModal);
  document.getElementById("dog-modal").addEventListener("click", e => {
    if (e.target.id === "dog-modal") closeDogModal();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeDogModal(); });

  document.getElementById("stats-year-filter").addEventListener("change", e => { state.statsYear = e.target.value; renderStats(); });
  document.getElementById("stats-gren-filter").addEventListener("change", e => { state.statsGren = e.target.value; renderStats(); });
  document.getElementById("export-csv-btn").addEventListener("click", exportBreedCsv);

  const bSire = document.getElementById("breed-role-sire");
  const bDam = document.getElementById("breed-role-dam");
  bSire.addEventListener("click", () => {
    state.breederRole = "sire"; bSire.classList.add("active"); bDam.classList.remove("active"); renderStats();
  });
  bDam.addEventListener("click", () => {
    state.breederRole = "dam"; bDam.classList.add("active"); bSire.classList.remove("active"); renderStats();
  });

  document.getElementById("submit-form").addEventListener("submit", e => {
    e.preventDefault();
    const trialId = Number(document.getElementById("sub-trial").value);
    const breed = document.getElementById("sub-breed").value;
    const dog = document.getElementById("sub-dog").value.trim();
    const reg = document.getElementById("sub-reg").value.trim();
    const sire = document.getElementById("sub-sire").value.trim();
    const dam = document.getElementById("sub-dam").value.trim();
    const owner = document.getElementById("sub-owner").value.trim();
    const prize = document.getElementById("sub-prize").value;
    const regChk = checkRegFormat(reg);

    state.pendingQueue.unshift({
      id: "u-" + Date.now(),
      trialId, breed, dog, sire, dam, reg, owner, prize,
      source: "Innsendt nå via skjema",
      matched: dogRegistry.has(reg.toUpperCase()),
      warning: regChk.ok ? "" : regChk.msg
    });
    updateHeaderTotals();
    document.getElementById("sub-feedback-text").textContent = `«${breed} ${dog}» (${prize}) er lagt i godkjenningskøen.`;
    document.getElementById("sub-feedback").classList.remove("hidden");
    e.target.reset();
    document.getElementById("sub-reg-hint").classList.add("hidden");
  });

  document.getElementById("go-admin-btn").addEventListener("click", () => switchTab("admin"));
  document.getElementById("approve-all-btn").addEventListener("click", () => {
    while (state.pendingQueue.length) approveQueueItem(state.pendingQueue[0].id);
  });

  document.getElementById("fill-sample-email-btn").addEventListener("click", () => {
    document.getElementById("imp-textarea").value =
`ES Royaluras P-Tonic Island; NO40682/18; Roy Allan Skaret; 1.VK finale
GS Storbakken's CSL Obama; NO40019/21; Roger Hermanstad; 2.VK finale
ES Falkbekken's Pellarini; NONO44847/22; Tor Ivan Johansen; 1.AK
P Høgdebrotets Panzer; NO32821/24; Tor Ivan Johansen; 2.VK m/CK`;
    parseRawEmailText();
  });

  document.getElementById("parse-email-btn").addEventListener("click", parseRawEmailText);
  document.getElementById("commit-import-btn").addEventListener("click", () => {
    const trialId = Number(document.getElementById("imp-trial").value);
    for (const p of state.parsedImport) {
      DATA.results.unshift([trialId, p.breed, p.dog, p.sire, p.dam, p.reg, p.owner, p.prize]);
    }
    const cnt = state.parsedImport.length;
    state.parsedImport = [];
    rebuildIndexes();
    updateHeaderTotals();
    renderResults();
    renderStats();
    document.getElementById("imp-status").textContent = `Publiserte ${cnt} rader rett inn i resultatlisten!`;
    document.getElementById("imp-preview").classList.add("hidden");
    document.getElementById("commit-import-btn").classList.add("hidden");
    document.getElementById("imp-textarea").value = "";
  });

  document.getElementById("dq-filter").addEventListener("change", e => {
    state.dqFilter = e.target.value;
    renderDataQuality();
  });
}

async function boot() {
  initTheme();
  try {
    const resp = await fetch("./data/results.json");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    DATA = await resp.json();
    rebuildIndexes();
    updateHeaderTotals();
    populateSelects();
    wireEvents();
    setupSubmitLookup();
    renderResults();
    document.getElementById("loading-state").classList.add("hidden");
    document.getElementById("panel-results").classList.remove("hidden");
  } catch (err) {
    document.getElementById("loading-state").innerHTML =
      `<strong>Kunne ikke laste resultatdata</strong><p class="text-muted" style="margin-top:6px;">Åpne siden via en webserver (f.eks. GitHub Pages eller <code>python3 -m http.server</code>). Feil: ${esc(err.message)}</p>`;
  }
}

boot();
