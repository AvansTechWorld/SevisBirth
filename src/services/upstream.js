// src/services/upstream.js
// Forwards accepted registrations to the PNGCIR ingest endpoint. The endpoint
// URL is one of the blanks in .env — until it's filled, records stay queued
// locally (status 'accepted', upstream 'queued') and the app is fully usable.
//
// Design notes (offline-first, "bulletproof"):
//   * Idempotency-Key header so a retried push is processed once by PNGCIR.
//   * Bounded timeout via AbortController — a hung socket never blocks a CHW.
//   * Exponential backoff with a cap; failures return a retryable result, they
//     don't throw, so the sync worker can re-queue instead of losing data.
import config from '../config.js';
import logger from '../utils/logger.js';

const TIMEOUT_MS = 12_000;

async function postOnce(record, idempotencyKey) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(config.pngcir.submitUrl, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'idempotency-key': idempotencyKey,
        ...(config.pngcir.apiKey ? { authorization: `Bearer ${config.pngcir.apiKey}` } : {}),
        'user-agent': 'SevisBirth/1.0 (+PNGCIR CHW kit)',
      },
      body: JSON.stringify(record),
    });
    const text = await res.text();
    let body;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }
    return { httpStatus: res.status, ok: res.ok, body };
  } finally {
    clearTimeout(t);
  }
}

// Returns { delivered:boolean, retryable:boolean, ... }. Never throws.
export async function submitToPngcir(record, idempotencyKey, { retries = 2 } = {}) {
  if (!config.upstreamConfigured) {
    return { delivered: false, retryable: true, reason: 'upstream-not-configured', queued: true };
  }

  let attempt = 0;
  let lastErr;
  while (attempt <= retries) {
    try {
      const r = await postOnce(record, idempotencyKey);
      if (r.ok) {
        return { delivered: true, retryable: false, httpStatus: r.httpStatus, body: r.body };
      }
      // 409 = PNGCIR already has it (idempotency hit) -> treat as delivered.
      if (r.httpStatus === 409) {
        return { delivered: true, retryable: false, httpStatus: 409, body: r.body, duplicate: true };
      }
      // 4xx (not 409/429) = our payload is wrong; retrying won't help.
      if (r.httpStatus >= 400 && r.httpStatus < 500 && r.httpStatus !== 429) {
        return { delivered: false, retryable: false, httpStatus: r.httpStatus, body: r.body };
      }
      lastErr = `HTTP ${r.httpStatus}`;
    } catch (e) {
      lastErr = e.name === 'AbortError' ? 'timeout' : e.message;
    }
    attempt += 1;
    if (attempt <= retries) {
      const backoff = Math.min(2000 * 2 ** (attempt - 1), 8000);
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
  logger.warn('[upstream] delivery failed, will re-queue:', lastErr);
  return { delivered: false, retryable: true, reason: lastErr };
}
