import { requireStaffOrigin } from '../src/modules/staff-access/staff-access.service';

describe('staff request origins', () => {
  const original = process.env.PUBLIC_WEB_ORIGIN;

  beforeEach(() => { process.env.PUBLIC_WEB_ORIGIN = 'https://beauty.example.test'; });
  afterAll(() => {
    if (original === undefined) delete process.env.PUBLIC_WEB_ORIGIN;
    else process.env.PUBLIC_WEB_ORIGIN = original;
  });

  it('allows the configured tunnel and both fixed local origins', () => {
    expect(() => requireStaffOrigin('https://beauty.example.test')).not.toThrow();
    expect(() => requireStaffOrigin('http://localhost:17173')).not.toThrow();
    expect(() => requireStaffOrigin('http://127.0.0.1:17173')).not.toThrow();
  });

  it('continues to reject origins outside the configured and local allowlist', () => {
    expect(() => requireStaffOrigin('https://attacker.example')).toThrow('Originea cererii nu este permisă.');
    expect(() => requireStaffOrigin(undefined)).toThrow('Originea cererii nu este permisă.');
  });
});
