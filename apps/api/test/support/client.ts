import supertest from 'supertest';
import type { LoginResultDto, MeDto } from '@forma/shared';
import { totpAt } from '../../src/auth/totp';
import type { TestApp } from './app';
import type { WorldUser } from './world';

export const TEST_ORIGIN = 'http://localhost:3000';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * A browser stand-in: keeps the session cookie, sends the Origin header and the CSRF token like the web app does.
 * Paths are relative to `/api`.
 */
export class TestClient {
  readonly agent: ReturnType<typeof supertest.agent>;
  csrf: string | null = null;
  me: MeDto | null = null;

  constructor(private readonly t: TestApp) {
    this.agent = supertest.agent(t.server);
  }

  private prepare(test: supertest.Test, method: Method): supertest.Test {
    test.set('Origin', TEST_ORIGIN);
    if (method !== 'get' && this.csrf) test.set('x-csrf-token', this.csrf);
    return test;
  }

  get(path: string) {
    return this.prepare(this.agent.get(`/api${path}`), 'get');
  }
  post(path: string, body?: unknown) {
    const test = this.prepare(this.agent.post(`/api${path}`), 'post');
    return body === undefined ? test : test.send(body as object);
  }
  put(path: string, body?: unknown) {
    const test = this.prepare(this.agent.put(`/api${path}`), 'put');
    return body === undefined ? test : test.send(body as object);
  }
  patch(path: string, body?: unknown) {
    const test = this.prepare(this.agent.patch(`/api${path}`), 'patch');
    return body === undefined ? test : test.send(body as object);
  }
  delete(path: string) {
    return this.prepare(this.agent.delete(`/api${path}`), 'delete');
  }

  /**
   * Signs in like the web app: password, then the authenticator code when the account has MFA. The last-used TOTP step
   * is cleared first so a test can sign the same user in several times; the replay-protection tests do not use this.
   */
  async login(user: WorldUser): Promise<this> {
    const first = await this.post('/auth/login', { email: user.email, password: user.password });
    if (first.status !== 200) throw new Error(`Login failed for ${user.email}: ${first.status} ${JSON.stringify(first.body)}`);
    let result = first.body as LoginResultDto;
    if (result.status === 'mfa_required') {
      if (!user.mfaSecret) throw new Error(`${user.email} needs an MFA code but the test user has no secret`);
      await this.t.prisma.db.user.update({ where: { id: user.id }, data: { mfaLastUsedStep: null } });
      const second = await this.post('/auth/mfa/verify', { code: totpAt(user.mfaSecret, Date.now()) });
      if (second.status !== 200) throw new Error(`MFA failed for ${user.email}: ${second.status} ${JSON.stringify(second.body)}`);
      result = second.body as LoginResultDto;
    }
    if (result.status !== 'ok') throw new Error('Unexpected login result');
    this.me = result.me;
    this.csrf = result.me.csrfToken;
    return this;
  }
}

/** A client that is already signed in as `user`. */
export async function loginAs(t: TestApp, user: WorldUser): Promise<TestClient> {
  return new TestClient(t).login(user);
}
