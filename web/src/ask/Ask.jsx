import { useEffect, useRef, useState } from 'react';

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

  function submit(text) {
    if (!text.trim() || isWaiting) return;
    withLogin('Log in to ask about the match.', (token) => {
      setQuestion('');
      send(text.trim(), token);
    });
  }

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
        <div>
          <label className="sr-only" htmlFor="ask-text">Question</label>
          <input
            id="ask-text"
            value={question}
            maxLength={200}
            placeholder="How many runs has Tharakan scored?"
            autoComplete="off"
            enterKeyHint="send"
            onChange={(event) => setQuestion(event.target.value)}
          />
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
