import { useEffect, useState } from 'react';

export function Loading() {
  // A free server sleeps when nobody visits. If it is slow, say why.
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <main className="load-state" aria-busy="true">
      <div className="load-plates" aria-hidden="true"><span /><span /><span /></div>
      <p role="status">
        {isSlow ? 'The server is waking up. This can take up to a minute.' : 'Finding the match'}
      </p>
    </main>
  );
}

export function LoadFailed({ message, onRetry }) {
  return (
    <main className="load-state" role="alert">
      <h1>The match didn’t load</h1>
      <p>{message}</p>
      <button type="button" className="main-button" onClick={onRetry}>Try again</button>
    </main>
  );
}
