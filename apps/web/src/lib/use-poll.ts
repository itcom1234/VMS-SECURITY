'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Pass a stable loader. A manual refresh supersedes any outstanding poll.
export function usePoll<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [updated, setUpdated] = useState<Date>();
  const sequence = useRef(0);
  const active = useRef<typeof load>();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const reload = useCallback(async function refresh() {
    if (active.current !== load) return;
    clearTimeout(timer.current);
    const request = ++sequence.current;
    try {
      const result = await load();
      if (request !== sequence.current) return;
      setData(result);
      setFailed(false);
      setUpdated(new Date());
    } catch {
      if (request === sequence.current) setFailed(true);
    } finally {
      if (request === sequence.current) timer.current = setTimeout(refresh, 5000);
    }
  }, [load]);

  useEffect(() => {
    active.current = load;
    setData(undefined);
    setFailed(false);
    void reload();
    return () => {
      active.current = undefined;
      sequence.current++;
      clearTimeout(timer.current);
    };
  }, [reload]);
  return { data, reload, failed, updated };
}
