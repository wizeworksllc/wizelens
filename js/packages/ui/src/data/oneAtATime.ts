// A page that loads again on a timer: a slow answer is kept, and no second request for the same thing goes out meanwhile.

export interface Loader {
  /** Load this address, unless it is on its way. Its answer counts until another address is asked for. */
  ask(url: string): void;
  /** Nobody waits any more: an answer that still comes is dropped. */
  stop(): void;
}

export interface LoaderDeps<T> {
  load(url: string): Promise<T>;
  loaded(url: string, data: T): void;
  failed(url: string, error: string): void;
}

export function oneAtATime<T>(d: LoaderDeps<T>): Loader {
  let busy: string | null = null;
  let wanted: string | null = null;
  const run = async (url: string) => {
    try {
      const data = await d.load(url);
      if (wanted === url) d.loaded(url, data);
    } catch (err) {
      if (wanted === url) d.failed(url, err instanceof Error ? err.message : String(err));
    } finally {
      if (busy === url) busy = null;
    }
  };
  return {
    ask: (url) => {
      wanted = url;
      if (busy === url) return;
      busy = url;
      void run(url);
    },
    stop: () => void (wanted = null),
  };
}
