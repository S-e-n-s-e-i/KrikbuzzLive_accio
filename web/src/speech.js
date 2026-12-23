// The browser's own voice. Two things want to use it: answers to spoken
// questions, and the Listen button. An answer is never interrupted by the match,
// and nobody talks while the microphone is on, or it would hear itself.
const voice = window.speechSynthesis;

let isAnswer = false;
let isMicrophoneOn = false;

export const canSpeak = Boolean(voice);
export const stopSpeaking = () => voice?.cancel();

function say(text) {
  if (!voice) return;
  voice.cancel(); // stop what was being said
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = 'en-IN';
  voice.speak(speech);
}

export function speakAnswer(text) {
  isAnswer = true;
  say(text);
}

// A new moment replaces the one before it: old news is not worth waiting for.
export function speakMoment(text) {
  const isAnswering = isAnswer && (voice?.speaking || voice?.pending);
  if (isAnswering || isMicrophoneOn) return;
  isAnswer = false;
  say(text);
}

export function setMicrophone(isOn) {
  isMicrophoneOn = isOn;
  if (isOn) stopSpeaking();
}
