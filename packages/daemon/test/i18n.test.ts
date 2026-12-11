import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  MESSAGES,
  STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectBrowserLocale,
  getIntlLocale,
  getLocale,
  initI18n,
  loadSavedLocale,
  normalizeLocale,
  onLocaleChange,
  setLocale,
  t,
} from "../ui/i18n.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.resolve(__dirname, "../ui");

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function extractPlaceholders(template: string): string[] {
  return Array.from(template.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (m) => m[1]!).sort();
}

describe("UI i18n system", () => {
  beforeEach(() => {
    setLocale(DEFAULT_LOCALE, { persist: false });
  });

  it("defaults to English and exposes English, Simplified Chinese, and Traditional Chinese", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(SUPPORTED_LOCALES.map((l) => l.code)).toEqual(["en", "zh-CN", "zh-TW"]);
    expect(SUPPORTED_LOCALES.map((l) => l.label)).toEqual(["English", "简体中文", "繁體中文"]);

    const emptyStorage = createMemoryStorage();
    expect(loadSavedLocale(emptyStorage, null)).toBe("en");
    expect(initI18n(emptyStorage, null)).toBe("en");
    expect(getLocale()).toBe("en");
    expect(getIntlLocale()).toBe("en-US");

    // Auto-detects browser/system language when no user preference is saved
    expect(detectBrowserLocale({ languages: ["zh-CN", "en-US"] })).toBe("zh-CN");
    expect(detectBrowserLocale({ languages: ["zh-TW"] })).toBe("zh-TW");
    expect(detectBrowserLocale({ language: "zh-HK" })).toBe("zh-TW");
    expect(detectBrowserLocale({ language: "fr-FR" })).toBe("en");
    expect(loadSavedLocale(emptyStorage, { language: "zh-CN" })).toBe("zh-CN");
  });

  it("keeps 100% key and placeholder parity across en, zh-CN, and zh-TW", () => {
    const enKeys = Object.keys(MESSAGES.en).sort();
    expect(enKeys.length).toBeGreaterThan(50);

    for (const locale of ["zh-CN", "zh-TW"] as const) {
      const catalog = MESSAGES[locale];
      const keys = Object.keys(catalog).sort();
      expect(keys, `key mismatch in ${locale}`).toEqual(enKeys);

      for (const key of enKeys) {
        const enVal = MESSAGES.en[key as keyof typeof MESSAGES.en];
        const locVal = catalog[key as keyof typeof catalog];
        expect(locVal.trim().length, `empty translation for ${locale}.${key}`).toBeGreaterThan(0);
        expect(extractPlaceholders(locVal), `placeholder mismatch for ${locale}.${key}`).toEqual(
          extractPlaceholders(enVal)
        );
      }
    }
  });

  it("covers every static data-i18n key in index.html and every static t() key in app.js", () => {
    const html = fs.readFileSync(path.join(UI_DIR, "index.html"), "utf8");
    const appJs = fs.readFileSync(path.join(UI_DIR, "app.js"), "utf8");
    const validKeys = new Set(Object.keys(MESSAGES.en));

    const htmlMatches = html.matchAll(
      /data-i18n(?:-(?:html|placeholder|aria-label|title))?="([^"]+)"/g
    );
    const htmlKeys = Array.from(htmlMatches, (m) => m[1]!);
    expect(htmlKeys.length).toBeGreaterThan(40);
    for (const key of htmlKeys) {
      expect(validKeys.has(key), `missing HTML i18n key: ${key}`).toBe(true);
    }

    const jsMatches = appJs.matchAll(/\bt\(\s*"([a-zA-Z0-9._-]+)"/g);
    const jsKeys = Array.from(jsMatches, (m) => m[1]!);
    expect(jsKeys.length).toBeGreaterThan(40);
    for (const key of jsKeys) {
      expect(validKeys.has(key), `missing JS i18n key: ${key}`).toBe(true);
    }
  });

  it("switches locales, persists to storage, notifies listeners, and interpolates parameters", () => {
    const storage = createMemoryStorage();
    const observed: string[] = [];
    const unsubscribe = onLocaleChange((next: string) => observed.push(next));

    try {
      expect(setLocale("zh-CN", { storage })).toBe("zh-CN");
      expect(getLocale()).toBe("zh-CN");
      expect(getIntlLocale()).toBe("zh-CN");
      expect(storage.getItem(STORAGE_KEY)).toBe("zh-CN");
      expect(t("nav.home")).toBe("首页");
      expect(t("toast.planSaved", { name: "DeepSeek" })).toBe("已保存供应商「DeepSeek」。");

      expect(setLocale("zh-TW", { storage })).toBe("zh-TW");
      expect(getLocale()).toBe("zh-TW");
      expect(getIntlLocale()).toBe("zh-TW");
      expect(storage.getItem(STORAGE_KEY)).toBe("zh-TW");
      expect(t("nav.home")).toBe("首頁");
      expect(t("toast.planSaved", { name: "DeepSeek" })).toBe("已儲存供應商「DeepSeek」。");

      expect(setLocale("invalid-locale", { storage })).toBe("en");
      expect(getLocale()).toBe("en");
      expect(t("nav.home")).toBe("Home");

      expect(observed).toEqual(["zh-CN", "zh-TW", "en"]);
    } finally {
      unsubscribe();
    }
  });

  it("normalizes locale variants and restores saved preference on init", () => {
    expect(normalizeLocale("zh-cn")).toBe("zh-CN");
    expect(normalizeLocale("zh-Hans")).toBe("zh-CN");
    expect(normalizeLocale("zh-tw")).toBe("zh-TW");
    expect(normalizeLocale("zh-Hant")).toBe("zh-TW");
    expect(normalizeLocale("en-US")).toBe("en");
    expect(normalizeLocale("fr-FR")).toBeNull();

    const savedTw = createMemoryStorage({ [STORAGE_KEY]: "zh-TW" });
    expect(initI18n(savedTw)).toBe("zh-TW");
    expect(getLocale()).toBe("zh-TW");
  });
});
