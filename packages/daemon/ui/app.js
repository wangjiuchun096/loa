import { getIntlLocale, getLocale, initI18n, onLocaleChange, setLocale, t } from "./i18n.js";

const SECTION_KEYS = {
  home: ["section.home.title", "section.home.subtitle"],
  plans: ["section.plans.title", "section.plans.subtitle"],
  primary: ["section.primary.title", "section.primary.subtitle"],
  cli: ["section.cli.title", "section.cli.subtitle"],
  activity: ["section.activity.title", "section.activity.subtitle"],
  routing: ["section.routing.title", "section.routing.subtitle"],
  settings: ["section.settings.title", "section.settings.subtitle"],
};

const PLAN_PRESETS = {
  minimax: {
    id: "minimax-token-plan",
    display_name: "MiniMax Token Plan",
    provider_type: "minimax",
    endpoint_anthropic: "https://api.minimaxi.com/anthropic",
    endpoint_openai: "https://api.minimaxi.com/v1",
    endpoint_image_gen: "",
    quota_source: "minimax_token_plan_api",
    quota_extra: {
      endpoint: "https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains",
      reset_cycle: "rolling_5h_and_weekly",
    },
    models: [
      {
        id: "MiniMax-M3",
        alias: "minimax-m3",
        capabilities: ["text", "coding"],
        preferred_protocol: "anthropic",
        context_window: 200000,
      },
    ],
  },
  volc: {
    id: "volc-agent-plan",
    display_name: "火山引擎 Agent Plan",
    provider_type: "volcengine_ark",
    endpoint_anthropic: "https://ark.cn-beijing.volces.com/api/plan",
    endpoint_openai: "https://ark.cn-beijing.volces.com/api/plan/v3",
    endpoint_image_gen: "https://ark.cn-beijing.volces.com/api/plan/v3/images/generations",
    quota_source: "volc_arkcli",
    quota_extra: {
      product: "agent-plan",
      reset_cycle: "rolling_5h_weekly_and_monthly",
    },
    models: [
      {
        id: "doubao-seed-2.1-pro",
        alias: "doubao-code",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 256000,
      },
      {
        id: "doubao-seedream-5.0-pro",
        alias: "seedream-5",
        capabilities: ["image_gen"],
        preferred_protocol: "volc_image",
      },
    ],
  },
  deepseek: {
    id: "deepseek",
    display_name: "DeepSeek",
    provider_type: "openai_compatible",
    endpoint_openai: "https://api.deepseek.com/v1",
    endpoint_anthropic: "https://api.deepseek.com/anthropic",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "deepseek-chat",
        alias: "ds-v3",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
      {
        id: "deepseek-reasoner",
        alias: "ds-r1",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
    ],
  },
  zhipu: {
    id: "zhipu-glm",
    display_name: "智谱 GLM",
    provider_type: "openai_compatible",
    endpoint_openai: "https://open.bigmodel.cn/api/paas/v4",
    endpoint_anthropic: "https://open.bigmodel.cn/api/anthropic",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "glm-4.7",
        alias: "glm47",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
      {
        id: "glm-4.5-air",
        alias: "glm-air",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
    ],
  },
  bailian: {
    id: "aliyun-bailian",
    display_name: "阿里百炼 (Qwen)",
    provider_type: "openai_compatible",
    endpoint_openai: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    endpoint_anthropic: "https://dashscope.aliyuncs.com/apps/anthropic",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "qwen3-coder-plus",
        alias: "qwen-coder",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 256000,
      },
      {
        id: "qwen-max",
        alias: "qwen-max",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
    ],
  },
  moonshot: {
    id: "moonshot-kimi",
    display_name: "Kimi (Moonshot)",
    provider_type: "openai_compatible",
    endpoint_openai: "https://api.moonshot.cn/v1",
    endpoint_anthropic: "https://api.moonshot.cn/anthropic",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "kimi-k2-0905-preview",
        alias: "kimi-k2",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 256000,
      },
    ],
  },
  openrouter: {
    id: "openrouter",
    display_name: "OpenRouter",
    provider_type: "openai_compatible",
    endpoint_openai: "https://openrouter.ai/api/v1",
    endpoint_anthropic: "",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "anthropic/claude-sonnet-4",
        alias: "or-sonnet",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 200000,
      },
      {
        id: "openai/gpt-4.1",
        alias: "or-gpt41",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
    ],
  },
  siliconflow: {
    id: "siliconflow",
    display_name: "硅基流动 (SiliconFlow)",
    provider_type: "openai_compatible",
    endpoint_openai: "https://api.siliconflow.cn/v1",
    endpoint_anthropic: "",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "deepseek-ai/DeepSeek-V3",
        alias: "sf-dsv3",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
      {
        id: "Qwen/Qwen2.5-Coder-32B-Instruct",
        alias: "sf-qwen-coder",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
    ],
  },
  openai: {
    id: "openai-provider",
    display_name: "OpenAI Compatible",
    provider_type: "openai_compatible",
    endpoint_openai: "https://api.openai.com/v1",
    endpoint_anthropic: "",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "gpt-4.1",
        alias: "gpt41",
        capabilities: ["text", "coding"],
        preferred_protocol: "openai",
        context_window: 128000,
      },
    ],
  },
  anthropic: {
    id: "anthropic-provider",
    display_name: "Anthropic Compatible",
    provider_type: "anthropic_compatible",
    endpoint_openai: "",
    endpoint_anthropic: "https://api.anthropic.com",
    endpoint_image_gen: "",
    quota_source: "local_ledger",
    quota_extra: { reset_cycle: "monthly" },
    models: [
      {
        id: "claude-sonnet-4-5",
        alias: "sonnet",
        capabilities: ["text", "coding"],
        preferred_protocol: "anthropic",
        context_window: 200000,
      },
    ],
  },
};

const ALL_CAPABILITIES = ["coding", "text", "image_gen", "web_search", "video_gen"];
const ALL_PROTOCOLS = ["openai", "anthropic", "volc_image", "web_search"];

function renderPrimaryToolIcon(toolId) {
  switch (toolId) {
    case "antigravity":
      return `
        <span class="tool-brand-icon brand-antigravity" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3L4.5 20h3.3l1.7-4h5l1.7 4h3.3L12 3z"></path>
            <path d="M10.4 13L12 9.2l1.6 3.8h-3.2z"></path>
          </svg>
        </span>`;
    case "cursor":
      return `
        <span class="tool-brand-icon brand-cursor" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2.8 20 7.4 20 16.6 12 21.2 4 16.6 4 7.4"></polygon>
            <path d="M12 2.8v9.2l8-4.6"></path>
            <path d="M12 12l-8-4.6"></path>
            <path d="M12 12v9.2"></path>
          </svg>
        </span>`;
    case "claude-code":
      return `
        <span class="tool-brand-icon brand-claude-code" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="5 16 10 11 5 6"></polyline>
            <line x1="12" y1="18" x2="19" y2="18"></line>
            <circle cx="17.5" cy="7.5" r="2"></circle>
          </svg>
        </span>`;
    case "claude-desktop":
      return `
        <span class="tool-brand-icon brand-claude-desktop" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="3.5" x2="12" y2="20.5"></line>
            <line x1="3.5" y1="12" x2="20.5" y2="12"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
            <line x1="18" y1="6" x2="6" y2="18"></line>
          </svg>
        </span>`;
    default:
      return `
        <span class="tool-brand-icon brand-none" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
          </svg>
        </span>`;
  }
}

let cachedOverview = null;
let cachedPlans = [];
let cachedPlansLoaded = false;
let cachedQuotasMap = new Map();
let cachedPrimaryTools = [];
let cachedToolsData = null;
let cachedRunsData = null;
let cachedUsageData = null;
let cachedSystemData = null;
let cachedRoutingState = null;
let cachedDesktopStatus = null;

const ONBOARDING_STORAGE_KEY = "loa.ui.onboarding.pref";

function loadOnboardingPref() {
  try {
    const val = localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (val === "hidden" || val === "shown") return val;
  } catch {
    // Ignore storage errors
  }
  return "auto";
}

function saveOnboardingPref(pref) {
  try {
    if (pref === "auto") localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    else localStorage.setItem(ONBOARDING_STORAGE_KEY, pref);
  } catch {
    // Ignore storage errors
  }
}

let serviceOnline = true;
let activeSection = "home";
let activeActivityTab = "runs";
let selectedPrimaryTransport = "stdio";
let onboardingPref = loadOnboardingPref();
let activeCliToolId = "claude";
let selectedCliSwitchMode = "gateway";

const providerTestResults = new Map();
let fetchedRemoteModels = [];
let activePlanDialogEditId = null;
let activePlanPresetExtra = null;
let planJsonMode = false;
let planEditorModels = [];
let activeSecretDialogPlanName = null;
let activeLogDialogData = null;
let activePreviewToolId = null;
let pendingUpdateReleaseUrl = null;
let pendingDeletePlan = null;

const loadSeq = {
  home: 0,
  plans: 0,
  primary: 0,
  cli: 0,
  activity: 0,
  settings: 0,
  routing: 0,
};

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

function translateCapability(cap) {
  const key = `cap.${cap}`;
  const translated = t(key);
  return translated === key ? cap : translated;
}

function translateProvider(providerType) {
  const key = `provider.${providerType}`;
  const translated = t(key);
  return translated === key ? providerType : translated;
}

function translateSource(kind) {
  const key = `source.${kind}`;
  const translated = t(key);
  return translated === key ? kind : translated;
}

function parseKeychainRef(secretRef, fallbackAccount = "") {
  const match = /^keychain:([^/]+)\/(.+)$/.exec(String(secretRef || "").trim());
  if (match) {
    return { service: match[1], account: match[2] };
  }
  return { service: "loa", account: fallbackAccount };
}

function slugifyId(name) {
  const slug = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug;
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
    const issueDetail =
      Array.isArray(data.issues) && data.issues.length > 0
        ? data.issues
            .map((issue) => {
              const pathStr =
                Array.isArray(issue.path) && issue.path.length > 0
                  ? `${issue.path.join(".")}: `
                  : "";
              return `${pathStr}${issue.message}`;
            })
            .join("; ")
        : "";
    const msg = data.error
      ? issueDetail
        ? `${data.error} — ${issueDetail}`
        : data.error
      : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function setDialogError(dialogId, message) {
  const box = document.getElementById(`${dialogId}-error`);
  if (!box) return;
  if (message) {
    box.textContent = message;
    box.hidden = false;
  } else {
    box.textContent = "";
    box.hidden = true;
  }
}

async function withBusyButton(btn, fn) {
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }
}

async function openExternalUrl(url) {
  if (!url) return;
  if (IS_TAURI) {
    await tauriInvoke("open_external_url", { url });
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

function showToast(message, kind = "ok", durationMs = kind === "err" ? 6000 : 4500) {
  const stack = document.getElementById("toast-stack");
  if (!stack) return;

  while (stack.children.length >= 4) {
    stack.firstElementChild?.remove();
  }

  const item = document.createElement("div");
  item.className = `toast-item ${kind}`;
  item.setAttribute("role", kind === "err" ? "alert" : "status");

  const body = document.createElement("div");
  body.className = "toast-body";
  body.textContent = message;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", t("actions.close"));
  closeBtn.textContent = "✕";

  const removeToast = () => {
    if (!item.isConnected) return;
    item.classList.add("leaving");
    setTimeout(() => item.remove(), 180);
  };

  closeBtn.addEventListener("click", removeToast);
  item.appendChild(body);
  item.appendChild(closeBtn);
  stack.appendChild(item);

  if (durationMs > 0) {
    setTimeout(removeToast, durationMs);
  }
}

function updateSectionHeader(section = activeSection) {
  const [titleKey, subtitleKey] = SECTION_KEYS[section] || [];
  document.getElementById("page-title").textContent = titleKey ? t(titleKey) : "LOA";
  document.getElementById("page-subtitle").textContent = subtitleKey ? t(subtitleKey) : "";
  const refreshBtn = document.getElementById("btn-refresh-all");
  if (refreshBtn) {
    refreshBtn.hidden = section !== "activity" && section !== "primary" && section !== "cli";
  }
  const syncBtn = document.getElementById("btn-sync-quotas");
  if (syncBtn) {
    syncBtn.hidden = section !== "home" && section !== "plans";
  }
}

function updateServiceBadge() {
  const dot = document.getElementById("service-dot");
  const label = document.getElementById("service-status-label");
  const meta = document.getElementById("service-meta");
  if (dot) {
    dot.className = `status-dot ${serviceOnline ? "ok" : "err"}`;
  }
  if (label) {
    label.textContent = t(serviceOnline ? "service.online" : "service.offline");
  }
  const daemonInfo = cachedSystemData || cachedOverview?.daemon;
  if (meta && daemonInfo?.baseUrl) {
    meta.textContent = t("service.meta", {
      host: daemonInfo.baseUrl.replace(/^http:\/\//, ""),
      pid: daemonInfo.pid,
    });
  }
}

function renderOnboardingToggleUI() {
  const btn = document.getElementById("btn-toggle-onboarding");
  if (!btn) return;
  const isShown = onboardingPref !== "hidden";
  btn.textContent = t(isShown ? "settings.onboardingOn" : "settings.onboardingOff");
  btn.className = isShown ? "btn primary" : "btn secondary";
  btn.setAttribute("aria-pressed", isShown ? "true" : "false");
}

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
    closeActiveSelectMenu(false);
    dialog.returnValue = "";
    setDialogError(dialog.id, "");
    if (dialog.id === "confirm-dialog") {
      pendingDeletePlan = null;
    }
    if (dialog.id === "secret-dialog") {
      activeSecretDialogPlanName = null;
    }
  });
}

