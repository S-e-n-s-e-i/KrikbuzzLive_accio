const CONNECTION_TEXT = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
  offline: 'You’re offline',
};

export function Header({ connection, user, onAccount }) {
  return (
    <header className="header">
      <span className="wordmark">Krikbuzz Live</span>
      {connection && (
        <span className={`connection connection-${connection}`} role="status">
          {CONNECTION_TEXT[connection]}
        </span>
      )}
      <button type="button" className="header-button" onClick={onAccount}>
        {user ? user.name : 'Log in'}
      </button>
    </header>
  );
}
