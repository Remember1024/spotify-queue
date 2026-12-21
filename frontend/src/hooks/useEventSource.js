import { useEffect, useRef } from 'react';

export function useEventSource(handlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const source = new EventSource('/api/events');

    const bind = (eventName) => {
      source.addEventListener(eventName, (event) => {
        try {
          const payload = JSON.parse(event.data);
          handlersRef.current?.[eventName]?.(payload);
        } catch {
          // ignore malformed SSE JSON
        }
      });
    };

    bind('connected');
    bind('queue_updated');
    bind('playback_updated');
    bind('settings_updated');
    bind('skip_vote_updated');

    return () => {
      source.close();
    };
  }, []);
}

