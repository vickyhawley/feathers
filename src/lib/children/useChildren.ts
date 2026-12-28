'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Child, ChildrenPayload } from './types';

type ChildrenState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; children: Child[] };

export function useChildren(): { state: ChildrenState; retry: () => void } {
  const [state, setState] = useState<ChildrenState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/children', { signal: controller.signal });
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        const payload = (await response.json()) as ChildrenPayload;
        const children = payload.children.map(
          ([englishName, arabicName, age, dateOfBirth, sex, release], index): Child => ({
            index, englishName, arabicName, age, dateOfBirth, sex, release,
          }),
        );
        if (!controller.signal.aborted) setState({ status: 'ready', children });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Could not load the names', error);
        setState({ status: 'error' });
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((previous) => previous + 1);
  }, []);

  return { state, retry };
}
