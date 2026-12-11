const SECTION_META = {
  overview: [
    "Overview & Quotas",
    "Real-time subscription quotas, local gateway traffic, and active AI assets.",
  ],
  subscriptions: [
    "Subscriptions & Credentials",
    "Manage subscriptions, models, and macOS Keychain secrets without storing plaintext keys.",
  ],
  routing: [
    "Smart Routing Lab",
    "Simulate quota-aware auto-routing, protocol translation, and failover order.",
  ],
  tools: [
    "Local Tools & Static Switch",
    "Inspect installed CLI tools and bind static profiles (cc-switch) with backup & restore.",
  ],
  runs: [
    "Runs & Usage Ledger",
    "Browse SQLite-backed CLI agent execution history, changed files, and gateway traffic.",
  ],
  system: [
    "Primary Tools & System",
    "One-click mount Meta-MCP to your primary tool and inspect daemon/update status.",
  ],
};

let cachedSubscriptions = [];
let activeSection = "overview";

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function fmtDuration(ms) {
  if (!ms) return "0ms";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTime(iso) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

const IS_TAURI = Boolean(window.__TAURI_INTERNALS__);
const API_BASE =
  IS_TAURI || window.location.protocol === "tauri:" || window.location.protocol === "file:"
    ? "http://127.0.0.1:4318"
    : "";

async function tauriInvoke(cmd, args = {}) {
  if (!window.__TAURI_INTERNALS__?.invoke) {
    throw new Error("Native Tauri IPC is only available inside the LOA Desktop app.");
  }
  return window.__TAURI_INTERNALS__.invoke(cmd, args);
}

async function api(url, opts = {}) {
  const fullUrl = url.startsWith("http") ? url : `${API_BASE}${url}`;
  const res = await fetch(fullUrl, {
    headers: { "content-type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

let toastTimer = null;
function showToast(message, kind = "ok") {
  const el = document.getElementById("toast-banner");
  el.textContent = message;
  el.className = `toast ${kind}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4500);
}

// Safari fallback for <dialog closedby="any">
function installDialogLightDismissFallback() {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("close", () => {
    dialog.returnValue = "";
  });
}

document.addEventListener("click", (e) => {
  const closeId = e.target.closest("[data-close-dialog]")?.getAttribute("data-close-dialog");
  if (closeId) {
    document.getElementById(closeId)?.close();
    return;
  }
  const jumpTarget = e.target.closest("[data-jump]")?.getAttribute("data-jump");
  if (jumpTarget) {
    switchSection(jumpTarget);
  }
});

function switchSection(section) {
  activeSection = section;
  for (const btn of document.querySelectorAll(".nav-btn")) {
    const isCurrent = btn.getAttribute("data-section") === section;
    if (isCurrent) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
  for (const sec of document.querySelectorAll(".view-section")) {
    sec.hidden = sec.id !== `view-${section}`;
  }
  const [title, subtitle] = SECTION_META[section] || ["LOA", ""];
  document.getElementById("page-title").textContent = title;
  document.getElementById("page-subtitle").textContent = subtitle;
  void refreshSection(section);
}

for (const btn of document.querySelectorAll(".nav-btn")) {
  btn.addEventListener("click", () => {
    switchSection(btn.getAttribute("data-section"));
  });
}

async function loadOverview(forceRefreshQuota = false) {
  if (forceRefreshQuota) {
    await api("/api/quotas?refresh=1");
  }
  const data = await api("/api/overview");
  document.getElementById("sidebar-version").textContent = `v${data.version}`;
  document.getElementById("daemon-meta").textContent = `${data.daemon.baseUrl.replace(/^http:\/\//, "")} · pid ${data.daemon.pid}`;
  document.getElementById("ledger-path-label").textContent = `${data.ledgerBackend.toUpperCase()} · ${data.ledgerPath}`;

  const readyTools = data.tools.filter((t) => t.installed).length;
  const activeStatic = Object.keys(data.staticProfiles || {}).length;
  const kpis = [
    {
      label: "Total Requests",
      value: fmtNumber(data.totals.requests),
      sub: `${fmtNumber(data.totals.succeeded)} ok · ${fmtNumber(data.totals.failed)} err`,
    },
    {
      label: "Total Tokens",
      value: fmtNumber(data.totals.totalTokens),
      sub: `in ${fmtNumber(data.totals.inputTokens)} / out ${fmtNumber(data.totals.outputTokens)}`,
    },
    {
      label: "Generated Images",
      value: fmtNumber(data.totals.generatedImages),
      sub: "Direct multimodal artifacts",
    },
    {
      label: "Local CLI Tools",
      value: `${readyTools} / ${data.tools.length}`,
      sub: `${activeStatic} static switch active`,
    },
  ];

  document.getElementById("overview-kpis").innerHTML = kpis
    .map(
      (k) => `
      <div class="kpi-card">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-value">${esc(k.value)}</div>
        <div class="kpi-sub">${esc(k.sub)}</div>
      </div>`
    )
    .join("");

  document.getElementById("overview-quotas").innerHTML = data.quotas
    .map((q) => renderQuotaCard(q))
    .join("");

  renderRunsTable("overview-recent-runs", data.recentRuns, true);
}

function renderQuotaCard(q) {
  const accuracyBadge =
    q.accuracy === "api_exact"
      ? `<span class="badge ok">API Exact</span>`
      : `<span class="badge warn">Local Estimated</span>`;

  const windowsHtml =
    q.health && q.health.windows && q.health.windows.length > 0
      ? q.health.windows
          .map((w) => {
            const pct = Math.round(w.remainingRatio * 100);
            const cls = pct <= 15 ? "err" : pct <= 40 ? "warn" : "ok";
            const resetNote =
              typeof w.hoursUntilReset === "number"
                ? ` · resets in ${w.hoursUntilReset < 24 ? `${w.hoursUntilReset.toFixed(1)}h` : `${(w.hoursUntilReset / 24).toFixed(1)}d`}`
                : "";
            return `
              <div class="quota-window">
                <div class="quota-window-head">
                  <span>${esc(w.label)}${esc(resetNote)}</span>
                  <strong>${pct}% left</strong>
                </div>
                <div class="bar-track">
                  <div class="bar-fill ${cls}" style="width: ${pct}%"></div>
                </div>
              </div>`;
          })
          .join("")
      : `<p class="muted">${esc(q.remoteError || `Cycle: ${q.resetCycle} (local ledger counting)`)}</p>`;

  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">${esc(q.displayName)}</h3>
          <div class="card-id">${esc(q.subscriptionId)}</div>
        </div>
        ${accuracyBadge}
      </div>
      ${windowsHtml}
      <div class="muted">
        Local usage: <strong>${fmtNumber(q.localUsage.requests)}</strong> reqs ·
        <strong>${fmtNumber(q.localUsage.totalTokens)}</strong> tokens ·
        <strong>${fmtNumber(q.localUsage.generatedImages)}</strong> imgs
      </div>
    </article>`;
}

async function loadSubscriptions() {
  const data = await api("/api/subscriptions");
  cachedSubscriptions = data.subscriptions;
  const container = document.getElementById("subscriptions-list");

  if (cachedSubscriptions.length === 0) {
    container.innerHTML = `<div class="card"><p class="muted">No subscriptions configured yet.</p></div>`;
    return;
  }

  container.innerHTML = cachedSubscriptions
    .map((s) => {
      const secretBadge = !s.enabled
        ? `<span class="badge">Disabled</span>`
        : s.secretStatus.available
          ? `<span class="badge ok">Secret Ready</span>`
          : `<span class="badge err">Missing Secret</span>`;

      const models = (s.models || [])
        .map(
          (m) =>
            `<span class="badge">${esc(m.id)}${m.alias ? ` (${esc(m.alias)})` : ""} · ${esc(
              (m.capabilities || []).join("/")
            )}</span>`
        )
        .join("");

      return `
        <article class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(s.display_name)}</h3>
              <div class="card-id">${esc(s.id)} · ${esc(s.provider_type)}</div>
            </div>
            ${secretBadge}
          </div>
          <div class="muted">Secret ref: <code>${esc(s.auth.secret_ref)}</code></div>
          <div class="muted">Quota: <code>${esc(s.quota.source)}</code> (${esc(s.quota.reset_cycle)})</div>
          <div class="model-list">${models}</div>
          <div class="card-actions">
            <button type="button" class="btn sm secondary" data-toggle-sub="${esc(s.id)}">
              ${s.enabled ? "Disable" : "Enable"}
            </button>
            <button type="button" class="btn sm secondary" data-edit-sub="${esc(s.id)}">Edit</button>
            <button type="button" class="btn sm danger" data-delete-sub="${esc(s.id)}">Delete</button>
          </div>
        </article>`;
    })
    .join("");
}

async function loadTools() {
  const [toolsData, subsData] = await Promise.all([api("/api/tools"), api("/api/subscriptions")]);
  cachedSubscriptions = subsData.subscriptions;
  const staticProfiles = toolsData.staticProfiles || {};
  const container = document.getElementById("tools-list");

  container.innerHTML = toolsData.tools
    .map((t) => {
      const active = staticProfiles[t.id];
      const installBadge = t.installed
        ? `<span class="badge ok">Installed</span>`
        : `<span class="badge err">Not Found</span>`;
      const activeBlock = active
        ? `
          <div class="code-box">
            <strong>Static Profile Active (${esc(active.mode)})</strong><br>
            ${esc(active.subscriptionId)} / ${esc(active.modelId)}<br>
            Protocol: ${esc(active.clientProtocol)} → ${esc(active.upstreamProtocol)}<br>
            Target: ${esc(active.targetConfigPath)}
          </div>`
        : `<p class="muted">No static override applied (clean native config).</p>`;

      return `
        <article class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(t.id)}</h3>
              <div class="card-id">${esc(t.version || t.error || "")}</div>
            </div>
            ${installBadge}
          </div>
          <div class="muted">Binary: <code>${esc(t.binaryPath || "not detected")}</code></div>
          <div class="muted">Protocols: ${esc((t.supportedProtocols || []).join(", "))}</div>
          ${activeBlock}
          <div class="card-actions">
            <button type="button" class="btn sm primary" data-open-switch="${esc(t.id)}">
              ${active ? "Change Static Profile" : "Apply Static Profile"}
            </button>
            ${
              active
                ? `<button type="button" class="btn sm danger" data-restore-switch="${esc(t.id)}">Restore Original</button>`
                : ""
            }
          </div>
        </article>`;
    })
    .join("");
}

async function loadRunsAndUsage() {
  const [runsData, usageData] = await Promise.all([
    api("/api/runs?limit=50"),
    api("/api/usage?limit=50"),
  ]);
  renderRunsTable("runs-table-body", runsData.runs, false);

  const usageBody = document.getElementById("usage-table-body");
  if (!usageData.records || usageData.records.length === 0) {
    usageBody.innerHTML = `<tr><td colspan="8" class="muted">No usage records logged yet.</td></tr>`;
    return;
  }
  usageBody.innerHTML = usageData.records
    .map(
      (r) => `
      <tr>
        <td>${esc(fmtTime(r.timestamp))}</td>
        <td><span class="badge">${esc(r.kind)}</span></td>
        <td>${esc(r.subscriptionId)}</td>
        <td><code>${esc(r.modelId)}</code></td>
        <td>${esc(r.protocol)}</td>
        <td><span class="badge ${r.status === "ok" ? "ok" : "err"}">${esc(r.status)}</span></td>
        <td>${fmtNumber(r.totalTokens)}${r.generatedImages ? ` · ${r.generatedImages} img` : ""}</td>
        <td>${fmtDuration(r.latencyMs)}</td>
      </tr>`
    )
    .join("");
}

function renderRunsTable(tbodyId, runs, compact) {
  const tbody = document.getElementById(tbodyId);
  if (!runs || runs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${compact ? 7 : 8}" class="muted">No agent runs recorded yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = runs
    .map((r) => {
      const statusCls = r.status === "succeeded" ? "ok" : r.status === "timed_out" ? "warn" : "err";
      if (compact) {
        return `
          <tr>
            <th><code>${esc(r.runId)}</code></th>
            <td>${esc(r.tool)}</td>
            <td>${esc(r.subscription)} / <code>${esc(r.model)}</code></td>
            <td><span class="badge ${statusCls}">${esc(r.status)}</span></td>
            <td>${fmtNumber(r.totalTokens)}</td>
            <td>${fmtDuration(r.durationMs)}</td>
            <td><button type="button" class="btn sm ghost" data-view-log="${esc(r.runId)}">Log</button></td>
          </tr>`;
      }
      return `
        <tr>
          <th><code>${esc(r.runId)}</code></th>
          <td>${esc(fmtTime(r.timestamp))}</td>
          <td>${esc(r.tool)}</td>
          <td>${esc(r.subscription)} / <code>${esc(r.model)}</code></td>
          <td><span class="badge ${statusCls}">${esc(r.status)}</span></td>
          <td>${r.changedFiles?.length ? esc(r.changedFiles.join(", ")) : "-"}</td>
          <td>${fmtNumber(r.totalTokens)}</td>
          <td><button type="button" class="btn sm ghost" data-view-log="${esc(r.runId)}">View Log</button></td>
        </tr>`;
    })
    .join("");
}

async function loadSystem() {
  const data = await api("/api/system");
  const items = [
    ["LOA Version", `v${data.version}`],
    ["Runtime", `Node ${data.nodeVersion} (${data.platform}/${data.arch})`],
    ["Daemon Endpoint", data.baseUrl],
    ["Streamable HTTP MCP", data.mcpHttpUrl],
    ["Install Method", data.install.installMethod],
    ["Upgrade Command", data.install.upgradeCommand],
    ["macOS LaunchAgent", data.launchAgent.installed ? `Installed (${data.launchAgent.path})` : "Not installed (`loa daemon install-service`)"],
    ["Daemon Uptime", `${data.uptimeSec}s (pid ${data.pid})`],
  ];
  document.getElementById("system-info-grid").innerHTML = items
    .map(
      ([k, v]) => `
      <div class="kv-item">
        <div class="k">${esc(k)}</div>
        <div class="v">${esc(v)}</div>
      </div>`
    )
    .join("");
}

async function refreshSection(section) {
  try {
    if (section === "overview") await loadOverview(false);
    else if (section === "subscriptions") await loadSubscriptions();
    else if (section === "tools") await loadTools();
    else if (section === "runs") await loadRunsAndUsage();
    else if (section === "system") await loadSystem();
    else if (section === "routing") await evaluateRouting();
  } catch (err) {
    showToast(err.message, "err");
  }
}

async function evaluateRouting() {
  const form = document.getElementById("routing-form");
  const fd = new FormData(form);
  const params = new URLSearchParams({
    capability: String(fd.get("capability") || "coding"),
    subscription: "auto",
    model: "auto",
  });
  const tool = String(fd.get("tool") || "");
  if (tool) params.set("tool", tool);
  if (fd.get("refresh")) params.set("refresh", "1");

  const resultBox = document.getElementById("routing-result");
  try {
    const decision = await api(`/api/route?${params.toString()}`);
    const cards = decision.candidates
      .map((c, idx) => {
        const badge = idx === 0 ? `<span class="badge ok">Selected Primary</span>` : `<span class="badge">Failover #${idx}</span>`;
        const proto = c.protocolPlan
          ? c.protocolPlan.translated
            ? `${c.protocolPlan.clientProtocol} → ${c.protocolPlan.upstreamProtocol} (translated)`
            : `${c.protocolPlan.clientProtocol} (direct)`
          : "direct";
        return `
          <article class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">${esc(c.displayName)} · <code>${esc(c.modelId)}</code></h3>
                <div class="card-id">${esc(c.subscriptionId)} · protocol: ${esc(proto)}</div>
              </div>
              <div class="inline-actions">
                <span class="badge accent">Score ${c.score}</span>
                ${badge}
              </div>
            </div>
            <div class="muted">${esc(c.reasons.join(" · "))}</div>
          </article>`;
      })
      .join("");
    resultBox.innerHTML = cards;
  } catch (err) {
    resultBox.innerHTML = `<div class="card"><span class="badge err">No Route</span><p class="muted">${esc(err.message)}</p></div>`;
  }
}

// Event wiring
document.getElementById("btn-refresh-all").addEventListener("click", () => {
  void refreshSection(activeSection);
});

document.getElementById("btn-refresh-quotas").addEventListener("click", async () => {
  try {
    await loadOverview(true);
    showToast("Live official quotas refreshed.");
  } catch (err) {
    showToast(err.message, "err");
  }
});

document.getElementById("routing-form").addEventListener("submit", (e) => {
  e.preventDefault();
  void evaluateRouting();
});

document.getElementById("btn-open-secret-modal").addEventListener("click", () => {
  document.getElementById("secret-form").reset();
  document.getElementById("secret-dialog").showModal();
});

document.getElementById("secret-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const res = await api("/api/secrets", {
      method: "POST",
      body: JSON.stringify({
        account: String(fd.get("account")).trim(),
        service: String(fd.get("service")).trim(),
        value: String(fd.get("value")),
      }),
    });
    document.getElementById("secret-dialog").close();
    showToast(`Stored secret in Keychain: ${res.secretRef}`);
    await loadSubscriptions();
  } catch (err) {
    showToast(err.message, "err");
  }
});

