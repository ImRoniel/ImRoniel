import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { update, validateSvg, validateActivity, renderActivity, contributionRoute } from './update.mjs'

const fixture = () => ({
  start: '2026-01-04', end: '2026-01-17', metrics: [3, 5, 1, 9],
  weeks: [
    { contributionDays: [{ date: '2026-01-04', weekday: 0, contributionCount: 2 }, { date: '2026-01-07', weekday: 3, contributionCount: 4 }] },
    { contributionDays: [{ date: '2026-01-11', weekday: 0, contributionCount: 0 }, { date: '2026-01-17', weekday: 6, contributionCount: 3 }] }
  ]
})
const credentials = { GITHUB_TOKEN: 'fixture-github', SPOTIFY_CLIENT_ID: 'fixture-client', SPOTIFY_CLIENT_SECRET: 'fixture-secret', SPOTIFY_REFRESH_TOKEN: 'fixture-refresh' }
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const githubResponse = data => response({ data: { user: {
  repositories: { totalCount: data.metrics[0] },
  contributionsCollection: {
    startedAt: data.start + 'T00:00:00Z', endedAt: data.end + 'T23:59:59Z',
    totalCommitContributions: data.metrics[1], totalPullRequestContributions: data.metrics[2],
    contributionCalendar: { weeks: data.weeks, totalContributions: data.metrics[3] }
  }
} } })
const request = async url => {
  if (url.includes('graphql')) return githubResponse(fixture())
  if (url.includes('/api/token')) return response({ access_token: 'fixture-access' })
  return response({ items: [{ played_at: '2026-01-17T10:00:00Z', track: { name: 'Track < & " title', artists: [{ name: 'Artist & name' }] } }] })
}

async function workspace(context) {
  const root = await mkdtemp(join(tmpdir(), 'imroniel-test-'))
  context.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'assets'))
  await writeFile(join(root, 'README.md'), 'User content\n<!-- SPOTIFY:START -->\n<!-- SPOTIFY:END -->\nFooter\n')
  return root
}

test('successful generation validates every SVG and escapes Spotify metadata', async context => {
  const root = await workspace(context)
  assert.deepEqual(await update({ root, env: credentials, request }), { github: true, spotify: true })
  for (const name of ['stats', 'stats-mobile', 'snake', 'calendar', 'music']) validateSvg(await readFile(join(root, 'assets', name + '.svg'), 'utf8'))
  const music = await readFile(join(root, 'assets/music.svg'), 'utf8')
  assert.match(music, /RECENTLY PLAYED/)
  assert.match(music, /Track &lt; &amp; &quot; title/)
  assert.match(music, /2026-01-17 10:00 UTC/)
  const readme = await readFile(join(root, 'README.md'), 'utf8')
  assert.match(readme, /^User content/)
  assert.match(readme, /music.svg/)
  assert.match(readme, /Footer\n$/)
})

test('identical input leaves files untouched', async context => {
  const root = await workspace(context)
  await update({ root, env: credentials, request })
  const before = await stat(join(root, 'assets/stats.svg'))
  await update({ root, env: credentials, request })
  assert.equal((await stat(join(root, 'assets/stats.svg'))).mtimeMs, before.mtimeMs)
})

test('missing credentials hide an existing Spotify section and remove its asset', async context => {
  const root = await workspace(context)
  await update({ root, env: credentials, request })
  const calls = []
  await update({ root, env: { GITHUB_TOKEN: 'fixture' }, request: async url => { calls.push(url); return githubResponse(fixture()) } })
  assert.equal(calls.length, 1)
  assert.doesNotMatch(await readFile(join(root, 'README.md'), 'utf8'), /Recently played|music.svg/)
  await assert.rejects(readFile(join(root, 'assets/music.svg')), { code: 'ENOENT' })
})

test('expired Spotify credentials do not block GitHub or leak provider errors', async context => {
  const root = await workspace(context)
  await update({ root, env: credentials, request })
  const logs = []
  const status = await update({ root, env: credentials, request: async url => url.includes('graphql') ? githubResponse(fixture()) : response({ error: 'fixture-secret' }, 401), log: message => logs.push(message) })
  assert.equal(status.github, true)
  assert.equal(status.spotify, false)
  assert.doesNotMatch(await readFile(join(root, 'README.md'), 'utf8'), /music.svg/)
  assert.doesNotMatch(logs.join(' '), /fixture-secret/)
})

test('GitHub API failure preserves byte-identical valid graphics while Spotify refreshes', async context => {
  const root = await workspace(context)
  await update({ root, env: credentials, request })
  const before = await readFile(join(root, 'assets/stats.svg'), 'utf8')
  const status = await update({ root, env: credentials, request: async url => url.includes('graphql') ? response({ errors: [{ message: 'restricted' }] }) : request(url), log: () => {} })
  assert.deepEqual(status, { github: false, spotify: true })
  assert.equal(await readFile(join(root, 'assets/stats.svg'), 'utf8'), before)
})

