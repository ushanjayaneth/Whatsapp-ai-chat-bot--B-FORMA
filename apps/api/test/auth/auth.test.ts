import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MeDto } from '@forma/shared';
import { totpAt } from '../../src/auth/totp';
import { createTestApp, resetDatabase, type TestApp } from '../support/app';
import { TestClient, TEST_ORIGIN, loginAs } from '../support/client';
import { TEST_PASSWORD, createUser, createWorld, type World } from '../support/world';

describe('authentication and access control', () => {
  let t: TestApp;
  let w: World;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t);
    w = await createWorld(t);
  });
  afterAll(async () => {
    await t.close();
  });

  describe('sign in', () => {
    it('signs in an account without MFA and returns who they are and what they may do', async () => {
      const c = new TestClient(t);
      const res = await c.post('/auth/login', { email: w.supportA.email, password: w.supportA.password });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      const me = res.body.me as MeDto;
      expect(me.user).toMatchObject({ email: w.supportA.email, role: 'CUSTOMER_SUPPORT', tenantId: w.tenantA.id });
      expect(me.tenant).toMatchObject({ slug: 'lanka-threads', currency: 'LKR' });
      expect(me.permissions).toContain('conversations:reply');
      expect(me.permissions).not.toContain('staff:manage');
      expect(me.mfaSetupRequired).toBe(false);
      expect(typeof me.csrfToken).toBe('string');
      const cookie = (res.headers['set-cookie'] as unknown as string[]).join(';');
      expect(cookie).toMatch(/forma_sid=/);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
    });

    it('never returns password hashes or MFA secrets', async () => {
      const c = await loginAs(t, w.supportA);
      const res = await c.get('/auth/me');
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|mfaSecret|argon2/i);
    });

    it('stores only a hash of the session token', async () => {
      const c = new TestClient(t);
      const res = await c.post('/auth/login', { email: w.packingA.email, password: w.packingA.password });
      const raw = /forma_sid=([^;]+)/.exec((res.headers['set-cookie'] as unknown as string[]).join(';'))![1]!;
      const sessions = await t.prisma.db.session.findMany({ where: { userId: w.packingA.id } });
      expect(sessions.length).toBeGreaterThan(0);
      for (const s of sessions) expect(s.tokenHash).not.toContain(decodeURIComponent(raw));
    });

    it('gives the same answer for a wrong password and an unknown email', async () => {
      const wrongPassword = await new TestClient(t).post('/auth/login', { email: w.deliveryA.email, password: 'Wrong-Password-1234' });
      const unknownEmail = await new TestClient(t).post('/auth/login', { email: 'nobody@test.example', password: 'Wrong-Password-1234' });
      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toMatchObject({ error: 'invalid_credentials' });
      expect(unknownEmail.body.message).toBe(wrongPassword.body.message);
      expect(unknownEmail.body.error).toBe(wrongPassword.body.error);
    });

    it('rejects malformed input with field-level issues', async () => {
      const res = await new TestClient(t).post('/auth/login', { email: 'not-an-email' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('validation_failed');
      expect(res.body.issues).toHaveProperty('email');
      expect(res.body.issues).toHaveProperty('password');
    });

    it('locks an account after repeated wrong passwords, even for the right one, and unlocks after the lock expires', async () => {
      const victim = await createUser(t, { tenantId: w.tenantA.id, role: 'CUSTOMER_SUPPORT' });
      const c = new TestClient(t);
      for (let i = 0; i < 5; i++) {
        const res = await c.post('/auth/login', { email: victim.email, password: 'Wrong-Password-1234' });
        expect(res.status).toBe(401);
      }
      const locked = await c.post('/auth/login', { email: victim.email, password: victim.password });
      expect(locked.status).toBe(423);
      expect(locked.body.error).toBe('locked');
      await t.prisma.db.user.update({ where: { id: victim.id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
      const ok = await c.post('/auth/login', { email: victim.email, password: victim.password });
      expect(ok.status).toBe(200);
    });

    it('does not let a disabled user or a suspended business sign in', async () => {
      const disabled = await createUser(t, { tenantId: w.tenantA.id, role: 'CUSTOMER_SUPPORT' });
      await t.prisma.db.user.update({ where: { id: disabled.id }, data: { status: 'DISABLED' } });
      expect((await new TestClient(t).post('/auth/login', { email: disabled.email, password: disabled.password })).status).toBe(401);

      const tenant = await t.prisma.db.tenant.create({ data: { name: 'Suspended Shop', slug: 'suspended-shop', status: 'SUSPENDED' } });
      const stuck = await createUser(t, { tenantId: tenant.id, role: 'CUSTOMER_SUPPORT' });
      const res = await new TestClient(t).post('/auth/login', { email: stuck.email, password: stuck.password });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('tenant_suspended');
    });

    it('ends an existing session when someone signs in again on the same browser', async () => {
      const c = await loginAs(t, w.supportA);
      const before = await t.prisma.db.session.count({ where: { userId: w.supportA.id, revokedAt: null } });
      await c.post('/auth/login', { email: w.supportA.email, password: w.supportA.password });
      const after = await t.prisma.db.session.count({ where: { userId: w.supportA.id, revokedAt: null } });
      expect(after).toBe(before);
    });
  });

  describe('multi-factor authentication', () => {
    it('asks for a code after the password and keeps the session unusable until it is given', async () => {
      const c = new TestClient(t);
      const login = await c.post('/auth/login', { email: w.ownerA.email, password: w.ownerA.password });
      expect(login.body).toEqual({ status: 'mfa_required' });
      const early = await c.get('/auth/me');
      expect(early.status).toBe(401);
      expect(early.body.error).toBe('mfa_required');
      const early2 = await c.get('/probe/whoami');
      expect(early2.status).toBe(401);
      expect(early2.body.error).toBe('mfa_required');
    });

    it('rejects a wrong code, accepts the right one and rotates the cookie', async () => {
      await t.prisma.db.user.update({ where: { id: w.ownerA.id }, data: { mfaLastUsedStep: null, failedLoginCount: 0, lockedUntil: null } });
      const c = new TestClient(t);
      await c.post('/auth/login', { email: w.ownerA.email, password: w.ownerA.password });
      const bad = await c.post('/auth/mfa/verify', { code: '000000' });
      expect(bad.status).toBe(401);
      expect(bad.body.error).toBe('invalid_code');
      const good = await c.post('/auth/mfa/verify', { code: totpAt(w.ownerA.mfaSecret!, Date.now()) });
      expect(good.status).toBe(200);
      expect(good.body.status).toBe('ok');
      expect((good.headers['set-cookie'] as unknown as string[]).join(';')).toMatch(/forma_sid=/);
      c.csrf = good.body.me.csrfToken;
      expect((await c.get('/probe/whoami')).status).toBe(200);
    });

    it('does not accept the same code twice (replay protection)', async () => {
      await t.prisma.db.user.update({ where: { id: w.ownerA.id }, data: { mfaLastUsedStep: null, failedLoginCount: 0, lockedUntil: null } });
      const code = totpAt(w.ownerA.mfaSecret!, Date.now());
      const first = new TestClient(t);
      await first.post('/auth/login', { email: w.ownerA.email, password: w.ownerA.password });
      expect((await first.post('/auth/mfa/verify', { code })).status).toBe(200);
      const second = new TestClient(t);
      await second.post('/auth/login', { email: w.ownerA.email, password: w.ownerA.password });
      const replay = await second.post('/auth/mfa/verify', { code });
      expect(replay.status).toBe(401);
      expect(replay.body.error).toBe('invalid_code');
    });

    it('locks the account after repeated wrong codes', async () => {
      const user = await createUser(t, { tenantId: w.tenantA.id, role: 'DEVELOPER' });
      const c = new TestClient(t);
      await c.post('/auth/login', { email: user.email, password: user.password });
      for (let i = 0; i < 5; i++) expect((await c.post('/auth/mfa/verify', { code: '111111' })).status).toBe(401);
      expect((await c.post('/auth/mfa/verify', { code: totpAt(user.mfaSecret!, Date.now()) })).status).toBe(423);
    });

    it('makes a privileged user without MFA enrol before doing anything else, then enrols them', async () => {
      const owner = await createUser(t, { tenantId: w.tenantA.id, role: 'BUSINESS_OWNER', mfa: false });
      const c = new TestClient(t);
      const login = await c.post('/auth/login', { email: owner.email, password: owner.password });
      expect(login.body.status).toBe('ok');
      expect(login.body.me.mfaSetupRequired).toBe(true);
      c.csrf = login.body.me.csrfToken;

      const blocked = await c.get('/probe/whoami');
      expect(blocked.status).toBe(403);
      expect(blocked.body.error).toBe('mfa_setup_required');
      expect((await c.get('/auth/me')).status).toBe(200);

      const setup = await c.post('/auth/mfa/setup');
      expect(setup.status).toBe(200);
      expect(setup.body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
      expect(setup.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);

      const wrong = await c.post('/auth/mfa/enable', { code: '000000' });
      expect(wrong.status).toBe(401);
      const enabled = await c.post('/auth/mfa/enable', { code: totpAt(setup.body.secret, Date.now()) });
      expect(enabled.status).toBe(200);
      expect(enabled.body.recoveryCodes).toHaveLength(10);
      expect((await c.get('/probe/whoami')).status).toBe(200);
      expect((await c.get('/auth/me')).body.mfaSetupRequired).toBe(false);

      // The stored secret is encrypted, and recovery codes are stored only as hashes.
      const row = await t.prisma.db.user.findUniqueOrThrow({ where: { id: owner.id } });
      expect(row.mfaSecretEnc).not.toContain(setup.body.secret);
      expect(row.mfaPendingSecretEnc).toBeNull();
      for (const code of enabled.body.recoveryCodes as string[]) expect(row.mfaRecoveryHashes.join(',')).not.toContain(code);

      // A recovery code signs in once and then no longer works.
      const code = (enabled.body.recoveryCodes as string[])[0]!;
      const viaRecovery = new TestClient(t);
      await viaRecovery.post('/auth/login', { email: owner.email, password: owner.password });
      expect((await viaRecovery.post('/auth/mfa/verify', { code })).status).toBe(200);
      const again = new TestClient(t);
      await again.post('/auth/login', { email: owner.email, password: owner.password });
      expect((await again.post('/auth/mfa/verify', { code })).status).toBe(401);
    });

    it('lets an optional-MFA role turn MFA on and off, but not a required role', async () => {
      const staff = await createUser(t, { tenantId: w.tenantA.id, role: 'CUSTOMER_SUPPORT', mfa: true });
      const c = await loginAs(t, staff);
      const off = await c.post('/auth/mfa/disable', { password: staff.password, code: totpAt(staff.mfaSecret!, Date.now() + 30_000) });
      expect(off.status).toBe(204);
      expect((await c.get('/auth/me')).body.user.mfaEnabled).toBe(false);

      const owner = await loginAs(t, w.ownerB);
      const refused = await owner.post('/auth/mfa/disable', { password: w.ownerB.password, code: totpAt(w.ownerB.mfaSecret!, Date.now() + 30_000) });
      expect(refused.status).toBe(403);
    });
  });

  describe('request forgery protection', () => {
    it('refuses a state-changing request without the CSRF token, or with a wrong one', async () => {
      const c = await loginAs(t, w.ownerA);
      const csrf = c.csrf;
      c.csrf = null;
      const missing = await c.post('/probe/customers', { phone: '+94771110001' });
      expect(missing.status).toBe(403);
      expect(missing.body.error).toBe('csrf_failed');
      c.csrf = 'not-the-token';
      expect((await c.post('/probe/customers', { phone: '+94771110001' })).status).toBe(403);
      c.csrf = csrf;
      expect((await c.post('/probe/customers', { phone: '+94771110001' })).status).toBe(201);
    });

    it('does not accept a CSRF token from another session', async () => {
      const a = await loginAs(t, w.ownerA);
      const b = await loginAs(t, w.ownerB);
      a.csrf = b.csrf;
      expect((await a.post('/probe/customers', { phone: '+94771110002' })).status).toBe(403);
    });

    it('refuses requests from a foreign origin and cookie requests without any origin', async () => {
      const c = await loginAs(t, w.ownerA);
      const foreign = await c.post('/probe/customers', { phone: '+94771110003' }).set('Origin', 'https://evil.example');
      expect(foreign.status).toBe(403);
      const loginFromEvil = await new TestClient(t).post('/auth/login', { email: w.supportA.email, password: w.supportA.password }).set('Origin', 'https://evil.example');
      expect(loginFromEvil.status).toBe(403);
      const noOrigin = await c.post('/probe/customers', { phone: '+94771110004' }).unset('Origin');
      expect(noOrigin.status).toBe(403);
      // Reading is not state-changing, so a foreign origin is only stopped by CORS in the browser.
      expect((await c.get('/auth/me')).status).toBe(200);
    });

    it('allows the configured web origin and answers its CORS preflight with credentials', async () => {
      const pre = await new TestClient(t).agent
        .options('/api/auth/login')
        .set('Origin', TEST_ORIGIN)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');
      expect(pre.status).toBe(204);
      expect(pre.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
      expect(pre.headers['access-control-allow-credentials']).toBe('true');
      const evil = await new TestClient(t).agent.options('/api/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
      expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('sessions', () => {
    it('refuses requests without a session', async () => {
      const res = await new TestClient(t).get('/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('unauthorized');
      expect(res.body.requestId).toBeTruthy();
    });

    it('ends the session on logout', async () => {
      const c = await loginAs(t, w.supportA);
      expect((await c.post('/auth/logout')).status).toBe(204);
      expect((await c.get('/auth/me')).status).toBe(401);
    });

    it('lists active sessions, marks the current one and revokes another', async () => {
      const one = await loginAs(t, w.deliveryA);
      const two = await loginAs(t, w.deliveryA);
      const list = await one.get('/auth/sessions');
      expect(list.status).toBe(200);
      expect(list.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
      const other = list.body.find((s: { current: boolean }) => !s.current);
      expect((await one.delete(`/auth/sessions/${other.id}`)).status).toBe(204);
      expect((await two.get('/auth/me')).status).toBe(401);
      expect((await one.get('/auth/me')).status).toBe(200);
      expect((await one.delete(`/auth/sessions/${other.id}`)).status).toBe(404);
    });

    it('cannot revoke somebody else’s session', async () => {
      const mine = await loginAs(t, w.supportB);
      const theirs = await loginAs(t, w.ownerB);
      const list = await theirs.get('/auth/sessions');
      expect((await mine.delete(`/auth/sessions/${list.body[0].id}`)).status).toBe(404);
      expect((await theirs.get('/auth/me')).status).toBe(200);
    });

    it('revokes every other session when the password changes, and the new password works', async () => {
      const user = await createUser(t, { tenantId: w.tenantA.id, role: 'CUSTOMER_SUPPORT' });
      const one = await loginAs(t, user);
      const two = await loginAs(t, user);
      const bad = await one.post('/auth/password', { currentPassword: 'Wrong-Password-1234', newPassword: 'A-Brand-New-Passphrase-77' });
      expect(bad.status).toBe(401);
      const weak = await one.post('/auth/password', { currentPassword: user.password, newPassword: 'short' });
      expect(weak.status).toBe(400);
      const ok = await one.post('/auth/password', { currentPassword: user.password, newPassword: 'A-Brand-New-Passphrase-77' });
      expect(ok.status).toBe(200);
      expect(ok.body.otherSessionsEnded).toBe(1);
      expect((await two.get('/auth/me')).status).toBe(401);
      expect((await one.get('/auth/me')).status).toBe(200);
      expect((await new TestClient(t).post('/auth/login', { email: user.email, password: user.password })).status).toBe(401);
      expect((await new TestClient(t).post('/auth/login', { email: user.email, password: 'A-Brand-New-Passphrase-77' })).status).toBe(200);
    });

    it('updates the profile', async () => {
      const c = await loginAs(t, w.supportB);
      const res = await c.patch('/auth/profile', { name: 'Nimali Perera', locale: 'si' });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ name: 'Nimali Perera', locale: 'si' });
    });
  });

  describe('permissions and tenant isolation through the HTTP pipeline', () => {
    it('enforces the permissions a route declares', async () => {
      const packing = await loginAs(t, w.packingA);
      expect((await packing.get('/probe/products-read')).status).toBe(200);
      const denied = await packing.post('/probe/inventory-adjust');
      expect(denied.status).toBe(403);
      expect(denied.body.error).toBe('forbidden');
      expect((await (await loginAs(t, w.ownerA)).post('/probe/inventory-adjust')).status).toBe(200);
    });

    it('keeps the platform operator away from business data', async () => {
      const admin = await loginAs(t, w.admin);
      expect((await admin.get('/probe/products-read')).status).toBe(403);
      expect((await admin.get('/probe/customers')).status).toBe(403);
    });

    it('shows each business only its own rows', async () => {
      const a = await loginAs(t, w.ownerA);
      const b = await loginAs(t, w.ownerB);
      const createdA = await a.post('/probe/customers', { phone: '+94770000001' });
      const createdB = await b.post('/probe/customers', { phone: '+94770000002' });
      expect(createdA.body.tenantId).toBe(w.tenantA.id);
      expect(createdB.body.tenantId).toBe(w.tenantB.id);
      const listA = (await a.get('/probe/customers')).body as { phone: string }[];
      const listB = (await b.get('/probe/customers')).body as { phone: string }[];
      expect(listA.map((c) => c.phone)).toContain('+94770000001');
      expect(listA.map((c) => c.phone)).not.toContain('+94770000002');
      expect(listB.map((c) => c.phone)).toContain('+94770000002');
      expect(listB.map((c) => c.phone)).not.toContain('+94770000001');
    });

    it('returns nothing when the tenant context is forgotten', async () => {
      const a = await loginAs(t, w.ownerA);
      await a.post('/probe/customers', { phone: '+94770000003' });
      expect((await a.get('/probe/customers-unscoped')).body).toEqual([]);
    });
  });

  describe('platform endpoints', () => {
    it('serves health and meta without a session and sets request-id and security headers', async () => {
      const c = new TestClient(t);
      const health = await c.get('/health');
      expect(health.status).toBe(200);
      expect(health.body.status).toBe('ok');
      const meta = await c.get('/meta');
      expect(meta.body).toMatchObject({ appName: 'FORMA AI Sales', simulatorEnabled: true });
      expect(meta.headers['x-request-id']).toBeTruthy();
      expect(meta.headers['x-content-type-options']).toBe('nosniff');
      expect(meta.headers['x-powered-by']).toBeUndefined();
      expect(meta.headers['content-security-policy']).toContain("default-src 'none'");
    });

    it('uses one error shape and never leaks internals for unknown routes', async () => {
      // Unmatched routes are answered by the router before any guard runs, so they look the same signed in or out.
      const res = await new TestClient(t).get('/does-not-exist');
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ statusCode: 404, error: 'not_found' });
      const authed = await (await loginAs(t, w.supportA)).get('/does-not-exist');
      expect(authed.status).toBe(404);
      expect(authed.body).toMatchObject({ statusCode: 404, error: 'not_found' });
      expect(JSON.stringify(authed.body)).not.toMatch(/stack|node_modules|prisma/i);
    });
  });

  it('used the documented demo password length', () => {
    expect(TEST_PASSWORD.length).toBeGreaterThanOrEqual(12);
  });
});
