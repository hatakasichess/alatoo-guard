// Supabase Edge Function (Deno)
// Scheduled via pg_cron or Supabase Cron every 5 minutes to trigger Dead Man's Switch alerts.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface OverdueSession {
  id: string;
  rescue_token: string;
  route_id: string;
  hiker_name: string;
  contact_name: string;
  contact_channel: string;
  clothing_desc: string;
  deadline_at: string;
  last_lat: number | null;
  last_lon: number | null;
}

Deno.serve(async () => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
  const fallbackChatId = Deno.env.get('TELEGRAM_DEFAULT_ALERT_CHAT_ID') ?? '';
  const appBaseUrl = Deno.env.get('APP_BASE_URL') ?? 'https://alatoo-guard.vercel.app';

  const supabase = createClient(supabaseUrl, serviceKey);
  const nowIso = new Date().toISOString();

  const { data: overdue, error } = await supabase
    .from('safety_sessions')
    .select('*')
    .eq('status', 'active')
    .lt('deadline_at', nowIso)
    .limit(50);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  const sessions = (overdue ?? []) as OverdueSession[];
  let alerted = 0;

  for (const s of sessions) {
    const { error: updateErr } = await supabase
      .from('safety_sessions')
      .update({ status: 'overdue', updated_at: nowIso })
      .eq('id', s.id)
      .eq('status', 'active');

    if (updateErr) continue;

    const rescueUrl = `${appBaseUrl}/#/rescue/${s.rescue_token}`;
    const coordsText =
      s.last_lat !== null && s.last_lon !== null
        ? `${s.last_lat.toFixed(5)}, ${s.last_lon.toFixed(5)}`
        : 'Unknown';

    const message = [
      `🚨 *ALATOO GUARD — ТРЕВОГА (DEAD MAN'S SWITCH)*`,
      `Турист: *${s.hiker_name}*`,
      `Маршрут: \`${s.route_id}\``,
      `Дедлайн: ${s.deadline_at}`,
      `Одежда/приметы: ${s.clothing_desc || '—'}`,
      `Координаты: \`${coordsText}\``,
      `Контакт близкого: ${s.contact_name} (${s.contact_channel})`,
      ``,
      `Откройте карточку спасения: ${rescueUrl}`,
      `Если нет связи — звоните *112 (МЧС КР)*!`
    ].join('\n');

    const targetChat = s.contact_channel.startsWith('@') || /^\d+$/.test(s.contact_channel)
      ? s.contact_channel
      : fallbackChatId;

    if (botToken && targetChat) {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: targetChat,
          text: message,
          parse_mode: 'Markdown'
        })
      });
    }

    await supabase.from('rescue_alerts').insert({
      session_id: s.id,
      sent_via: 'telegram',
      recipient: targetChat || s.contact_channel || 'manual',
      payload: { rescueUrl, coordsText }
    });

    alerted++;
  }

  return new Response(JSON.stringify({ checked: sessions.length, alerted }), {
    headers: { 'Content-Type': 'application/json' }
  });
});
