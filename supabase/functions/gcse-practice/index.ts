import { createClient } from 'jsr:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const studentId = 'e3dd2718-2993-41d9-8472-48fdc97d027a'
const ownerId = 'babb06b5-b5e0-4436-8b72-bc5556814956'
const topics = new Set(["222","6","304","199","98","211","205","206","207","208","95","90","91","92","93","94","276","277a","278","280","215","216","220","225","223","218","224","226","228","212","214","172","174","175","300","302","303","135","139","140","146","133","132","144","142","134","137","145","121","122","123","124","125","126","127","128","136","377","352","133s","138","141","143","501","502","269","270","271","255a","254","256","210","214a","237","234","235","238","233","236a","236","240","299","384","385","255","400","16","9","18","11","386","20","13","14","117","118","120","110","113","114","115","266","177","178","179","7","286","287","290","287a","288","84","151","186","191","189","171a","196","295","297","264","344","346","267c","367a","1","2","3","4","5","38","35","30","34","39","25","37","33","32","26","27","283","241","45","49","48","347","349a","349b","349c","349d","349e","349f","350","351","285","316","317","72","78","83","75","76","77","354","322","320","318","171","325","326","272","273","275","104","105","107","61","60","243","59","47","58","46","357","257","329","330","331","341","292","67","355","356","359","361","310","313","314","353a","353","503","504","505","245","246","248","253","380","252","249","250","251","321","376","319","161","162","147","148","155","156","160","163","164","165","166","167","168","169","170","56","50","53","57","56a","51","53a","55","387","281a"])
const outcomes = new Set(['completed', 'independent', 'help'])
const londonDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit'
})
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-portal-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json'
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers })

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed' }, 405)

  const token = request.headers.get('x-portal-token') ?? ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    return json({ error: 'Checklist unavailable' }, 404)
  }

  const { data: student, error: studentError } = await supabase.from('tutoring_students')
    .select('id').eq('id', studentId).eq('owner_id', ownerId)
    .or(`student_token.eq.${token},public_token.eq.${token}`).maybeSingle()
  if (studentError) return json({ error: 'Could not check access' }, 503)
  if (!student) return json({ error: 'Checklist unavailable' }, 404)

  const today = londonDate.format(new Date())
  if (request.method === 'POST') {
    const body = await request.json().catch(() => null)
    if (!body || !topics.has(body.topic_id) || !outcomes.has(body.outcome)) {
      return json({ error: 'Choose a topic and result' }, 400)
    }
    const practice = { student_id: student.id, topic_id: body.topic_id, practised_on: today, outcome: body.outcome }
    const { error } = await supabase.from('tutoring_gcse_practice')
      .upsert(practice, { onConflict: 'student_id,topic_id,practised_on' })
    if (error) return json({ error: 'Could not save practice' }, 503)
    return json({ today, practice: { topic_id: practice.topic_id, practised_on: today, outcome: practice.outcome } })
  }

  const { data, error } = await supabase.from('tutoring_gcse_latest_practice')
    .select('topic_id,practised_on,outcome').eq('student_id', student.id)
  if (error) return json({ error: 'Could not load practice' }, 503)
  return json({ today, practice: data })
})
