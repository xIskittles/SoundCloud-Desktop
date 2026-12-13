// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const chatBridge = new Proxy(
  {},
  {
    get: () => async () => null,
  },
) as Record<string, (...args: unknown[]) => Promise<any>>;
