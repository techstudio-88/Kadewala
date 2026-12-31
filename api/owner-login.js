export default async function ownerLogin(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if ((req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
      !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    return res.status(400).json({ error: 'Invalid request' });
  }
  const email = process.env.OWNER_LOGIN_EMAIL?.trim();
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!email || !url || !key) return res.status(503).json({ error: 'Sign-in unavailable' });
  const password = req.body?.password;
  if (typeof password !== 'string' || password.length < 1 || password.length > 256) {
    return res.status(400).json({ error: 'Invalid request' });
  }
  try {
    const auth = await fetch(new URL('/auth/v1/token?grant_type=password', url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (auth.status === 429) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    if (auth.status >= 500) return res.status(503).json({ error: 'Sign-in unavailable' });
    if (!auth.ok) return res.status(401).json({ error: 'Sign-in failed' });
    const { access_token, refresh_token } = await auth.json();
    if (typeof access_token !== 'string' || typeof refresh_token !== 'string') return res.status(503).json({ error: 'Sign-in unavailable' });
    return res.status(200).json({ access_token, refresh_token });
  } catch {
    return res.status(503).json({ error: 'Sign-in unavailable' });
  }
}
