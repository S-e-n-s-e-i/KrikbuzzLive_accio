import { useEffect, useState } from 'react';
import { canSpeak, speakMoment, stopSpeaking } from '../speech.js';
import { describeMoment } from './moment.js';

// The Listen button: hear the big moments without looking at the screen.
export function useListen({ ball, isCatchingUp }) {
  const [isOn, setOn] = useState(false);

  // Runs once for each new ball. Missed balls play back fast, so stay quiet then.
  useEffect(() => {
    if (!isOn || !ball || isCatchingUp) return;
    const text = describeMoment(ball);
    if (text) speakMoment(text);
  }, [ball?.seq]);

  function toggle() {
    setOn(!isOn);
    if (isOn) return stopSpeaking();
    // Speaking at once shows that it works. iPhones also require it: a page may
    // only talk if its first words come from a tap.
    const score = ball?.score;
    speakMoment(score ? `${score.battingTeam}, ${score.runs} for ${score.wickets}.` : 'Listening to the match.');
  }

  return { canSpeak, isOn, toggle };
}