// ---------- CUSTOM BEAUTIFIED SELECT COMPONENT ----------

let activeSelectState = null;

function createChevronSvg() {
  return `
    <svg class="select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="6 9 12 15 18 9"></polyline>
    </svg>`;
}

function createCheckSvg() {
  return `
    <svg class="select-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>`;
}

function positionSelectMenu(trigger, menu) {
  const rect = trigger.getBoundingClientRect();
  const margin = 10;
  const gap = 6;
  const maxWidth = Math.min(440, window.innerWidth - margin * 2);
  menu.style.minWidth = `${Math.min(rect.width, maxWidth)}px`;
  menu.style.maxWidth = `${maxWidth}px`;

  const menuRect = menu.getBoundingClientRect();
  const menuHeight = menuRect.height || 200;
  const menuWidth = menuRect.width || rect.width;

  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  let top = rect.bottom + gap;
  if (spaceBelow < menuHeight + gap && spaceAbove > spaceBelow) {
    top = Math.max(margin, rect.top - menuHeight - gap);
  } else {
    top = Math.min(rect.bottom + gap, Math.max(margin, window.innerHeight - menuHeight - margin));
  }

  let left = rect.left;
  if (left + menuWidth > window.innerWidth - margin) {
    left = window.innerWidth - menuWidth - margin;
  }
  left = Math.max(margin, left);

  menu.style.top = `${Math.round(top)}px`;
  menu.style.left = `${Math.round(left)}px`;
}

function closeActiveSelectMenu(returnFocus = false) {
  if (!activeSelectState) return;
  const { trigger, menu } = activeSelectState;
  activeSelectState = null;
  trigger.setAttribute("aria-expanded", "false");
  menu.classList.remove("open");
  try {
    if (typeof menu.hidePopover === "function" && menu.matches(":popover-open")) {
      menu.hidePopover();
    }
  } catch {
    // Ignore popover hide errors
  }
  menu.remove();
  if (returnFocus) {
    trigger.focus();
  }
}

function syncCustomSelect(select) {
  if (!select) return;
  const wrapper = select.closest(".custom-select");
  const trigger = wrapper?.querySelector(":scope > .select-trigger");
  if (!trigger) return;
  const labelEl = trigger.querySelector(".select-trigger-label");
  const selectedOpt =
    select.selectedOptions?.[0] ||
    Array.from(select.options).find((opt) => opt.value === select.value) ||
    select.options[0];
  if (labelEl) {
    labelEl.textContent = selectedOpt ? selectedOpt.textContent.trim() : t("select.empty");
  }
  trigger.disabled = select.disabled || select.options.length === 0;
  const ariaLabel = select.getAttribute("aria-label");
  if (ariaLabel) {
    trigger.setAttribute("aria-label", ariaLabel);
  }
}

function openCustomSelectMenu(select, trigger) {
  if (select.disabled) return;
  if (activeSelectState?.select === select) {
    closeActiveSelectMenu(true);
    return;
  }
  closeActiveSelectMenu(false);

  const menu = document.createElement("div");
  menu.className = "select-popover";
  menu.setAttribute("role", "listbox");
  const supportsPopover = typeof menu.showPopover === "function";
  if (supportsPopover) {
    menu.setAttribute("popover", "manual");
  }

  const options = Array.from(select.options);
  let highlightedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === select.value && !o.disabled)
  );

  if (options.length === 0) {
    const empty = document.createElement("div");
    empty.className = "select-empty";
    empty.textContent = t("select.empty");
    menu.appendChild(empty);
  } else {
    options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "select-option";
      btn.setAttribute("role", "option");
      const isSelected = opt.value === select.value;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.dataset.optionIndex = String(idx);
      btn.disabled = opt.disabled;
      btn.innerHTML = `<span class="select-option-label">${esc(opt.textContent.trim())}</span>${createCheckSvg()}`;
      if (idx === highlightedIndex) {
        btn.classList.add("highlighted");
      }
      btn.addEventListener("pointerenter", () => {
        if (opt.disabled) return;
        setHighlight(idx);
      });
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (opt.disabled) return;
        const changed = select.value !== opt.value;
        select.value = opt.value;
        syncCustomSelect(select);
        closeActiveSelectMenu(true);
        if (changed) {
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
      menu.appendChild(btn);
    });
  }

  function setHighlight(nextIdx) {
    const btns = Array.from(menu.querySelectorAll(".select-option"));
    if (btns.length === 0) return;
    highlightedIndex = nextIdx;
    btns.forEach((b, i) => b.classList.toggle("highlighted", i === highlightedIndex));
    btns[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }

  function moveHighlight(delta) {
    if (options.length === 0) return;
    let idx = highlightedIndex;
    for (let step = 0; step < options.length; step += 1) {
      idx = (idx + delta + options.length) % options.length;
      if (!options[idx].disabled) {
        setHighlight(idx);
        return;
      }
    }
  }

  function commitHighlighted() {
    const opt = options[highlightedIndex];
    if (!opt || opt.disabled) return;
    const changed = select.value !== opt.value;
    select.value = opt.value;
    syncCustomSelect(select);
    closeActiveSelectMenu(true);
    if (changed) {
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  const host = select.closest("dialog") || document.body;
  host.appendChild(menu);
  if (supportsPopover) {
    try {
      menu.showPopover();
    } catch {
      // Fallback to fixed positioning
    }
  }
  positionSelectMenu(trigger, menu);
  requestAnimationFrame(() => {
    if (activeSelectState?.menu === menu) {
      positionSelectMenu(trigger, menu);
      menu.classList.add("open");
      const activeEl = menu.querySelector('.select-option[aria-selected="true"]');
      activeEl?.scrollIntoView({ block: "nearest" });
    }
  });

  trigger.setAttribute("aria-expanded", "true");
  activeSelectState = {
    select,
    trigger,
    menu,
    moveHighlight,
    setHighlight,
    commitHighlighted,
    optionsCount: options.length,
  };
}

function enhanceSelect(select) {
  if (!select || select.dataset.enhancedSelect === "1") {
    syncCustomSelect(select);
    return;
  }
  select.dataset.enhancedSelect = "1";
  select.classList.add("custom-select-native");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  const wrapper = document.createElement("div");
  wrapper.className = "custom-select";
  select.parentNode.insertBefore(wrapper, select);

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "select-trigger";
  trigger.setAttribute("role", "combobox");
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.innerHTML = `<span class="select-trigger-label"></span>${createChevronSvg()}`;
  wrapper.appendChild(trigger);
  wrapper.appendChild(select);

  trigger.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openCustomSelectMenu(select, trigger);
  });

  select.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });

  select.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openCustomSelectMenu(select, trigger);
  });

  trigger.addEventListener("keydown", (e) => {
    const isOpen = activeSelectState?.select === select;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) openCustomSelectMenu(select, trigger);
      else activeSelectState.moveHighlight(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) openCustomSelectMenu(select, trigger);
      else activeSelectState.moveHighlight(-1);
    } else if (e.key === "Home" && isOpen) {
      e.preventDefault();
      activeSelectState.setHighlight(0);
    } else if (e.key === "End" && isOpen) {
      e.preventDefault();
      activeSelectState.setHighlight(Math.max(0, activeSelectState.optionsCount - 1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (isOpen) activeSelectState.commitHighlighted();
      else openCustomSelectMenu(select, trigger);
    } else if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeActiveSelectMenu(true);
    } else if (e.key === "Tab" && isOpen) {
      closeActiveSelectMenu(false);
    }
  });

  select.addEventListener("focus", () => {
    trigger.focus();
  });

  select.addEventListener("change", () => {
    syncCustomSelect(select);
  });

  syncCustomSelect(select);
}

function syncAllCustomSelects(root = document) {
  for (const select of root.querySelectorAll("select")) {
    enhanceSelect(select);
  }
}

document.addEventListener("pointerdown", (e) => {
  if (!activeSelectState) return;
  const target = e.target;
  if (activeSelectState.menu.contains(target) || activeSelectState.trigger.contains(target)) {
    return;
  }
  closeActiveSelectMenu(false);
});

document.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape" && activeSelectState) {
      e.preventDefault();
      e.stopPropagation();
      closeActiveSelectMenu(true);
    }
  },
  true
);

window.addEventListener("resize", () => {
  if (activeSelectState) {
    positionSelectMenu(activeSelectState.trigger, activeSelectState.menu);
  }
});

window.addEventListener(
  "scroll",
  (e) => {
    if (!activeSelectState) return;
    if (activeSelectState.menu.contains(e.target)) return;
    closeActiveSelectMenu(false);
  },
  true
);

