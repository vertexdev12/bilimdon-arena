import { describe, expect, it } from 'vitest';
import { signInitData, verifyInitData } from './initData';

const TOKEN = '123456:TEST-token';
const user = JSON.stringify({ id: 42, first_name: 'Ali', username: 'ali' });

describe('initData HMAC', () => {
  it('to\'g\'ri imzoni qabul qiladi va start_param qaytaradi', () => {
    const now = Date.now();
    const raw = signInitData({ user, auth_date: String(Math.floor(now / 1000)), start_param: 's_abc123' }, TOKEN);
    const v = verifyInitData(raw, TOKEN, 3600, now);
    expect(v.user.id).toBe(42);
    expect(v.startParam).toBe('s_abc123');
  });
  it('o\'zgartirilgan ma\'lumotni rad etadi', () => {
    const raw = signInitData({ user, auth_date: String(Math.floor(Date.now() / 1000)) }, TOKEN);
    const tampered = raw.replace('Ali', 'Vali');
    expect(() => verifyInitData(tampered, TOKEN)).toThrow(/Imzo/);
  });
  it('boshqa bot tokeni bilan imzolanganini rad etadi', () => {
    const raw = signInitData({ user, auth_date: String(Math.floor(Date.now() / 1000)) }, 'other:token');
    expect(() => verifyInitData(raw, TOKEN)).toThrow();
  });
  it('eskirgan initData\'ni rad etadi', () => {
    const raw = signInitData({ user, auth_date: '1000' }, TOKEN);
    expect(() => verifyInitData(raw, TOKEN, 3600)).toThrow(/eskirgan/);
  });
});
