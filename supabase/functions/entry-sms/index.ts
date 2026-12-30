import {
  clientIp,
  corsFor,
  createLimiter,
  envKey,
  ipKey,
  json,
  serve,
  publishableKey,
} from '../_shared/http.ts';

const tooMany = createLimiter();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeMobile(raw: unknown): { digits: string; mobile10: string } | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return null;
  return { digits, mobile10: digits.slice(-10) };
}

async function dispatchSms(to: { digits: string; mobile10: string }, message: string): Promise<{ ok: boolean; provider?: string; error?: string; status?: number }> {
  const preferred = String(Deno.env.get('AYM_SMS_PROVIDER') || '').trim().toLowerCase();
  const webhookUrl = String(Deno.env.get('AYM_SMS_WEBHOOK_URL') || '').trim();
  const webhookSecret = String(Deno.env.get('AYM_SMS_WEBHOOK_SECRET') || '').trim();
  const msg91Key = String(Deno.env.get('MSG91_AUTH_KEY') || '').trim();
  const msg91Template = String(Deno.env.get('MSG91_TEMPLATE_ID') || '').trim();
  const msg91Sender = String(Deno.env.get('MSG91_SENDER_ID') || '').trim();
  const fast2smsKey = String(Deno.env.get('FAST2SMS_API_KEY') || '').trim();
  const fast2smsRoute = String(Deno.env.get('FAST2SMS_ROUTE') || 'q').trim() || 'q';

  const provider = preferred || (webhookUrl ? 'webhook' : msg91Key ? 'msg91' : fast2smsKey ? 'fast2sms' : '');
  if (!provider) {
    return { ok: false, error: 'sms_provider_not_configured', status: 503 };
  }

  if (provider === 'webhook') {
    /* Same rules as the self-hosted server (server/index.mjs dispatchSms):
     * HTTPS only, no credentials embedded in the URL, never follow a redirect
     * (a redirect would carry X-Webhook-Secret and the message body to a
     * destination the operator never configured), and a hard timeout so a hung
     * gateway cannot hold the function open. An invalid destination is reported
     * before anything is dialled. */
    let webhook: URL;
    try {
      webhook = new URL(webhookUrl);
    } catch (_) {
      return { ok: false, error: 'sms_provider_not_configured', status: 503 };
    }
    if (webhook.protocol !== 'https:' || webhook.username || webhook.password) {
      return { ok: false, error: 'sms_provider_not_configured', status: 503 };
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (webhookSecret) headers['X-Webhook-Secret'] = webhookSecret;
    let resp: Response;
    try {
      resp = await fetch(webhook.toString(), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers,
        body: JSON.stringify({ to: '+' + (to.digits.length === 10 ? '91' + to.mobile10 : to.digits), mobile: to.mobile10, message, sender: msg91Sender }),
      });
    } catch (_) {
      return { ok: false, error: 'sms_gateway_failed', status: 502 };
    }
    if (!resp.ok) return { ok: false, error: 'sms_gateway_failed', status: 502 };
    return { ok: true, provider: 'webhook' };
  }

  if (provider === 'msg91') {
    if (!msg91Key) return { ok: false, error: 'sms_provider_not_configured', status: 503 };
    try {
      const resp = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authkey: msg91Key },
        body: JSON.stringify({
          template_id: msg91Template,
          sender: msg91Sender,
          recipients: [{ mobiles: to.digits.length === 10 ? '91' + to.mobile10 : to.digits, MESSAGE: message }],
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) return { ok: false, error: 'sms_gateway_failed', status: 502 };
      return { ok: true, provider: 'msg91' };
    } catch {
      return { ok: false, error: 'sms_gateway_failed', status: 502 };
    }
  }

  if (provider === 'fast2sms') {
    if (!fast2smsKey) return { ok: false, error: 'sms_provider_not_configured', status: 503 };
    try {
      const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: fast2smsKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: fast2smsRoute,
          message,
          language: 'unicode',
          flash: 0,
          numbers: to.mobile10,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || (data && data.return === false)) {
        return { ok: false, error: 'sms_gateway_failed', status: 502 };
      }
      return { ok: true, provider: 'fast2sms' };
    } catch {
      return { ok: false, error: 'sms_gateway_failed', status: 502 };
    }
  }

  return { ok: false, error: 'unsupported_sms_provider', status: 400 };
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const publishable = publishableKey();
  if (!url || !publishable) return json({ error: 'function_not_configured' }, 500);

  const authorization = request.headers.get('Authorization') || '';
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return json({ error: 'authentication_required' }, 401);

  let input: { to?: unknown; message?: unknown; organization_id?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }

  const recipient = normalizeMobile(input?.to);
  const message = String(input?.message || '').trim();
  const orgId = typeof input?.organization_id === 'string' ? input.organization_id.trim() : '';
  if (!recipient || !message || message.length > 1600 || (orgId && !UUID_RE.test(orgId))) {
    return json({ error: 'invalid_request' }, 400);
  }

  const ip = clientIp(request);
  if (tooMany('sms-ip:' + ipKey(ip), 60, 15 * 60_000)) {
    return json({ error: 'sms_rate_limited' }, 429);
  }

  // Verify caller session & active Admin organization membership (enforced via RLS).
  const userResp = await fetch(url + '/auth/v1/user', {
    headers: { apikey: publishable, Authorization: 'Bearer ' + accessToken },
    cache: 'no-store',
  });
  const user = await userResp.json().catch(() => null);
  if (!userResp.ok || !user?.id || !user?.email_confirmed_at) {
    return json({ error: 'authentication_required' }, 401);
  }

  if (tooMany('sms-admin:' + String(user.id), 30, 5 * 60_000)) {
    return json({ error: 'sms_rate_limited' }, 429);
  }

  let memberUrl = url + '/rest/v1/aym_org_members?select=organization_id,role,is_active&role=eq.admin&is_active=eq.true&limit=1';
  if (orgId) memberUrl += '&organization_id=eq.' + encodeURIComponent(orgId);
  const memberResp = await fetch(memberUrl, {
    headers: { apikey: publishable, Authorization: 'Bearer ' + accessToken },
    cache: 'no-store',
  });
  const members = await memberResp.json().catch(() => null);
  if (!memberResp.ok || !Array.isArray(members) || members.length === 0) {
    return json({ error: 'admin_access_required' }, 403);
  }

  const sent = await dispatchSms(recipient, message);
  if (!sent.ok) {
    return json({ error: sent.error || 'sms_gateway_failed' }, sent.status || 502);
  }

  return json({ ok: true, provider: sent.provider });
}

serve(handle);