function switchSection(section) {
  if (!SECTION_KEYS[section]) return;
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

// ---------- Friendly Quota & Error Rendering ----------

function renderFriendlyQuotaBlock(
  quota,
  { secretAvailable, planId, planName, secretRef, showSetKeyButton = true }
) {
  const hasWindows = quota?.health?.windows && quota.health.windows.length > 0;
  if (hasWindows) {
    return `
      <div class="quota-block">
        ${quota.health.windows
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
          .join("")}
      </div>`;
  }

  const rawErr = quota?.remoteError || "";
  const isMissingKey =
    secretAvailable === false ||
    /keychain|secret|not found in the keychain|environment variable/i.test(rawErr);
  const isArkcli = /arkcli/i.test(rawErr);

  if (isMissingKey) {
    return `
      <div class="friendly-notice err">
        <div class="friendly-notice-row">
          <span class="friendly-notice-text">${esc(t("quota.friendlyMissingKey"))}</span>
          ${
            showSetKeyButton
              ? `<button type="button" class="btn sm primary" data-set-secret-plan="${esc(planId)}" data-set-secret-name="${esc(planName)}" data-set-secret-ref="${esc(secretRef || "")}">
                   ${esc(t("quota.setKeyNow"))}
                 </button>`
              : ""
          }
        </div>
        ${
          rawErr
            ? `<details class="tech-details">
                 <summary>${esc(t("quota.techDetails"))}</summary>
                 <div class="tech-details-body">${esc(rawErr)}</div>
               </details>`
            : ""
        }
      </div>`;
  }

  if (rawErr) {
    const friendlyText = isArkcli
      ? t("quota.friendlyArkcli")
      : t("quota.friendlyRemoteUnavailable");
    return `
      <div class="friendly-notice warn">
        <span class="friendly-notice-text">${esc(friendlyText)}</span>
        <details class="tech-details">
          <summary>${esc(t("quota.techDetails"))}</summary>
          <div class="tech-details-body">${esc(rawErr)}</div>
        </details>
      </div>`;
  }

  return `<p class="muted" style="margin: 0;">${esc(
    t("quota.cycleFallback", { cycle: quota?.resetCycle || "monthly" })
  )}</p>`;
}

// ---------- HOME ----------

function translateToolName(toolId) {
  const key = `cli.toolName.${toolId}`;
  const translated = t(key);
  return translated === key ? toolId : translated;
}

function renderOnboarding(data) {
  const container = document.getElementById("onboarding-card");
  renderOnboardingToggleUI();
  if (!data || onboardingPref === "hidden") {
    container.hidden = true;
    return;
  }

  const readyPlans = (data.quotas || []).filter(
    (q) => q.enabled !== false && q.secretStatus?.available
  );
  const missingKeyPlan = (data.quotas || []).find(
    (q) => q.enabled !== false && !q.secretStatus?.available
  );
  const installedCli = (data.tools || []).filter((tool) => tool.installed);
  const connectedPrimary = (data.primaryTools || []).filter((p) => p.mcpSynced);

  const step1Done = readyPlans.length > 0;
  const step2Done = installedCli.length > 0;
  const step3Done = connectedPrimary.length > 0;
  const doneCount = [step1Done, step2Done, step3Done].filter(Boolean).length;

  if (onboardingPref === "auto" && doneCount === 3) {
    container.hidden = true;
    return;
  }

  const step1ActionHtml = step1Done
    ? `<span class="badge ok">${esc(t("home.stepDone"))}</span>`
    : missingKeyPlan
      ? `<button type="button" class="btn sm primary" data-set-secret-plan="${esc(missingKeyPlan.subscriptionId)}" data-set-secret-name="${esc(missingKeyPlan.displayName)}" data-set-secret-ref="${esc(missingKeyPlan.secretRef || "")}">${esc(t("home.step1Action"))}</button>`
      : `<button type="button" class="btn sm primary" data-jump="plans">${esc(t("home.step1Action"))}</button>`;

  const step2ActionHtml = step2Done
    ? `<span class="badge ok">${esc(t("home.stepDone"))}</span>`
    : `<button type="button" class="btn sm primary" data-jump="cli">${esc(t("home.step2Action"))}</button>`;

  const step3ActionHtml = step3Done
    ? `<span class="badge ok">${esc(t("home.stepDone"))}</span>`
    : `<button type="button" class="btn sm secondary" data-jump="primary">${esc(t("home.step3Action"))}</button>`;

  container.innerHTML = `
    <div class="onboarding-head">
      <div>
        <h2>${esc(t("home.onboardingTitle", { done: doneCount, total: 3 }))}</h2>
        <p class="section-desc">${esc(t("home.onboardingSubtitle"))}</p>
      </div>
      <button type="button" class="btn sm ghost" id="btn-dismiss-onboarding">${esc(t("actions.dismiss"))}</button>
    </div>
    <div class="onboarding-steps">
      <div class="step-card ${step1Done ? "done" : ""}">
        <div class="step-head">
          <span class="step-num">${step1Done ? "✓" : "1"}</span>
          <span class="step-title">${esc(t("home.step1Title"))}</span>
        </div>
        <p class="step-desc">${esc(
          step1Done
            ? t("home.step1DescReady", { count: readyPlans.length })
            : t("home.step1DescTodo")
        )}</p>
        <div class="step-foot">${step1ActionHtml}</div>
      </div>

      <div class="step-card ${step2Done ? "done" : ""}">
        <div class="step-head">
          <span class="step-num">${step2Done ? "✓" : "2"}</span>
          <span class="step-title">${esc(t("home.step2Title"))}</span>
        </div>
        <p class="step-desc">${esc(
          step2Done
            ? t("home.step2DescReady", { count: installedCli.length })
            : t("home.step2DescTodo")
        )}</p>
        <div class="step-foot">${step2ActionHtml}</div>
      </div>

      <div class="step-card ${step3Done ? "done" : ""}">
        <div class="step-head">
          <span class="step-num">${step3Done ? "✓" : "3"}</span>
          <span class="step-title">${esc(t("home.step3Title"))}</span>
        </div>
        <p class="step-desc">${esc(
          step3Done
            ? t("home.step3DescReady", { count: connectedPrimary.length })
            : t("home.step3DescTodo")
        )}</p>
        <div class="step-foot">${step3ActionHtml}</div>
      </div>
    </div>`;
  container.hidden = false;
}

function renderHome(data) {
  if (!data) return;
  document.getElementById("sidebar-version").textContent = `v${data.version}`;
  updateServiceBadge();
  renderOnboarding(data);

  const quotas = data.quotas || [];
  const enabledPlansCount = quotas.filter((q) => q.enabled !== false).length;
  const pausedPlansCount = Math.max(0, quotas.length - enabledPlansCount);
  const installedCliCount = (data.tools || []).filter((tool) => tool.installed).length;
  const connectedPrimary = (data.primaryTools || []).filter((p) => p.mcpSynced);
  const activePrimary =
    connectedPrimary.find((p) => p.id === data.primaryTool?.name) || connectedPrimary[0] || null;
  const activePrimaryName = activePrimary
    ? t(`primary.client.${activePrimary.id}.name`)
    : t("home.kpi.primaryToolNone");
  const primarySub = !activePrimary
    ? t("home.kpi.primaryToolNoneSub")
    : connectedPrimary.length > 1
      ? t("home.kpi.primaryToolMoreSub", { count: connectedPrimary.length - 1 })
      : t("home.kpi.primaryToolConnectedSub");

  const kpis = [
    {
      label: t("home.kpi.availablePlans"),
      valueHtml: esc(fmtNumber(enabledPlansCount)),
      sub:
        pausedPlansCount > 0
          ? t("home.kpi.availablePlansSubPaused", {
              total: quotas.length,
              paused: pausedPlansCount,
            })
          : t("home.kpi.availablePlansSub"),
    },
    {
      label: t("home.kpi.cliTools"),
      valueHtml: esc(fmtNumber(installedCliCount)),
      sub:
        installedCliCount > 0
          ? t("home.kpi.cliToolsSubReady")
          : t("home.kpi.cliToolsSubEmpty"),
    },
    {
      label: t("home.kpi.primaryTool"),
      valueHtml: `
        <span class="kpi-primary-value ${activePrimary ? "" : "muted-value"}">
          ${renderPrimaryToolIcon(activePrimary?.id || null)}
          <span class="kpi-primary-name">${esc(activePrimaryName)}</span>
        </span>`,
      sub: primarySub,
    },
    {
      label: t("home.kpi.totalCalls"),
      valueHtml: esc(fmtNumber(data.totals.requests)),
      sub: t("home.kpi.totalCallsSub", {
        ok: fmtNumber(data.totals.succeeded),
        err: fmtNumber(data.totals.failed),
      }),
    },
  ];

  document.getElementById("home-kpis").innerHTML = kpis
    .map(
      (k) => `
      <div class="kpi-card">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-value">${k.valueHtml}</div>
        <div class="kpi-sub">${esc(k.sub)}</div>
      </div>`
    )
    .join("");

  const homeQuotasEl = document.getElementById("home-quotas");
  if (quotas.length === 0) {
    homeQuotasEl.innerHTML = `<div class="card"><p class="muted">${esc(t("plans.empty"))}</p></div>`;
  } else {
    homeQuotasEl.innerHTML = quotas
      .map((q) => {
        const badge =
          q.accuracy === "api_exact"
            ? `<span class="badge ok">${esc(t("quota.apiExact"))}</span>`
            : `<span class="badge">${esc(t("quota.localEstimated"))}</span>`;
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
              ${badge}
            </div>
            ${renderFriendlyQuotaBlock(q, {
              secretAvailable: q.secretStatus?.available,
              planId: q.subscriptionId,
              planName: q.displayName,
              secretRef: q.secretRef,
            })}
            <div class="muted">${localUsageHtml}</div>
          </article>`;
      })
      .join("");
  }

  renderRunsTable("home-recent-runs", data.recentRuns, true);
}

async function loadHome(forceRefreshQuota = false) {
  const seq = ++loadSeq.home;
  if (forceRefreshQuota) {
    await api("/api/quotas?refresh=1");
  }
  const data = await api("/api/overview");
  if (seq !== loadSeq.home) return;
  serviceOnline = true;
  cachedOverview = data;
  cachedPrimaryTools = data.primaryTools || cachedPrimaryTools;
  cachedQuotasMap = new Map((data.quotas || []).map((q) => [q.subscriptionId, q]));
  renderHome(data);
}

// ---------- PLANS & QUOTAS ----------

function renderPlans() {
  if (!cachedPlansLoaded) return;
  const container = document.getElementById("plans-list");

  if (cachedPlans.length === 0) {
    container.innerHTML = `<div class="card"><p class="muted">${esc(t("plans.empty"))}</p></div>`;
    return;
  }

  container.innerHTML = cachedPlans
    .map((plan) => {
      const quota = cachedQuotasMap.get(plan.id);
      const statusBadge = !plan.enabled
        ? `<span class="badge">${esc(t("plans.badge.disabled"))}</span>`
        : plan.secretStatus.available
          ? `<span class="badge ok">${esc(t("plans.badge.ready"))}</span>`
          : `<span class="badge err">${esc(t("plans.badge.missingKey"))}</span>`;

      const modelsHtml = (plan.models || [])
        .map((m) => {
          const caps = (m.capabilities || []).map(translateCapability).join(" · ");
          return `<span class="badge">${esc(m.id)}${caps ? ` (${esc(caps)})` : ""}</span>`;
        })
        .join("");

      const quotaBlock = quota
        ? renderFriendlyQuotaBlock(quota, {
            secretAvailable: plan.secretStatus.available,
            planId: plan.id,
            planName: plan.display_name,
            secretRef: plan.auth.secret_ref,
            showSetKeyButton: false,
          })
        : !plan.secretStatus.available
          ? renderFriendlyQuotaBlock(null, {
              secretAvailable: false,
              planId: plan.id,
              planName: plan.display_name,
              secretRef: plan.auth.secret_ref,
              showSetKeyButton: false,
            })
          : "";

      const localUsageHtml = quota
        ? `<div class="muted">${t("quota.localUsage", {
            reqs: esc(fmtNumber(quota.localUsage.requests)),
            tokens: esc(fmtNumber(quota.localUsage.totalTokens)),
            imgs: esc(fmtNumber(quota.localUsage.generatedImages)),
          })}</div>`
        : "";

      const testRes = providerTestResults.get(plan.id);
      const testBadgeHtml = testRes
        ? testRes.ok
          ? `<div class="test-result-pill ok">${esc(
              typeof testRes.modelCount === "number" && testRes.modelCount > 0
                ? t("plans.testOkWithModels", { ms: testRes.latencyMs, count: testRes.modelCount })
                : t("plans.testOk", { ms: testRes.latencyMs })
            )}</div>`
          : `<div class="test-result-pill err">${esc(
              t("plans.testFail", { error: testRes.error || "Error" })
            )}</div>`
        : "";

      return `
        <article class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(plan.display_name)}</h3>
              <div class="card-id">${esc(translateProvider(plan.provider_type))} · ${esc(
                t("plans.modelsCount", { count: (plan.models || []).length })
              )}</div>
            </div>
            ${statusBadge}
          </div>
          ${quotaBlock}
          ${testBadgeHtml}
          ${localUsageHtml}
          <div class="model-list">${modelsHtml}</div>
          <div class="card-actions">
            <button type="button" class="btn sm ${plan.secretStatus.available ? "secondary" : "primary"}"
              data-set-secret-plan="${esc(plan.id)}"
              data-set-secret-name="${esc(plan.display_name)}"
              data-set-secret-ref="${esc(plan.auth.secret_ref)}">
              ${esc(plan.secretStatus.available ? t("plans.updateKeyBtn") : t("plans.setKeyBtn"))}
            </button>
            <button type="button" class="btn sm secondary" data-test-plan="${esc(plan.id)}" ${
              plan.secretStatus.available ? "" : "disabled"
            }>${esc(t("plans.testBtn"))}</button>
            <button type="button" class="btn sm secondary" data-edit-plan="${esc(plan.id)}">${esc(
              t("actions.edit")
            )}</button>
            <button type="button" class="btn sm secondary" data-toggle-plan="${esc(plan.id)}">
              ${esc(plan.enabled ? t("actions.disable") : t("actions.enable"))}
            </button>
            <button type="button" class="btn sm danger" data-delete-plan="${esc(plan.id)}">${esc(
              t("actions.delete")
            )}</button>
          </div>
        </article>`;
    })
    .join("");
}

async function loadPlans(forceRefreshQuota = false) {
  const seq = ++loadSeq.plans;
  const [subsData, quotasData] = await Promise.all([
    api("/api/subscriptions"),
    api(forceRefreshQuota ? "/api/quotas?refresh=1" : "/api/quotas"),
  ]);
  if (seq !== loadSeq.plans) return;
  cachedPlans = subsData.subscriptions;
  cachedPlansLoaded = true;
  cachedQuotasMap = new Map((quotasData.quotas || []).map((q) => [q.subscriptionId, q]));
  renderPlans();
}

// ---------- PRIMARY TOOLS ----------

function renderPrimaryTools(list = cachedPrimaryTools) {
  const container = document.getElementById("primary-tools-grid");
  if (!list || list.length === 0) return;

  container.innerHTML = list
    .map((item) => {
      const name = t(`primary.client.${item.id}.name`);
      const desc = t(`primary.client.${item.id}.desc`);
      const statusBadge = item.mcpSynced
        ? `<span class="badge ok">${esc(t("primary.statusConnected"))}</span>`
        : `<span class="badge">${esc(t("primary.statusNotConnected"))}</span>`;

      const tags = [];
      if (item.mcpSynced && item.transport) {
        tags.push(
          `<span class="badge accent">${esc(
            t(item.transport === "http" ? "primary.modeTagHttp" : "primary.modeTagStdio")
          )}</span>`
        );
      }
      if (item.skillSynced) {
        tags.push(`<span class="badge ok">${esc(t("primary.skillReady"))}</span>`);
      }

      const actionsHtml = item.mcpSynced
        ? `
          <button type="button" class="btn sm secondary" data-sync-primary="${esc(item.id)}" data-sync-mode="reconnect">
            ${esc(t("primary.reconnectBtn"))}
          </button>
          <button type="button" class="btn sm danger" data-disconnect-primary="${esc(item.id)}">
            ${esc(t("primary.disconnectBtn"))}
          </button>`
        : `
          <button type="button" class="btn sm primary" data-sync-primary="${esc(item.id)}" data-sync-mode="connect">
            ${esc(t("primary.connectBtn"))}
          </button>`;

      return `
        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              <div class="client-avatar" aria-hidden="true">${renderPrimaryToolIcon(item.id)}</div>
              <div>
                <h3 class="card-title">${esc(name)}</h3>
                ${tags.length ? `<div class="inline-actions" style="margin-top: 4px;">${tags.join("")}</div>` : ""}
              </div>
            </div>
            ${statusBadge}
          </div>
          <p class="muted" style="margin: 0;">${esc(desc)}</p>
          <div class="card-meta-list">
            <div>${esc(t("primary.configLabel"))} <code>${esc(item.mcpConfigPath)}</code></div>
          </div>
          <div class="card-actions">${actionsHtml}</div>
        </article>`;
    })
    .join("");
}

async function loadPrimaryTools() {
  const seq = ++loadSeq.primary;
  const data = await api("/api/primary-tools");
  if (seq !== loadSeq.primary) return;
  cachedPrimaryTools = data.primaryTools || [];
  renderPrimaryTools(cachedPrimaryTools);
}

// ---------- LOCAL TOOLS (cc-switch style one-click provider switching) ----------

function isDirectModeCompatible(plan, tool) {
  const toolProtocols = tool?.supportedProtocols || [];
  if (toolProtocols.length === 0) return true;
  return toolProtocols.some((p) => Boolean(plan?.endpoints?.[p]));
}

function renderCliTools(toolsData = cachedToolsData) {
  if (!toolsData) return;
  const tools = toolsData.tools || [];
  const staticProfiles = toolsData.staticProfiles || {};
  const tabsEl = document.getElementById("cli-tool-tabs");
  const headerEl = document.getElementById("cli-tool-header");
  const gridEl = document.getElementById("cli-providers-grid");
  if (!tabsEl || !headerEl || !gridEl) return;

  if (tools.length === 0) {
    tabsEl.innerHTML = "";
    headerEl.innerHTML = "";
    gridEl.innerHTML = "";
    return;
  }

  if (!tools.some((tool) => tool.id === activeCliToolId)) {
    activeCliToolId = (tools.find((tItem) => tItem.installed) || tools[0]).id;
  }

  // 1. Render tool switcher tabs
  tabsEl.innerHTML = tools
    .map((tool) => {
      const isSelected = tool.id === activeCliToolId;
      const isActiveLoa = Boolean(staticProfiles[tool.id]);
      const dotCls = isActiveLoa ? "active" : tool.installed ? "installed" : "";
      return `
        <button type="button" class="tool-tab" role="tab" aria-selected="${isSelected ? "true" : "false"}" data-cli-tool-tab="${esc(tool.id)}">
          <span class="tool-tab-dot ${dotCls}" aria-hidden="true"></span>
          <span>${esc(translateToolName(tool.id))}</span>
        </button>`;
    })
    .join("");

  const currentTool = tools.find((tool) => tool.id === activeCliToolId) || tools[0];
  const activeProfile = staticProfiles[currentTool.id] || null;
  const descKey = `cli.desc.${currentTool.id}`;
  const descText = t(descKey) === descKey ? "" : t(descKey);
  const installBadge = currentTool.installed
    ? `<span class="badge ok">${esc(t("cli.badge.installed"))}${currentTool.version ? ` · ${esc(currentTool.version)}` : ""}</span>`
    : `<span class="badge">${esc(t("cli.badge.notFound"))}</span>`;
  const activeBadge = activeProfile
    ? `<span class="badge accent">${esc(t("cli.badge.usingLoa"))}</span>`
    : `<span class="badge">${esc(t("cli.badge.native"))}</span>`;

  const activeProviderObj = activeProfile
    ? cachedPlans.find((p) => p.id === activeProfile.subscriptionId)
    : null;
  const activeSummaryHtml = activeProfile
    ? `<div class="friendly-notice">
         <span class="friendly-notice-text">${esc(
           t("cli.activeSummary", {
             provider: activeProviderObj?.display_name || activeProfile.subscriptionId,
             model: activeProfile.modelId,
             mode: t(activeProfile.mode === "direct" ? "cli.modeDirect" : "cli.modeGateway"),
           })
         )}</span>
         <div class="card-meta-list">
           <div>${esc(t("cli.configLabel"))} <code>${esc(activeProfile.targetConfigPath)}</code></div>
         </div>
       </div>`
    : `<p class="muted" style="margin: 0;">${esc(t("cli.noOverride"))}</p>`;

  // 2. Render active tool toolbar & switch mode control
  headerEl.innerHTML = `
    <div class="tool-active-banner-top">
      <div>
        <div class="tool-active-banner-title">
          <h2>${esc(translateToolName(currentTool.id))}</h2>
          ${installBadge}
          ${activeBadge}
        </div>
        ${descText ? `<p class="muted" style="margin: 4px 0 0;">${esc(descText)}</p>` : ""}
        <div class="card-meta-list" style="margin-top: 6px;">
          ${
            currentTool.binaryPath
              ? `<div>${esc(t("cli.binaryLabel"))} <code>${esc(currentTool.binaryPath)}</code></div>`
              : `<div>${esc(t("cli.notDetected"))}</div>`
          }
        </div>
      </div>
      <div class="inline-actions">
        <button type="button" class="btn sm secondary" id="btn-preview-tool-config" data-preview-tool="${esc(currentTool.id)}">
          ${esc(t("cli.previewConfigBtn"))}
        </button>
        ${
          activeProfile
            ? `<button type="button" class="btn sm danger" id="btn-restore-active-tool" data-restore-switch="${esc(currentTool.id)}">
                 ${esc(t("cli.restoreBtn"))}
               </button>`
            : ""
        }
      </div>
    </div>
    ${activeSummaryHtml}
    <div class="tool-active-banner-bottom">
      <div class="inline-actions">
        <span class="mode-picker-label">${esc(t("cli.modeLabel"))}</span>
        <div class="segmented" id="cli-mode-segmented">
          <button type="button" class="seg-btn ${selectedCliSwitchMode === "gateway" ? "active" : ""}" data-cli-switch-mode="gateway">${esc(t("cli.modeGateway"))}</button>
          <button type="button" class="seg-btn ${selectedCliSwitchMode === "direct" ? "active" : ""}" data-cli-switch-mode="direct">${esc(t("cli.modeDirect"))}</button>
        </div>
      </div>
      <span class="muted">${esc(
        t(selectedCliSwitchMode === "direct" ? "cli.modeHelpDirect" : "cli.modeHelpGateway")
      )}</span>
    </div>`;

  // 3. Render one-click provider switch cards
  if (!cachedPlans || cachedPlans.length === 0) {
    gridEl.innerHTML = `
      <div class="card">
        <p class="muted" style="margin: 0;">${esc(t("cli.noProviders"))}</p>
        <div class="card-actions">
          <button type="button" class="btn sm primary" data-jump="plans">${esc(t("cli.goAddProvider"))}</button>
        </div>
      </div>`;
    return;
  }

  gridEl.innerHTML = cachedPlans
    .map((plan) => {
      const isCurrentProvider = activeProfile?.subscriptionId === plan.id;
      const compatModels = (plan.models || []).filter(
        (m) => m.capabilities.includes("coding") || m.capabilities.includes("text")
      );
      const selectedModelId =
        isCurrentProvider && compatModels.some((m) => m.id === activeProfile.modelId)
          ? activeProfile.modelId
          : compatModels[0]?.id || "";
      const directCompatible = isDirectModeCompatible(plan, currentTool);
      const directBlocked = selectedCliSwitchMode === "direct" && !directCompatible;
      const keyReady = Boolean(plan.secretStatus?.available);
      const canActivate = plan.enabled && keyReady && compatModels.length > 0 && !directBlocked;
      const exactActiveMatch =
        isCurrentProvider &&
        activeProfile.modelId === selectedModelId &&
        activeProfile.mode === selectedCliSwitchMode;

      const statusBadge = isCurrentProvider
        ? `<span class="badge accent">${esc(t("cli.providerCard.activeBadge"))}</span>`
        : !plan.enabled
          ? `<span class="badge">${esc(t("plans.badge.disabled"))}</span>`
          : keyReady
            ? `<span class="badge ok">${esc(t("plans.badge.ready"))}</span>`
            : `<span class="badge err">${esc(t("plans.badge.missingKey"))}</span>`;

      const modelSelectHtml =
        compatModels.length > 0
          ? `<div class="card-model-picker">
               <label>${esc(t("cli.providerCard.modelLabel"))}</label>
               <select data-cli-model-select="${esc(plan.id)}">
                 ${compatModels
                   .map(
                     (m) =>
                       `<option value="${esc(m.id)}" ${m.id === selectedModelId ? "selected" : ""}>${esc(m.id)}${m.alias ? ` (${esc(m.alias)})` : ""}</option>`
                   )
                   .join("")}
               </select>
             </div>`
          : `<p class="muted" style="margin: 0;">${esc(t("cli.providerCard.noCompatModels"))}</p>`;

      const warningHtml = directBlocked
        ? `<div class="friendly-notice warn">
             <span class="friendly-notice-text">${esc(
               t("cli.providerCard.directUnsupported", {
                 protocol: (currentTool.supportedProtocols || []).join(" / "),
               })
             )}</span>
           </div>`
        : "";

      const actionBtnHtml = !keyReady
        ? `<button type="button" class="btn sm primary"
             data-set-secret-plan="${esc(plan.id)}"
             data-set-secret-name="${esc(plan.display_name)}"
             data-set-secret-ref="${esc(plan.auth.secret_ref)}">
             ${esc(t("plans.setKeyBtn"))}
           </button>`
        : `<button type="button" class="btn sm ${exactActiveMatch ? "secondary" : "primary"}"
             data-activate-cli-provider="${esc(plan.id)}"
             data-activate-tool="${esc(currentTool.id)}"
             ${canActivate ? "" : "disabled"}>
             ${esc(
               exactActiveMatch
                 ? t("cli.providerCard.activeBtn")
                 : isCurrentProvider
                   ? t("cli.providerCard.reapplyBtn")
                   : t("cli.providerCard.applyBtn")
             )}
           </button>`;

      return `
        <article class="card provider-switch-card ${isCurrentProvider ? "active-provider" : ""}" data-cli-provider-card="${esc(plan.id)}">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(plan.display_name)}</h3>
              <div class="card-id">${esc(translateProvider(plan.provider_type))} · ${esc(plan.id)}</div>
            </div>
            ${statusBadge}
          </div>
          ${modelSelectHtml}
          ${warningHtml}
          <div class="card-actions">
            ${actionBtnHtml}
          </div>
        </article>`;
    })
    .join("");

  syncAllCustomSelects(gridEl);
}

async function loadCliTools() {
  const seq = ++loadSeq.cli;
  const [toolsData, subsData] = await Promise.all([api("/api/tools"), api("/api/subscriptions")]);
  if (seq !== loadSeq.cli) return;
  cachedPlans = subsData.subscriptions;
  cachedPlansLoaded = true;
  cachedToolsData = toolsData;
  const activeProfile = toolsData.staticProfiles?.[activeCliToolId];
  if (activeProfile?.mode === "direct" || activeProfile?.mode === "gateway") {
    selectedCliSwitchMode = activeProfile.mode;
  }
  renderCliTools(toolsData);
}

// ---------- ACTIVITY ----------

function renderRunsTable(tbodyId, runs, compact) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  if (!runs || runs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${compact ? 7 : 8}" class="muted">${esc(
      t("table.emptyRuns")
    )}</td></tr>`;
    return;
  }

  const lblTaskId = esc(t("table.taskId"));
  const lblTime = esc(t("table.time"));
  const lblTool = esc(t("table.tool"));
  const lblPlanModel = esc(t("table.planModel"));
  const lblStatus = esc(t("table.status"));
  const lblChanged = esc(t("table.changedFiles"));
  const lblTokens = esc(t("table.tokens"));
  const lblDuration = esc(t("table.duration"));
  const lblAction = esc(t("table.action"));
  const lblLog = esc(t("table.log"));

  tbody.innerHTML = runs
    .map((r) => {
      const statusCls = r.status === "succeeded" ? "ok" : r.status === "timed_out" ? "warn" : "err";
      const statusText = translateStatus(r.status);
      if (compact) {
        return `
          <tr>
            <th data-label="${lblTaskId}"><code>${esc(r.runId)}</code></th>
            <td data-label="${lblTool}">${esc(r.tool)}</td>
            <td data-label="${lblPlanModel}"><span>${esc(r.subscription)} / <code>${esc(r.model)}</code></span></td>
            <td data-label="${lblStatus}"><span class="badge ${statusCls}">${esc(statusText)}</span></td>
            <td data-label="${lblTokens}">${esc(fmtNumber(r.totalTokens))}</td>
            <td data-label="${lblDuration}">${esc(fmtDuration(r.durationMs))}</td>
            <td data-label="${lblAction}"><button type="button" class="btn sm ghost" data-view-log="${esc(r.runId)}">${esc(t("actions.log"))}</button></td>
          </tr>`;
      }
      return `
        <tr>
          <th data-label="${lblTaskId}"><code>${esc(r.runId)}</code></th>
          <td data-label="${lblTime}">${esc(fmtTime(r.timestamp))}</td>
          <td data-label="${lblTool}">${esc(r.tool)}</td>
          <td data-label="${lblPlanModel}"><span>${esc(r.subscription)} / <code>${esc(r.model)}</code></span></td>
          <td data-label="${lblStatus}"><span class="badge ${statusCls}">${esc(statusText)}</span></td>
          <td data-label="${lblChanged}">${r.changedFiles?.length ? esc(r.changedFiles.join(", ")) : "-"}</td>
          <td data-label="${lblTokens}">${esc(fmtNumber(r.totalTokens))}</td>
          <td data-label="${lblLog}"><button type="button" class="btn sm ghost" data-view-log="${esc(r.runId)}">${esc(t("actions.viewLog"))}</button></td>
        </tr>`;
    })
    .join("");
}

function renderUsageTable(usageData) {
  if (!usageData) return;
  const usageBody = document.getElementById("usage-table-body");
  if (!usageBody) return;
  const records = usageData.records || [];
  document.getElementById("activity-usage-count").textContent = String(records.length);

  if (records.length === 0) {
    usageBody.innerHTML = `<tr><td colspan="7" class="muted">${esc(t("table.emptyUsage"))}</td></tr>`;
    return;
  }

  const lblTime = esc(t("table.time"));
  const lblSource = esc(t("table.source"));
  const lblPlan = esc(t("table.plan"));
  const lblModel = esc(t("table.model"));
  const lblStatus = esc(t("table.status"));
  const lblUsage = esc(t("table.usage"));
  const lblLatency = esc(t("table.latency"));

  usageBody.innerHTML = records
    .map(
      (r) => `
      <tr>
        <td data-label="${lblTime}">${esc(fmtTime(r.timestamp))}</td>
        <td data-label="${lblSource}"><span class="badge">${esc(translateSource(r.kind))}</span></td>
        <td data-label="${lblPlan}">${esc(r.subscriptionId)}</td>
        <td data-label="${lblModel}"><code>${esc(r.modelId)}</code></td>
        <td data-label="${lblStatus}"><span class="badge ${r.status === "ok" ? "ok" : "err"}">${esc(translateStatus(r.status))}</span></td>
        <td data-label="${lblUsage}">${esc(fmtNumber(r.totalTokens))}${r.generatedImages ? esc(t("table.imgSuffix", { count: r.generatedImages })) : ""}</td>
        <td data-label="${lblLatency}">${esc(fmtDuration(r.latencyMs))}</td>
      </tr>`
    )
    .join("");
}

function switchActivityTab(tab) {
  activeActivityTab = tab;
  for (const btn of document.querySelectorAll("[data-activity-tab]")) {
    const isCurrent = btn.getAttribute("data-activity-tab") === tab;
    btn.classList.toggle("active", isCurrent);
    btn.setAttribute("aria-selected", isCurrent ? "true" : "false");
  }
  document.getElementById("activity-panel-runs").hidden = tab !== "runs";
  document.getElementById("activity-panel-usage").hidden = tab !== "usage";
}

async function loadActivity() {
  const seq = ++loadSeq.activity;
  const [runsData, usageData] = await Promise.all([
    api("/api/runs?limit=50"),
    api("/api/usage?limit=50"),
  ]);
  if (seq !== loadSeq.activity) return;
  cachedRunsData = runsData;
  cachedUsageData = usageData;
  document.getElementById("activity-runs-count").textContent = String((runsData.runs || []).length);
  renderRunsTable("runs-table-body", runsData.runs, false);
  renderUsageTable(usageData);
}

// ---------- ROUTING TEST ----------

function renderRoutingResult(state) {
  if (!state) return;
  const resultBox = document.getElementById("routing-result");
  if (state.error) {
    resultBox.innerHTML = `
      <div class="card">
        <div class="card-head">
          <span class="badge err">${esc(t("routing.noRoute"))}</span>
        </div>
        <p class="muted" style="margin: 0;">${esc(t("routing.noRouteFriendly"))}</p>
        <details class="tech-details">
          <summary>${esc(t("quota.techDetails"))}</summary>
          <div class="tech-details-body">${esc(state.error)}</div>
        </details>
      </div>`;
    return;
  }

  resultBox.innerHTML = state.decision.candidates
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
}

async function evaluateRouting() {
  const seq = ++loadSeq.routing;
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
    if (seq !== loadSeq.routing) return;
    if (decision.error || !Array.isArray(decision.candidates) || decision.candidates.length === 0) {
      cachedRoutingState = { error: decision.error || t("routing.noRoute") };
    } else {
      cachedRoutingState = { decision };
    }
    renderRoutingResult(cachedRoutingState);
  } catch (err) {
    if (seq !== loadSeq.routing) return;
    cachedRoutingState = { error: err.message };
    renderRoutingResult(cachedRoutingState);
  }
}

