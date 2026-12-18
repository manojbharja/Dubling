import { useCallback, useEffect, useRef, useState } from 'react';
import {
  armCoinSoundOnFirstGesture,
  isCoinSoundMuted,
  playCoinDropSound,
  setCoinSoundMuted,
} from '../lib/coinSound';

/**
 * Counts wallet balance smoothly on page refresh / balance increase
 * and plays falling-coins audio (with automatic first-gesture fallback
 * if browser autoplay policy suspends Web Audio on initial load).
 */
export function useAnimatedWallet(targetBalance: number, active: boolean) {
  const [displayBalance, setDisplayBalance] = useState<number>(0);
  const [isCounting, setIsCounting] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => isCoinSoundMuted());

  const rafRef = useRef<number | null>(null);
  const hasPlayedInitialRef = useRef<boolean>(false);
  const lastBalanceRef = useRef<number>(0);
  const displayRef = useRef<number>(0);

  const runCountAnimation = useCallback((fromVal: number, toVal: number, playAudio: boolean) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (playAudio && toVal > 0) {
      void playCoinDropSound(toVal >= 10000 ? 10 : 7).then((played) => {
        if (!played && !isCoinSoundMuted()) {
          armCoinSoundOnFirstGesture(() => {
            // Replay count-up + coin sound together on first tap if browser blocked refresh autoplay
            runCountAnimation(0, toVal, true);
          });
        }
      });
    }

    if (prefersReduced || Math.abs(toVal - fromVal) < 0.01) {
      displayRef.current = toVal;
      setDisplayBalance(toVal);
      setIsCounting(false);
      return;
    }

    const duration = 1250;
    const startTime = performance.now();
    setIsCounting(true);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const current = fromVal + (toVal - fromVal) * eased;
      const rounded = Math.round(current * 100) / 100;
      displayRef.current = rounded;
      setDisplayBalance(rounded);

      if (t < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        displayRef.current = toVal;
        setDisplayBalance(toVal);
        setIsCounting(false);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    if (!active) {
      hasPlayedInitialRef.current = false;
      lastBalanceRef.current = 0;
      displayRef.current = 0;
      setDisplayBalance(0);
      return;
    }

    if (!hasPlayedInitialRef.current) {
      hasPlayedInitialRef.current = true;
      lastBalanceRef.current = targetBalance;
      runCountAnimation(0, targetBalance, true);
      return;
    }

    if (Math.abs(targetBalance - lastBalanceRef.current) >= 0.01) {
      const prev = lastBalanceRef.current;
      lastBalanceRef.current = targetBalance;
      // Play falling coins when wallet balance increases (deposit / 30-min settlement)
      runCountAnimation(displayRef.current, targetBalance, targetBalance > prev);
    }
  }, [active, targetBalance, runCountAnimation]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const replayBalanceWithSound = useCallback(() => {
    runCountAnimation(0, targetBalance, true);
  }, [runCountAnimation, targetBalance]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      setCoinSoundMuted(next);
      if (!next && targetBalance > 0) {
        void playCoinDropSound(6);
      }
      return next;
    });
  }, [targetBalance]);

  return {
    displayBalance,
    isCounting,
    muted,
    toggleMute,
    replayBalanceWithSound,
  };
}
