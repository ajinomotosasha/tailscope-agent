# TailScope Agent

AI research agent for long-tail Solana tokens. CoinGecko market data goes in; a ranked,
evidence-first research brief comes out. Built for the Superteam Earn **Long Tail: AI Agents
with CoinGecko Data** hackathon (Dec 2026).

**Problem:** hundreds of small Solana tokens move every day. Raw lists sort by market cap or
volume, which surfaces yesterday's winners and parabolic pumps. A researcher needs the opposite:
small tokens with real turnover, survivable liquidity, steady momentum, and on-chain checks
before spending attention.

## Run it (zero dependencies, Node 18+)

```bash
cd app
node server.js
# open http://localhost:4173
```

It boots in **snapshot mode**: a real CoinGecko API response captured 2026-12-12
(`app/snapshot.json`, timestamp + source inside), so judges can evaluate offline with no key.
Click **Go live** to re-score from the CoinGecko API in real time.

Optional keys (server-side only, see `app/.env.example`):

```bash
COINGECKO_API_KEY=... node server.js        # Analyst/Pro plan -> pro-api.coingecko.com
COINGECKO_DEMO_API_KEY=... node server.js   # Demo plan
SOLANA_RPC_URL=... node server.js           # custom RPC (default: publicnode mainnet)
```

## How CoinGecko API is used

CoinGecko is the product's only market-data source; every number on screen derives from it.

- `GET /coins/markets?category=solana-ecosystem&order=volume_desc&sparkline=true&price_change_percentage=24h,7d`
  — discovery universe, filtered to the long tail ($100k–$80M market cap, ≥$10k 24h volume).
- `GET /coins/{id}` — verifies the **Solana mint** (`platforms.solana`) and pulls community data
  (Twitter/Reddit/Telegram). Assets with no Solana mint are explicitly flagged bridged/non-native.
- Scoring consumes CoinGecko fields directly: volume/market-cap velocity, liquidity health,
  24h/7d momentum quality (parabolic moves penalized), size headroom, FDV/market-cap penalty.
- Attribution in the footer; API key stays server-side in env, never in the browser or repo.

## How Solana is used

Read-only public JSON-RPC — no private keys, no signing, no transactions, by construction.

- `getTokenLargestAccounts` + `getTokenSupply` on the CoinGecko-verified mint → top-1/top-5
  holder concentration with an agent risk flag above 30% single-holder dominance.
- Wallet watchlist: `getBalance`, `getTokenAccountsByOwner` (SPL holdings),
  `getSignaturesForAddress` (recent activity) for any pasted wallet.

## Agent logic

`score = 0.30·velocity + 0.25·liquidity + 0.25·momentum + 0.20·headroom − FDV penalty`,
each factor 0–100 with a visible breakdown and a plain-language brief per token, plus the
exact next verification steps. Research aid only — not financial advice.

## Screenshots

Dashboard, token brief, and wallet watchlist screenshots are attached to the
Superteam Earn submission.

## Demo video

72-second screen recording with voiceover and captions:
https://drive.google.com/file/d/1YUSWKknV9fif4wHXb6L1PH7MqKFYMeYj/view?usp=drivesdk

## Honesty notes

- Snapshot prices are a captured real API response, labeled with capture time — never invented.
- Live mode needs network; public CoinGecko API is rate-limited, Analyst key raises limits.
- Holder concentration includes exchange/program accounts; the flag is a prompt to investigate,
  not a verdict.
