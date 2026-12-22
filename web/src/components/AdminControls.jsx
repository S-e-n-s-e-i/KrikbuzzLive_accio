import { useState } from 'react';
import { callApi } from '../api.js';

const CHOICES = [
  { outcome: '4', label: 'Four' },
  { outcome: '6', label: 'Six' },
  { outcome: 'wicket', label: 'Wicket' },
  { outcome: 'wide', label: 'Wide' },
];

// Shown only to admins. Hiding it is a courtesy, not the protection: the server
// checks the role on every request.
export function AdminControls({ token }) {
  const [error, setError] = useState(null);
  const [isBusy, setBusy] = useState(false);

  async function bowl(outcome) {
    setBusy(true);
    setError(null);
    try {
      await callApi('/matches/demo/simulate', { method: 'POST', token, body: { outcome } });
    } catch (cause) {
      setError(cause.message);
    }
    setBusy(false);
  }

  return (
    <div className="admin" role="group" aria-label="Admin controls">
      <span>Bowl a ball now</span>
      {CHOICES.map(({ outcome, label }) => (
        <button type="button" key={outcome} disabled={isBusy} onClick={() => bowl(outcome)}>
          {label}
        </button>
      ))}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
