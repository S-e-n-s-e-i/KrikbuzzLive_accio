import { useEffect, useRef, useState } from 'react';

// The browser's own <dialog> handles the hard parts for us: focus stays inside,
// Escape closes it, and the page behind cannot be used.
export function AccountDialog({ isOpen, reason, account, onLoggedIn, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (isOpen) ref.current.showModal();
    else ref.current.close();
  }, [isOpen]);

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="account-title">
      {isOpen && (account.user
        ? <LoggedIn account={account} onClose={onClose} />
        : <AccountForm reason={reason} account={account} onLoggedIn={onLoggedIn} onClose={onClose} />)}
    </dialog>
  );
}

function LoggedIn({ account, onClose }) {
  return (
    <>
      <h2 id="account-title">{account.user.name}</h2>
      <p>{account.user.email}</p>
      <div className="dialog-actions">
        <button type="button" className="main-button" onClick={() => { account.logOut(); onClose(); }}>
          Log out
        </button>
        <button type="button" className="quiet-button" onClick={onClose}>Close</button>
      </div>
    </>
  );
}

function AccountForm({ reason, account, onLoggedIn, onClose }) {
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState(null);
  const [isBusy, setBusy] = useState(false);
  const title = isNew ? 'Create account' : 'Log in';

  async function submit(event) {
    event.preventDefault(); // otherwise the browser would reload the page
    const details = Object.fromEntries(new FormData(event.target));
    setBusy(true);
    setError(null);
    try {
      const token = await (isNew ? account.signUp(details) : account.logIn(details));
      onLoggedIn(token); // carry on with whatever the fan was doing
      onClose();
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2 id="account-title">{title}</h2>
      {reason && <p className="dialog-reason">{reason}</p>}
      {isNew && (
        <label>
          Name
          <input name="name" autoComplete="nickname" required maxLength={50} />
          <span className="hint">Other fans will see this</span>
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 8 : undefined}
          required
        />
        {isNew && <span className="hint">At least 8 characters</span>}
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="submit" className="main-button" disabled={isBusy}>
          {isBusy ? 'One moment' : title}
        </button>
        <button type="button" className="quiet-button" onClick={onClose}>Close</button>
      </div>
      <p className="switch">
        {isNew ? 'Already have an account?' : 'New here?'}{' '}
        <button type="button" onClick={() => { setIsNew(!isNew); setError(null); }}>
          {isNew ? 'Log in' : 'Create account'}
        </button>
      </p>
    </form>
  );
}
