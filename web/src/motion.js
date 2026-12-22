// Some people switch animations off on their device, because movement makes them
// unwell or their computer slow. We follow that setting, but offer a way to turn
// them on for this site, since many laptops have it off without the owner knowing.
import { useState } from 'react';

const STORAGE_KEY = 'krikbuzz-motion';
const deviceWantsLess = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function readChoice() {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}
function apply(isOn) {
  document.documentElement.dataset.motion = isOn ? 'on' : 'off';
}

export const isMotionOn = () => document.documentElement.dataset.motion !== 'off';
export const startMotion = () => apply(!deviceWantsLess() || readChoice() === 'on');

export function useMotion() {
  const [isOn, setOn] = useState(isMotionOn);
  return {
    isOn,
    canChoose: deviceWantsLess(), // nobody else needs the button
    toggle() {
      const next = !isOn;
      try { localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off'); } catch { /* not remembered */ }
      apply(next);
      setOn(next);
    },
  };
}
