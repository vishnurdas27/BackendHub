import { useEffect } from 'react';
import api from '../api/axios';
import { localDay } from './helpers';

const TICK_MS = 5000;
const PING_MS = 60000;
// No mouse, key, touch or scroll for this long counts as away.
const IDLE_MS = 2 * 60 * 1000;
const MAX_SECONDS = 120;

// While someone is signed in, tells the API once a minute that they're here
// and how many seconds they spent using the site since the last time. Time
// counts only while the page is in front and they've done something in the
// last two minutes; a page left open in the background or untouched adds
// nothing and doesn't show them as on the site.
export function useUsagePing(userId) {
  useEffect(() => {
    if (!userId) return undefined;
    let lastInput = Date.now();
    let lastTick = Date.now();
    let seconds = 0;

    const present = () => document.visibilityState === 'visible' && Date.now() - lastInput < IDLE_MS;
    const tick = () => {
      const now = Date.now();
      if (present()) seconds += (now - lastTick) / 1000;
      lastTick = now;
    };
    const send = () => {
      const whole = Math.min(MAX_SECONDS, Math.floor(seconds));
      seconds -= whole;
      api.post('/usage/ping', { seconds: whole, today: localDay() }).catch(() => { /* best effort */ });
    };
    const onInput = () => {
      if (!present()) lastTick = Date.now(); // coming back: don't count the time away
      lastInput = Date.now();
    };
    const onVisibility = () => {
      tick();
      if (document.visibilityState === 'hidden' && seconds >= 1) send();
      else if (document.visibilityState === 'visible') onInput();
    };

    send(); // seen now
    const ticker = setInterval(tick, TICK_MS);
    const pinger = setInterval(() => {
      tick();
      if (present()) send();
    }, PING_MS);
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(ticker);
      clearInterval(pinger);
      events.forEach((e) => window.removeEventListener(e, onInput));
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId]);
}
