const key = 'apti-auth';

function read(storage) {
  try {
    const value = storage().getItem(key);
    return value === null ? undefined : JSON.parse(value);
  } catch { return undefined; }
}

function write(storage, session) {
  try { storage().setItem(key, JSON.stringify(session)); } catch { /* Keep the in-memory session. */ }
}

export function createAuthSession(tabStorage, sharedStorage) {
  let current;

  function get() {
    if (current === undefined) {
      const saved = read(tabStorage);
      current = saved === undefined ? read(sharedStorage) ?? null : saved;
      if (saved === undefined) write(tabStorage, current);
    }
    return current;
  }

  return {
    get,
    set(session) {
      current = session;
      write(tabStorage, session);
      // New tabs can inherit a session. Open tabs keep the session they already use.
      write(sharedStorage, session);
    },
    clear() {
      const token = get()?.token;
      current = null;
      write(tabStorage, null);
      if (token && read(sharedStorage)?.token === token) write(sharedStorage, null);
    },
  };
}

export const authSession = createAuthSession(() => window.sessionStorage, () => window.localStorage);
