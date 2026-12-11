import { useEffect, useState, type ReactNode } from 'react';
import { MotionKitProvider } from '../vendor/palstack-motion-kit';
import '../vendor/palstack-motion-kit/motion.css';

const QUERY = '(prefers-reduced-motion: reduce)';
const deviceReduces = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY)?.matches;

/** Core has no in-app Reduce motion switch, so the device setting is the answer, followed live as it changes. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduced, setReduced] = useState(deviceReduces);
  useEffect(() => {
    const mq = typeof window !== 'undefined' ? window.matchMedia?.(QUERY) : undefined;
    if (!mq?.addEventListener) return undefined;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return <MotionKitProvider reduced={reduced}>{children}</MotionKitProvider>;
}