// ---------- SETTINGS ----------

function renderSettings(data = cachedSystemData) {
  renderOnboardingToggleUI();
  updateServiceBadge();
  if (!data) return;

  const summaryItems = [
    [t("settings.kv.version"), `v${data.version}`],
    [t("settings.kv.status"), t(serviceOnline ? "service.online" : "service.offline")],
    [t("settings.kv.uptime"), t("settings.kv.uptimeValue", { sec: data.uptimeSec, pid: data.pid })],
  ];

  const techItems = [
    [t("settings.kv.runtime"), `Node ${data.nodeVersion} (${data.platform}/${data.arch})`],
    [t("settings.kv.serviceUrl"), data.baseUrl],
    [t("settings.kv.mcpHttp"), data.mcpHttpUrl],
  ];
  if (cachedOverview?.configPath) {
    techItems.push([t("settings.kv.configPath"), cachedOverview.configPath]);
  }
  if (cachedOverview?.ledgerPath) {
    techItems.push([t("settings.kv.ledgerPath"), cachedOverview.ledgerPath]);
  }

  const renderGrid = (items) =>
    items
      .map(
        ([k, v]) => `
        <div class="kv-item">
          <div class="k">${esc(k)}</div>
          <div class="v">${esc(v)}</div>
        </div>`
      )
      .join("");

  document.getElementById("settings-summary-grid").innerHTML = renderGrid(summaryItems);
  document.getElementById("settings-tech-grid").innerHTML = renderGrid(techItems);
}

