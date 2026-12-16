// Audio phase 1 audit: reads ELEVENLABS_API_KEY from process.env only. Never prints it.
const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.log('NO KEY IN ENV'); process.exit(1); }
const get = async (path) => {
  const r = await fetch('https://api.elevenlabs.io' + path, { headers: { 'xi-api-key': key } });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 300) }; }
  return { status: r.status, j };
};
const what = process.argv[2];
if (what === 'sub') {
  const { status, j } = await get('/v1/user/subscription');
  console.log('status', status);
  const pick = ['tier','character_count','character_limit','max_character_limit_extension','can_extend_character_limit','allowed_to_extend_character_limit','next_character_count_reset_unix','voice_slots_used','voice_limit','professional_voice_limit','can_use_instant_voice_cloning','status','billing_period','currency'];
  for (const k of pick) if (k in j) console.log(k, j[k]);
  if (status !== 200) console.log(JSON.stringify(j).slice(0, 400));
} else if (what === 'models') {
  const { status, j } = await get('/v1/models');
  console.log('status', status);
  if (Array.isArray(j)) for (const m of j) console.log(m.model_id, '|', m.name, '| tts:', m.can_do_text_to_speech, '| cost x', m.model_rates?.character_cost_multiplier, '| maxchars', m.maximum_text_length_per_request, '| langs', m.languages?.length);
  else console.log(JSON.stringify(j).slice(0, 400));
} else if (what === 'voices') {
  const { status, j } = await get('/v2/voices?page_size=100');
  console.log('status', status, 'count', j.voices?.length);
  for (const v of j.voices ?? []) console.log(v.voice_id, '|', v.name, '|', v.category, '|', JSON.stringify(v.labels), '|', (v.description ?? '').slice(0, 80));
} else if (what === 'shared') {
  const q = new URLSearchParams(JSON.parse(process.argv[3]));
  q.set('page_size', q.get('page_size') ?? '12');
  const { status, j } = await get('/v1/shared-voices?' + q);
  console.log('status', status, 'n', j.voices?.length);
  if (status !== 200) console.log(JSON.stringify(j).slice(0, 400));
  for (const v of j.voices ?? []) console.log(v.voice_id, '|', v.name, '|', v.gender, v.age, v.accent, '|', v.descriptive ?? '', '|', v.use_case ?? '', '| uses', v.cloned_by_count, '| free', v.free_users_allowed, '|', (v.description ?? '').replace(/\s+/g, ' ').slice(0, 110));
}
