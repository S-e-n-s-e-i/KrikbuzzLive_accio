import { useState } from 'react';
import { AccountDialog } from './account/AccountDialog.jsx';
import { useAccount } from './account/use-account.js';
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
import { useMatch } from './match/use-match.js';

export function App() {
  const [view, feedRef] = useMatch('demo');
  const account = useAccount();
  const [isAccountOpen, setAccountOpen] = useState(false);

  return (
    <div className="app">
      <Header
        connection={view.phase === 'ready' ? view.connection : null}
        user={account.user}
        onAccount={() => setAccountOpen(true)}
      />
      {view.phase === 'loading' && <Loading />}
      {view.phase === 'failed' && (
        <LoadFailed message={view.error} onRetry={() => feedRef.current.retry()} />
      )}
      {view.phase === 'ready' && (
        <Match view={view} feedRef={feedRef} account={account} />
      )}
      <AccountDialog
        isOpen={isAccountOpen}
        account={account}
        onClose={() => setAccountOpen(false)}
      />
    </div>
  );
}

function Match({ view, feedRef, account }) {
  const { state, balls, latestBall, match } = view;
  // Balls of the match on screen now, without the previous playing of it.
  const currentBalls = balls.filter((ball) => ball.round === state.round);

  return (
    <main className="match">
      <h1 className="sr-only">{match.title}, live</h1>
      <section className="field" aria-label="Live score">
        <Scoreboard state={state} />
        <Ground state={state} balls={currentBalls} latestBall={latestBall} />
        <MatchNotice
          view={view}
          onSkip={() => feedRef.current.skipToLive()}
          onDismiss={() => feedRef.current.dismissRecap()}
        />
      </section>
      <section className="book" aria-label="Match details">
        {account.user?.role === 'admin' && <AdminControls token={account.token} />}
        <OverStrip balls={currentBalls} state={state} />
        <Tabs
          tabs={[
            { id: 'balls', label: 'Ball by ball', content: <BallFeed balls={currentBalls} /> },
            { id: 'scorecard', label: 'Scorecard', content: <Scorecard state={state} /> },
          ]}
        />
      </section>
      <Announcer ball={latestBall} isCatchingUp={Boolean(view.catchUp)} />
    </main>
  );
}
