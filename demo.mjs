// Node 22+. Replay is local. Only --live can reach Monid.
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'

export const sample = JSON.parse(readFileSync(new URL('./sample.json', import.meta.url)))
const route = { provider: 'sft', endpoint: '/free/linkedin/search' }
const check = (ok, message) => { if (!ok) throw new Error(message) }

export function replay(queries = sample.queries) {
  const seen = new Set()
  let rows = 0, costUSD = 0
  const lines = queries.map(q => {
    const before = seen.size
    for (const id of q.profileIDs) seen.add(id)
    rows += q.profileIDs.length
    costUSD += q.costUSD
    const result = q.outcome || (q.profileIDs.length + ' rows, ' + (seen.size - before) + ' new')
    return [q.id, q.input.keywords || 'description', q.httpStatus, result].join('  ')
  })
  return { lines, rows, unique: seen.size, duplicates: rows - seen.size, costUSD }
}

export function profileLink(raw) {
  if (typeof raw !== 'string') return null
  let url
  try { url = new URL(raw) } catch { return null }
  if (url.protocol !== 'https:' || !/^(?:[a-z]+\.)?linkedin\.com$/.test(url.hostname)) return null
  const slug = url.pathname.match(/^\/in\/([^/]+)\/?$/i)?.[1]
  return slug ? 'https://www.linkedin.com/in/' + slug.toLowerCase() : null
}

function freeQuote(d) {
  const p = d?.price
  return d?.provider === route.provider && d.endpoint === route.endpoint &&
    p?.type === 'PER_CALL' && p.amount?.currency === 'USD' && p.amount.value === 0 &&
    Object.keys(p).every(k => ['type', 'amount'].includes(k)) &&
    Object.keys(p.amount).every(k => ['value', 'currency'].includes(k))
}

// Fail closed. Keep a buffer below the workspace limits observed on the test date.
export function guard(history, quote, now = Date.now()) {
  const limits = quote?.offer?.limits || ''
  check(freeQuote(quote) && quote.offer?.label === 'Free tier' && quote.tags?.includes('free') &&
    Array.isArray(quote.notes) && quote.notes.length === 0 &&
    limits.startsWith('30/day on this tool; 50/hour, 200/day shared by ') &&
    limits.includes('300/day shared by every sft endpoint.'), 'Review current pricing and limits before running.')
  check(Array.isArray(history?.items) && !history.cursor && history.items.length < 100,
    'Cannot verify the complete recent history in one page.')
  let daily = 0, hourly = 0, title = 0
  for (const r of history.items) {
    const age = now - Date.parse(r.createdAt)
    check(Number.isFinite(age) && age >= -60000 && r.provider && r.endpoint, 'Invalid usage record.')
    if (r.provider !== 'sft' || age > 86400000) continue
    check(['COMPLETED', 'FAILED'].includes(r.status), 'Another free run is pending.')
    daily++
    if (age <= 3600000) hourly++
    if (r.endpoint === route.endpoint) title++
  }
  check(title < 20 && hourly < 35 && daily < 150, 'Too close to a free limit. Try another day.')
}

function client(key) {
  check(key, 'Set MONID_API_KEY locally first. Never commit your key.')
  return async (path, body) => {
    const response = await fetch('https://api.monid.ai/v1/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(90000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    })
    check(response.status === 200, 'Monid returned HTTP ' + response.status + '. Check Usage before another attempt.')
    return response.json()
  }
}

export async function search(call, filters) {
  const history = await call('runs?limit=100')
  const quote = await call('inspect', { ...route })
  guard(history, quote)
  const { title, keywords, location } = filters
  const body = { title, keywords, location, limit: 5 }
  const run = await call('run', { ...route, input: { body } })
  const cost = run.billing?.reportedCost || run.cost
  const charges = [cost, run.cost, run.billing?.actualCost, run.billing?.calculatedCost]
    .filter(x => x != null)
  check(freeQuote(run) && cost && charges.every(c => c.currency === 'USD' && c.value === 0),
    'Unexpected charge or pricing response. Check Usage.')
  check(run.status === 'COMPLETED' && run.providerResponse?.httpStatus === 200 &&
    Array.isArray(run.output?.people), 'No successful profile response. Check Usage.')
  return run.output.people
}

async function main() {
  const { values: args } = parseArgs({ options: {
    live: { type: 'boolean' }, title: { type: 'string' },
    keywords: { type: 'string' }, location: { type: 'string' }
  } })
  const custom = ['title', 'keywords', 'location'].some(k => k in args)
  if (!args.live) {
    check(!custom, 'Custom filters require explicit --live mode.')
    const x = replay()
    console.log('Offline replay · ' + sample.date + ' · no requests')
    console.log(x.lines.join('\n'))
    console.log(x.rows + ' rows → ' + x.unique + ' distinct profiles · ' + x.duplicates +
      ' repeats · $' + x.costUSD.toFixed(2) + ' charged in the original run')
    return
  }
  const call = client(process.env.MONID_API_KEY)
  const queries = custom ? [{ title: args.title || 'Founder', keywords: args.keywords, location: args.location }]
    : sample.queries.filter(q => q.endpoint === route.endpoint).map(q => q.input)
  const seen = new Set()
  let rows = 0, missing = 0
  for (const q of queries) {
    const people = await search(call, q)
    rows += people.length
    for (const p of people) {
      const url = profileLink(p.linkedinUrl)
      if (!url) { missing++; continue }
      if (seen.has(url)) continue
      seen.add(url)
      const safe = s => String(s || '').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
      console.log([p.name, p.title, p.company, url].map(safe).join(' · '))
    }
  }
  console.log(rows + ' rows · ' + seen.size + ' distinct LinkedIn profiles · ' + missing + ' without usable URLs')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => { console.error(err.message); process.exitCode = 1 })
}
