// Keeps the match being played on this device, so that the scorecard still opens
// without a connection. The balls are enough: the browser works out the rest.
export function createSavedCopy(matchId) {
  const key = `krikbuzz-match-${matchId}`;
  return {
    read() {
      try {
        const copy = JSON.parse(localStorage.getItem(key));
        return copy?.balls?.length > 0 ? copy : null;
      } catch {
        return null; // storage is blocked, or holds something unreadable
      }
    },
    write(copy) {
      try { localStorage.setItem(key, JSON.stringify(copy)); } catch { /* full or blocked */ }
    },
  };
}
