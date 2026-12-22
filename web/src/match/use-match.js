import { useEffect, useRef, useState } from 'react';
import { callApi } from '../api.js';
import { isMotionOn } from '../motion.js';
import { createMatchFeed } from './match-feed.js';
import { createSavedCopy } from './saved-copy.js';

function openSocket(matchId, since) {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return new WebSocket(`${protocol}://${window.location.host}/ws?matchId=${matchId}&since=${since}`);
}

// Connects the match feed to React. Returns the latest snapshot and the feed's
// controls (retry, skipToLive, dismissRecap). `onOtherMessage` must stay the same
// function between redraws, or the connection would restart every time.
export function useMatch(matchId, onOtherMessage) {
  const [snapshot, setSnapshot] = useState({ phase: 'loading', connection: 'connecting' });
  const feedRef = useRef(null);

  useEffect(() => {
    const feed = createMatchFeed({
      matchId,
      callApi,
      onChange: setSnapshot,
      openSocket: (since) => openSocket(matchId, since),
      isHidden: () => document.hidden,
      skipReplays: () => !isMotionOn(),
      onOtherMessage,
      savedCopy: createSavedCopy(matchId),
    });
    feedRef.current = feed;
    feed.start();

    const goOnline = () => feed.setOnline(true);
    const goOffline = () => feed.setOnline(false);
    const onVisible = () => {
      if (document.hidden) feed.saveCopy(); // the page may be closed next
      else feed.resume();
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    document.addEventListener('visibilitychange', onVisible);

    // React runs this when the page goes away. Everything we opened is closed.
    return () => {
      feed.stop();
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [matchId, onOtherMessage]);

  return [snapshot, feedRef];
}
