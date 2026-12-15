export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret',
  webOrigin: process.env.WEB_ORIGIN || 'http://localhost:5173',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  // Demo controls (clock skip, reset, Live Night): always on outside production,
  // and on a live site only when DEMO_MODE=true.
  demoMode: process.env.NODE_ENV !== 'production' || process.env.DEMO_MODE === 'true',
  cookieName: 'fl_token',
  tokenDays: 7,
};

if (config.isProduction && config.jwtSecret === 'dev-only-secret') {
  throw new Error('Set JWT_SECRET before running in production.');
}
