import { useCallback, useEffect, useState } from 'react';
import { authSession } from './authSession';

export const CATEGORIES = ['Quantitative', 'Logical', 'Verbal', 'Data Interpretation', 'CS Fundamentals'];
export const categoryInfo = {
  Quantitative: { short: 'Quantitative', caption: 'Make numbers your strong suit.', icon: 'calculator', color: 'sage' },
  Logical: { short: 'Logical reasoning', caption: 'Connect the dots. Find the pattern.', icon: 'shapes', color: 'peach' },
  Verbal: { short: 'Verbal ability', caption: 'A way with words starts here.', icon: 'type', color: 'lavender' },
  'Data Interpretation': { short: 'Data interpretation', caption: 'Turn information into insight.', icon: 'chart', color: 'blue' },
  'CS Fundamentals': { short: 'CS fundamentals', caption: 'Get back to the building blocks.', icon: 'code', color: 'sand' },
};
export function readStorage(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
export function writeStorage(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private/full storage: session still works in memory */ } }
export async function requestApi(path, options = {}) {
  const token = authSession.get()?.token;
  let response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers,
    } });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach the AptiPrep server. Check your connection and that the server is running, then retry.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(data.error || 'Request failed.'), { status: response.status });
  }
  return response;
}
export async function api(path, options = {}) {
  const response = await requestApi(path, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers },
    body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  if (response.status === 204) return null;
  return response.json();
}
export async function uploadMaterial(query, file) {
  const response = await requestApi(`/materials?${query}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  });
  return response.json();
}
export async function extractQuestionDocument(file) {
  const query = new URLSearchParams({ fileName: file.name });
  const response = await requestApi(`/admin/question-import/extract?${query}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  });
  return response.json();
}
export async function downloadMaterial(material) {
  const response = await requestApi(`/materials/${encodeURIComponent(material.id)}/download`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = material.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function useResource(path, pollMs = 0) {
  const [state, set] = useState({ data: null, loading: true, error: null });
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    set({ data: null, loading: Boolean(path), error: null });
    let timer;
    async function load() {
      try {
        const data = await api(path, { signal: controller.signal });
        if (!controller.signal.aborted) set({ data, loading: false, error: null });
      } catch (error) {
        if (!controller.signal.aborted) set(previous => ({ ...previous, loading: false, error }));
      } finally {
        if (pollMs && !controller.signal.aborted) timer = setTimeout(load, pollMs);
      }
    }
    if (path) load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, revision, pollMs]);
  const reload = useCallback(() => refresh(n => n + 1), []);
  return { ...state, refresh: reload };
}
export const optionsOf = q => [q.option1, q.option2, q.option3, q.option4];
export const dateLabel = date => new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const minutes = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
export const percent = (n, d) => d ? Math.round(n / d * 100) : 0;
export const sessionKey = userId => `apti-test-${userId}`;
export function createSession(data, userId) {
  const session = { ...data, userId, answers: {}, marked: [], index: 0, tabSwitches: 0 };
  writeStorage(sessionKey(userId), session); return session;
}
