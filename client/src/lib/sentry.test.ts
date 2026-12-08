import * as Sentry from '@sentry/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sentry/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/react')>()),
  init: vi.fn(),
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Sentry 개인정보 수집 정책', () => {
  it('DSN이 없으면 원격 계측을 시작하지 않는다', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', '');
    const { initSentry } = await import('./sentry');

    initSentry();

    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('실제 v11 SDK에서도 기존 수집 제한을 유지하고 한 번만 초기화한다', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.invalid/1');
    const { initSentry } = await import('./sentry');

    initSentry();
    initSentry();

    expect(Sentry.init).toHaveBeenCalledOnce();
    const options = vi.mocked(Sentry.init).mock.calls[0]?.[0];
    expect(options).toBeDefined();

    // 실제 SDK가 옵션을 해석하도록 하여 누락된 항목이 수집 허용으로 바뀌는 회귀를 잡는다.
    const client = new Sentry.BrowserClient({
      ...options,
      integrations: [],
      stackParser: () => [],
      transport: () => ({
        send: async () => ({ statusCode: 200 }),
        flush: async () => true,
      }),
    });
    const collection = client.getDataCollectionOptions();

    expect(collection.userInfo).toBe(false);
    expect(collection.cookies).toBe(false);
    expect(collection.httpBodies).toEqual([]);
    expect(collection.genAI).toEqual({ inputs: false, outputs: false });
    expect(collection.mcp).toEqual({ inputs: false, outputs: false });
    expect(collection.databaseQueryData).toBe(false);
    expect(collection.queues).toBe(false);
    expect(collection.graphQL).toEqual({ document: false, variables: false });
    for (const filtered of [
      collection.httpHeaders.request,
      collection.httpHeaders.response,
      collection.urlQueryParams,
    ]) {
      expect(filtered).toEqual({
        deny: expect.arrayContaining(['forwarded', '-ip', 'remote-', 'via', '-user']),
      });
    }
  });
});
