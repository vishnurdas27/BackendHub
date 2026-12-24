import { useMemo } from 'react';
import { useContent } from '../context/ContentContext';
import { useProgress } from '../context/ProgressContext';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// "10 min", "1 day", "16 days", "3 mo": how long a card will wait.
export function formatWait(ms) {
  if (ms < DAY) return `${Math.max(1, Math.round(ms / MINUTE))} min`;
  const days = Math.round(ms / DAY);
  if (days === 1) return '1 day';
  return days < 45 ? `${days} days` : `${Math.round(days / 30)} mo`;
}

// Cards waiting for the signed-in person today: those due in the topics in
// their deck, plus new ones up to what's left of the day's limit. Worked out
// from their progress, so it changes as soon as they add a topic or answer a
// card. null while signed out or still loading.
export function useReviewDue() {
  const { topicsBySlug } = useContent();
  const { progress, loaded } = useProgress();
  return useMemo(() => {
    if (!loaded) return null;
    let due = 0;
    let waiting = 0;
    for (const [slug, t] of Object.entries(progress.topics)) {
      if (!t.inDeck) continue;
      due += t.cardsDue || 0;
      waiting += Math.max(0, (topicsBySlug.get(slug)?.cardCount || 0) - (t.cardsSeen || 0));
    }
    const { newToday = 0, newPerDay = 20 } = progress.review || {};
    return due + Math.min(waiting, Math.max(0, newPerDay - newToday));
  }, [progress, loaded, topicsBySlug]);
}
