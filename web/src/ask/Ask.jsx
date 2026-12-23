import { useEffect, useRef, useState } from 'react';
import { speakAnswer, stopSpeaking } from '../speech.js';
import { useVoice } from './use-voice.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is going to win?',
  'Which partnership was the best?',
  'How does this compare with the first innings?',
];

export function Ask({ ask, withLogin }) {
  const { exchanges, send, isWaiting } = ask;
  const [question, setQuestion] = useState('');
  const listRef = useRef(null);
  useEffect(() => { listRef.current.scrollTop = listRef.current.scrollHeight; }, [exchanges]);

  function submit(text, { isSpoken = false } = {}) {
    if (!text.trim() || isWaiting) return;
    stopSpeaking();
    withLogin('Log in to ask about the match.', async (token) => {
      setQuestion('');
      const answer = await send(text.trim(), token);
      if (isSpoken && answer) speakAnswer(answer); // a spoken question gets a spoken answer
    });
  }
  const voice = useVoice({ onHeard: (words) => submit(words, { isSpoken: true }) });

  return (
    <div className="chat">
      <div className="chat-list ask-list" ref={listRef} role="log" aria-label="Questions and answers" tabIndex={0}>
        {exchanges.length === 0 && (
          <div className="ask-start">
            <p>Ask anything about this match. Answers come only from its scorecard and its balls.</p>
            <ul>
              {SUGGESTIONS.map((text) => (
                <li key={text}>
                  <button type="button" onClick={() => submit(text)}>{text}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {exchanges.map((exchange) => <Exchange key={exchange.id} exchange={exchange} />)}
      </div>
      <form className="chat-form" onSubmit={(event) => { event.preventDefault(); submit(question); }}>
        {voice.problem && <p className="form-error" role="alert">{voice.problem}</p>}
        <div>
          <label className="sr-only" htmlFor="ask-text">Question</label>
          <input
            id="ask-text"
            value={voice.isListening ? voice.heard : question}
            readOnly={voice.isListening}
            maxLength={200}
            placeholder={voice.isListening ? 'Listening. Ask your question' : 'Ask about the match'}
            autoComplete="off"
            enterKeyHint="send"
            onChange={(event) => setQuestion(event.target.value)}
          />
          {voice.canListen && (
            <button
              type="button"
              className="mic"
              aria-pressed={voice.isListening}
              aria-label="Ask by speaking"
              title="Ask by speaking"
              disabled={isWaiting}
              onClick={voice.listen}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4" />
              </svg>
            </button>
          )}
          <button type="submit" className="main-button" disabled={isWaiting || !question.trim()}>Ask</button>
        </div>
      </form>
    </div>
  );
}

function Exchange({ exchange: { question, reply, error } }) {
  return (
    <div className="exchange">
      <p className="exchange-question">{question}</p>
      {!reply && !error && <p className="exchange-waiting">Checking the scorecard</p>}
      {error && <p className="form-error">{error}</p>}
      {reply && <p className="exchange-answer">{reply.answer}</p>}
      {reply?.facts.length > 0 && (
        <details>
          <summary>What this is based on</summary>
          <ul>{reply.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
