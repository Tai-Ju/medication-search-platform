import { useCallback, useState } from 'react';

const SEEN_KEY = 'mp_tour_seen_v1';

function readSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* 無痕視窗 */ }
}

export function useTour() {
  const [step, setStep] = useState(null);
  const [welcome, setWelcome] = useState(() => !readSeen());
  const start = useCallback(() => { setWelcome(false); markSeen(); setStep(0); }, []);
  const skip = useCallback(() => { setWelcome(false); markSeen(); }, []);
  const stop = useCallback(() => { setStep(null); markSeen(); }, []);
  return { step, setStep, welcome, start, skip, stop };
}