async function loadSettings() {
  const seq = ++loadSeq.settings;
  const data = await api("/api/system");
  if (seq !== loadSeq.settings) return;
  cachedSystemData = data;
  renderSettings(data);
}

// ---------- VISUAL MODEL EDITOR IN PLAN DIALOG ----------

function renderModelRows() {
  const container = document.getElementById("model-rows-container");
  if (!container) return;

  container.innerHTML = planEditorModels
    .map((m, idx) => {
      const caps = new Set(m.capabilities || []);
      const protoOptions = ALL_PROTOCOLS.map(
        (p) =>
          `<option value="${p}" ${m.preferred_protocol === p ? "selected" : ""}>${p}</option>`
      ).join("");
      const capChecks = ALL_CAPABILITIES.map(
        (cap) => `
          <label class="cap-check">
            <input type="checkbox" name="model_${idx}_cap_${cap}" data-model-cap="${cap}" ${caps.has(cap) ? "checked" : ""}>
            <span>${esc(translateCapability(cap))}</span>
          </label>`
      ).join("");

      return `
        <div class="model-row" data-model-index="${idx}">
          <div class="model-row-grid">
            <label class="field">
              <span>${esc(t("dialog.plan.modelId"))}</span>
              <input type="text" name="model_${idx}_id" data-model-field="id" value="${esc(m.id || "")}" placeholder="gpt-4.1" required>
            </label>
            <label class="field">
              <span>${esc(t("dialog.plan.modelAlias"))}</span>
              <input type="text" name="model_${idx}_alias" data-model-field="alias" value="${esc(m.alias || "")}" placeholder="gpt41">
            </label>
            <label class="field">
              <span>${esc(t("dialog.plan.modelProtocol"))}</span>
              <select name="model_${idx}_protocol" data-model-field="preferred_protocol">${protoOptions}</select>
            </label>
            <label class="field">
              <span>${esc(t("dialog.plan.modelContext"))}</span>
              <input type="number" name="model_${idx}_context" data-model-field="context_window" value="${esc(m.context_window || "")}" min="1024" step="1024" placeholder="128000">
            </label>
            <button type="button" class="btn sm danger" data-remove-model-row="${idx}" ${
              planEditorModels.length <= 1 ? "disabled" : ""
            }>${esc(t("dialog.plan.removeModel"))}</button>
          </div>
          <div class="model-row-caps">${capChecks}</div>
        </div>`;
    })
    .join("");
  syncAllCustomSelects(container);
}

function readModelRowsFromDom() {
  const rows = document.querySelectorAll("#model-rows-container .model-row");
  const result = [];
  rows.forEach((row, idx) => {
    const prev = planEditorModels[idx] || {};
    const id = row.querySelector('[data-model-field="id"]').value.trim();
    const alias = row.querySelector('[data-model-field="alias"]').value.trim();
    const protocol = row.querySelector('[data-model-field="preferred_protocol"]').value;
    const ctxRaw = row.querySelector('[data-model-field="context_window"]').value.trim();
    const capabilities = Array.from(row.querySelectorAll("[data-model-cap]:checked")).map((el) =>
      el.getAttribute("data-model-cap")
    );
    const model = {
      ...prev,
      id,
      capabilities,
      preferred_protocol: protocol,
    };
    if (alias) model.alias = alias;
    else delete model.alias;
    const ctxNum = Number(ctxRaw);
    if (ctxRaw && Number.isFinite(ctxNum) && ctxNum > 0) {
      model.context_window = Math.trunc(ctxNum);
    } else {
      delete model.context_window;
    }
    result.push(model);
  });
  return result;
}

function setPlanJsonMode(enabled) {
  const toggleBtn = document.getElementById("btn-toggle-models-json");
  const addBtn = document.getElementById("btn-add-model-row");
  const rowsEl = document.getElementById("model-rows-container");
  const jsonWrap = document.getElementById("models-json-wrapper");
  const jsonInput = document.getElementById("models-json-input");

  if (enabled) {
    planEditorModels = readModelRowsFromDom();
    jsonInput.value = JSON.stringify(planEditorModels, null, 2);
    planJsonMode = true;
    rowsEl.hidden = true;
    jsonWrap.hidden = false;
    addBtn.hidden = true;
    toggleBtn.textContent = t("dialog.plan.switchToVisual");
  } else {
    try {
      const parsed = JSON.parse(jsonInput.value || "[]");
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error(t("error.invalidModelsJson"));
      }
      planEditorModels = parsed;
      setDialogError("plan-dialog", "");
    } catch (err) {
      setDialogError("plan-dialog", `${t("error.invalidModelsJson")} (${err.message})`);
      return;
    }
    planJsonMode = false;
    rowsEl.hidden = false;
    jsonWrap.hidden = true;
    addBtn.hidden = false;
    toggleBtn.textContent = t("dialog.plan.switchToJson");
    renderModelRows();
  }
}

function applyPlanPreset(presetKey) {
  const preset = PLAN_PRESETS[presetKey];
  if (!preset) return;
  const form = document.getElementById("plan-form");
  form.elements["display_name"].value = preset.display_name;
  form.elements["id"].value = preset.id;
  form.elements["provider_type"].value = preset.provider_type;
  form.elements["endpoint_openai"].value = preset.endpoint_openai || "";
  form.elements["endpoint_anthropic"].value = preset.endpoint_anthropic || "";
  form.elements["endpoint_image_gen"].value = preset.endpoint_image_gen || "";
  form.elements["secret_ref"].value = `keychain:loa/${preset.id}`;
  form.elements["quota_source"].value = preset.quota_source;
  activePlanPresetExtra = preset.quota_extra ? { ...preset.quota_extra } : null;
  planEditorModels = preset.models.map((m) => ({
    ...m,
    capabilities: [...m.capabilities],
  }));
  if (planJsonMode) {
    document.getElementById("models-json-input").value = JSON.stringify(planEditorModels, null, 2);
  } else {
    renderModelRows();
  }
  syncAllCustomSelects(form);
  setDialogError("plan-dialog", "");
}

function openSecretDialogForPlan({ planId, planName, secretRef }) {
  const form = document.getElementById("secret-form");
  form.reset();
  const { service, account } = parseKeychainRef(secretRef, planId);
  form.elements["account"].value = account || "";
  form.elements["service"].value = service || "loa";
  activeSecretDialogPlanName = planName || planId || null;
  document.getElementById("secret-dialog-title").textContent = activeSecretDialogPlanName
    ? t("dialog.secret.titleForPlan", { name: activeSecretDialogPlanName })
    : t("dialog.secret.title");
  document.getElementById("secret-advanced-details").open = !account;
  setDialogError("secret-dialog", "");
  document.getElementById("secret-dialog").showModal();
}

// ---------- SECTION REFRESH & RE-RENDER ----------

async function refreshSection(section) {
  try {
    if (section === "home") await loadHome(false);
    else if (section === "plans") await loadPlans(false);
    else if (section === "primary") await loadPrimaryTools();
    else if (section === "cli") await loadCliTools();
    else if (section === "activity") await loadActivity();
    else if (section === "settings") await loadSettings();
    else if (section === "routing") await evaluateRouting();
  } catch (err) {
    showToast(err.message, "err");
  }
}

function renderDesktopStatusUI() {
  if (!IS_TAURI || !cachedDesktopStatus) return;
  const autoBtn = document.getElementById("btn-toggle-autostart");
  if (autoBtn) {
    if (cachedDesktopStatus.unavailable) {
      autoBtn.textContent = t("settings.autostartUnavailable");
      autoBtn.disabled = true;
    } else {
      autoBtn.disabled = false;
      autoBtn.textContent = t(
        cachedDesktopStatus.autostartEnabled ? "settings.autostartOn" : "settings.autostartOff"
      );
      autoBtn.className = cachedDesktopStatus.autostartEnabled ? "btn primary" : "btn secondary";
    }
  }
}

function renderLogDialog(data) {
  if (!data) return;
  const run = data.run || null;
  document.getElementById("log-dialog-title").textContent = t("dialog.log.titleForRun", {
    runId: data.runId,
  });

  const summaryGrid = document.getElementById("log-dialog-summary-grid");
  if (summaryGrid) {
    if (run) {
      const statusText = `${translateStatus(run.status)}${
        run.exitCode !== null && run.exitCode !== undefined ? ` (exit ${run.exitCode})` : ""
      }`;
      const kvItems = [
        [t("dialog.log.metaTool"), translateToolName(run.tool)],
        [t("dialog.log.metaProvider"), `${run.subscription} / ${run.model}`],
        [t("dialog.log.metaStatus"), statusText],
        [t("dialog.log.metaMetrics"), `${fmtDuration(run.durationMs)} · ${fmtNumber(run.totalTokens)} tokens`],
        [t("dialog.log.metaCwd"), run.cwd || "-"],
        [
          t("dialog.log.metaFiles"),
          Array.isArray(run.changedFiles) && run.changedFiles.length > 0
            ? run.changedFiles.join(", ")
            : "-",
        ],
      ];
      if (run.promptPreview) {
        kvItems.push([t("dialog.log.metaPrompt"), run.promptPreview]);
      }
      summaryGrid.innerHTML = kvItems
        .map(
          ([k, v]) => `
            <div class="kv-item">
              <div class="k">${esc(k)}</div>
              <div class="v">${esc(v)}</div>
            </div>`
        )
        .join("");
      summaryGrid.hidden = false;
    } else {
      summaryGrid.innerHTML = "";
      summaryGrid.hidden = true;
    }
  }

  const noticeEl = document.getElementById("log-dialog-notice");
  if (noticeEl) {
    if (data.logAvailable === false) {
      noticeEl.textContent = t("dialog.log.missingNotice", {
        reason: data.logError || "ENOENT",
      });
      noticeEl.hidden = false;
    } else {
      noticeEl.textContent = "";
      noticeEl.hidden = true;
    }
  }

  document.getElementById("log-dialog-meta").textContent = data.logPath || "";
  const contentText = (data.content || "").trim();
  document.getElementById("log-dialog-content").textContent =
    contentText || t("dialog.log.emptyOutput");
}

