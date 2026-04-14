import fs from "node:fs/promises";
import path from "node:path";

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
  return dirPath;
}

export function timestampId(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    "-",
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("");
}

export async function writeJson(filePath, value) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

export async function writeText(filePath, value) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, value, "utf8");
}

export function sanitizeFileSegment(input, fallback = "file") {
  const cleaned = String(input || "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return cleaned || fallback;
}

export function isAllowedDomain(urlString, allowedDomains = []) {
  if (!urlString || !allowedDomains.length) {
    return false;
  }

  try {
    const url = new URL(urlString);
    return allowedDomains.some((domain) => {
      const normalized = domain.replace(/^\*\./, "").toLowerCase();
      const host = url.hostname.toLowerCase();
      return host === normalized || host.endsWith(`.${normalized}`);
    });
  } catch {
    return false;
  }
}

export function redactHeaders(headers = {}) {
  const redacted = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (
      lower.includes("cookie") ||
      lower.includes("authorization") ||
      lower.includes("token") ||
      lower.includes("secret")
    ) {
      redacted[key] = "[REDACTED]";
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
}

export function fileNameFromUrl(urlString, fallback = "asset") {
  try {
    const url = new URL(urlString);
    const name = path.basename(url.pathname) || fallback;
    return sanitizeFileSegment(name, fallback);
  } catch {
    return sanitizeFileSegment(fallback, "asset");
  }
}

export function resolveUrl(baseUrl, maybeRelativeUrl) {
  if (!maybeRelativeUrl) {
    return null;
  }
  try {
    return new URL(maybeRelativeUrl, baseUrl).toString();
  } catch {
    return null;
  }
}

export function stripLargeText(value, max = 4000) {
  const text = String(value || "");
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max)}…`;
}

export function contentTypeToExtension(contentType, fallback = "bin") {
  const normalized = String(contentType || "").toLowerCase();
  if (normalized.includes("json")) return "json";
  if (normalized.includes("javascript")) return "js";
  if (normalized.includes("css")) return "css";
  if (normalized.includes("svg")) return "svg";
  if (normalized.includes("png")) return "png";
  if (normalized.includes("jpeg")) return "jpg";
  if (normalized.includes("gif")) return "gif";
  if (normalized.includes("webp")) return "webp";
  if (normalized.includes("html")) return "html";
  if (normalized.includes("plain")) return "txt";
  if (normalized.includes("woff2")) return "woff2";
  if (normalized.includes("woff")) return "woff";
  if (normalized.includes("ttf")) return "ttf";
  return fallback;
}

export function parseDataUrl(dataUrl) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl || ""));
  if (!match) {
    return null;
  }

  const mimeType = match[1] || "application/octet-stream";
  const isBase64 = Boolean(match[2]);
  const payload = match[3] || "";
  const buffer = isBase64
    ? Buffer.from(payload, "base64")
    : Buffer.from(decodeURIComponent(payload), "utf8");

  return { mimeType, buffer };
}

export function uniqueBy(items, getKey) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = getKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

