import { config } from "../config.js";

export class HttpError extends Error {
  constructor(status, url, body = "") {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.status = status;
    this.body = body.slice(0, 300);
  }
}

// fetch JSON with a timeout. Throws HttpError on non-2xx, or a plain Error on timeout/network failure.
export async function fetchJson(url, { timeoutMs = 15000, headers = {}, method = "GET", body } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method, body, signal: ctrl.signal,
      headers: { "User-Agent": config.userAgent, Accept: "application/json", ...headers },
    });
    const text = await res.text();
    if (!res.ok) throw new HttpError(res.status, url, text);
    try { return JSON.parse(text); } catch { throw new Error(`Invalid JSON from ${new URL(url).host}`); }
  } catch (e) {
    if (e.name === "AbortError") throw new Error(`Timed out after ${timeoutMs / 1000}s (${new URL(url).host})`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
