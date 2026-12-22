import { useEffect, useRef, useState } from 'react';

const MAX_LENGTH = 300;

export function Chat({ chat, account, withLogin }) {
  const { messages, error, audience } = chat;
  const listRef = useRef(null);
  const isAtBottom = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read older ones.
  function follow() {
    if (isAtBottom.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }
  useEffect(follow, [messages]);
  // Also when the list changes size, as when a phone's keyboard opens.
  useEffect(() => {
    const observer = new ResizeObserver(follow);
    observer.observe(listRef.current);
    return () => observer.disconnect();
  }, []);

  function onScroll({ target }) {
    isAtBottom.current = target.scrollHeight - target.scrollTop - target.clientHeight < 60;
  }

  return (
    <div className="chat">
      {audience !== null && (
        <p className="chat-audience">{audience} {audience === 1 ? 'fan' : 'fans'} watching</p>
      )}
      <div className="chat-list" ref={listRef} onScroll={onScroll} role="log" aria-label="Chat messages" tabIndex={0}>
        {messages?.map((message) => (
          <Message
            key={message.id}
            message={message}
            isMine={message.userId === account.user?.id}
            onRemove={account.user?.role === 'admin' && (() => chat.remove(message.id, account.token))}
          />
        ))}
        {messages?.length === 0 && <p className="empty">No messages yet. Say something about that last ball.</p>}
        {messages === null && !error && <p className="empty">Loading the chat</p>}
        {error && (
          <p className="empty">
            {error} <button type="button" className="text-button" onClick={chat.load}>Try again</button>
          </p>
        )}
      </div>
      <ChatForm send={chat.send} withLogin={withLogin} onSent={() => { isAtBottom.current = true; }} />
    </div>
  );
}

function Message({ message, isMine, onRemove }) {
  const [error, setError] = useState(null);
  return (
    <div className={`message ${isMine ? 'message-mine' : ''}`}>
      <span className="message-over">
        <span className="sr-only">Innings {message.innings}, over </span>{message.overs}
      </span>
      <p>
        <b>{isMine ? 'You' : message.name}</b> {message.text}
        {error && <span className="form-error" role="alert"> {error}</span>}
      </p>
      {onRemove && (
        <button
          type="button"
          className="text-button"
          aria-label={`Remove message from ${message.name}`}
          onClick={() => onRemove().catch((cause) => setError(cause.message))}
        >
          Remove
        </button>
      )}
    </div>
  );
}

function ChatForm({ send, withLogin, onSent }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [isSending, setSending] = useState(false);
  const inputRef = useRef(null);

  function submit(event) {
    event.preventDefault();
    if (!text.trim() || isSending) return;
    withLogin('Log in to join the chat.', async (token) => {
      setSending(true);
      setError(null);
      try {
        onSent();
        await send(text, token);
        setText(''); // only once it is posted, so a refused message can be edited
      } catch (cause) {
        setError(cause.message);
      }
      setSending(false);
      inputRef.current?.focus();
    });
  }

  return (
    <form className="chat-form" onSubmit={submit}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div>
        <label className="sr-only" htmlFor="chat-text">Message</label>
        <input
          id="chat-text"
          ref={inputRef}
          value={text}
          maxLength={MAX_LENGTH}
          placeholder="What did you make of that?"
          autoComplete="off"
          enterKeyHint="send"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="main-button" disabled={isSending || !text.trim()}>
          {isSending ? 'Sending' : 'Send'}
        </button>
      </div>
    </form>
  );
}
