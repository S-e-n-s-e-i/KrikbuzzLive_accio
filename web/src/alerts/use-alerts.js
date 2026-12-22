import { useEffect, useState } from 'react';
import { callApi } from '../api.js';

const STORAGE_KEY = 'krikbuzz-alerts-round';
const isSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// iPhones allow notifications only for sites added to the Home Screen.
const isIPhone = /iPhone|iPad/.test(navigator.userAgent);

const saved = {
  read() { try { return Number(localStorage.getItem(STORAGE_KEY)) || null; } catch { return null; } },
  write(round) { try { localStorage.setItem(STORAGE_KEY, String(round)); } catch { /* not remembered */ } },
};

// Wicket notifications for the match being played. They switch themselves off
// when it ends, on the server and here.
export function useAlerts(matchId, round) {
  const [onForRound, setOnForRound] = useState(saved.read);
  const [message, setMessage] = useState(null);
  const isOn = round !== undefined && onForRound === round;

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  function remember(value) {
    saved.write(value);
    setOnForRound(value);
  }

  async function turnOn() {
    if (!isSupported) {
      return setMessage(isIPhone
        ? 'On an iPhone, first tap Share, then “Add to Home Screen”. Open the app from there and try again.'
        : 'This browser doesn’t support notifications.');
    }
    if (await Notification.requestPermission() !== 'granted') {
      return setMessage('Notifications are blocked for this site. You can allow them in your browser’s settings.');
    }
    const [registration, { key }] = await Promise.all([
      navigator.serviceWorker.ready, callApi(`/matches/${matchId}/wicket-alerts/key`),
    ]);
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: key,
    });
    const answer = await callApi(`/matches/${matchId}/wicket-alerts`, { method: 'POST', body: { subscription } });
    remember(answer.round);
    setMessage('You’ll get a notification for every wicket until this match ends.');
  }

  async function turnOff() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await callApi(`/matches/${matchId}/wicket-alerts`, { method: 'DELETE', body: { endpoint: subscription.endpoint } });
    }
    remember(0);
    setMessage('Wicket alerts are off.');
  }

  async function toggle() {
    try {
      await (isOn ? turnOff() : turnOn());
    } catch (cause) {
      setMessage(cause.status !== undefined ? cause.message : 'Couldn’t switch on notifications in this browser.');
    }
  }

  return { isOn, message, toggle };
}
