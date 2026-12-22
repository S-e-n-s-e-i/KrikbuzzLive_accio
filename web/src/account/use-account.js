import { useEffect, useState } from 'react';
import { callApi } from '../api.js';

const STORAGE_KEY = 'krikbuzz-token';

// Some browsers block storage in private mode. Logging in still works then, it
// just is not remembered after the page is closed.
const storage = {
  read() { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } },
  write(token) { try { localStorage.setItem(STORAGE_KEY, token); } catch { /* not remembered */ } },
  clear() { try { localStorage.removeItem(STORAGE_KEY); } catch { /* nothing saved */ } },
};

export function useAccount() {
  const [session, setSession] = useState({ token: null, user: null });

  // On the first load, check whether the saved token still works.
  useEffect(() => {
    const token = storage.read();
    if (!token) return;
    callApi('/auth/me', { token })
      .then(({ user }) => setSession({ token, user }))
      .catch((error) => {
        // Only forget it if the server refused it, not if the network was down.
        if (error.status === 401) storage.clear();
      });
  }, []);

  async function enter(path, details) {
    const { token, user } = await callApi(path, { method: 'POST', body: details });
    storage.write(token);
    setSession({ token, user });
    return token;
  }

  return {
    ...session,
    logIn: (details) => enter('/auth/login', details),
    signUp: (details) => enter('/auth/signup', details),
    logOut() {
      storage.clear();
      setSession({ token: null, user: null });
    },
  };
}
