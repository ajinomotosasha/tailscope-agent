// TailScope Agent — CoinGecko long-tail research agent for Solana tokens.
// Zero dependencies. Node 18+. Read-only: no signing, no transactions, no private keys.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 4173;
const CG_KEY = process.env.COINGECKO_API_KEY || '';
const CG_DEMO_KEY = process.env.COINGECKO_DEMO_API_KEY || '';
const SOLANA_RPC = process.env.SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';
const ROOT = __dirname;

function cgUrl(p) {
  if (CG_KEY) return 'https://pro-api.coingecko.com/api/v3' + p;
  return 'https://api.coingecko.com/api/v3' + p;
}
function cgHeaders() {
  const h = { accept: 'application/json', 'user-agent': 'TailScopeAgent/1.0' };
  if (CG_KEY) h['x-cg-pro-api-key'] = CG_KEY;
  else if (CG_DEMO_KEY) h['x-cg-demo-api-key'] = CG_DEMO_KEY;
  return h;
}
async function cg(p) {
  const r = await fetch(cgUrl(p), { headers: cgHeaders(), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('CoinGecko HTTP ' + r.status);
  return r.json();
}
async function rpc(method, params) {
  const r = await fetch(SOLANA_RPC, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000)
  });
  const j = await r.json();
  if (j.error) throw new Error('Solana RPC: ' + (j.error.message || j.error.code));
  return j.result;
}
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
function body(req) {
  return new Promise((resolve, reject) => {
    let d = ''; req.on('data', c => { d += c; if (d.length > 20000) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname === '/' || u.pathname === '/index.html')
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
    if (u.pathname === '/snapshot.json')
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'snapshot.json'), 'utf8'));
    if (u.pathname === '/api/status')
      return send(res, 200, { coingeckoKey: CG_KEY ? 'pro' : (CG_DEMO_KEY ? 'demo' : 'public'), solanaRpc: SOLANA_RPC.replace(/api-key=[^&]+/, 'api-key=***') });

    if (u.pathname === '/api/tokens') {
      const raw = await cg('/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h,7d');
      const tokens = raw.filter(r => (r.market_cap || 0) >= 100000 && (r.market_cap || 0) <= 80000000 && (r.total_volume || 0) >= 10000)
        .slice(0, 40).map(r => ({
          id: r.id, symbol: r.symbol, name: r.name, image: r.image, current_price: r.current_price,
          market_cap: r.market_cap, market_cap_rank: r.market_cap_rank, fully_diluted_valuation: r.fully_diluted_valuation,
          total_volume: r.total_volume, price_change_percentage_24h: r.price_change_percentage_24h,
          price_change_percentage_7d_in_currency: r.price_change_percentage_7d_in_currency,
          ath_change_percentage: r.ath_change_percentage, last_updated: r.last_updated,
          sparkline: ((r.sparkline_in_7d || {}).price || []).filter((_, i) => i % 6 === 0)
        }));
      return send(res, 200, { captured_at: new Date().toISOString(), source: 'CoinGecko API /coins/markets category=solana-ecosystem', tokens });
    }

    if (u.pathname.startsWith('/api/token/')) {
      const id = decodeURIComponent(u.pathname.slice(11));
      if (!/^[a-z0-9-]+$/.test(id)) return send(res, 400, { error: 'bad id' });
      const d = await cg('/coins/' + id + '?localization=false&tickers=false&market_data=false&community_data=true&developer_data=true&sparkline=false');
      return send(res, 200, {
        id: d.id, name: d.name, symbol: d.symbol,
        solanaMint: (d.platforms || {}).solana || null,
        categories: d.categories || [],
        community: d.community_data || {}, developer: d.developer_data || {},
        links: { homepage: ((d.links || {}).homepage || [])[0] || null, twitter: (d.links || {}).twitter_screen_name || null }
      });
    }

    if (u.pathname === '/api/solana/wallet' && req.method === 'POST') {
      const { address } = await body(req);
      if (!B58.test(address || '')) return send(res, 400, { error: 'Invalid Solana address' });
      const bal = await rpc('getBalance', [address]);
      const accts = await rpc('getTokenAccountsByOwner', [address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }]);
      const sigs = await rpc('getSignaturesForAddress', [address, { limit: 8 }]);
      const holdings = (accts.value || []).map(a => {
        const info = a.account.data.parsed.info;
        return { mint: info.mint, amount: info.tokenAmount.uiAmount, decimals: info.tokenAmount.decimals };
      }).filter(h => h.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 20);
      return send(res, 200, {
        address, sol: (bal.value || 0) / 1e9, holdings,
        recent: (sigs || []).map(s => ({ signature: s.signature, slot: s.slot, blockTime: s.blockTime, err: !!s.err }))
      });
    }

    if (u.pathname === '/api/solana/concentration' && req.method === 'POST') {
      const { mint } = await body(req);
      if (!B58.test(mint || '')) return send(res, 400, { error: 'Invalid mint address' });
      const largest = await rpc('getTokenLargestAccounts', [mint]);
      const supply = await rpc('getTokenSupply', [mint]);
      const total = supply.value.uiAmount || 0;
      const top = (largest.value || []).map(a => ({ address: a.address, amount: a.uiAmount, pct: total ? a.uiAmount / total * 100 : 0 }));
      return send(res, 200, { mint, supply: total, top, top1Pct: top[0] ? top[0].pct : 0, top5Pct: top.slice(0, 5).reduce((s, a) => s + a.pct, 0) });
    }

    return send(res, 404, { error: 'not found' });
  } catch (e) { return send(res, 502, { error: String(e.message || e) }); }
});
server.listen(PORT, () => console.log('TailScope Agent http://localhost:' + PORT));
