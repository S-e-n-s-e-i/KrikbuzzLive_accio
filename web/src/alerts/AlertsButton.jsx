export function AlertsButton({ alerts }) {
  return (
    <button
      type="button"
      className="bell"
      aria-pressed={alerts.isOn}
      aria-label="Wicket alerts for this match"
      title="Wicket alerts for this match"
      onClick={alerts.toggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3a6 6 0 0 0-6 6v4.500L4 17h16l-2-3.500V9a6 6 0 0 0-6-6zM9.500 19.500a2.600 2.600 0 0 0 5 0" />
      </svg>
    </button>
  );
}
