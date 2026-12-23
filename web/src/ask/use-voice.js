// Ask by speaking, and hear the answer. Both parts are built into the browser.
// Chrome, Edge and Safari can listen. Where a browser cannot, the button hides.
import { useEffect, useRef, useState } from 'react';
import { setMicrophone } from '../speech.js';

const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

const PROBLEMS = {
  'not-allowed': 'The microphone is blocked for this site. You can allow it in your browser’s settings.',
  'no-speech': 'I didn’t hear anything. Tap the microphone and try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Listening needs a connection.',
};

export function useVoice({ onHeard }) {
  const [isListening, setListening] = useState(false);
  const [heard, setHeard] = useState(''); // the words so far, while listening
  const [problem, setProblem] = useState(null);
  const current = useRef(null);
  useEffect(() => () => current.current?.abort(), []); // leaving the tab

  function listen() {
    if (isListening) return current.current.stop();
    setMicrophone(true); // or it would hear itself
    setProblem(null);
    setHeard('');
    const recognition = new Recognition();
    current.current = recognition;
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    let words = '';
    recognition.onresult = (event) => {
      words = [...event.results].map(([best]) => best.transcript).join(' ').trim();
      setHeard(words);
    };
    recognition.onerror = (event) => {
      if (event.error !== 'aborted') setProblem(PROBLEMS[event.error] ?? 'Listening didn’t work. Try again.');
    };
    recognition.onend = () => {
      setMicrophone(false);
      setListening(false);
      setHeard('');
      if (words) onHeard(words);
    };
    recognition.start();
    setListening(true);
  }

  return { canListen: Boolean(Recognition), isListening, heard, problem, listen };
}
