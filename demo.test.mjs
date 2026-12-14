import test from 'node:test'
import assert from 'node:assert/strict'
import { replay, guard, profileLink, search, sample } from './demo.mjs'

const quote = {
  provider: 'sft', endpoint: '/free/linkedin/search', tags: ['free'], notes: [],
  price: { type: 'PER_CALL', amount: { value: 0, currency: 'USD' } },
  offer: { label: 'Free tier', limits: '30/day on this tool; 50/hour, 200/day shared by social tools; 300/day shared by every sft endpoint.' }
}
const history = { items: [] }

test('replays the recorded overlap and keeps ambiguous failures visible', () => {
  const {rows, unique, duplicates, costUSD, lines} = replay()
  assert.deepEqual([rows,unique,duplicates,costUSD], [15,13,2,0])
  assert.equal(lines.filter(l => l.includes('404  No match or timeout')).length, 3)
  assert.deepEqual(sample.queries.slice(0,3).map(q=>q.profileIDs.length), [5,5,5])
  assert.equal(replay(sample.queries.slice(0,2)).unique,10)
})

test('normalizes profile URLs and never merges missing IDs', () => {
  assert.equal(profileLink('https://dk.linkedin.com/in/Example/?a=1'), 'https://www.linkedin.com/in/example')
  for (const v of [null, 'https://fake-linkedin.com/in/test', 'https://linkedin.com/posts/123']) assert.equal(profileLink(v),null)
})

test('rejects paid, ambiguous or changed offers', () => {
  guard(history,quote)
  for(const q of [{...quote, price:null}, {...quote, endpoint:'/paid'}, {...quote, notes:['extra']},
    {...quote,price:{...quote.price,flatFee:1}}, {...quote,price:{...quote.price,amount:{value:0.01,currency:'USD'}}},
    {...quote,offer:{label:'Free tier',limits:'1/day'}}]) assert.throws(()=>guard(history,q))
})

test('stops near quotas, on pending runs and when usage is incomplete', () => {
  const row = {...quote,createdAt:new Date().toISOString(),status:'COMPLETED'}
  for(const h of [{items:Array(20).fill(row)}, {items:[{...row,status:'RUNNING'}]}, {items:[],cursor:'next'}, {}]) {
    assert.throws(()=>guard(h,quote))
  }
})

test('uses the pinned endpoint once and reads the people array', async () => {
  const calls = []
  const call = async (path,req) => {
    calls.push(path)
    if (path.startsWith('runs?')) return history
    if (path === 'inspect') return quote
    assert.deepEqual(JSON.parse(JSON.stringify(req)),{provider:'sft',endpoint:'/free/linkedin/search',input:{body:{title:'Founder',keywords:'indie app',limit:5}}})
    return {...quote,status:'COMPLETED',providerResponse:{httpStatus:200},resultCount:1,
      output:{people:[{},{}]},billing:{reportedCost:{value:0,currency:'USD'}}}
  }
  assert.equal((await search(call,sample.queries[0].input)).length,2)
  assert.deepEqual(calls,['runs?limit=100','inspect','run'])
})

test('a provider error is never retried or routed to a paid alternative', async()=>{
  const seen = []
  await assert.rejects(search(async path=>{
    seen.push(path)
    if(path==='run') throw new Error('HTTP 404')
    return path==='inspect'?quote:history
  },sample.queries[0].input), /404/)
  assert.deepEqual(seen,['runs?limit=100','inspect','run'])
})