test('transient GitHub HTTP failures are retried', async context => {
  const root = await workspace(context)
  let attempts = 0
  const status = await update({ root, env: { GITHUB_TOKEN: 'fixture' }, request: async () => ++attempts < 3 ? response({}, 503) : githubResponse(fixture()) })
  assert.equal(status.github, true)
  assert.equal(attempts, 3)
})

test('HTTP authorization failure and malformed GitHub responses preserve all four assets', async context => {
  const root = await workspace(context)
  await update({ root, env: credentials, request })
  const names = ['stats.svg', 'stats-mobile.svg', 'snake.svg', 'calendar.svg']
  const originals = await Promise.all(names.map(name => readFile(join(root, 'assets', name), 'utf8')))
  for (const failure of [() => response({}, 401), () => new Response('invalid JSON'), () => response({ data: { user: null } })]) {
    const status = await update({ root, env: { GITHUB_TOKEN: 'fixture' }, request: async () => failure(), log: () => {} })
    assert.equal(status.github, false)
    for (const [index, name] of names.entries()) assert.equal(await readFile(join(root, 'assets', name), 'utf8'), originals[index])
  }
})

test('missing GitHub credentials do not prevent a valid Spotify update', async context => {
  const root = await workspace(context)
  const status = await update({ root, env: { ...credentials, GITHUB_TOKEN: undefined }, request, log: () => {} })
  assert.deepEqual(status, { github: false, spotify: true })
})

test('null metrics, partial totals and malformed dates never become silent zeroes', () => {
  for (const mutate of [data => { data.metrics[1] = null }, data => { data.metrics[3]++ }, data => { data.weeks[0].contributionDays[0].date = 'invalid' }, data => { data.weeks[0].contributionDays[0].contributionCount = -1 }]) {
    const data = fixture()
    mutate(data)
    assert.throws(() => validateActivity(data))
  }
})

test('empty contribution data renders valid graphics without a fictional snake', () => {
  const data = { ...fixture(), metrics: [3, 0, 0, 0], weeks: [] }
  const outputs = renderActivity(data)
  Object.values(outputs).forEach(validateSvg)
  assert.match(outputs['snake.svg'], /No contributions in this period/)
  assert.doesNotMatch(outputs['snake.svg'], /<g class="snake">/)
})

test('zero-activity days stay visible and generate no consumption animations', () => {
  const data = fixture()
  data.metrics = [3, 0, 0, 0]
  data.weeks.forEach(week => week.contributionDays.forEach(day => { day.contributionCount = 0 }))
  assert.equal(contributionRoute(data.weeks).length, 0)
  assert.doesNotMatch(renderActivity(data)['snake.svg'], /class="food"/)
})

test('route depends on active days, visits every active cell and moves one grid step at a time', () => {
  const data = fixture()
  const route = contributionRoute(data.weeks)
  for (const [column, week] of data.weeks.entries()) {
    for (const day of week.contributionDays.filter(day => day.contributionCount > 0)) assert.ok(route.some(position => position.column === column && position.row === day.weekday))
  }
  route.slice(1).forEach((position, index) => assert.equal(Math.abs(position.column - route[index].column) + Math.abs(position.row - route[index].row), 1))
  data.weeks[0].contributionDays[0].contributionCount = 0
  assert.notDeepEqual(contributionRoute(data.weeks), route)
})

test('reduced-motion CSS restores all cells and removes moving snake', () => {
  const snake = renderActivity(fixture())['snake.svg']
  assert.match(snake, /prefers-reduced-motion:reduce/)
  assert.match(snake, /animation:none!important;opacity:1/)
  assert.match(snake, /\.snake\{display:none\}/)
})

test('empty or malformed Spotify data stays hidden', async context => {
  const root = await workspace(context)
  for (const items of [[], [{ track: { name: 'Incomplete' } }]]) {
    const status = await update({ root, env: credentials, request: async url => url.includes('recently-played') ? response({ items }) : request(url), log: () => {} })
    assert.equal(status.github, true)
    assert.equal(status.spotify, false)
    assert.doesNotMatch(await readFile(join(root, 'README.md'), 'utf8'), /music.svg/)
  }
})

test('concurrent local updates are refused before writing', async context => {
  const root = await workspace(context)
  await mkdir(join(root, '.profile-update.lock'))
  await assert.rejects(update({ root, env: credentials, request }), { code: 'EEXIST' })
  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /User content/)
})

test('SVG parser rejects malformed XML and executable content', () => {
  assert.throws(() => validateSvg('<svg><broken></svg>'))
  assert.throws(() => validateSvg('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))
  assert.throws(() => validateSvg('<svg xmlns="http://www.w3.org/2000/svg"><text>NaN</text></svg>'))
})
