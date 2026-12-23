import { useCallback, useRef, useState } from 'react';
import { AccountDialog } from './account/AccountDialog.jsx';
import { useAccount } from './account/use-account.js';
import { useAlerts } from './alerts/use-alerts.js';
import { Ask } from './ask/Ask.jsx';
import { useAsk } from './ask/use-ask.js';
import { InningsSummary } from './ask/InningsSummary.jsx';
import { useSummary } from './ask/use-summary.js';
import { Chat } from './chat/Chat.jsx';
import { useChat } from './chat/use-chat.js';
import { AdminControls } from './components/AdminControls.jsx';
import { Announcer } from './components/Announcer.jsx';
import { BallFeed } from './components/BallFeed.jsx';
import { Ground } from './components/Ground.jsx';
import { Header } from './components/Header.jsx';
import { MatchNotice } from './components/MatchNotice.jsx';
import { OverStrip } from './components/OverStrip.jsx';
import { Scoreboard } from './components/Scoreboard.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { Tabs } from './components/Tabs.jsx';
import { LoadFailed, Loading } from './components/LoadStates.jsx';
import { useListen } from './match/use-listen.js';
import { useMatch } from './match/use-match.js';
import { Leaderboard } from './predictions/Leaderboard.jsx';
import { PredictBar } from './predictions/PredictBar.jsx';
import { useGame } from './predictions/use-game.js';

export function App() {
  const account = useAccount();
  const game = useGame('demo', account.token);
  const listeners = useRef([]);
  // One WebSocket carries everything. Each part picks out the messages it needs.
  const onOtherMessage = useCallback((message) => {
    listeners.current.forEach((listener) => listener(message));
  }, []);
  const [view, feedRef] = useMatch('demo', onOtherMessage);
  const chat = useChat('demo', view.connection);
  const summary = useSummary('demo');
  const alerts = useAlerts('demo', view.state?.round);
  const ask = useAsk('demo');
  listeners.current = [game.onMessage, chat.onMessage, summary.onMessage];
  const [accountReason, setAccountReason] = useState(null); // null while closed
  const afterLogin = useRef(null);

  // Runs `action` with the fan's token. A fan who is not logged in is asked to
  // first, and then the action continues, so the tap they made is not wasted.
  function withLogin(reason, action) {
    if (account.token) return action(account.token);
    afterLogin.current = action;
    setAccountReason(reason);
  }
  function closeAccount() {
    afterLogin.current = null;
    setAccountReason(null);
  }

  return (
    <div className="app">
      <Header
        connection={view.phase === 'ready' ? view.connection : null}
        alerts={alerts}
        user={account.user}
        onAccount={() => setAccountReason('')}
      />
      {alerts.message && <p className="toast" role="status">{alerts.message}</p>}
      {view.phase === 'loading' && <Loading />}
      {view.phase === 'failed' && (
        <LoadFailed message={view.error} onRetry={() => feedRef.current.retry()} />
      )}
      {view.phase === 'ready' && (
        <Match view={view} feedRef={feedRef} account={account} game={game} chat={chat} ask={ask} summary={summary.latest} withLogin={withLogin} />
      )}
      <AccountDialog
        isOpen={accountReason !== null}
        reason={accountReason}
        account={account}
        onLoggedIn={(token) => afterLogin.current?.(token)}
        onClose={closeAccount}
      />
    </div>
  );
}

function Match({ view, feedRef, account, game, chat, ask, summary, withLogin }) {
  const { state, balls, latestBall, match } = view;
  const latestForecast = game.forecast ?? match.forecast;
  const forecast = latestForecast?.round === state.round ? latestForecast : null;
  const isCatchingUp = Boolean(view.catchUp);
  const listen = useListen({ ball: latestBall, isCatchingUp });
  // Balls of the match on screen now, without the previous playing of it.
  const currentBalls = balls.filter((ball) => ball.round === state.round);

  return (
    <main className="match">
      <h1 className="sr-only">{match.title}, live</h1>
      <section className="field" aria-label="Live score">
        <Scoreboard state={state} forecast={forecast} />
        <Ground state={state} balls={currentBalls} latestBall={latestBall} listen={listen} />
        <MatchNotice
          view={view}
          onSkip={() => feedRef.current.skipToLive()}
          onDismiss={() => feedRef.current.dismissRecap()}
        />
      </section>
      <section className="book" aria-label="Match details">
        {account.user?.role === 'admin' && <AdminControls token={account.token} />}
        <OverStrip balls={currentBalls} picks={game.picks.mine} />
        <PredictBar
          state={state}
          game={game}
          onPredict={(over, bucket) => withLogin(
            'Log in to save your prediction.',
            (token) => game.predict(over, bucket, token),
          )}
        />
        <Tabs
          tabs={[
            {
              id: 'balls',
              label: 'Balls',
              content: (
                <>
                  <InningsSummary summary={summary} score={latestBall?.score} round={state.round} />
                  <BallFeed balls={currentBalls} />
                </>
              ),
            },
            { id: 'scorecard', label: 'Scorecard', content: <Scorecard state={state} forecast={forecast} /> },
            {
              id: 'leaderboard',
              label: 'Leaderboard',
              content: <Leaderboard live={game.live} round={state.round} userId={account.user?.id} />,
            },
            {
              id: 'chat',
              label: 'Chat',
              newest: chat.messages?.at(-1)?.id, // puts a dot on the tab when it changes
              content: <Chat chat={chat} account={account} withLogin={withLogin} />,
            },
            { id: 'ask', label: 'Ask', content: <Ask ask={ask} withLogin={withLogin} /> },
          ]}
        />
      </section>
      <Announcer ball={latestBall} isSilent={isCatchingUp || listen.isOn} />
    </main>
  );
}
