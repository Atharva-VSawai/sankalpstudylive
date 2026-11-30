import { createContext, createElement, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo } from 'react-native';

const ReducedMotion = createContext(true);

export function MotionProvider({ children }: PropsWithChildren) {
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    let active = true;
    let changed = false;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      changed = true;
      setReduced(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !changed) setReduced(enabled);
    }).catch(() => undefined);
    return () => {
      active = false;
      listener.remove();
    };
  }, []);

  return createElement(ReducedMotion.Provider, { value: reduced }, children);
}

export function useReducedMotion() {
  return useContext(ReducedMotion);
}
