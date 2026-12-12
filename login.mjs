import crypto from 'node:crypto';
import { BASE, StopError, settle, bodyText, lost } from './lib.mjs';

function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', key).update(ctr).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
export async function reauth2(page) {
  const { MS_EMAIL, MS_PASSWORD, MS_TOTP, MS_ACCOUNT } = process.env;
  const on = () => /login\.microsoftonline\.com|login\.live\.com/.test(page.url());
  await page.goto(BASE + '/web/login', { waitUntil: 'domcontentloaded' });
  await page.getByText(/microsoft/i).first().click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(3000);
  if (on()) {
    const tile = page.getByText(new RegExp(MS_ACCOUNT || MS_EMAIL || 'l1f26bssc0038', 'i')).first();
    if (await tile.isVisible().catch(() => false)) { await tile.click().catch(() => {}); await page.waitForTimeout(3000); }
    if (on() && MS_EMAIL && MS_PASSWORD) {
      const em = page.locator('input[name="loginfmt"]');
      if (await em.isVisible().catch(() => false)) { await em.fill(MS_EMAIL); await page.locator('#idSIButton9').click(); await page.waitForTimeout(2500); }
      const pw = page.locator('input[name="passwd"]');
      if (await pw.isVisible().catch(() => false)) { await pw.fill(MS_PASSWORD); await page.locator('#idSIButton9').click(); await page.waitForTimeout(3000); }
      if (MS_TOTP) {
        const code = page.locator('input[name="otc"], #idTxtBx_SAOTCC_OTC');
        if (!(await code.isVisible().catch(() => false))) {
          await page.getByText(/different way|another way|can't use|cannot use/i).first().click().catch(() => {}); await page.waitForTimeout(1500);
          await page.getByText(/verification code|authenticator app/i).first().click().catch(() => {}); await page.waitForTimeout(1500);
        }
        if (await code.isVisible().catch(() => false)) { await code.fill(totp(MS_TOTP)); await page.locator('#idSubmit_SAOTCC_Continue, #idSIButton9').first().click(); await page.waitForTimeout(3000); }
      }
      if (/stay signed in/i.test(await bodyText(page).catch(() => ''))) await page.locator('#idSIButton9').click().catch(() => {});
    }
    await page.waitForURL(/horizon\.ucp\.edu\.pk/, { timeout: 20000 }).catch(() => {});
  }
  await settle(page, 1500);
  await page.goto(BASE + '/student/dashboard', { waitUntil: 'domcontentloaded' });
  await settle(page, 1000);
  if (lost(page)) throw new StopError('auth_failed', 'automatic re-login failed at ' + page.url().slice(0, 70));
}
// END login
