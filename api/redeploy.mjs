// Redeploy diario (cron de Vercel, 03:00 de Buenos Aires): vuelve a armar el sitio para
// que /hoy/ y /este-finde/ muestren el día correcto aunque events.json no haya cambiado.
// Necesita dos variables de entorno en Vercel:
//   DEPLOY_HOOK_URL: el Deploy Hook del proyecto (Settings > Git > Deploy Hooks), rama main.
//   CRON_SECRET: cualquier texto largo al azar; Vercel lo manda en cada llamada del cron.
export default async function handler(req, res) {
  const secreto = process.env.CRON_SECRET;
  const hook = process.env.DEPLOY_HOOK_URL;
  if (!secreto || !hook) return res.status(500).json({ error: 'Faltan CRON_SECRET o DEPLOY_HOOK_URL en Vercel.' });
  if (req.headers.authorization !== `Bearer ${secreto}`) return res.status(401).json({ error: 'No autorizado.' });
  const r = await fetch(hook, { method: 'POST' });
  return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status });
}