document.getElementById("btn-open-sub-modal").addEventListener("click", () => {
  const form = document.getElementById("sub-form");
  form.reset();
  form.elements["id"].readOnly = false;
  document.getElementById("sub-dialog-title").textContent = "Add Subscription";
  document.getElementById("sub-dialog").showModal();
});

document.getElementById("sub-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const id = String(fd.get("id")).trim();
  try {
    const models = JSON.parse(String(fd.get("models_json")));
    const endpoints = {};
    const epOpenAi = String(fd.get("endpoint_openai") || "").trim();
    const epAnthropic = String(fd.get("endpoint_anthropic") || "").trim();
    const epImage = String(fd.get("endpoint_image_gen") || "").trim();
    if (epOpenAi) endpoints.openai = epOpenAi;
    if (epAnthropic) endpoints.anthropic = epAnthropic;
    if (epImage) endpoints.image_gen = epImage;

    const existing = cachedSubscriptions.find((s) => s.id === id);
    const payload = {
      display_name: String(fd.get("display_name")).trim(),
      provider_type: String(fd.get("provider_type")),
      enabled: existing ? existing.enabled : true,
      auth: { secret_ref: String(fd.get("secret_ref")).trim() },
      endpoints,
      quota: {
        ...(existing?.quota || {}),
        source: String(fd.get("quota_source")),
        reset_cycle: existing?.quota?.reset_cycle || "monthly",
      },
      models,
    };

    await api(`/api/subscriptions/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    document.getElementById("sub-dialog").close();
    showToast(`Saved subscription "${id}".`);
    await loadSubscriptions();
  } catch (err) {
    showToast(err.message, "err");
  }
});

document.getElementById("subscriptions-list").addEventListener("click", async (e) => {
  const toggleId = e.target.closest("[data-toggle-sub]")?.getAttribute("data-toggle-sub");
  if (toggleId) {
    const sub = cachedSubscriptions.find((s) => s.id === toggleId);
    if (!sub) return;
    const { id, secretStatus, ...clean } = sub;
    clean.enabled = !clean.enabled;
    try {
      await api(`/api/subscriptions/${encodeURIComponent(toggleId)}`, {
        method: "PUT",
        body: JSON.stringify(clean),
      });
      showToast(`${toggleId} is now ${clean.enabled ? "enabled" : "disabled"}.`);
      await loadSubscriptions();
    } catch (err) {
      showToast(err.message, "err");
    }
    return;
  }

  const editId = e.target.closest("[data-edit-sub]")?.getAttribute("data-edit-sub");
  if (editId) {
    const sub = cachedSubscriptions.find((s) => s.id === editId);
    if (!sub) return;
    const form = document.getElementById("sub-form");
    form.elements["id"].value = sub.id;
    form.elements["id"].readOnly = true;
    form.elements["display_name"].value = sub.display_name;
    form.elements["provider_type"].value = sub.provider_type;
    form.elements["secret_ref"].value = sub.auth.secret_ref;
    form.elements["endpoint_openai"].value = sub.endpoints.openai || "";
    form.elements["endpoint_anthropic"].value = sub.endpoints.anthropic || "";
    form.elements["endpoint_image_gen"].value = sub.endpoints.image_gen || "";
    form.elements["quota_source"].value = sub.quota.source;
    form.elements["models_json"].value = JSON.stringify(sub.models, null, 2);
    document.getElementById("sub-dialog-title").textContent = `Edit Subscription: ${sub.id}`;
    document.getElementById("sub-dialog").showModal();
    return;
  }

  const deleteId = e.target.closest("[data-delete-sub]")?.getAttribute("data-delete-sub");
  if (deleteId) {
    try {
      await api(`/api/subscriptions/${encodeURIComponent(deleteId)}`, { method: "DELETE" });
      showToast(`Deleted subscription "${deleteId}".`);
      await loadSubscriptions();
    } catch (err) {
      showToast(err.message, "err");
    }
  }
});

// Static Switch modal wiring
function populateSwitchModels(subId) {
  const sub = cachedSubscriptions.find((s) => s.id === subId);
  const modelSelect = document.getElementById("switch-model-select");
  const models = (sub?.models || []).filter(
    (m) => m.capabilities.includes("coding") || m.capabilities.includes("text")
  );
  modelSelect.innerHTML = models
    .map((m) => `<option value="${esc(m.id)}">${esc(m.id)}${m.alias ? ` (${esc(m.alias)})` : ""}</option>`)
    .join("");
}

document.getElementById("switch-sub-select").addEventListener("change", (e) => {
  populateSwitchModels(e.target.value);
});

document.getElementById("tools-list").addEventListener("click", async (e) => {
  const switchTool = e.target.closest("[data-open-switch]")?.getAttribute("data-open-switch");
  if (switchTool) {
    const form = document.getElementById("switch-form");
    form.elements["toolId"].value = switchTool;
    const enabledSubs = cachedSubscriptions.filter((s) => s.enabled);
    const subSelect = document.getElementById("switch-sub-select");
    subSelect.innerHTML = enabledSubs
      .map((s) => `<option value="${esc(s.id)}">${esc(s.display_name)} (${esc(s.id)})</option>`)
      .join("");
    if (enabledSubs[0]) {
      populateSwitchModels(enabledSubs[0].id);
    }
    document.getElementById("switch-dialog-title").textContent = `Apply Static Profile: ${switchTool}`;
    document.getElementById("switch-dialog").showModal();
    return;
  }

  const restoreTool = e.target.closest("[data-restore-switch]")?.getAttribute("data-restore-switch");
  if (restoreTool) {
    try {
      await api(`/api/tools/${encodeURIComponent(restoreTool)}/static-profile`, { method: "DELETE" });
      showToast(`Restored original config for "${restoreTool}".`);
      await loadTools();
    } catch (err) {
      showToast(err.message, "err");
    }
  }
});

document.getElementById("switch-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const toolId = String(fd.get("toolId"));
  try {
    const res = await api(`/api/tools/${encodeURIComponent(toolId)}/static-profile`, {
      method: "POST",
      body: JSON.stringify({
        subscriptionId: String(fd.get("subscriptionId")),
        modelId: String(fd.get("modelId")),
        mode: String(fd.get("mode")),
      }),
    });
    document.getElementById("switch-dialog").close();
    showToast(res.warning ? `Applied to ${toolId}. Note: ${res.warning}` : `Static profile applied to ${toolId}.`);
    await loadTools();
  } catch (err) {
    showToast(err.message, "err");
  }
});

// Log viewer modal
document.addEventListener("click", async (e) => {
  const runId = e.target.closest("[data-view-log]")?.getAttribute("data-view-log");
  if (!runId) return;
  try {
    const data = await api(`/api/runs/${encodeURIComponent(runId)}/log`);
    document.getElementById("log-dialog-title").textContent = `Run Log: ${runId}`;
    document.getElementById("log-dialog-meta").textContent = data.logPath;
    document.getElementById("log-dialog-content").textContent = data.content;
    document.getElementById("log-dialog").showModal();
  } catch (err) {
    showToast(err.message, "err");
  }
});

// Primary sync & update check
document.getElementById("sync-primary-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const out = document.getElementById("sync-primary-output");
  try {
    const data = await api("/api/sync-primary", {
      method: "POST",
      body: JSON.stringify({
        target: String(fd.get("target")),
        transport: String(fd.get("transport")),
      }),
    });
    out.textContent = JSON.stringify(data.result, null, 2);
    out.hidden = false;
    showToast(`Synced LOA into ${data.result.target} (${data.result.transport}).`);
  } catch (err) {
    showToast(err.message, "err");
  }
});

document.getElementById("btn-check-update").addEventListener("click", async () => {
  const box = document.getElementById("update-check-box");
  try {
    const res = await api("/api/update-check");
    box.textContent = JSON.stringify(res, null, 2);
    box.hidden = false;
    if (res.updateAvailable) {
      showToast(`New version v${res.latestVersion} available! Run: ${res.upgradeCommand}`);
    } else if (res.error) {
      showToast(`Update check note: ${res.error}`, "err");
    } else {
      showToast(`LOA v${res.currentVersion} is up to date.`);
    }
  } catch (err) {
    showToast(err.message, "err");
  }
});

installDialogLightDismissFallback();

async function initDesktopPanel() {
  if (!IS_TAURI) return;
  const panel = document.getElementById("desktop-controls-panel");
  const out = document.getElementById("desktop-controls-output");
  const autoBtn = document.getElementById("btn-toggle-autostart");
  if (!panel) return;
  panel.hidden = false;

  let autostartEnabled = false;
  async function refreshDesktopStatus() {
    try {
      const st = await tauriInvoke("get_desktop_status");
      autostartEnabled = Boolean(st.autostartEnabled);
      autoBtn.textContent = `Launch at Login: ${autostartEnabled ? "ON" : "OFF"}`;
      if (st.cliSymlinkPath) {
        out.textContent = `Bundled CLI: ${st.cliSymlinkPath}\nSidecar mode: ${st.sidecarMode}`;
        out.hidden = false;
      }
    } catch {
      autoBtn.textContent = "Launch at Login: Unavailable";
    }
  }
  await refreshDesktopStatus();

  document.getElementById("btn-install-cli")?.addEventListener("click", async () => {
    try {
      const res = await tauriInvoke("install_cli_symlink");
      out.textContent = res.message || JSON.stringify(res, null, 2);
      out.hidden = false;
      showToast(`Installed \`loa\` CLI at ${res.linkPath}`);
    } catch (err) {
      showToast(String(err), "err");
    }
  });

  autoBtn?.addEventListener("click", async () => {
    try {
      const next = !autostartEnabled;
      await tauriInvoke("set_autostart_enabled", { enabled: next });
      await refreshDesktopStatus();
      showToast(`Launch at Login ${next ? "enabled" : "disabled"}.`);
    } catch (err) {
      showToast(String(err), "err");
    }
  });

  document.getElementById("btn-open-loa-home")?.addEventListener("click", async () => {
    try {
      await tauriInvoke("open_loa_home");
    } catch (err) {
      showToast(String(err), "err");
    }
  });

  document.getElementById("btn-desktop-update")?.addEventListener("click", async () => {
    try {
      showToast("Checking GitHub Releases for desktop updates...");
      const res = await tauriInvoke("check_desktop_update");
      out.textContent = JSON.stringify(res, null, 2);
      out.hidden = false;
      if (res.updateAvailable) {
        showToast(`Update v${res.version} ready! Re-click or restart to apply.`);
      } else {
        showToast(res.message || "LOA Desktop is up to date.");
      }
    } catch (err) {
      showToast(String(err), "err");
    }
  });
}

async function bootApp() {
  void initDesktopPanel();
  // When launched inside Tauri, wait briefly if the background Sidecar is still binding port 4318
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await loadOverview(false);
      return;
    } catch {
      if (!IS_TAURI || attempt === 19) {
        showToast("Waiting for LOA daemon (127.0.0.1:4318)...", "err");
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

void bootApp();
