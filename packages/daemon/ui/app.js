import { getIntlLocale, initI18n, onLocaleChange, setLocale, t } from "./i18n.js";

const SECTION_KEYS = {
  overview: ["section.overview.title", "section.overview.subtitle"],
  subscriptions: ["section.subscriptions.title", "section.subscriptions.subtitle"],
  routing: ["section.routing.title", "section.routing.subtitle"],
  tools: ["section.tools.title", "section.tools.subtitle"],
  runs: ["section.runs.title", "section.runs.subtitle"],
  system: ["section.system.title", "section.system.subtitle"],
};

let cachedOverview = null;
let cachedSubscriptions = [];
let cachedSubscriptionsLoaded = false;
let cachedToolsData = null;
let cachedRunsData = null;
let cachedUsageData = null;
let cachedSystemData = null;
let cachedRoutingState = null;
let cachedDesktopStatus = null;
let daemonOnline = true;
let activeSection = "overview";
let activeSubDialogEditId = null;
let activeSwitchDialogTool = null;
let activeLogDialogRunId = null;

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNumber(n) {
  return Number(n || 0).toLocaleString(getIntlLocale());
}

function fmtDuration(ms) {
  if (!ms) return "0ms";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTime(iso) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString(getIntlLocale());
  } catch {
    return iso;
  }
}

function translateStatus(status) {
  const key = `status.${status}`;
  const translated = t(key);
  return translated === key ? status : translated;
}

const IS_TAURI = Boolean(window.__TAURI_INTERNALS__);
const API_BASE =
  IS_TAURI || window.location.protocol === "tauri:" || window.location.protocol === "file:"
    ? "http://127.0.0.1:4318"
    : "";

