(() => {
  const PAGE_SIZE = 100;
  const AUTH_KEY = "apex_session";

  const state = {
    data: null,
    view: "summary",
    page: 1,
    filters: {
      range: "90",
      from: "",
      to: "",
      platform: "all",
      product: "all",
      source: "all",
      status: "all",
    },
  };

  const els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2400);
  }

  function inRange(iso) {
    const date = new Date(iso);
    const now = new Date();
    if (state.filters.range === "custom" && state.filters.from && state.filters.to) {
      const from = new Date(state.filters.from);
      const to = new Date(state.filters.to);
      to.setHours(23, 59, 59, 999);
      return date >= from && date <= to;
    }
    const days = Number(state.filters.range);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - days);
    return date >= start && date <= now;
  }

  function matchCommon(row) {
    const { platform, source } = state.filters;
    if (platform !== "all" && row.platform !== platform) return false;
    if (source !== "all" && row.source !== source) return false;
    return true;
  }

  function matchTx(row) {
    const { product, status } = state.filters;
    if (!matchCommon(row)) return false;
    if (product !== "all" && row.product !== product) return false;
    if (status !== "all" && row.status !== status) return false;
    return true;
  }

  function filtered() {
    const { transactions, leads, appointments, ads, recordings, customers } = state.data;
    const tx = transactions.filter((row) => inRange(row.date) && matchTx(row));
    const relatedIds = new Set(tx.map((row) => row.customerId));
    const salesFilterOn = state.filters.product !== "all" || state.filters.status !== "all";
    const inAudience = (row) => !salesFilterOn || relatedIds.has(row.customerId);
    const ld = leads.filter((row) => inRange(row.createdAt) && matchCommon(row) && inAudience(row));
    const ap = appointments.filter((row) => inRange(row.startsAt) && matchCommon(row) && inAudience(row));
    const ad = ads.filter((row) => inRange(row.date) && matchCommon(row));
    const rec = recordings.filter((row) => inRange(row.date) && matchCommon(row) && inAudience(row));
    const ids = new Set([
      ...tx.map((r) => r.customerId),
      ...ld.map((r) => r.customerId),
      ...ap.map((r) => r.customerId),
      ...rec.map((r) => r.customerId),
    ]);
    const clients = customers.filter((c) => ids.has(c.id));
    return { tx, ld, ap, ad, rec, clients };
  }

  function pill(text) {
    const cls = String(text).toLowerCase().replace(/\s+/g, "-");
    return `<span class="pill ${cls}">${text}</span>`;
  }

  function setView(name) {
    state.view = name;
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === name);
    });
    document.querySelectorAll(".view").forEach((view) => {
      view.classList.toggle("active", view.id === `view-${name}`);
    });
    const titles = {
      summary: ["Summary", "Live snapshot across billing, CRM, and ads"],
      leads: ["Leads", "Pipeline from GoHighLevel, merged to unique people"],
      appointments: ["Appointments", "Booked calls, show rate, and calendar load"],
      sales: ["Sales", "Stripe and CRM payments, 100 rows per page"],
      clients: ["Clients", "Unique customers after cross-source matching"],
      eod: ["EOD KPIs", "End-of-day operating metrics"],
      recordings: ["Recordings", "Call archive from the CRM workspace"],
    };
    $("page-title").textContent = titles[name][0];
    $("page-sub").textContent = titles[name][1];
    $("sidebar").classList.remove("open");
    $("scrim").classList.remove("show");
    render();
  }

  function sparkLine(points) {
    if (!points.length) return "";
    const w = 560;
    const h = 220;
    const max = Math.max(...points.map((p) => p.y), 1);
    const step = points.length === 1 ? w : w / (points.length - 1);
    const coords = points.map((p, i) => {
      const x = i * step;
      const y = h - (p.y / max) * (h - 24) - 8;
      return [x, y];
    });
    const d = coords.map((c, i) => `${i ? "L" : "M"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");
    const area = `${d} L${coords.at(-1)[0]},${h} L0,${h} Z`;
    return `
      <svg class="line-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3ee0b2" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#3ee0b2" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="${area}" fill="url(#revFill)"></path>
        <path d="${d}" fill="none" stroke="#3ee0b2" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
      </svg>
    `;
  }

  function donut(parts) {
    const total = parts.reduce((s, p) => s + p.value, 0) || 1;
    let acc = 0;
    const circles = parts.map((p) => {
      const pct = p.value / total;
      const dash = `${pct * 100} ${100 - pct * 100}`;
      const rot = acc * 360;
      acc += pct;
      return `<circle cx="18" cy="18" r="15.915" fill="none" stroke="${p.color}" stroke-width="3.6" stroke-dasharray="${dash}" stroke-dashoffset="25" transform="rotate(${rot} 18 18)"></circle>`;
    }).join("");
    return `<svg viewBox="0 0 36 36" width="150" height="150">${circles}</svg>`;
  }

  function renderSummary(data) {
    const paid = data.tx.filter((t) => t.status !== "Failed");
    const revenue = paid.reduce((s, t) => s + t.amount, 0);
    const refunds = paid.reduce((s, t) => s + t.refund, 0);
    const fees = paid.reduce((s, t) => s + t.fees, 0);
    const net = paid.reduce((s, t) => s + t.net, 0);
    const orders = paid.filter((t) => t.status === "Paid" || t.status === "Partial").length;
    const customers = new Set(paid.map((t) => t.customerId)).size;
    const aov = orders ? net / orders : 0;

    $("metrics").innerHTML = [
      ["Total revenue", revenue, "+8.4%"],
      ["Net revenue", net, "+6.1%"],
      ["Orders", orders, "+12"],
      ["AOV", aov, "+3.2%"],
      ["Unique customers", customers, "+9"],
      ["Refunds", refunds, "−1.4%"],
    ].map(([label, value, delta], i) => `
      <article class="metric">
        <div class="label">${label}</div>
        <div class="value">${label === "Orders" || label === "Unique customers" ? Math.round(value).toLocaleString() : DemoDB.formatMoney(value)}</div>
        <div class="delta ${delta.startsWith("−") || delta.startsWith("-") ? "down" : "up"}">${delta}</div>
      </article>
    `).join("");

    const monthKeys = [];
    const cursor = new Date();
    cursor.setDate(1);
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(cursor.getFullYear(), cursor.getMonth() - i, 1);
      monthKeys.push({
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleString("en-US", { month: "short" }),
        value: 0,
      });
    }
    paid.forEach((t) => {
      const d = new Date(t.date);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const bucket = monthKeys.find((m) => m.key === key);
      if (bucket) bucket.value += t.net;
    });
    const maxMonth = Math.max(...monthKeys.map((m) => m.value), 1);
    $("monthly-bars").innerHTML = monthKeys.map((month, i) => `
      <div class="bar-col">
        <div class="bar" style="height:${Math.max(8, (month.value / maxMonth) * 100)}%; animation-delay:${i * 40}ms"></div>
        <em>${month.label}</em>
      </div>
    `).join("");

    const byDay = {};
    paid.forEach((t) => {
      const key = t.date.slice(0, 10);
      byDay[key] = (byDay[key] || 0) + t.net;
    });
    const points = Object.keys(byDay).sort().slice(-18).map((k) => ({ x: k, y: byDay[k] }));
    $("revenue-line").innerHTML = sparkLine(points);

    const byProduct = {};
    paid.forEach((t) => {
      byProduct[t.product] = (byProduct[t.product] || 0) + t.net;
    });
    const productMax = Math.max(...Object.values(byProduct), 1);
    $("product-bars").innerHTML = Object.entries(byProduct)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => `
        <div class="hbar">
          <b>${name}</b>
          <div class="track"><div class="fill" style="width:${(value / productMax) * 100}%"></div></div>
          <div class="amt">${DemoDB.formatMoney(value)}</div>
        </div>
      `).join("");

    const colors = ["#3ee0b2", "#6ea8ff", "#f5c56a", "#b794f6", "#ff7a88"];
    const bySource = {};
    paid.forEach((t) => {
      bySource[t.source] = (bySource[t.source] || 0) + t.net;
    });
    const parts = Object.entries(bySource).map(([name, value], i) => ({ name, value, color: colors[i % colors.length] }));
    const total = parts.reduce((s, p) => s + p.value, 0) || 1;
    $("source-chart").innerHTML = `
      ${donut(parts)}
      <div class="source-legend">
        ${parts.map((p) => `<div class="legend-row"><div><i class="swatch" style="background:${p.color}"></i>${p.name}</div><span>${Math.round((p.value / total) * 100)}%</span></div>`).join("")}
      </div>
    `;

    $("ad-spend").textContent = DemoDB.formatMoney(data.ad.reduce((s, a) => s + a.spend, 0));
    $("fees-total").textContent = DemoDB.formatMoney(fees);
    $("refresh-stamp").textContent = `Updated ${new Date(state.data.generatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }

  function renderLeads(data) {
    const counts = {};
    DemoDB.PIPELINE.forEach((stage) => { counts[stage] = 0; });
    data.ld.forEach((lead) => { counts[lead.stage] = (counts[lead.stage] || 0) + 1; });
    $("pipeline").innerHTML = DemoDB.PIPELINE.map((stage) => `
      <div class="pipe"><span>${stage}</span><b>${counts[stage] || 0}</b></div>
    `).join("");
    $("leads-table").innerHTML = data.ld.slice(0, 40).map((lead) => `
      <tr>
        <td>${lead.name}</td>
        <td>${pill(lead.stage)}</td>
        <td>${lead.source}</td>
        <td>${lead.owner}</td>
        <td class="mono">${lead.score}</td>
        <td>${DemoDB.formatDate(lead.createdAt)}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" class="empty">No leads for these filters</td></tr>`;
  }

  function renderAppointments(data) {
    const shown = data.ap.filter((a) => a.status === "Show" || a.status === "Completed").length;
    const booked = data.ap.filter((a) => a.status !== "Canceled").length;
    $("appt-kpis").innerHTML = [
      ["Booked", data.ap.length],
      ["Show / completed", shown],
      ["No-shows", data.ap.filter((a) => a.status === "No-show").length],
      ["Show rate", booked ? `${Math.round((shown / booked) * 100)}%` : "0%"],
    ].map(([k, v]) => `<article class="kpi"><div class="k">${k}</div><div class="v">${v}</div></article>`).join("");

    $("appt-table").innerHTML = data.ap.map((row) => `
      <tr>
        <td>${row.name}</td>
        <td>${row.type}</td>
        <td>${DemoDB.formatDate(row.startsAt)} · ${DemoDB.formatTime(row.startsAt)}</td>
        <td>${row.calendar}</td>
        <td>${pill(row.status)}</td>
        <td>${row.source}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" class="empty">No appointments in range</td></tr>`;
  }

  function renderSales(data) {
    const start = (state.page - 1) * PAGE_SIZE;
    const pageRows = data.tx.slice(start, start + PAGE_SIZE);
    const pages = Math.max(1, Math.ceil(data.tx.length / PAGE_SIZE));
    if (state.page > pages) state.page = pages;

    $("sales-table").innerHTML = pageRows.map((row) => `
      <tr>
        <td class="mono">${row.id}</td>
        <td>${DemoDB.formatDate(row.date)}</td>
        <td>${row.customerName}</td>
        <td>${row.product}</td>
        <td class="mono">${DemoDB.formatMoney(row.amount)}</td>
        <td class="mono">${DemoDB.formatMoney(row.fees)}</td>
        <td class="mono">${DemoDB.formatMoney(row.refund)}</td>
        <td class="mono">${DemoDB.formatMoney(row.net)}</td>
        <td>${pill(row.status)}</td>
        <td>${row.platform}</td>
        <td>${row.source}</td>
      </tr>
    `).join("") || `<tr><td colspan="11" class="empty">No transactions match these filters</td></tr>`;

    $("page-info").textContent = `Showing ${data.tx.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, data.tx.length)} of ${data.tx.length}`;
    $("prev-page").disabled = state.page <= 1;
    $("next-page").disabled = state.page >= pages;
  }

  function renderClients(data) {
    $("clients-table").innerHTML = data.clients
      .sort((a, b) => b.ltv - a.ltv)
      .map((row) => `
        <tr>
          <td>${row.name}</td>
          <td class="mono">${row.phone}</td>
          <td>${row.platforms.join(" + ")}</td>
          <td>${row.sources.join(", ")}</td>
          <td>${pill(row.status)}</td>
          <td class="mono">${row.orders}</td>
          <td class="mono">${DemoDB.formatMoney(row.ltv)}</td>
          <td>${DemoDB.formatDate(row.lastActivity)}</td>
        </tr>
      `).join("") || `<tr><td colspan="8" class="empty">No clients in range</td></tr>`;
    $("client-count").textContent = `${data.clients.length} unique people`;
  }

  function renderEod(data) {
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayTx = state.data.transactions.filter((t) => t.date.slice(0, 10) === todayKey);
    const todayAds = state.data.ads.filter((t) => t.date.slice(0, 10) === todayKey);
    const todayAppt = state.data.appointments.filter((t) => t.startsAt.slice(0, 10) === todayKey);
    const todayLeads = state.data.leads.filter((t) => t.createdAt.slice(0, 10) === todayKey);
    const spend = (todayAds.length ? todayAds : data.ad.slice(0, 1)).reduce((s, a) => s + a.spend, 0);
    const revenue = (todayTx.length ? todayTx : data.tx.slice(0, 8)).reduce((s, t) => s + t.net, 0);
    const leads = todayLeads.length || data.ld.length;
    const booked = todayAppt.length || data.ap.length;
    const shown = data.ap.filter((a) => a.status === "Show" || a.status === "Completed").length;
    const won = data.tx.filter((t) => t.status === "Paid").length;

    const cards = [
      ["Leads", leads, "CRM intake"],
      ["Appointments booked", booked, "Setter + closer calendars"],
      ["Showed", shown, "Kept appointments"],
      ["Sales closed", won, "Paid orders in range"],
      ["Revenue", DemoDB.formatMoney(revenue), "Net after fees and refunds"],
      ["Ad spend", DemoDB.formatMoney(spend), "Meta Ads"],
      ["Cost per lead", DemoDB.formatMoney(leads ? spend / leads : 0), "Spend / leads"],
      ["ROAS", spend ? `${(revenue / spend).toFixed(2)}x` : "—", "Revenue / spend"],
    ];
    $("eod-grid").innerHTML = cards.map(([k, v, s]) => `
      <article class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></article>
    `).join("");
  }

  function renderRecordings(data) {
    $("recordings").innerHTML = data.rec.map((row) => `
      <article class="row-card">
        <div>
          <strong>${row.name}</strong>
          <small>${row.type} · ${DemoDB.formatDate(row.date)} · ${row.duration}</small>
        </div>
        ${pill(row.outcome)}
        <button class="play" type="button" aria-label="Play recording">▶</button>
      </article>
    `).join("") || `<div class="empty">No recordings in this range</div>`;
  }

  function render() {
    if (!state.data) return;
    const data = filtered();
    renderSummary(data);
    renderLeads(data);
    renderAppointments(data);
    renderSales(data);
    renderClients(data);
    renderEod(data);
    renderRecordings(data);
  }

  function hydrateFilters() {
    const product = $("filter-product");
    const source = $("filter-source");
    DemoDB.PRODUCTS.forEach((name) => {
      product.insertAdjacentHTML("beforeend", `<option value="${name}">${name}</option>`);
    });
    DemoDB.SOURCES.forEach((name) => {
      source.insertAdjacentHTML("beforeend", `<option value="${name}">${name}</option>`);
    });
  }

  function readFilters() {
    state.filters.range = $("filter-range").value;
    state.filters.platform = $("filter-platform").value;
    state.filters.product = $("filter-product").value;
    state.filters.source = $("filter-source").value;
    state.filters.status = $("filter-status").value;
    state.filters.from = $("filter-from").value;
    state.filters.to = $("filter-to").value;
    const custom = state.filters.range === "custom";
    $("custom-from").style.display = custom ? "grid" : "none";
    $("custom-to").style.display = custom ? "grid" : "none";
    state.page = 1;
    render();
  }

  function loadData(seed) {
    state.data = DemoDB.generateDataset(seed);
    state.page = 1;
    render();
  }

  function login() {
    sessionStorage.setItem(AUTH_KEY, "1");
    $("login-screen").classList.add("app-hidden");
    $("app-shell").classList.remove("app-hidden");
    loadData(42);
    showToast("Sources synced · demo workspace");
  }

  function logout() {
    sessionStorage.removeItem(AUTH_KEY);
    $("app-shell").classList.add("app-hidden");
    $("login-screen").classList.remove("app-hidden");
  }

  function refresh() {
    const btn = $("refresh-btn");
    btn.classList.add("busy");
    btn.innerHTML = `<span class="spin"></span> Refreshing`;
    setTimeout(() => {
      loadData(Math.floor(Math.random() * 9000) + 1);
      btn.classList.remove("busy");
      btn.innerHTML = "Refresh data";
      showToast("Stripe, CRM, and ads re-pulled");
    }, 700);
  }

  function bind() {
    $("login-form").addEventListener("submit", (e) => {
      e.preventDefault();
      login();
    });
    $("logout-btn").addEventListener("click", logout);
    $("refresh-btn").addEventListener("click", refresh);
    $("menu-btn").addEventListener("click", () => {
      $("sidebar").classList.add("open");
      $("scrim").classList.add("show");
    });
    $("scrim").addEventListener("click", () => {
      $("sidebar").classList.remove("open");
      $("scrim").classList.remove("show");
    });
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.view));
    });
    ["filter-range", "filter-platform", "filter-product", "filter-source", "filter-status", "filter-from", "filter-to"]
      .forEach((id) => $(id).addEventListener("change", readFilters));
    $("prev-page").addEventListener("click", () => {
      state.page = Math.max(1, state.page - 1);
      renderSales(filtered());
    });
    $("next-page").addEventListener("click", () => {
      state.page += 1;
      renderSales(filtered());
    });
    $("recordings").addEventListener("click", (e) => {
      if (e.target.closest(".play")) showToast("Demo playback · file is not live");
    });
  }

  function init() {
    hydrateFilters();
    bind();
    if (sessionStorage.getItem(AUTH_KEY)) login();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