function renderRemoteModelsPicker(filter = "") {
  const listEl = document.getElementById("remote-models-list");
  if (!listEl) return;
  const q = filter.trim().toLowerCase();
  const visible = q
    ? fetchedRemoteModels.filter((id) => id.toLowerCase().includes(q))
    : fetchedRemoteModels;
  if (visible.length === 0) {
    listEl.innerHTML = `<span class="muted">${esc(t("select.empty"))}</span>`;
    return;
  }
  listEl.innerHTML = visible
    .slice(0, 120)
    .map(
      (id) =>
        `<button type="button" class="preset-chip" data-pick-remote-model="${esc(id)}">+ ${esc(id)}</button>`
    )
    .join("");
}

function renderConfigPreviewDialog(toolId, previewData) {
  activePreviewToolId = toolId;
  document.getElementById("config-preview-title").textContent = t("dialog.preview.titleForTool", {
    tool: translateToolName(toolId),
  });
  const bodyEl = document.getElementById("config-preview-body");
  if (!bodyEl) return;
  const files = previewData?.files || [];
  bodyEl.innerHTML = files
    .map(
      (f, idx) => `
      <div class="config-preview-file">
        <div class="config-preview-file-head">
          <code>${esc(f.path)}</code>
          ${
            f.exists && f.content
              ? `<button type="button" class="btn sm ghost" data-copy-preview-index="${idx}">${esc(
                  t("actions.copy")
                )}</button>`
              : ""
          }
        </div>
        <pre class="log-pre" data-preview-content-index="${idx}">${esc(
          f.exists ? f.content : t("dialog.preview.fileMissing")
        )}</pre>
      </div>`
    )
    .join("");
}

function rerenderLocalizedViews() {
  closeActiveSelectMenu(false);
  updateSectionHeader(activeSection);
  updateServiceBadge();
  renderOnboardingToggleUI();
  renderHome(cachedOverview);
  renderPlans();
  renderPrimaryTools(cachedPrimaryTools);
  renderCliTools(cachedToolsData);
  if (cachedRunsData) {
    renderRunsTable("runs-table-body", cachedRunsData.runs, false);
  }
  renderUsageTable(cachedUsageData);
  renderSettings(cachedSystemData);
  renderRoutingResult(cachedRoutingState);
  renderDesktopStatusUI();
  syncAllCustomSelects();

  const planDialog = document.getElementById("plan-dialog");
  if (planDialog?.open) {
    const existing = activePlanDialogEditId
      ? cachedPlans.find((p) => p.id === activePlanDialogEditId)
      : null;
    document.getElementById("plan-dialog-title").textContent = existing
      ? t("dialog.plan.editTitle", { name: existing.display_name })
      : t("dialog.plan.addTitle");
    const apiKeyInput = document.getElementById("plan-api-key-input");
    if (apiKeyInput) {
      apiKeyInput.placeholder = t(
        existing ? "dialog.plan.apiKeyPlaceholderEdit" : "dialog.plan.apiKeyPlaceholderAdd"
      );
    }
    if (!planJsonMode) {
      planEditorModels = readModelRowsFromDom();
      renderModelRows();
    }
    document.getElementById("btn-toggle-models-json").textContent = t(
      planJsonMode ? "dialog.plan.switchToVisual" : "dialog.plan.switchToJson"
    );
  }
  const secretDialog = document.getElementById("secret-dialog");
  if (secretDialog?.open) {
    document.getElementById("secret-dialog-title").textContent = activeSecretDialogPlanName
      ? t("dialog.secret.titleForPlan", { name: activeSecretDialogPlanName })
      : t("dialog.secret.title");
  }
  const logDialog = document.getElementById("log-dialog");
  if (logDialog?.open && activeLogDialogData) {
    renderLogDialog(activeLogDialogData);
  }
  const previewDialog = document.getElementById("config-preview-dialog");
  if (previewDialog?.open && activePreviewToolId) {
    document.getElementById("config-preview-title").textContent = t("dialog.preview.titleForTool", {
      tool: translateToolName(activePreviewToolId),
    });
  }
  const confirmDialog = document.getElementById("confirm-dialog");
  if (confirmDialog?.open && pendingDeletePlan) {
    document.getElementById("confirm-dialog-title").textContent = t(
      "dialog.confirm.deletePlanTitle"
    );
    document.getElementById("confirm-dialog-message").textContent = t(
      "dialog.confirm.deletePlanDesc",
      { name: pendingDeletePlan.name }
    );
  }
}

// ---------- GLOBAL EVENT DELEGATION ----------

document.addEventListener("click", async (e) => {
  const closeId = e.target.closest("[data-close-dialog]")?.getAttribute("data-close-dialog");
  if (closeId) {
    document.getElementById(closeId)?.close();
    return;
  }

  if (e.target.closest("#btn-dismiss-onboarding")) {
    onboardingPref = "hidden";
    saveOnboardingPref(onboardingPref);
    document.getElementById("onboarding-card").hidden = true;
    renderOnboardingToggleUI();
    showToast(t("toast.onboardingHidden"), "info", 6000);
    return;
  }

  const jumpTarget = e.target.closest("[data-jump]")?.getAttribute("data-jump");
  if (jumpTarget) {
    switchSection(jumpTarget);
    return;
  }

  const secretBtn = e.target.closest("[data-set-secret-plan]");
  if (secretBtn) {
    openSecretDialogForPlan({
      planId: secretBtn.getAttribute("data-set-secret-plan") || "",
      planName: secretBtn.getAttribute("data-set-secret-name") || "",
      secretRef: secretBtn.getAttribute("data-set-secret-ref") || "",
    });
    return;
  }

  const copyPreviewIdx = e.target.closest("[data-copy-preview-index]")?.getAttribute("data-copy-preview-index");
  if (copyPreviewIdx !== null && copyPreviewIdx !== undefined) {
    const pre = document.querySelector(`[data-preview-content-index="${copyPreviewIdx}"]`);
    if (pre) {
      try {
        await copyTextToClipboard(pre.textContent || "");
        showToast(t("toast.copied"));
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), "err");
      }
    }
    return;
  }

  const runId = e.target.closest("[data-view-log]")?.getAttribute("data-view-log");
  if (runId) {
    try {
      const data = await api(`/api/runs/${encodeURIComponent(runId)}/log`);
      activeLogDialogData = data;
      renderLogDialog(data);
      document.getElementById("log-dialog").showModal();
    } catch (err) {
      showToast(err.message, "err");
    }
  }
});

async function syncTrayLocale(locale = getLocale()) {
  if (!IS_TAURI) return;
  try {
    await tauriInvoke("set_tray_locale", { locale });
  } catch {
    // Ignore when running outside native desktop shell
  }
}

// ---------- ACCESSIBLE HOVER & CLICK INFO TOOLTIPS ----------