async function tauriInvoke(cmd, args = {}) {
  if (!window.__TAURI_INTERNALS__?.invoke) {
    throw new Error(t("error.tauriOnly"));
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

function updateSectionHeader(section = activeSection) {
  const [titleKey, subtitleKey] = SECTION_KEYS[section] || [];
  document.getElementById("page-title").textContent = titleKey ? t(titleKey) : "LOA";
  document.getElementById("page-subtitle").textContent = subtitleKey ? t(subtitleKey) : "";
}

function updateDaemonBadge() {
  const dot = document.getElementById("daemon-dot");
  const label = document.getElementById("daemon-status-label");
  if (dot) {
    dot.className = `status-dot ${daemonOnline ? "ok" : "err"}`;
  }
  if (label) {
    label.textContent = t(daemonOnline ? "daemon.online" : "daemon.offline");
  }
  if (cachedOverview) {
    document.getElementById("daemon-meta").textContent = t("daemon.meta", {
      host: cachedOverview.daemon.baseUrl.replace(/^http:\/\//, ""),
      pid: cachedOverview.daemon.pid,
    });
  }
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
  updateSectionHeader(section);
  void refreshSection(section);
}

for (const btn of document.querySelectorAll(".nav-btn")) {
  btn.addEventListener("click", () => {
    switchSection(btn.getAttribute("data-section"));
  });
}

function renderOverview(data) {
  if (!data) return;
  document.getElementById("sidebar-version").textContent = `v${data.version}`;
  updateDaemonBadge();
  document.getElementById("ledger-path-label").textContent = `${data.ledgerBackend.toUpperCase()} · ${data.ledgerPath}`;

  const readyTools = data.tools.filter((tool) => tool.installed).length;
  const activeStatic = Object.keys(data.staticProfiles || {}).length;
  const kpis = [
    {
      label: t("overview.kpi.totalRequests"),
      value: fmtNumber(data.totals.requests),
      sub: t("overview.kpi.totalRequestsSub", {
        ok: fmtNumber(data.totals.succeeded),
        err: fmtNumber(data.totals.failed),
      }),
    },
    {
      label: t("overview.kpi.totalTokens"),
      value: fmtNumber(data.totals.totalTokens),
      sub: t("overview.kpi.totalTokensSub", {
        input: fmtNumber(data.totals.inputTokens),
        output: fmtNumber(data.totals.outputTokens),
      }),
    },
    {
      label: t("overview.kpi.generatedImages"),
      value: fmtNumber(data.totals.generatedImages),
      sub: t("overview.kpi.generatedImagesSub"),
    },
    {
      label: t("overview.kpi.localCliTools"),
      value: `${readyTools} / ${data.tools.length}`,
      sub: t("overview.kpi.localCliToolsSub", { count: activeStatic }),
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

async function loadOverview(forceRefreshQuota = false) {
  if (forceRefreshQuota) {
    await api("/api/quotas?refresh=1");
  }
  const data = await api("/api/overview");
  daemonOnline = true;
  cachedOverview = data;
  renderOverview(data);
}

function renderQuotaCard(q) {
  const accuracyBadge =
    q.accuracy === "api_exact"
      ? `<span class="badge ok">${esc(t("quota.apiExact"))}</span>`
      : `<span class="badge warn">${esc(t("quota.localEstimated"))}</span>`;

  const windowsHtml =
    q.health && q.health.windows && q.health.windows.length > 0
      ? q.health.windows
          .map((w) => {
            const pct = Math.round(w.remainingRatio * 100);
            const cls = pct <= 15 ? "err" : pct <= 40 ? "warn" : "ok";
            const resetNote =
              typeof w.hoursUntilReset === "number"
                ? w.hoursUntilReset < 24
                  ? t("quota.resetsInHours", { value: w.hoursUntilReset.toFixed(1) })
                  : t("quota.resetsInDays", { value: (w.hoursUntilReset / 24).toFixed(1) })
                : "";
            return `
              <div class="quota-window">
                <div class="quota-window-head">
                  <span>${esc(w.label)}${esc(resetNote)}</span>
                  <strong>${esc(t("quota.pctLeft", { pct }))}</strong>
                </div>
                <div class="bar-track">
                  <div class="bar-fill ${cls}" style="width: ${pct}%"></div>
                </div>
              </div>`;
          })
          .join("")
      : `<p class="muted">${esc(q.remoteError || t("quota.cycleFallback", { cycle: q.resetCycle }))}</p>`;

  const localUsageHtml = t("quota.localUsage", {
    reqs: esc(fmtNumber(q.localUsage.requests)),
    tokens: esc(fmtNumber(q.localUsage.totalTokens)),
    imgs: esc(fmtNumber(q.localUsage.generatedImages)),
  });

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
      <div class="muted">${localUsageHtml}</div>
    </article>`;
}

function renderSubscriptions() {
  if (!cachedSubscriptionsLoaded) return;
  const container = document.getElementById("subscriptions-list");

  if (cachedSubscriptions.length === 0) {
    container.innerHTML = `<div class="card"><p class="muted">${esc(t("subs.empty"))}</p></div>`;
    return;
  }

  container.innerHTML = cachedSubscriptions
    .map((s) => {
      const secretBadge = !s.enabled
        ? `<span class="badge">${esc(t("subs.badge.disabled"))}</span>`
        : s.secretStatus.available
          ? `<span class="badge ok">${esc(t("subs.badge.secretReady"))}</span>`
          : `<span class="badge err">${esc(t("subs.badge.missingSecret"))}</span>`;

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
          <div class="muted">${esc(t("subs.secretRefLabel"))} <code>${esc(s.auth.secret_ref)}</code></div>
          <div class="muted">${esc(t("subs.quotaLabel"))} <code>${esc(s.quota.source)}</code> (${esc(s.quota.reset_cycle)})</div>
          <div class="model-list">${models}</div>
          <div class="card-actions">
            <button type="button" class="btn sm secondary" data-toggle-sub="${esc(s.id)}">
              ${esc(s.enabled ? t("actions.disable") : t("actions.enable"))}
            </button>
            <button type="button" class="btn sm secondary" data-edit-sub="${esc(s.id)}">${esc(t("actions.edit"))}</button>
            <button type="button" class="btn sm danger" data-delete-sub="${esc(s.id)}">${esc(t("actions.delete"))}</button>
          </div>
        </article>`;
    })
    .join("");
}

async function loadSubscriptions() {
  const data = await api("/api/subscriptions");
  cachedSubscriptions = data.subscriptions;
  cachedSubscriptionsLoaded = true;
  renderSubscriptions();
}

function renderTools(toolsData) {
  if (!toolsData) return;
  const staticProfiles = toolsData.staticProfiles || {};
  const container = document.getElementById("tools-list");

  container.innerHTML = toolsData.tools
    .map((tool) => {
      const active = staticProfiles[tool.id];
      const installBadge = tool.installed
        ? `<span class="badge ok">${esc(t("tools.badge.installed"))}</span>`
        : `<span class="badge err">${esc(t("tools.badge.notFound"))}</span>`;
      const activeBlock = active
        ? `
          <div class="code-box">
            <strong>${esc(t("tools.activeProfile", { mode: active.mode }))}</strong><br>
            ${esc(active.subscriptionId)} / ${esc(active.modelId)}<br>
            ${esc(t("tools.protocolLine", { client: active.clientProtocol, upstream: active.upstreamProtocol }))}<br>
            ${esc(t("tools.targetLine", { path: active.targetConfigPath }))}
          </div>`
        : `<p class="muted">${esc(t("tools.noOverride"))}</p>`;

      return `
        <article class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(tool.id)}</h3>
              <div class="card-id">${esc(tool.version || tool.error || "")}</div>
            </div>
            ${installBadge}
          </div>
          <div class="muted">${esc(t("tools.binaryLabel"))} <code>${esc(tool.binaryPath || t("tools.notDetected"))}</code></div>
          <div class="muted">${esc(t("tools.protocolsLabel"))} ${esc((tool.supportedProtocols || []).join(", "))}</div>
          ${activeBlock}
          <div class="card-actions">
            <button type="button" class="btn sm primary" data-open-switch="${esc(tool.id)}">
              ${esc(active ? t("tools.changeProfile") : t("tools.applyProfile"))}
            </button>
            ${
              active
                ? `<button type="button" class="btn sm danger" data-restore-switch="${esc(tool.id)}">${esc(t("tools.restoreOriginal"))}</button>`
                : ""
            }
          </div>
        </article>`;
    })
    .join("");
}

async function loadTools() {
  const [toolsData, subsData] = await Promise.all([api("/api/tools"), api("/api/subscriptions")]);
  cachedSubscriptions = subsData.subscriptions;
  cachedSubscriptionsLoaded = true;
  cachedToolsData = toolsData;
  renderTools(toolsData);
}

function renderUsageTable(usageData) {
  if (!usageData) return;
  const usageBody = document.getElementById("usage-table-body");
  if (!usageData.records || usageData.records.length === 0) {
    usageBody.innerHTML = `<tr><td colspan="8" class="muted">${esc(t("table.emptyUsage"))}</td></tr>`;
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
        <td><span class="badge ${r.status === "ok" ? "ok" : "err"}">${esc(translateStatus(r.status))}</span></td>
        <td>${esc(fmtNumber(r.totalTokens))}${r.generatedImages ? esc(t("table.imgSuffix", { count: r.generatedImages })) : ""}</td>
        <td>${esc(fmtDuration(r.latencyMs))}</td>
      </tr>`
    )
    .join("");
}

async function loadRunsAndUsage() {
  const [runsData, usageData] = await Promise.all([
    api("/api/runs?limit=50"),
    api("/api/usage?limit=50"),
  ]);
  cachedRunsData = runsData;
  cachedUsageData = usageData;
  renderRunsTable("runs-table-body", runsData.runs, false);
  renderUsageTable(usageData);
}

function renderRunsTable(tbodyId, runs, compact) {
  const tbody = document.getElementById(tbodyId);
  if (!runs || runs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${compact ? 7 : 8}" class="muted">${esc(t("table.emptyRuns"))}</td></tr>`;
    return;
  }

  tbody.innerHTML = runs
    .map((r) => {
      const statusCls = r.status === "succeeded" ? "ok" : r.status === "timed_out" ? "warn" : "err";
      const statusText = translateStatus(r.status);
      if (compact) {
        return `
          <tr>
            <th><code>${esc(r.runId)}</code></th>
            <td>${esc(r.tool)}</td>
            <td>${esc(r.subscription)} / <code>${esc(r.model)}</code></td>
            <td><span class="badge ${statusCls}">${esc(statusText)}</span></td>
            <td>${esc(fmtNumber(r.totalTokens))}</td>
            <td>${esc(fmtDuration(r.durationMs))}</td>
            <td><button type="button" class="btn sm ghost" data-view-log="${esc(r.runId)}">${esc(t("actions.log"))}</button></td>
          </tr>`;
      }
      return `
        <tr>
          <th><code>${esc(r.runId)}</code></th>
          <td>${esc(fmtTime(r.timestamp))}</td>
          <td>${esc(r.tool)}</td>
          <td>${esc(r.subscription)} / <code>${esc(r.model)}</code></td>
          <td><span class="badge ${statusCls}">${esc(statusText)}</span></td>
          <td>${r.changedFiles?.length ? esc(r.changedFiles.join(", ")) : "-"}</td>
          <td>${esc(fmtNumber(r.totalTokens))}</td>
          <td><button type="button" class="btn sm ghost" data-view-log="${esc(r.runId)}">${esc(t("actions.viewLog"))}</button></td>
        </tr>`;
    })
    .join("");
}

function renderSystem(data) {
  if (!data) return;
  const items = [
    [t("system.kv.version"), `v${data.version}`],
    [t("system.kv.runtime"), `Node ${data.nodeVersion} (${data.platform}/${data.arch})`],
    [t("system.kv.daemonEndpoint"), data.baseUrl],
    [t("system.kv.mcpHttp"), data.mcpHttpUrl],
    [t("system.kv.installMethod"), data.install.installMethod],
    [t("system.kv.upgradeCommand"), data.install.upgradeCommand],
    [
      t("system.kv.launchAgent"),
      data.launchAgent.installed
        ? t("system.kv.launchAgentInstalled", { path: data.launchAgent.path })
        : t("system.kv.launchAgentNotInstalled"),
    ],
    [
      t("system.kv.uptime"),
      t("system.kv.uptimeValue", { sec: data.uptimeSec, pid: data.pid }),
    ],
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

async function loadSystem() {
  const data = await api("/api/system");
  cachedSystemData = data;
  renderSystem(data);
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

function renderRoutingResult(state) {
  if (!state) return;
  const resultBox = document.getElementById("routing-result");
  if (state.error) {
    resultBox.innerHTML = `<div class="card"><span class="badge err">${esc(t("routing.noRoute"))}</span><p class="muted">${esc(state.error)}</p></div>`;
    return;
  }

  const cards = state.decision.candidates
    .map((c, idx) => {
      const badge =
        idx === 0
          ? `<span class="badge ok">${esc(t("routing.selectedPrimary"))}</span>`
          : `<span class="badge">${esc(t("routing.failover", { index: idx }))}</span>`;
      const proto = c.protocolPlan
        ? c.protocolPlan.translated
          ? t("routing.protoTranslated", {
              client: c.protocolPlan.clientProtocol,
              upstream: c.protocolPlan.upstreamProtocol,
            })
          : t("routing.protoDirect", { client: c.protocolPlan.clientProtocol })
        : t("routing.direct");
      return `
        <article class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(c.displayName)} · <code>${esc(c.modelId)}</code></h3>
              <div class="card-id">${esc(t("routing.protocolMeta", { subId: c.subscriptionId, proto }))}</div>
            </div>
            <div class="inline-actions">
              <span class="badge accent">${esc(t("routing.score", { score: c.score }))}</span>
              ${badge}
            </div>
          </div>
          <div class="muted">${esc(c.reasons.join(" · "))}</div>
        </article>`;
    })
    .join("");
  resultBox.innerHTML = cards;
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

  try {
    const decision = await api(`/api/route?${params.toString()}`);
    cachedRoutingState = { decision };
    renderRoutingResult(cachedRoutingState);
  } catch (err) {
    cachedRoutingState = { error: err.message };
    renderRoutingResult(cachedRoutingState);
  }
}

function renderDesktopStatusUI() {
  if (!IS_TAURI || !cachedDesktopStatus) return;
  const autoBtn = document.getElementById("btn-toggle-autostart");
  const out = document.getElementById("desktop-controls-output");
  if (autoBtn) {
    if (cachedDesktopStatus.unavailable) {
      autoBtn.textContent = t("system.autostartUnavailable");
    } else {
      autoBtn.textContent = t(
        cachedDesktopStatus.autostartEnabled ? "system.autostartOn" : "system.autostartOff"
      );
    }
  }
  if (out && cachedDesktopStatus.cliSymlinkPath && !cachedDesktopStatus.customOutput) {
    out.textContent = t("system.desktopStatusOutput", {
      cliPath: cachedDesktopStatus.cliSymlinkPath,
      mode: cachedDesktopStatus.sidecarMode,
    });
    out.hidden = false;
  }
}

function rerenderLocalizedViews() {
  updateSectionHeader(activeSection);
  updateDaemonBadge();
  renderOverview(cachedOverview);
  renderSubscriptions();
  renderTools(cachedToolsData);
  if (cachedRunsData) {
    renderRunsTable("runs-table-body", cachedRunsData.runs, false);
  }
  renderUsageTable(cachedUsageData);
  renderSystem(cachedSystemData);
  renderRoutingResult(cachedRoutingState);
  renderDesktopStatusUI();

  const subDialog = document.getElementById("sub-dialog");
  if (subDialog?.open) {
    document.getElementById("sub-dialog-title").textContent = activeSubDialogEditId
      ? t("dialog.sub.editTitle", { id: activeSubDialogEditId })
      : t("dialog.sub.addTitle");
  }
  const switchDialog = document.getElementById("switch-dialog");
  if (switchDialog?.open && activeSwitchDialogTool) {
    document.getElementById("switch-dialog-title").textContent = t("dialog.switch.titleForTool", {
      tool: activeSwitchDialogTool,
    });
  }
  const logDialog = document.getElementById("log-dialog");
  if (logDialog?.open && activeLogDialogRunId) {
    document.getElementById("log-dialog-title").textContent = t("dialog.log.titleForRun", {
      runId: activeLogDialogRunId,
    });
  }
}

// Language switcher wiring
document.getElementById("lang-select")?.addEventListener("change", (e) => {
  setLocale(e.target.value);
});

onLocaleChange(() => {
  rerenderLocalizedViews();
});

// Event wiring
document.getElementById("btn-refresh-all").addEventListener("click", () => {
  void refreshSection(activeSection);
});

document.getElementById("btn-refresh-quotas").addEventListener("click", async () => {
  try {
    await loadOverview(true);
    showToast(t("toast.quotasRefreshed"));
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
    showToast(t("toast.secretStored", { secretRef: res.secretRef }));
    await loadSubscriptions();
  } catch (err) {
    showToast(err.message, "err");
  }
});

document.getElementById("btn-open-sub-modal").addEventListener("click", () => {
  const form = document.getElementById("sub-form");
  form.reset();
  form.elements["id"].readOnly = false;
  activeSubDialogEditId = null;
  document.getElementById("sub-dialog-title").textContent = t("dialog.sub.addTitle");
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
    showToast(t("toast.subSaved", { id }));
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
      showToast(t(clean.enabled ? "toast.subEnabled" : "toast.subDisabled", { id: toggleId }));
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
    activeSubDialogEditId = sub.id;
    document.getElementById("sub-dialog-title").textContent = t("dialog.sub.editTitle", {
      id: sub.id,
    });
    document.getElementById("sub-dialog").showModal();
    return;
  }

  const deleteId = e.target.closest("[data-delete-sub]")?.getAttribute("data-delete-sub");
  if (deleteId) {
    try {
      await api(`/api/subscriptions/${encodeURIComponent(deleteId)}`, { method: "DELETE" });
      showToast(t("toast.subDeleted", { id: deleteId }));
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
    activeSwitchDialogTool = switchTool;
    document.getElementById("switch-dialog-title").textContent = t("dialog.switch.titleForTool", {
      tool: switchTool,
    });
    document.getElementById("switch-dialog").showModal();
    return;
  }

  const restoreTool = e.target.closest("[data-restore-switch]")?.getAttribute("data-restore-switch");
  if (restoreTool) {
    try {
      await api(`/api/tools/${encodeURIComponent(restoreTool)}/static-profile`, { method: "DELETE" });
      showToast(t("toast.profileRestored", { tool: restoreTool }));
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
    showToast(
      res.warning
        ? t("toast.profileAppliedWarning", { tool: toolId, warning: res.warning })
        : t("toast.profileApplied", { tool: toolId })
    );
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
    activeLogDialogRunId = runId;
    document.getElementById("log-dialog-title").textContent = t("dialog.log.titleForRun", { runId });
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
    showToast(
      t("toast.primarySynced", {
        target: data.result.target,
        transport: data.result.transport,
      })
    );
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
      showToast(
        t("toast.updateAvailable", {
          version: res.latestVersion,
          cmd: res.upgradeCommand,
        })
      );
    } else if (res.error) {
      showToast(t("toast.updateNote", { error: res.error }), "err");
    } else {
      showToast(t("toast.upToDate", { version: res.currentVersion }));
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
      cachedDesktopStatus = {
        autostartEnabled,
        cliSymlinkPath: st.cliSymlinkPath || null,
        sidecarMode: st.sidecarMode || "",
        unavailable: false,
        customOutput: false,
      };
      renderDesktopStatusUI();
    } catch {
      cachedDesktopStatus = { unavailable: true, autostartEnabled: false };
      renderDesktopStatusUI();
    }
  }
  await refreshDesktopStatus();

  document.getElementById("btn-install-cli")?.addEventListener("click", async () => {
    try {
      const res = await tauriInvoke("install_cli_symlink");
      if (cachedDesktopStatus) cachedDesktopStatus.customOutput = true;
      out.textContent = res.message || JSON.stringify(res, null, 2);
      out.hidden = false;
      showToast(t("toast.cliInstalled", { path: res.linkPath }));
    } catch (err) {
      showToast(String(err), "err");
    }
  });

  autoBtn?.addEventListener("click", async () => {
    try {
      const next = !autostartEnabled;
      await tauriInvoke("set_autostart_enabled", { enabled: next });
      await refreshDesktopStatus();
      showToast(t(next ? "toast.autostartEnabled" : "toast.autostartDisabled"));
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
      showToast(t("toast.checkingDesktopUpdate"));
      const res = await tauriInvoke("check_desktop_update");
      if (cachedDesktopStatus) cachedDesktopStatus.customOutput = true;
      out.textContent = JSON.stringify(res, null, 2);
      out.hidden = false;
      if (res.updateAvailable) {
        showToast(t("toast.desktopUpdateReady", { version: res.version }));
      } else {
        showToast(res.message || t("toast.desktopUpToDate"));
      }
    } catch (err) {
      showToast(String(err), "err");
    }
  });
}

async function bootApp() {
  initI18n();
  updateSectionHeader(activeSection);
  void initDesktopPanel();
  // When launched inside Tauri, wait briefly if the background Sidecar is still binding port 4318
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await loadOverview(false);
      return;
    } catch {
      if (!IS_TAURI || attempt === 19) {
        daemonOnline = false;
        updateDaemonBadge();
        showToast(t("toast.waitingDaemon"), "err");
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

void bootApp();
