// Supabase Edge Function "hltb": cerca la durata di un gioco su HowLongToBeat.
// Il browser non può chiamare HLTB direttamente (CORS, token legato a IP e User-Agent),
// quindi lo fa questa funzione: prende il token e fa la ricerca dallo stesso posto.
// Risposta sempre JSON con HTTP 200:
//   { found: true, id, name, year, main, plus, full }   (ore; main = storia principale)
//   { found: false }                                     (nessuna corrispondenza)
//   { error: "testo" }                                   (HLTB non raggiungibile / formato cambiato)

const BASE = 'https://howlongtobeat.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ENDPOINTS = ['/api/search/site', '/api/search']; // il sito li rinomina ogni tanto: provo in ordine

const reply = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...CORS, 'Content-Type': 'application/json' } });

const norm = (s: string) =>
  String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

const baseHeaders = () => ({
  'User-Agent': UA,
  'Referer': BASE + '/',
  'Origin': BASE,
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
});

// Due forme del corpo: HLTB ha cambiato i filtri da stringa a lista, quindi provo entrambe.
function payloads(terms: string[]) {
  const mk = (list: boolean) => ({
    searchType: 'games',
    searchTerms: terms,
    searchPage: 1,
    size: 20,
    searchOptions: {
      games: {
        userId: 0,
        platform: list ? [] : '',
        sortCategory: 'popular',
        rangeCategory: 'main',
        rangeTime: { min: null, max: null },
        gameplay: list
          ? { perspective: [], flow: [], genre: [], difficulty: [] }
          : { perspective: '', flow: '', genre: '', difficulty: '' },
        rangeYear: { min: '', max: '' },
        modifier: '',
      },
      users: { sortCategory: 'postcount' },
      lists: { sortCategory: 'follows' },
      filter: '',
      sort: 0,
      randomizer: 0,
    },
    useCache: true,
  });
  return [mk(false), mk(true)];
}

async function searchHltb(terms: string[]) {
  const errors: string[] = [];
  for (const path of ENDPOINTS) {
    let tok: any;
    try {
      const r = await fetch(`${BASE}${path}/init?t=${Date.now()}`, {
        headers: baseHeaders(),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) { errors.push(`init ${path}: HTTP ${r.status}`); continue; }
      tok = await r.json();
    } catch (e) { errors.push(`init ${path}: ${(e as Error).message}`); continue; }
    if (!tok || !tok.token) { errors.push(`init ${path}: token assente`); continue; }

    const headers: Record<string, string> = {
      ...baseHeaders(),
      'Content-Type': 'application/json',
      'x-auth-token': String(tok.token),
    };
    const hasHp = tok.hpKey && tok.hpVal; // campo "honeypot" richiesto da alcune versioni del sito
    if (hasHp) { headers['x-hp-key'] = String(tok.hpKey); headers['x-hp-val'] = String(tok.hpVal); }

    for (const body of payloads(terms)) {
      if (hasHp) (body as any)[String(tok.hpKey)] = String(tok.hpVal);
      try {
        const r = await fetch(BASE + path, {
          method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) { errors.push(`search ${path}: HTTP ${r.status}`); continue; }
        const j = await r.json();
        if (j && Array.isArray(j.data)) return { data: j.data as any[], errors };
        errors.push(`search ${path}: risposta senza "data"`);
      } catch (e) { errors.push(`search ${path}: ${(e as Error).message}`); }
    }
  }
  return { data: null as any[] | null, errors };
}

const hours = (sec: unknown) => {
  const n = Number(sec);
  return n > 0 ? Math.round((n / 3600) * 10) / 10 : 0;
};

// Sceglie il risultato giusto: nome identico (meglio se anno uguale), altrimenti nome contenuto.
export function pick(rows: any[], q: string, year: number | null) {
  const nq = norm(q);
  if (!nq) return null;
  const items = rows.map((r) => ({
    id: String(r.game_id),
    name: String(r.game_name || ''),
    year: Number(r.release_world) || null,
    main: hours(r.comp_main), plus: hours(r.comp_plus), full: hours(r.comp_100),
  }));
  let pool = items.filter((i) => norm(i.name) === nq);
  if (!pool.length) {
    pool = items.filter((i) => { const n = norm(i.name); return n && (n.includes(nq) || nq.includes(n)); });
  }
  if (!pool.length) return null;
  pool.sort((a, b) => {
    const ya = year && a.year === year ? 0 : 1, yb = year && b.year === year ? 0 : 1;
    return ya - yb || a.name.length - b.name.length;
  });
  return pool[0];
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let q = '', year: number | null = null;
  try {
    const b = await req.json();
    q = String(b.q || '').trim().slice(0, 120);
    year = Number(b.year) || null;
  } catch { return reply({ error: 'richiesta non valida' }); }
  if (!q) return reply({ error: 'nome del gioco mancante' });

  const terms = q.replace(/[:\-–—_]/g, ' ').split(/\s+/).filter(Boolean);
  const { data, errors } = await searchHltb(terms);
  if (!data) return reply({ error: errors.slice(-2).join(' | ') || 'HLTB non raggiungibile' });
  const m = pick(data, q, year);
  return reply(m ? { found: true, ...m } : { found: false });
}

const D = (globalThis as any).Deno;
if (D && D.serve) D.serve(handle);