function positionInfoTooltip(trigger, tip) {
  const rect = trigger.getBoundingClientRect();
  const margin = 12;
  const gap = 8;
  const tipRect = tip.getBoundingClientRect();
  const tipW = tipRect.width || Math.min(350, window.innerWidth - margin * 2);
  const tipH = tipRect.height || 180;

  // Prefer right-aligned below the trigger so it never overflows the right edge
  let left = rect.right - tipW;
  if (left < margin) {
    left = Math.max(margin, Math.min(rect.left, window.innerWidth - tipW - margin));
  }
  if (left + tipW > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - tipW - margin);
  }

  let top = rect.bottom + gap;
  if (top + tipH > window.innerHeight - margin && rect.top - tipH - gap >= margin) {
    top = rect.top - tipH - gap;
  }

  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function initInfoTooltips() {
  const probe = document.createElement("div");
  const supportsPopover = Object.hasOwn(HTMLElement.prototype, "popover");
  let supportsHint = false;
  if (supportsPopover) {
    probe.popover = "hint";
    supportsHint = probe.popover === "hint";
  }

  if (supportsPopover && !supportsHint) {
    document.addEventListener(
      "beforetoggle",
      (e) => {
        const target = e.target;
        if (
          e.newState === "open" &&
          target instanceof HTMLElement &&
          target.getAttribute("popover") === "hint" &&
          target.id &&
          document.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`)
        ) {
          target.popover = "auto";
        }
      },
      true
    );
  }

  document.addEventListener(
    "toggle",
    (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement) || !target.classList.contains("info-tooltip") || !target.id) {
        return;
      }
      const isOpen = e.newState === "open";
      const triggers = document.querySelectorAll(
        `[interestfor="${CSS.escape(target.id)}"], [popovertarget="${CSS.escape(target.id)}"]`
      );
      for (const trigger of triggers) {
        trigger.setAttribute("aria-expanded", isOpen ? "true" : "false");
        if (isOpen) {
          positionInfoTooltip(trigger, target);
        }
      }
    },
    true
  );

  const supportsInterest = "interestForElement" in HTMLButtonElement.prototype;
  for (const trigger of document.querySelectorAll(".info-tip-trigger[interestfor]")) {
    const tipId = trigger.getAttribute("interestfor");
    const tip = tipId ? document.getElementById(tipId) : null;
    if (!tip) continue;

    let hideTimer = null;
    const isTipOpen = () => {
      if (supportsPopover) {
        try {
          return tip.matches(":popover-open");
        } catch {
          return false;
        }
      }
      return !tip.hidden;
    };

    const showTip = () => {
      clearTimeout(hideTimer);
      if (supportsPopover) {
        if (!supportsHint && tip.getAttribute("popover") === "hint") {
          tip.popover = "auto";
        }
        if (!isTipOpen()) {
          try {
            tip.showPopover();
          } catch {
            // Ignore
          }
        }
      } else {
        tip.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
      }
      positionInfoTooltip(trigger, tip);
    };

    const hideTip = () => {
      clearTimeout(hideTimer);
      if (supportsPopover) {
        if (isTipOpen()) {
          try {
            tip.hidePopover();
          } catch {
            // Ignore
          }
        }
      } else {
        tip.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
      }
    };

    const scheduleHide = () => {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        hideTip();
      }, 150);
    };

    if (!supportsInterest) {
      trigger.addEventListener("mouseenter", showTip);
      trigger.addEventListener("mouseleave", scheduleHide);
      trigger.addEventListener("focus", showTip);
      trigger.addEventListener("blur", scheduleHide);
      tip.addEventListener("mouseenter", () => clearTimeout(hideTimer));
      tip.addEventListener("mouseleave", scheduleHide);
    }

    trigger.addEventListener("click", (e) => {
      if (!supportsPopover) {
        e.preventDefault();
        if (isTipOpen()) hideTip();
        else showTip();
      } else {
        requestAnimationFrame(() => positionInfoTooltip(trigger, tip));
      }
    });

    window.addEventListener("resize", () => {
      if (isTipOpen()) positionInfoTooltip(trigger, tip);
    });
  }
}

// Language switcher
document.getElementById("lang-select")?.addEventListener("change", (e) => {
  setLocale(e.target.value);
});

onLocaleChange((nextLocale) => {
  rerenderLocalizedViews();
  void syncTrayLocale(nextLocale);
});

// Topbar actions
document.getElementById("btn-refresh-all").addEventListener("click", (e) => {
  void withBusyButton(e.currentTarget, () => refreshSection(activeSection));
});

document.getElementById("btn-sync-quotas").addEventListener("click", (e) => {
  void withBusyButton(e.currentTarget, async () => {
    try {
      await loadHome(true);
      if (activeSection === "plans") {
        await loadPlans(false);
      }
      showToast(t("toast.quotasRefreshed"));
    } catch (err) {
      showToast(err.message, "err");
    }
  });
});

// Secret Dialog submit
document.getElementById("secret-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const fd = new FormData(e.target);
  setDialogError("secret-dialog", "");
  await withBusyButton(submitBtn, async () => {
    try {
      await api("/api/secrets", {
        method: "POST",
        body: JSON.stringify({
          account: String(fd.get("account")).trim(),
          service: String(fd.get("service")).trim(),
          value: String(fd.get("value")),
        }),
      });
      document.getElementById("secret-dialog").close();
      showToast(t("toast.secretStored"));
      await Promise.all([
        loadHome(false),
        cachedPlansLoaded ? loadPlans(false) : Promise.resolve(),
        activeSection === "cli" ? loadCliTools() : Promise.resolve(),
      ]);
    } catch (err) {
      setDialogError("secret-dialog", err.message);
    }
  });
});

// Plan Dialog: Open Add
document.getElementById("btn-open-plan-modal").addEventListener("click", () => {
  const form = document.getElementById("plan-form");
  form.reset();
  form.elements["id"].readOnly = false;
  form.elements["id"].dataset.manual = "";
  form.elements["secret_ref"].dataset.manual = "";
  const apiKeyInput = form.elements["api_key"];
  apiKeyInput.required = true;
  apiKeyInput.placeholder = t("dialog.plan.apiKeyPlaceholderAdd");
  activePlanDialogEditId = null;
  activePlanPresetExtra = null;
  planJsonMode = false;
  fetchedRemoteModels = [];
  document.getElementById("remote-models-picker").hidden = true;
  document.getElementById("remote-models-search").value = "";
  document.getElementById("plan-preset-section").hidden = false;
  document.getElementById("plan-advanced-details").open = false;
  document.getElementById("model-rows-container").hidden = false;
  document.getElementById("models-json-wrapper").hidden = true;
  document.getElementById("btn-add-model-row").hidden = false;
  document.getElementById("btn-toggle-models-json").textContent = t("dialog.plan.switchToJson");
  document.getElementById("plan-dialog-title").textContent = t("dialog.plan.addTitle");
  applyPlanPreset("openai");
  form.elements["display_name"].value = "";
  form.elements["id"].value = "";
  form.elements["secret_ref"].value = "";
  syncAllCustomSelects(form);
  setDialogError("plan-dialog", "");
  document.getElementById("plan-dialog").showModal();
});

// Plan Dialog: Presets & Auto-slug
document.getElementById("plan-presets").addEventListener("click", (e) => {
  const presetKey = e.target.closest("[data-preset]")?.getAttribute("data-preset");
  if (presetKey) applyPlanPreset(presetKey);
});

document.getElementById("plan-form").elements["display_name"].addEventListener("input", (e) => {
  if (activePlanDialogEditId) return;
  const form = document.getElementById("plan-form");
  const idInput = form.elements["id"];
  if (!idInput.dataset.manual) {
    const slug = slugifyId(e.target.value);
    idInput.value = slug;
    if (!form.elements["secret_ref"].dataset.manual) {
      form.elements["secret_ref"].value = slug ? `keychain:loa/${slug}` : "";
    }
  }
});

document.getElementById("plan-form").elements["id"].addEventListener("input", (e) => {
  e.target.dataset.manual = e.target.value ? "1" : "";
  const form = document.getElementById("plan-form");
  if (!form.elements["secret_ref"].dataset.manual) {
    const val = e.target.value.trim();
    form.elements["secret_ref"].value = val ? `keychain:loa/${val}` : "";
  }
});

document.getElementById("plan-form").elements["secret_ref"].addEventListener("input", (e) => {
  e.target.dataset.manual = e.target.value ? "1" : "";
});

document.getElementById("btn-add-model-row").addEventListener("click", () => {
  planEditorModels = readModelRowsFromDom();
  planEditorModels.push({
    id: "",
    alias: "",
    capabilities: ["text", "coding"],
    preferred_protocol: "openai",
    context_window: 128000,
  });
  renderModelRows();
});

document.getElementById("model-rows-container").addEventListener("click", (e) => {
  const removeIdx = e.target.closest("[data-remove-model-row]")?.getAttribute("data-remove-model-row");
  if (removeIdx === null || removeIdx === undefined) return;
  planEditorModels = readModelRowsFromDom();
  if (planEditorModels.length <= 1) return;
  planEditorModels.splice(Number(removeIdx), 1);
  renderModelRows();
});

document.getElementById("btn-toggle-models-json").addEventListener("click", () => {
  setPlanJsonMode(!planJsonMode);
});

// Plan Dialog: Fetch Remote Models from /v1/models
document.getElementById("btn-fetch-models").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  const form = document.getElementById("plan-form");
  const epOpenAi = String(form.elements["endpoint_openai"].value || "").trim();
  const epAnthropic = String(form.elements["endpoint_anthropic"].value || "").trim();
  const apiKey = String(form.elements["api_key"].value || "").trim();
  const protocol = epOpenAi ? "openai" : epAnthropic ? "anthropic" : "openai";
  const baseUrl = epOpenAi || epAnthropic;

  if (!baseUrl || (!apiKey && !activePlanDialogEditId)) {
    setDialogError("plan-dialog", t("error.fetchNeedCreds"));
    if (!baseUrl) document.getElementById("plan-advanced-details").open = true;
    return;
  }

  setDialogError("plan-dialog", "");
  const originalLabel = btn.textContent;
  btn.textContent = t("dialog.plan.fetchingModels");
  await withBusyButton(btn, async () => {
    try {
      const payload = { protocol, baseUrl };
      if (apiKey) payload.apiKey = apiKey;
      if (activePlanDialogEditId) payload.subscriptionId = activePlanDialogEditId;
      const res = await api("/api/providers/fetch-models", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      fetchedRemoteModels = Array.isArray(res.models) ? res.models : [];
      const picker = document.getElementById("remote-models-picker");
      const hint = document.getElementById("remote-models-hint");
      if (fetchedRemoteModels.length === 0) {
        picker.hidden = true;
        showToast(t("dialog.plan.fetchEmpty"), "info");
      } else {
        hint.textContent = t("dialog.plan.fetchPickerHint", {
          count: fetchedRemoteModels.length,
          ms: res.latencyMs,
        });
        document.getElementById("remote-models-search").value = "";
        renderRemoteModelsPicker("");
        picker.hidden = false;
      }
    } catch (err) {
      setDialogError("plan-dialog", err instanceof Error ? err.message : String(err));
    } finally {
      btn.textContent = originalLabel;
    }
  });
});

document.getElementById("remote-models-search").addEventListener("input", (e) => {
  renderRemoteModelsPicker(e.target.value);
});

document.getElementById("remote-models-list").addEventListener("click", (e) => {
  const modelId = e.target.closest("[data-pick-remote-model]")?.getAttribute("data-pick-remote-model");
  if (!modelId) return;
  if (planJsonMode) {
    setPlanJsonMode(false);
  }
  planEditorModels = readModelRowsFromDom();
  if (planEditorModels.some((m) => m.id === modelId)) {
    showToast(t("toast.modelExists", { id: modelId }), "info");
    return;
  }
  const form = document.getElementById("plan-form");
  const defaultProto = form.elements["endpoint_openai"].value.trim() ? "openai" : "anthropic";
  // Replace empty starter row if present
  if (planEditorModels.length === 1 && !planEditorModels[0].id) {
    planEditorModels[0].id = modelId;
    planEditorModels[0].preferred_protocol = defaultProto;
  } else {
    planEditorModels.push({
      id: modelId,
      alias: "",
      capabilities: ["text", "coding"],
      preferred_protocol: defaultProto,
      context_window: 128000,
    });
  }
  renderModelRows();
  showToast(t("toast.modelAdded", { id: modelId }));
});

// Plan Dialog: Submit
document.getElementById("plan-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const submitBtn = form.querySelector('button[type="submit"]');
  const fd = new FormData(form);
  const id = String(fd.get("id")).trim();
  const displayName = String(fd.get("display_name")).trim();
  setDialogError("plan-dialog", "");

  await withBusyButton(submitBtn, async () => {
    try {
      const existing = cachedPlans.find((p) => p.id === id);
      if (!activePlanDialogEditId && existing) {
        throw new Error(t("error.planAlreadyExists", { id }));
      }

      let models;
      if (planJsonMode) {
        try {
          models = JSON.parse(String(fd.get("models_json") || "[]"));
        } catch (parseErr) {
          throw new Error(`${t("error.invalidModelsJson")} (${parseErr.message})`);
        }
      } else {
        models = readModelRowsFromDom();
      }

      if (!Array.isArray(models) || models.length === 0) {
        throw new Error(t("error.invalidModelsJson"));
      }
      for (const m of models) {
        if (!m.id) {
          throw new Error(t("error.invalidModelsJson"));
        }
        if (!Array.isArray(m.capabilities) || m.capabilities.length === 0) {
          throw new Error(t("error.missingModelCap", { id: m.id }));
        }
      }

      const endpoints = { ...(existing?.endpoints || {}) };
      const epOpenAi = String(fd.get("endpoint_openai") || "").trim();
      const epAnthropic = String(fd.get("endpoint_anthropic") || "").trim();
      const epImage = String(fd.get("endpoint_image_gen") || "").trim();
      if (epOpenAi) endpoints.openai = epOpenAi;
      else delete endpoints.openai;
      if (epAnthropic) endpoints.anthropic = epAnthropic;
      else delete endpoints.anthropic;
      if (epImage) endpoints.image_gen = epImage;
      else delete endpoints.image_gen;

      if (!endpoints.openai && !endpoints.anthropic && !endpoints.image_gen && !endpoints.web_search) {
        document.getElementById("plan-advanced-details").open = true;
        throw new Error(t("error.missingEndpoint"));
      }

      const secretRefRaw = String(fd.get("secret_ref") || "").trim();
      const secretRef = secretRefRaw || `keychain:loa/${id}`;
      const apiKeyValue = String(fd.get("api_key") || "").trim();

      if (!activePlanDialogEditId && !apiKeyValue) {
        form.elements["api_key"]?.focus();
        throw new Error(t("error.missingApiKey"));
      }

      if (apiKeyValue) {
        const { service, account } = parseKeychainRef(secretRef, id);
        await api("/api/secrets", {
          method: "POST",
          body: JSON.stringify({
            service,
            account: account || id,
            value: apiKeyValue,
          }),
        });
      }

      const payload = {
        display_name: displayName,
        provider_type: String(fd.get("provider_type")),
        enabled: existing ? existing.enabled : true,
        auth: {
          ...(existing?.auth || {}),
          secret_ref: secretRef,
        },
        endpoints,
        quota: {
          ...(activePlanPresetExtra || {}),
          ...(existing?.quota || {}),
          source: String(fd.get("quota_source")),
          reset_cycle: existing?.quota?.reset_cycle || activePlanPresetExtra?.reset_cycle || "monthly",
        },
        models,
      };

      await api(`/api/subscriptions/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });

      document.getElementById("plan-dialog").close();
      showToast(t("toast.planSaved", { name: displayName }));
      await Promise.all([loadPlans(false), loadHome(false)]);
    } catch (err) {
      setDialogError("plan-dialog", err.message);
    }
  });
});

