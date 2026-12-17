/* ══════════════════════════════════════════════════════════════════════════
   app.js  –  Mapa Wyników Matur 2026
   ══════════════════════════════════════════════════════════════════════════ */

const App = (() => {

  /* ── Stan ────────────────────────────────────────────────────────────── */
  let state = {
    year:      2026,
    subject:   "pl",
    metric:    "sredni",
    view:      "polska",
    activeWoj: null,
    activeGmina: null,
  };

  /* ── Dane ────────────────────────────────────────────────────────────── */
  let DATA = { woj: null, gminy: null, szkoly: null };
  // Cache załadowanych lat
  const CACHE = {};

  /* ── Loader ──────────────────────────────────────────────────────────── */
  function showLoader(txt) {
    document.getElementById("loader-text").textContent = txt || "Ładowanie...";
    document.getElementById("loader").classList.remove("hidden");
  }
  function hideLoader() {
    document.getElementById("loader").classList.add("hidden");
  }

  /* ── Nazwy ───────────────────────────────────────────────────────────── */
  const SUBJECT_NAMES = { pl: "Polski", ang: "Angielski", mat: "Matematyka" };
  const METRIC_NAMES  = { sredni: "Średni wynik", zdaw: "Zdawalność", med: "Mediana" };
  const SCHOOL_KEY = {
    pl:  { sredni: "pl_sredni",  zdaw: "pl_zdaw",  med: "pl_med"  },
    ang: { sredni: "ang_sredni", zdaw: "ang_zdaw",  med: "ang_med" },
    mat: { sredni: "mat_sredni", zdaw: "mat_zdaw",  med: "mat_med" },
  };

  function propKey()     { return `${state.subject}_${state.metric}`; }
  function metricLabel() { return `${METRIC_NAMES[state.metric]} – ${SUBJECT_NAMES[state.subject]} (%)`; }

  function niceName(raw) {
    if (!raw) return "";
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }

  /* ── Leaflet ─────────────────────────────────────────────────────────── */
  const map = L.map("map", {
    center: [52.0, 19.4],
    zoom: 7,
    zoomControl: true,
    attributionControl: true,
    maxZoom: 12,
    zoomSnap: 0.5,
  });

  map.getContainer().style.background = "#d6e4f0";

  let layerWoj   = null;
  let layerGminy = null;
  let labelsWoj  = [];

  /* ── Blokada mapy ────────────────────────────────────────────────────── */
  function lockMap() {
    map.dragging.disable();
    map.touchZoom.disable();
    map.doubleClickZoom.disable();
    map.scrollWheelZoom.disable();
    map.boxZoom.disable();
    map.keyboard.disable();
    if (map.tap) map.tap.disable();
  }
  function unlockMap() {
    map.dragging.enable();
    map.touchZoom.enable();
    map.doubleClickZoom.enable();
    map.scrollWheelZoom.enable();
    map.boxZoom.enable();
    map.keyboard.enable();
    if (map.tap) map.tap.enable();
  }

  /* ── Kolory ──────────────────────────────────────────────────────────── */
  const COLORS = ["#d73027","#f46d43","#fdae61","#fee08b","#d9ef8b","#a6d96a","#66bd63","#1a9850"];

  function getColor(val, min, max) {
    if (val === null || val === undefined) return "#d4d4d4";
    const t   = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
    const idx = Math.min(COLORS.length - 1, Math.floor(t * COLORS.length));
    return COLORS[idx];
  }

  function calcRange(features) {
    const key  = propKey();
    const vals = features
      .filter(f => !f.properties.brak_danych)
      .map(f => f.properties[key])
      .filter(v => v !== null && v !== undefined);
    if (!vals.length) return { min: 0, max: 100 };
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }

  function makeStyle(range) {
    return feat => ({
      fillColor:   getColor(feat.properties[propKey()], range.min, range.max),
      fillOpacity: feat.properties.brak_danych ? 0.2 : 0.78,
      color:       "#fff",
      weight:      1.2,
      opacity:     0.8,
    });
  }

  /* ── Legenda ─────────────────────────────────────────────────────────── */
  function updateLegend(min, max) {
    document.getElementById("legend-title").textContent = metricLabel();
    document.getElementById("leg-min").textContent = min.toFixed(1) + "%";
    document.getElementById("leg-mid").textContent = ((min + max) / 2).toFixed(1) + "%";
    document.getElementById("leg-max").textContent = max.toFixed(1) + "%";
  }

  /* ── Tooltip ─────────────────────────────────────────────────────────── */
  const tooltipEl = document.getElementById("tooltip");

  function showTooltip(e, props) {
    const subj = state.subject;
    let html = `<div class="tooltip-name">${props.nazwa || props.gmina || props.wojewodztwo || ""}</div>`;
    html += `<div class="tooltip-row"><span>${METRIC_NAMES[state.metric]}</span><b>${fmt(props[propKey()])}</b></div>`;
    if (props[`${subj}_sredni`] !== undefined) {
      if (state.metric !== "sredni") html += `<div class="tooltip-row"><span>Średni</span><b>${fmt(props[subj+"_sredni"])}</b></div>`;
      if (state.metric !== "zdaw")   html += `<div class="tooltip-row"><span>Zdawalność</span><b>${fmt(props[subj+"_zdaw"])}</b></div>`;
      if (state.metric !== "med")    html += `<div class="tooltip-row"><span>Mediana</span><b>${fmt(props[subj+"_med"])}</b></div>`;
    }
    if (props.liczba_szkol) html += `<div class="tooltip-row"><span>Szkół</span><b>${props.liczba_szkol}</b></div>`;
    tooltipEl.innerHTML = html;
    tooltipEl.style.display = "block";
    positionTooltip(e);
  }
  function positionTooltip(e) {
    const x = e.originalEvent.clientX, y = e.originalEvent.clientY;
    const W = window.innerWidth, H = window.innerHeight;
    tooltipEl.style.left = (x + 14 + 230 > W ? x - 240 : x + 14) + "px";
    tooltipEl.style.top  = (y + 14 + 130 > H ? y - 140 : y + 14) + "px";
  }
  function hideTooltip() { tooltipEl.style.display = "none"; }
  function fmt(v) { return (v !== null && v !== undefined) ? v.toFixed(1) + "%" : "—"; }

  /* ── Centroid ────────────────────────────────────────────────────────── */
  function getCentroid(geometry) {
    let ring = [];
    if (geometry.type === "Polygon") {
      ring = geometry.coordinates[0];
    } else if (geometry.type === "MultiPolygon") {
      geometry.coordinates.forEach(poly => {
        if (poly[0].length > ring.length) ring = poly[0];
      });
    }
    if (!ring.length) return [52.0, 19.4];
    const sumLng = ring.reduce((s, p) => s + p[0], 0);
    const sumLat = ring.reduce((s, p) => s + p[1], 0);
    return [sumLat / ring.length, sumLng / ring.length];
  }

  /* ── Etykiety województw ─────────────────────────────────────────────── */
  function clearLabels() {
    labelsWoj.forEach(m => map.removeLayer(m));
    labelsWoj = [];
  }

  function addWojLabels() {
    clearLabels();
    DATA.woj.features.forEach(feat => {
      const props = feat.properties;
      if (props.brak_danych) return;
      const [lat, lng] = getCentroid(feat.geometry);
      const val    = props[propKey()];
      const valStr = val !== null && val !== undefined ? val.toFixed(1) + "%" : "—";
      const name   = niceName(props.nazwa || props.wojewodztwo || "");
      const marker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: "woj-label-wrap",
          html: `<div class="woj-label"><div class="woj-label-name">${name}</div><div class="woj-label-val">${valStr}</div></div>`,
          iconAnchor: [60, 20], iconSize: [120, 40],
        }),
        interactive: false, zIndexOffset: 500,
      }).addTo(map);
      labelsWoj.push(marker);
    });
  }

  /* ══ RANKING ══════════════════════════════════════════════════════════ */
  function renderRankingWoj() {
    const key   = propKey();
    const items = DATA.woj.features
      .map(f => f.properties)
      .filter(p => !p.brak_danych && p[key] !== null && p[key] !== undefined)
      .sort((a, b) => b[key] - a[key]);

    const max = items[0]?.[key] ?? 100;
    const min = items[items.length - 1]?.[key] ?? 0;

    document.getElementById("rank-title").textContent = "Ranking województw";
    document.getElementById("rank-sub").textContent   =
      `${METRIC_NAMES[state.metric]} · ${SUBJECT_NAMES[state.subject]}`;

    const list = document.getElementById("rank-list");
    list.innerHTML = "";

    items.forEach((p, i) => {
      const val  = p[key];
      const pct  = ((val - min) / (max - min || 1)) * 100;
      const name = niceName(p.nazwa || p.wojewodztwo || "");
      const posClass = i === 0 ? "top1" : i === 1 ? "top2" : i === 2 ? "top3" : "";

      const row = document.createElement("div");
      row.className = "rank-row";
      row.dataset.teryt = p.teryt_woj;
      row.innerHTML = `
        <div class="rank-pos ${posClass}">${i + 1}</div>
        <div class="rank-bar-wrap">
          <div class="rank-name">${name}</div>
          <div class="rank-bar-bg"><div class="rank-bar-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="rank-val">${val.toFixed(1)}%</div>`;
      row.addEventListener("click", () => {
        const feat = DATA.woj.features.find(f => f.properties.teryt_woj === p.teryt_woj);
        if (feat) enterWoj(feat.properties);
      });
      list.appendChild(row);
    });
  }

  function renderRankingGminy(terytWoj) {
    const key   = propKey();
    const items = DATA.gminy.features
      .filter(f => f.properties.teryt_woj === terytWoj && !f.properties.brak_danych)
      .map(f => f.properties)
      .filter(p => p[key] !== null && p[key] !== undefined)
      .sort((a, b) => b[key] - a[key]);

    const max = items[0]?.[key] ?? 100;
    const min = items[items.length - 1]?.[key] ?? 0;

    const wojNazwa = niceName(state.activeWoj?.nazwa || state.activeWoj?.wojewodztwo || "");
    document.getElementById("rank-title").textContent = wojNazwa + " – gminy";
    document.getElementById("rank-sub").textContent   =
      `${METRIC_NAMES[state.metric]} · ${SUBJECT_NAMES[state.subject]}`;

    const list = document.getElementById("rank-list");
    list.innerHTML = "";

    items.forEach((p, i) => {
      const val  = p[key];
      const pct  = ((val - min) / (max - min || 1)) * 100;
      const name = p.gmina || p.nazwa || "";
      const posClass = i === 0 ? "top1" : i === 1 ? "top2" : i === 2 ? "top3" : "";

      const row = document.createElement("div");
      row.className = "rank-row";
      row.innerHTML = `
        <div class="rank-pos ${posClass}">${i + 1}</div>
        <div class="rank-bar-wrap">
          <div class="rank-name">${name}</div>
          <div class="rank-bar-bg"><div class="rank-bar-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="rank-val">${val.toFixed(1)}%</div>`;
      row.addEventListener("click", () => openSchools(p));
      list.appendChild(row);
    });
  }

  /* ══ WIDOK POLSKA ═════════════════════════════════════════════════════ */
  function renderWojewodztwa() {
    if (layerWoj)   map.removeLayer(layerWoj);
    if (layerGminy) { map.removeLayer(layerGminy); layerGminy = null; }
    clearLabels();

    const range = calcRange(DATA.woj.features);
    updateLegend(range.min, range.max);

    layerWoj = L.geoJSON(DATA.woj, {
      style: makeStyle(range),
      onEachFeature(feat, layer) {
        const props = feat.properties;
        layer.on("mouseover", e => {
          layer.setStyle({ weight: 2.5, color: "#1e4fa0", fillOpacity: 0.92 });
          layer.bringToFront(); showTooltip(e, props);
        });
        layer.on("mousemove",  positionTooltip);
        layer.on("mouseout",   () => { layerWoj.resetStyle(layer); hideTooltip(); });
        layer.on("click",      () => { if (!props.brak_danych) enterWoj(props); });
      },
    }).addTo(map);

    map.fitBounds(layerWoj.getBounds(), { padding: [10, 10], animate: false });
    lockMap();
    setTimeout(() => addWojLabels(), 80);
    renderRankingWoj();

    // Breadcrumb
    document.getElementById("crumb-sep-woj").style.display = "none";
    document.getElementById("crumb-woj").style.display     = "none";
    document.getElementById("crumb-polska").className      = "crumb active";
    document.getElementById("crumb-hint").textContent      = "Kliknij województwo aby zobaczyć szczegóły";
  }

  /* ══ WEJŚCIE W WOJEWÓDZTWO ════════════════════════════════════════════ */
  function enterWoj(props) {
    state.view      = "woj";
    state.activeWoj = props;
    state.activeGmina = null;
    clearLabels();
    unlockMap();

    // Breadcrumb
    const nazwa = niceName(props.nazwa || props.wojewodztwo || "");
    document.getElementById("crumb-sep-woj").style.display = "";
    const cw = document.getElementById("crumb-woj");
    cw.style.display = ""; cw.textContent = nazwa; cw.className = "crumb active";
    document.getElementById("crumb-polska").className = "crumb";
    document.getElementById("crumb-hint").textContent = "Kliknij gminę aby zobaczyć szkoły  ·  Esc = wróć";

    renderGminy(props.teryt_woj);
    renderRankingGminy(props.teryt_woj);
  }

  /* ══ WIDOK WOJEWÓDZTWO ════════════════════════════════════════════════ */
  function renderGminy(terytWoj) {
    if (layerWoj)   { map.removeLayer(layerWoj); layerWoj = null; }
    if (layerGminy) { map.removeLayer(layerGminy); layerGminy = null; }

    const feats = DATA.gminy.features.filter(f => f.properties.teryt_woj === terytWoj);
    if (!feats.length) return;

    const range = calcRange(feats);
    updateLegend(range.min, range.max);

    layerGminy = L.geoJSON({ type: "FeatureCollection", features: feats }, {
      style: makeStyle(range),
      onEachFeature(feat, layer) {
        const props = feat.properties;
        layer.on("mouseover", e => {
          layer.setStyle({ weight: 2.5, color: "#1e4fa0", fillOpacity: 0.92 });
          layer.bringToFront(); showTooltip(e, props);
        });
        layer.on("mousemove",  positionTooltip);
        layer.on("mouseout",   () => { layerGminy.resetStyle(layer); hideTooltip(); });
        layer.on("click",      () => { if (!props.brak_danych) openSchools(props); });
      },
    }).addTo(map);

    // Wyśrodkuj województwo na ekranie
    const bounds = layerGminy.getBounds();
    map.fitBounds(bounds, { padding: [60, 60], animate: false });
    map.panTo(bounds.getCenter(), { animate: true, duration: 0.4 });
  }

  /* ══ POWRÓT DO POLSKI ════════════════════════════════════════════════ */
  function goPolska() {
    state.view = "polska"; state.activeWoj = null; state.activeGmina = null;
    // Schowaj panel szkół jeśli otwarty – wróć do rankingu
    renderWojewodztwa();
  }

  /* ══ PANEL SZKÓŁ ═════════════════════════════════════════════════════ */
  function openSchools(gminaProps) {
    state.activeGmina = gminaProps;
    App._lastGmina    = gminaProps;

    const prefix6 = String(gminaProps.teryt).substring(0, 6);
    const szkoly  = DATA.szkoly
      .filter(s => String(s.teryt).substring(0, 6) === prefix6)
      .sort((a, b) => (typSort(a.typ) - typSort(b.typ)));

    const nazwa = gminaProps.gmina || gminaProps.nazwa || "";
    document.getElementById("rank-title").textContent = nazwa;
    document.getElementById("rank-sub").textContent   = `${szkoly.length} szkoł/-y · kliknij ranking gminy aby wrócić`;

    const list = document.getElementById("rank-list");
    list.innerHTML = "";

    // Przycisk powrotu do rankingu gmin
    const back = document.createElement("div");
    back.className = "rank-row";
    back.style.cssText = "background:#eff6ff;border-bottom:1px solid #bfdbfe;margin-bottom:4px";
    back.innerHTML = `<div style="font-size:.75rem;color:#1d4ed8;font-weight:600;padding:2px 0">← Ranking gmin</div>`;
    back.addEventListener("click", () => {
      state.activeGmina = null;
      renderRankingGminy(state.activeWoj.teryt_woj);
    });
    list.appendChild(back);

    if (!szkoly.length) {
      list.innerHTML += '<div class="no-schools">Brak szkół w danych dla tej gminy.</div>';
    } else {
      szkoly.forEach(s => {
        const card = document.createElement("div");
        card.className = "school-card";
        const typLabel = { liceum: "Liceum", technikum: "Technikum", branzowa: "Branżowa II st." };
        const pubClass = s.publiczna === "Tak" ? "pub" : s.publiczna === "Nie" ? "priv" : "";
        const pubText  = s.publiczna === "Tak" ? "publiczna" : s.publiczna === "Nie" ? "prywatna" : "";

        function scoreBox(subj, label) {
          const key = SCHOOL_KEY[subj][state.metric];
          const val = s[key];
          const has = val !== null && val !== undefined;
          return `<div class="score-box">
            <div class="score-subj">${label}</div>
            <div class="score-val ${has ? "" : "no-data"}">${has ? val.toFixed(1) : "—"}</div>
            <div class="score-unit">${has ? "%" : ""}</div>
          </div>`;
        }

        card.innerHTML = `
          <div class="school-name">${s.nazwa || "—"}</div>
          <div class="school-meta">
            <span class="school-meta-tag">${typLabel[s.typ] || s.typ || ""}</span>
            ${pubText ? `<span class="school-meta-tag ${pubClass}">${pubText}</span>` : ""}
            ${s.miejscowosc ? `<span class="school-meta-tag">${s.miejscowosc}</span>` : ""}
          </div>
          <div class="scores">
            ${scoreBox("pl",  "Polski")}
            ${scoreBox("ang", "Angielski")}
            ${scoreBox("mat", "Matma")}
          </div>`;
        list.appendChild(card);
      });
    }
  }

  function typSort(t) {
    return { liceum: 0, technikum: 1, branzowa: 2 }[t] ?? 9;
  }

  /* ══ FILTRY ══════════════════════════════════════════════════════════ */
  function setupControls() {
    document.getElementById("btn-year").addEventListener("click", e => {
      const btn = e.target.closest(".btn"); if (!btn) return;
      if (parseInt(btn.dataset.val) === state.year) return; // bez zmian
      document.querySelectorAll("#btn-year .btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.year = parseInt(btn.dataset.val);
      document.getElementById("brand-title").textContent = "Wyniki Matur " + state.year;
      loadYear(state.year).then(() => {
        // Wróć do widoku Polski po zmianie roku
        state.view = "polska"; state.activeWoj = null; state.activeGmina = null;
        renderWojewodztwa();
      });
    });
    document.getElementById("btn-subject").addEventListener("click", e => {
      const btn = e.target.closest(".btn"); if (!btn) return;
      document.querySelectorAll("#btn-subject .btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active"); state.subject = btn.dataset.val; refresh();
    });
    document.getElementById("btn-metric").addEventListener("click", e => {
      const btn = e.target.closest(".btn"); if (!btn) return;
      document.querySelectorAll("#btn-metric .btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active"); state.metric = btn.dataset.val; refresh();
    });
  }

  function refresh() {
    if (state.view === "polska") {
      const range = calcRange(DATA.woj.features);
      updateLegend(range.min, range.max);
      if (layerWoj) layerWoj.setStyle(makeStyle(range));
      clearLabels(); addWojLabels();
      renderRankingWoj();
    } else if (state.view === "woj") {
      const feats = DATA.gminy.features.filter(f => f.properties.teryt_woj === state.activeWoj.teryt_woj);
      const range = calcRange(feats);
      updateLegend(range.min, range.max);
      if (layerGminy) layerGminy.setStyle(makeStyle(range));
      if (state.activeGmina) {
        openSchools(state.activeGmina);
      } else {
        renderRankingGminy(state.activeWoj.teryt_woj);
      }
    }
  }

  /* ══ KLAWIATURA ══════════════════════════════════════════════════════ */
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (state.activeGmina) {
      state.activeGmina = null;
      renderRankingGminy(state.activeWoj.teryt_woj);
    } else if (state.view === "woj") {
      goPolska();
    }
  });

  /* ══ INIT ════════════════════════════════════════════════════════════ */
  async function loadJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status} – ${url}`);
    return r.json();
  }

  async function loadYear(rok) {
    if (CACHE[rok]) {
      DATA.woj    = CACHE[rok].woj;
      DATA.gminy  = CACHE[rok].gminy;
      DATA.szkoly = CACHE[rok].szkoly;
      return;
    }
    showLoader("Ładowanie danych " + rok + "...");
    const bundle = await loadJSON(`dane_${rok}.json`);
    DATA.woj    = bundle.woj_geojson;
    DATA.gminy  = bundle.gminy_geojson;
    DATA.szkoly = bundle.szkoly;
    CACHE[rok]  = { woj: DATA.woj, gminy: DATA.gminy, szkoly: DATA.szkoly };
    hideLoader();
  }

  async function init() {
    try {
      setupControls();
      await loadYear(2026);
      renderWojewodztwa();
    } catch (err) {
      console.error(err);
      hideLoader();
      document.body.insertAdjacentHTML("afterbegin",
        `<div style="position:fixed;top:70px;left:50%;transform:translateX(-50%);
          background:#fef2f2;border:1px solid #ef4444;color:#991b1b;
          padding:12px 20px;border-radius:8px;z-index:9999;font-size:.85rem">
          Błąd ładowania: ${err.message}
        </div>`);
    }
  }

  /* ══ API ═════════════════════════════════════════════════════════════ */
  return { goPolska, init, _lastGmina: null };

})();

document.addEventListener("DOMContentLoaded", () => App.init());
