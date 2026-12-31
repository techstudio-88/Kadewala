import { createClient } from 'npm:@supabase/supabase-js@2.110.0';

const json = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const env = (key: string) => Deno.env.get(key) ?? '';
const localDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
async function authorized(request: Request, secret: string) {
  if (secret.length < 32) return false;
  const probe = request.headers.get('authorization') ?? '';
  const encoder = new TextEncoder();
  const fingerprint = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  const [a, b] = await Promise.all([fingerprint(probe), fingerprint(`Bearer ${secret}`)]);
  return a.reduce((difference, byte, index) => difference | (byte ^ b[index]), 0) === 0;
}
Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!(await authorized(request, env('KWC_CRON_SECRET')))) return json({ error: 'Unauthorized' }, 401);
  const [token, numberId, template, version, language, shop] = ['WHATSAPP_ACCESS_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_TEMPLATE_NAME','WHATSAPP_GRAPH_VERSION','WHATSAPP_TEMPLATE_LANGUAGE','WHATSAPP_SHOP_NAME'].map(env);
  if (!token || !/^\d+$/.test(numberId) || !/^[a-z0-9_]+$/.test(template) || !/^v\d+\.\d+$/.test(version) || !language || !shop) return json({ error: 'WhatsApp not configured' }, 503);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: 'numeric', hourCycle: 'h23' }).format(new Date());
  if (Number(time) < 9 || Number(time) >= 19) return json({ skipped: 'Outside 09:00–19:00 IST' });
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const staleBefore = new Date(Date.now() - 30 * 60_000).toISOString();
  const old = await db.from('kadewala_reminder_log').update({status:'uncertain',detail:'Worker timed out; delivery unknown'}).eq('status','pending').lt('created_at',staleBefore);
  if (old.error) return json({error:'Could not reconcile old jobs'},500);
  const counts = { accepted: 0, failed: 0, uncertain: 0, skipped: 0 };
  const clean = (value: string) => value.replace(/[\r\n\t]+/g,' ').replace(/ {2,}/g,' ').trim();
  for (let i = 0; i < 8; i++) {
    const { data: job, error } = await db.rpc('kadewala_claim_reminder', { p_day: localDay() }).maybeSingle();
    if (error) return json({ error: 'Could not claim jobs', counts }, 500);
    if (!job) break;
    let status: keyof typeof counts = 'skipped', providerId: string | null = null, detail: string | null = null;
    const payload = await db.rpc('kadewala_reminder_payload', { p_job: job.job_id }).maybeSingle();
    if (payload.error) { status = 'failed'; detail = 'Could not read reminder details'; }
    else if (payload.data) {
      try {
        const { phone, customer_name, balance } = payload.data;
        const res = await fetch(`https://graph.facebook.com/${version}/${numberId}/messages`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ messaging_product: 'whatsapp', to: phone.slice(1), type: 'template', template: {
            name: template, language: { code: language }, components: [{ type: 'body', parameters: [customer_name, shop, inr.format(Number(balance)/100)].map(value => ({ type:'text',text:clean(value) })) }]
          } })
        });
        const result = await res.json().catch(() => null);
        if (res.ok && typeof result?.messages?.[0]?.id === 'string') { status = 'accepted'; providerId = result.messages[0].id; }
        else if (res.ok || res.status >= 500) { status = 'uncertain'; detail = `Meta HTTP ${res.status}; delivery unknown`; }
        else { status = 'failed'; detail = `Meta HTTP ${res.status}${Number.isInteger(result?.error?.code) ? ` / ${result.error.code}` : ''}`; }
      } catch { status = 'uncertain'; detail = 'Network timeout or error; delivery unknown'; }
    } else detail = 'No eligible balance or consent';
    const saved = await db.from('kadewala_reminder_log').update({ status, provider_id: providerId, detail }).eq('id',job.job_id).eq('status','pending');
    if (saved.error) return json({ error: 'Could not record result', counts }, 500);
    counts[status]++;
  }
  return json(counts);
});