// Plans List Actions
document.getElementById("plans-list").addEventListener("click", async (e) => {
  const testBtn = e.target.closest("[data-test-plan]");
  const testId = testBtn?.getAttribute("data-test-plan");
  if (testId) {
    const origText = testBtn.textContent;
    testBtn.textContent = t("plans.testingBtn");
    await withBusyButton(testBtn, async () => {
      try {
        const res = await api(`/api/subscriptions/${encodeURIComponent(testId)}/test`, {
          method: "POST",
        });
        providerTestResults.set(testId, res);
        renderPlans();
        if (res.ok) {
          showToast(
            typeof res.modelCount === "number" && res.modelCount > 0
              ? t("plans.testOkWithModels", { ms: res.latencyMs, count: res.modelCount })
              : t("plans.testOk", { ms: res.latencyMs })
          );
        } else {
          showToast(t("plans.testFail", { error: res.error || "Failed" }), "err");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        providerTestResults.set(testId, { ok: false, error: msg });
        renderPlans();
        showToast(t("plans.testFail", { error: msg }), "err");
      } finally {
        if (testBtn.isConnected) testBtn.textContent = origText;
      }
    });
    return;
  }

  const toggleBtn = e.target.closest("[data-toggle-plan]");
  const toggleId = toggleBtn?.getAttribute("data-toggle-plan");
  if (toggleId) {
    const plan = cachedPlans.find((p) => p.id === toggleId);
    if (!plan) return;
    const { id, secretStatus, ...clean } = plan;
    clean.enabled = !clean.enabled;
    await withBusyButton(toggleBtn, async () => {
      try {
        await api(`/api/subscriptions/${encodeURIComponent(toggleId)}`, {
          method: "PUT",
          body: JSON.stringify(clean),
        });
        showToast(
          t(clean.enabled ? "toast.planEnabled" : "toast.planDisabled", { name: plan.display_name })
        );
        await Promise.all([loadPlans(false), loadHome(false)]);
      } catch (err) {
        showToast(err.message, "err");
      }
    });
    return;
  }

  const editId = e.target.closest("[data-edit-plan]")?.getAttribute("data-edit-plan");
  if (editId) {
    const plan = cachedPlans.find((p) => p.id === editId);
    if (!plan) return;
    const form = document.getElementById("plan-form");
    form.reset();
    form.elements["id"].value = plan.id;
    form.elements["id"].readOnly = true;
    form.elements["id"].dataset.manual = "1";
    form.elements["display_name"].value = plan.display_name;
    form.elements["provider_type"].value = plan.provider_type;
    form.elements["secret_ref"].value = plan.auth.secret_ref;
    form.elements["secret_ref"].dataset.manual = "1";
    form.elements["endpoint_openai"].value = plan.endpoints?.openai || "";
    form.elements["endpoint_anthropic"].value = plan.endpoints?.anthropic || "";
    form.elements["endpoint_image_gen"].value = plan.endpoints?.image_gen || "";
    form.elements["quota_source"].value = plan.quota?.source || "local_ledger";
    const apiKeyInput = form.elements["api_key"];
    apiKeyInput.required = false;
    apiKeyInput.placeholder = t("dialog.plan.apiKeyPlaceholderEdit");

    activePlanDialogEditId = plan.id;
    activePlanPresetExtra = null;
    planJsonMode = false;
    fetchedRemoteModels = [];
    document.getElementById("remote-models-picker").hidden = true;
    document.getElementById("remote-models-search").value = "";
    planEditorModels = (plan.models || []).map((m) => ({
      ...m,
      capabilities: [...(m.capabilities || [])],
    }));

    document.getElementById("plan-preset-section").hidden = true;
    document.getElementById("plan-advanced-details").open = false;
    document.getElementById("model-rows-container").hidden = false;
    document.getElementById("models-json-wrapper").hidden = true;
    document.getElementById("btn-add-model-row").hidden = false;
    document.getElementById("btn-toggle-models-json").textContent = t("dialog.plan.switchToJson");
    renderModelRows();
    syncAllCustomSelects(form);
    setDialogError("plan-dialog", "");
    document.getElementById("plan-dialog-title").textContent = t("dialog.plan.editTitle", {
      name: plan.display_name,
    });
    document.getElementById("plan-dialog").showModal();
    return;
  }

  const deleteId = e.target.closest("[data-delete-plan]")?.getAttribute("data-delete-plan");
  if (deleteId) {
    const plan = cachedPlans.find((p) => p.id === deleteId);
    pendingDeletePlan = { id: deleteId, name: plan?.display_name || deleteId };
    setDialogError("confirm-dialog", "");
    document.getElementById("confirm-dialog-title").textContent = t(
      "dialog.confirm.deletePlanTitle"
    );
    document.getElementById("confirm-dialog-message").textContent = t(
      "dialog.confirm.deletePlanDesc",
      { name: pendingDeletePlan.name }
    );
    document.getElementById("confirm-dialog").showModal();
  }
});

document.getElementById("btn-confirm-action").addEventListener("click", async (e) => {
  if (!pendingDeletePlan) return;
  const target = pendingDeletePlan;
  setDialogError("confirm-dialog", "");
  await withBusyButton(e.currentTarget, async () => {
    try {
      await api(`/api/subscriptions/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      document.getElementById("confirm-dialog").close();
      showToast(t("toast.planDeleted", { name: target.name }));
      await Promise.all([loadPlans(false), loadHome(false)]);
    } catch (err) {
      setDialogError("confirm-dialog", err.message);
    }
  });
});

// Primary Tools Mode & Connect
document.getElementById("primary-mode-segmented").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-transport]");
  if (!btn) return;
  selectedPrimaryTransport = btn.getAttribute("data-transport") || "stdio";
  for (const el of document.querySelectorAll("#primary-mode-segmented .seg-btn")) {
    el.classList.toggle("active", el === btn);
  }
});

document.getElementById("primary-tools-grid").addEventListener("click", async (e) => {
  const syncBtn = e.target.closest("[data-sync-primary]");
  const syncTarget = syncBtn?.getAttribute("data-sync-primary");
  if (syncTarget) {
    const mode = syncBtn.getAttribute("data-sync-mode") || "connect";
    await withBusyButton(syncBtn, async () => {
      try {
        await api("/api/sync-primary", {
          method: "POST",
          body: JSON.stringify({ target: syncTarget, transport: selectedPrimaryTransport }),
        });
        showToast(
          t(mode === "reconnect" ? "toast.primaryReconnected" : "toast.primarySynced", {
            target: t(`primary.client.${syncTarget}.name`),
          })
        );
        await Promise.all([loadPrimaryTools(), loadHome(false)]);
      } catch (err) {
        showToast(err.message, "err");
      }
    });
    return;
  }

  const disconnectBtn = e.target.closest("[data-disconnect-primary]");
  const disconnectTarget = disconnectBtn?.getAttribute("data-disconnect-primary");
  if (disconnectTarget) {
    await withBusyButton(disconnectBtn, async () => {
      try {
        await api(`/api/primary-tools/${encodeURIComponent(disconnectTarget)}`, {
          method: "DELETE",
        });
        showToast(
          t("toast.primaryDisconnected", {
            target: t(`primary.client.${disconnectTarget}.name`),
          })
        );
        await Promise.all([loadPrimaryTools(), loadHome(false)]);
      } catch (err) {
        showToast(err.message, "err");
      }
    });
  }
});

// Local Tools (cc-switch style tabs, mode toggle, config preview, one-click activate & restore)
document.getElementById("cli-tool-tabs").addEventListener("click", (e) => {
  const tabId = e.target.closest("[data-cli-tool-tab]")?.getAttribute("data-cli-tool-tab");
  if (!tabId || tabId === activeCliToolId) return;
  activeCliToolId = tabId;
  const activeProfile = cachedToolsData?.staticProfiles?.[tabId];
  selectedCliSwitchMode = activeProfile?.mode === "direct" ? "direct" : "gateway";
  renderCliTools(cachedToolsData);
});

document.getElementById("cli-tool-header").addEventListener("click", async (e) => {
  const modeBtn = e.target.closest("[data-cli-switch-mode]");
  if (modeBtn) {
    const nextMode = modeBtn.getAttribute("data-cli-switch-mode");
    if (nextMode === "gateway" || nextMode === "direct") {
      selectedCliSwitchMode = nextMode;
      renderCliTools(cachedToolsData);
    }
    return;
  }

  const previewBtn = e.target.closest("[data-preview-tool]");
  const previewTool = previewBtn?.getAttribute("data-preview-tool");
  if (previewTool) {
    await withBusyButton(previewBtn, async () => {
      try {
        const preview = await api(`/api/tools/${encodeURIComponent(previewTool)}/config-preview`);
        renderConfigPreviewDialog(previewTool, preview);
        document.getElementById("config-preview-dialog").showModal();
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), "err");
      }
    });
    return;
  }

  const restoreBtn = e.target.closest("[data-restore-switch]");
  const restoreTool = restoreBtn?.getAttribute("data-restore-switch");
  if (restoreTool) {
    await withBusyButton(restoreBtn, async () => {
      try {
        await api(`/api/tools/${encodeURIComponent(restoreTool)}/static-profile`, {
          method: "DELETE",
        });
        showToast(t("toast.profileRestored", { tool: translateToolName(restoreTool) }));
        await loadCliTools();
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), "err");
      }
    });
  }
});

document.getElementById("cli-providers-grid").addEventListener("change", (e) => {
  const sel = e.target.closest("[data-cli-model-select]");
  if (!sel) return;
  const planId = sel.getAttribute("data-cli-model-select");
  const card = sel.closest("[data-cli-provider-card]");
  const actBtn = card?.querySelector("[data-activate-cli-provider]");
  const activeProfile = cachedToolsData?.staticProfiles?.[activeCliToolId];
  if (actBtn && activeProfile?.subscriptionId === planId) {
    const exactMatch =
      activeProfile.modelId === sel.value && activeProfile.mode === selectedCliSwitchMode;
    actBtn.textContent = exactMatch
      ? t("cli.providerCard.activeBtn")
      : t("cli.providerCard.reapplyBtn");
    actBtn.className = `btn sm ${exactMatch ? "secondary" : "primary"}`;
  }
});

document.getElementById("cli-providers-grid").addEventListener("click", async (e) => {
  const actBtn = e.target.closest("[data-activate-cli-provider]");
  if (!actBtn) return;
  const planId = actBtn.getAttribute("data-activate-cli-provider");
  const toolId = actBtn.getAttribute("data-activate-tool") || activeCliToolId;
  const card = actBtn.closest("[data-cli-provider-card]");
  const modelSelect = card?.querySelector("[data-cli-model-select]");
  const modelId = modelSelect?.value;
  if (!planId || !modelId) return;

  const plan = cachedPlans.find((p) => p.id === planId);
  await withBusyButton(actBtn, async () => {
    try {
      const res = await api(`/api/tools/${encodeURIComponent(toolId)}/static-profile`, {
        method: "POST",
        body: JSON.stringify({
          subscriptionId: planId,
          modelId,
          mode: selectedCliSwitchMode,
        }),
      });
      showToast(
        res.warning
          ? t("toast.profileAppliedWarning", {
              tool: translateToolName(toolId),
              provider: plan?.display_name || planId,
              warning: res.warning,
            })
          : t("toast.profileApplied", {
              tool: translateToolName(toolId),
              provider: plan?.display_name || planId,
              model: modelId,
            })
      );
      await loadCliTools();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "err");
    }
  });
});

// Copy Log button
document.getElementById("btn-copy-log")?.addEventListener("click", async () => {
  const content = document.getElementById("log-dialog-content")?.textContent || "";
  try {
    await copyTextToClipboard(content);
    showToast(t("toast.copied"));
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), "err");
  }
});

// Settings: Quick Start Guide toggle
document.getElementById("btn-toggle-onboarding")?.addEventListener("click", () => {
  if (onboardingPref === "hidden") {
    onboardingPref = "shown";
    saveOnboardingPref(onboardingPref);
    renderOnboardingToggleUI();
    renderOnboarding(cachedOverview);
    showToast(t("toast.onboardingShown"));
  } else {
    onboardingPref = "hidden";
    saveOnboardingPref(onboardingPref);
    renderOnboardingToggleUI();
    renderOnboarding(cachedOverview);
    showToast(t("toast.onboardingHidden"), "info", 6000);
  }
});

// Update Dialog: Open GitHub Release page
document.getElementById("btn-open-update-release")?.addEventListener("click", async () => {
  if (!pendingUpdateReleaseUrl) return;
  try {
    await openExternalUrl(pendingUpdateReleaseUrl);
    document.getElementById("update-dialog").close();
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), "err");
  }
});

// Activity tabs
document.getElementById("activity-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest("[data-activity-tab]")?.getAttribute("data-activity-tab");
  if (tab) switchActivityTab(tab);
});

// Routing simulator
document.getElementById("routing-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  void withBusyButton(submitBtn, () => evaluateRouting());
});

// Settings: Unified Check Update (Native signed updater + GitHub Releases graceful fallback)
document.getElementById("btn-check-update").addEventListener("click", async (e) => {
  await withBusyButton(e.currentTarget, async () => {
    try {
      showToast(t("toast.checkingUpdate"), "info", 2500);
      if (IS_TAURI) {
        try {
          const nativeRes = await tauriInvoke("check_desktop_update");
          if (nativeRes.updateAvailable) {
            showToast(t("toast.updateInstalled", { version: nativeRes.version }));
          } else {
            showToast(t("toast.upToDate", { version: cachedSystemData?.version || "" }));
          }
          return;
        } catch (nativeErr) {
          // Fall back cleanly to GitHub Releases API when native signed updater isn't configured or latest.json isn't published yet
          const msg = String(nativeErr || "");
          if (!/UPDATER_UNSIGNED|not configured|pubkey|valid release JSON|404/i.test(msg)) {
            throw new Error(msg);
          }
        }
      }

      const res = await api("/api/update-check");
      if (res.updateAvailable) {
        showToast(t("toast.updateAvailable", { version: res.latestVersion }));
        pendingUpdateReleaseUrl = res.releaseUrl || null;
        document.getElementById("update-dialog-version").textContent = t("dialog.update.versionLine", {
          current: res.currentVersion,
          latest: res.latestVersion,
        });
        document.getElementById("update-dialog-notes").textContent =
          res.releaseNotes || t("dialog.update.noNotes");
        const openBtn = document.getElementById("btn-open-update-release");
        if (openBtn) openBtn.hidden = !pendingUpdateReleaseUrl;
        document.getElementById("update-dialog").showModal();
      } else if (res.error) {
        showToast(t("toast.updateNote", { error: res.error }), "err");
      } else {
        showToast(t("toast.upToDate", { version: res.currentVersion }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "err");
    }
  });
});

// Native macOS integration rows in Settings & Desktop Sidebar "Open in Browser" button
async function initDesktopPanel() {
  if (!IS_TAURI) return;
  const desktopFooter = document.getElementById("sidebar-desktop-footer");
  const autostartRow = document.getElementById("settings-row-autostart");
  const dataDirRow = document.getElementById("settings-row-data-dir");
  const autoBtn = document.getElementById("btn-toggle-autostart");
  if (desktopFooter) desktopFooter.hidden = false;
  if (autostartRow) autostartRow.hidden = false;
  if (dataDirRow) dataDirRow.hidden = false;

  document.getElementById("btn-open-in-browser")?.addEventListener("click", async () => {
    const url =
      cachedSystemData?.baseUrl ||
      cachedOverview?.daemon?.baseUrl ||
      "http://127.0.0.1:4318";
    try {
      await openExternalUrl(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "err");
    }
  });

  let autostartEnabled = false;
  async function refreshDesktopStatus() {
    try {
      const st = await tauriInvoke("get_desktop_status");
      autostartEnabled = Boolean(st.autostartEnabled);
      cachedDesktopStatus = {
        autostartEnabled,
        unavailable: false,
      };
      renderDesktopStatusUI();
    } catch {
      cachedDesktopStatus = { unavailable: true, autostartEnabled: false };
      renderDesktopStatusUI();
    }
  }
  await refreshDesktopStatus();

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
}

installDialogLightDismissFallback();
initInfoTooltips();

async function bootApp() {
  initI18n();
  syncAllCustomSelects();
  updateSectionHeader(activeSection);
  renderOnboardingToggleUI();
  void syncTrayLocale(getLocale());
  void initDesktopPanel();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await loadHome(false);
      return;
    } catch {
      if (!IS_TAURI || attempt === 19) {
        serviceOnline = false;
        updateServiceBadge();
        showToast(t("toast.waitingService"), "err");
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

void bootApp();
