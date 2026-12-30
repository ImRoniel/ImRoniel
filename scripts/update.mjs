import { readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DOMParser } from '@xmldom/xmldom'

const palette = ['#36242B', '#6E303C', '#B63642', '#E68787', '#FFE4E1']
const escape = value => String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
const number = value => Number(value.toFixed(3))
const text = (left, top, value, size = 18, color = '#FFE4E1') => `<text x="${left}" y="${top}" font-size="${size}" fill="${color}">${escape(value)}</text>`
const svg = (width, height, title, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Consolas,monospace" fill="#FFE4E1" role="img" aria-labelledby="title"><title id="title">${escape(title)}</title><rect width="${width}" height="${height}" rx="12" fill="#171214"/>${body}</svg>\n`

export function validateSvg(content) {
  const document = new DOMParser({ onError: () => { throw Error('Invalid SVG XML') } }).parseFromString(content, 'image/svg+xml')
  if (document.documentElement.localName !== 'svg' || document.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg' || document.doctype) throw Error('Invalid SVG root')
  if (/\b(?:NaN|Infinity|undefined)\b|<script\b|<foreignObject\b|\son\w+\s*=/i.test(content)) throw Error('Unsafe SVG output')
  return content
}

async function atomicWrite(path, content) {
  const previous = await readFile(path, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; return null })
  if (previous === content) return false
  const temporary = `${path}.${process.pid}.tmp`
  try {
    await writeFile(temporary, content, { flag: 'wx' })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
  return true
}

async function json(url, options, request) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await request(url, { ...options, signal: AbortSignal.timeout(20000) })
      if (!response.ok) {
        if (response.status >= 500 && attempt < 2) {
          await new Promise(done => setTimeout(done, 250 * (attempt + 1)))
          continue
        }
        throw Error('Provider request failed')
      }
      return await response.json()
    } catch (error) {
      if (attempt === 2 || !['TimeoutError', 'TypeError'].includes(error.name)) throw Error('Provider unavailable')
    }
  }
}

export function validateActivity(data) {
  const integer = value => Number.isSafeInteger(value) && value >= 0
  if (!Array.isArray(data.metrics) || data.metrics.length !== 4 || !data.metrics.every(integer)) throw Error('Missing contribution metrics')
  if (!Array.isArray(data.weeks) || data.weeks.length > 54) throw Error('Invalid contribution weeks')
  if (![data.start, data.end].every(value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))) || data.start > data.end) throw Error('Invalid contribution period')
  const dates = new Set()
  let total = 0
  for (const week of data.weeks) {
    if (!Array.isArray(week.contributionDays) || week.contributionDays.length > 7) throw Error('Invalid contribution week')
    const weekdays = new Set()
    for (const day of week.contributionDays) {
      if (!integer(day.weekday) || day.weekday > 6 || weekdays.has(day.weekday) || !integer(day.contributionCount)) throw Error('Invalid contribution day')
      if (typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(Date.parse(day.date)) || dates.has(day.date) || new Date(day.date).getUTCDay() !== day.weekday) throw Error('Invalid contribution date')
      weekdays.add(day.weekday)
      dates.add(day.date)
      total += day.contributionCount
    }
  }
  if (total !== data.metrics[3]) throw Error('Incomplete contribution calendar')
  return data
}

async function github(env, request) {
  if (!env.GITHUB_TOKEN) throw Error('GitHub authentication unavailable')
  const result = await json('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `query { user(login:"ImRoniel") {
      repositories(privacy:PUBLIC,ownerAffiliations:[OWNER]) { totalCount }
      contributionsCollection {
        startedAt endedAt totalCommitContributions totalPullRequestContributions
        contributionCalendar { totalContributions weeks { contributionDays { date weekday contributionCount } } }
      }
    } }` })
  }, request)
  if (result.errors?.length || !result.data?.user) throw Error('GitHub query incomplete')
  const user = result.data.user
  const collection = user.contributionsCollection
  return validateActivity({
    weeks: collection.contributionCalendar.weeks,
    metrics: [user.repositories.totalCount, collection.totalCommitContributions, collection.totalPullRequestContributions, collection.contributionCalendar.totalContributions],
    start: collection.startedAt?.slice(0, 10),
    end: collection.endedAt?.slice(0, 10)
  })
}

export function renderStats(data, mobile = false) {
  const labels = ['Public repos', 'Commit contrib.', 'PR contrib.', 'Contributions']
  const width = mobile ? 390 : 960
  const height = mobile ? 232 : 130
  const heading = mobile ? `Past year · ${data.end}` : `AS OF ${data.end} · PUBLIC REPOS CURRENT · CONTRIBUTIONS PAST YEAR`
  const values = data.metrics.map((value, index) => {
    const left = mobile ? 20 + (index % 2) * 195 : 24 + index * 235
    const top = mobile ? 77 + Math.floor(index / 2) * 77 : 75
    return text(left, top, value.toLocaleString('en-US'), 30) + text(left, top + 24, labels[index], mobile ? 14 : 16, '#E68787')
  }).join('')
  return svg(width, height, `GitHub snapshot through ${data.end}. Public repositories are current; other metrics cover the past year.`, text(20, 27, heading, mobile ? 13 : 14, '#E68787') + values + (mobile ? text(20, 216, 'Public repos: current · others: past year', 12, '#E68787') : ''))
}

export function contributionRoute(weeks) {
  const targets = weeks.flatMap((week, column) => week.contributionDays.filter(day => day.contributionCount > 0).map(day => ({ column, row: day.weekday })))
  if (!targets.length) return []
  const route = [{ column: -1, row: 3 }]
  const visited = new Set()
  const move = target => {
    let position = route.at(-1)
    while (position.column !== target.column || position.row !== target.row) {
      position = position.column !== target.column
        ? { column: position.column + Math.sign(target.column - position.column), row: position.row }
        : { column: position.column, row: position.row + Math.sign(target.row - position.row) }
      route.push(position)
      visited.add(`${position.column}:${position.row}`)
    }
  }
  while (targets.some(target => !visited.has(`${target.column}:${target.row}`))) {
    const position = route.at(-1)
    const remaining = targets.filter(target => !visited.has(`${target.column}:${target.row}`))
    remaining.sort((first, second) => (Math.abs(first.column - position.column) + Math.abs(first.row - position.row)) - (Math.abs(second.column - position.column) + Math.abs(second.row - position.row)))
    move(remaining[0])
  }
  move({ column: weeks.length, row: route.at(-1).row })
  return route
}

export function renderSnake(data) {
  const columns = Math.max(1, data.weeks.length)
  const step = 900 / columns
  const size = Math.min(14, step - 3)
  const point = position => [number(30 + position.column * step + size / 2), 26 + position.row * 18 + size / 2]
  const route = contributionRoute(data.weeks)
  const positions = route.map(point)
  const distances = [0]
  for (let index = 1; index < positions.length; index++) distances.push(distances.at(-1) + Math.hypot(positions[index][0] - positions[index - 1][0], positions[index][1] - positions[index - 1][1]))
  const distance = distances.at(-1)
  const arrivals = new Map()
  route.forEach((position, index) => {
    const key = `${position.column}:${position.row}`
    if (!arrivals.has(key)) arrivals.set(key, number(90 * distances[index] / distance))
  })
  const maximum = Math.max(1, ...data.weeks.flatMap(week => week.contributionDays.map(day => day.contributionCount)))
  const duration = Math.max(18, number(distance / 90))
  const styles = []
  const cells = data.weeks.flatMap((week, column) => week.contributionDays.map(day => {
    const left = number(30 + column * step)
    const top = 26 + day.weekday * 18
    const level = Math.ceil(4 * Math.sqrt(day.contributionCount / maximum))
    const arrival = arrivals.get(`${column}:${day.weekday}`)
    const name = `cell-${column}-${day.weekday}`
    if (day.contributionCount > 0) styles.push(`@keyframes ${name}{0%,${arrival}%{opacity:1}${number(arrival + .15)}%,95%{opacity:0}100%{opacity:1}}`)
    const animation = day.contributionCount > 0 ? ` class="food" style="animation:${name} ${duration}s linear infinite"` : ''
    return `<g><title>${day.date}: ${day.contributionCount} contributions</title><rect x="${left}" y="${top}" width="${size}" height="${size}" rx="3" fill="${palette[0]}"/><rect${animation} x="${left}" y="${top}" width="${size}" height="${size}" rx="3" fill="${palette[level]}"/></g>`
  })).join('')
  const path = positions.map((position, index) => `${index ? 'L' : 'M'}${position.join(' ')}`).join(' ')
  const snake = route.length ? `<g class="snake"><path d="${path}" pathLength="1000" fill="none" stroke="#E68787" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="35 1035" style="animation:travel ${duration}s linear infinite"/><path d="${path}" pathLength="1000" fill="none" stroke="#FFFBF9" stroke-width="11" stroke-linecap="round" stroke-dasharray="1 1035" style="animation:head ${duration}s linear infinite"/></g>` : ''
  return svg(960, 162, `Contribution snake · ${data.start} to ${data.end}. Active cells fade when visited and return at the end.`, `<style>.snake{display:none}@media(prefers-reduced-motion:no-preference){.snake{display:block;animation:reset ${duration}s linear infinite}${styles.join('')}@keyframes travel{0%{stroke-dashoffset:35}90%,100%{stroke-dashoffset:-965}}@keyframes head{0%{stroke-dashoffset:1}90%,100%{stroke-dashoffset:-999}}@keyframes reset{0%,90%{opacity:1}94%,100%{opacity:0}}}@media(prefers-reduced-motion:reduce){.food{animation:none!important;opacity:1}.snake{display:none}}</style>${cells}${snake}${!cells ? text(30, 90, 'No contributions in this period.', 24) : ''}`)
}

export function renderCalendar(data) {
  const totals = data.weeks.map(week => week.contributionDays.reduce((sum, day) => sum + day.contributionCount, 0))
  const maximum = Math.max(1, ...totals)
  const step = 880 / Math.max(1, totals.length - 1)
  const points = totals.map((total, index) => `${number(40 + index * step)},${number(150 - 85 * total / maximum)}`).join(' ')
  const maximumDay = Math.max(1, ...data.weeks.flatMap(week => week.contributionDays.map(day => day.contributionCount)))
  const bars = data.weeks.flatMap((week, column) => week.contributionDays.map(day => {
    const level = Math.ceil(4 * Math.sqrt(day.contributionCount / maximumDay))
    const height = 3 + 45 * day.contributionCount / maximumDay
    const left = number(122 + 14.5 * (column - day.weekday))
    const top = number(270 + 2.3 * (column + day.weekday) - height)
    return `<g transform="translate(${left} ${top})"><title>${day.date}: ${day.contributionCount} contributions</title><path fill="#6E303C" d="M-13 0L0 4V${number(height + 4)}L-13 ${number(height)}Z"/><path fill="#48262E" d="M13 0L0 4V${number(height + 4)}L13 ${number(height)}Z"/><path fill="${palette[level]}" d="M-13 0L0 -4L13 0L0 4Z"/></g>`
  })).join('')
  const chart = points ? `<polygon fill="#48262E" points="40,150 ${points} ${number(40 + (totals.length - 1) * step)},150"/><polyline fill="none" stroke="#E68787" stroke-width="3" points="${points}"/>` : ''
  return svg(960, 440, `Weekly activity and daily 3D calendar · ${data.start} to ${data.end}`, text(24, 32, 'Weekly contributions', 20) + text(24, 57, `Peak week: ${Math.max(0, ...totals)} · ${data.start} — ${data.end}`, 14, '#E68787') + chart + text(24, 194, 'Daily contribution calendar', 20) + text(24, 218, 'Older → newer · column height reflects daily activity', 14, '#E68787') + bars)
}

export function renderActivity(data) {
  validateActivity(data)
  return { 'stats.svg': renderStats(data), 'stats-mobile.svg': renderStats(data, true), 'snake.svg': renderSnake(data), 'calendar.svg': renderCalendar(data) }
}

async function spotify(env, request) {
  if (![env.SPOTIFY_CLIENT_ID, env.SPOTIFY_CLIENT_SECRET, env.SPOTIFY_REFRESH_TOKEN].every(Boolean)) return null
  const authorization = Buffer.from(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`).toString('base64')
  const token = await json('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { Authorization: `Basic ${authorization}` },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN })
  }, request)
  if (!token.access_token || typeof token.access_token !== 'string') throw Error('Spotify token unavailable')
  const data = await json('https://api.spotify.com/v1/me/player/recently-played?limit=1', { headers: { Authorization: `Bearer ${token.access_token}` } }, request)
  if (!Array.isArray(data.items)) throw Error('Invalid Spotify playback data')
  if (!data.items.length) return null
  const item = data.items[0]
  if (!item.track?.name?.trim() || !Array.isArray(item.track.artists) || !item.track.artists.length || !item.track.artists.every(artist => typeof artist.name === 'string' && artist.name.trim()) || !Number.isFinite(Date.parse(item.played_at))) throw Error('Invalid Spotify track')
  const trim = value => Array.from(value).length > 38 ? Array.from(value).slice(0, 37).join('') + '…' : value
  const stamp = new Date(item.played_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  return svg(600, 142, 'Spotify · recently played, not live playback', text(20, 28, 'SPOTIFY · RECENTLY PLAYED', 14, '#E68787') + text(20, 63, trim(item.track.name), 23) + text(20, 92, trim(item.track.artists.map(artist => artist.name).join(', ')), 18) + text(20, 122, stamp, 13, '#E68787'))
}

async function spotifySection(root, visible) {
  const path = join(root, 'README.md')
  const readme = await readFile(path, 'utf8')
  const marker = /<!-- SPOTIFY:START -->[\s\S]*?<!-- SPOTIFY:END -->/g
  if ([...readme.matchAll(marker)].length !== 1) throw Error('Spotify markers missing or duplicated')
  const content = visible ? '\n\n### Recently played\n\n<img width="600" src="./assets/music.svg" alt="Recently played on Spotify, with playback timestamp. A periodic snapshot, not a live now-playing status.">\n\n' : '\n'
  await atomicWrite(path, readme.replace(marker, `<!-- SPOTIFY:START -->${content}<!-- SPOTIFY:END -->`))
}

export async function update({ root = resolve('.'), env = process.env, request = fetch, log = console.warn } = {}) {
  const lock = join(root, '.profile-update.lock')
  await mkdir(lock)
  const status = { github: false, spotify: false }
  try {
    try {
      const outputs = renderActivity(await github(env, request))
      for (const content of Object.values(outputs)) validateSvg(content)
      for (const [name, content] of Object.entries(outputs)) await atomicWrite(join(root, 'assets', name), content)
      status.github = true
    } catch {
      log('GitHub refresh unavailable; existing graphics retained.')
    }
    try {
      const content = await spotify(env, request)
      if (content) {
        await atomicWrite(join(root, 'assets', 'music.svg'), validateSvg(content))
        await spotifySection(root, true)
        status.spotify = true
      } else {
        await spotifySection(root, false)
        await rm(join(root, 'assets', 'music.svg'), { force: true })
      }
    } catch {
      await spotifySection(root, false)
      log('Optional Spotify refresh skipped; section hidden.')
    }
    return status
  } finally {
    await rm(lock, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) {
    console.error('No CLI options are supported. Use the isolated test suite for fixtures.')
    process.exitCode = 1
  } else {
    try {
      const status = await update()
      if (!status.github) process.exitCode = 1
    } catch {
      console.error('Profile update stopped; check output permissions and concurrent local runs.')
      process.exitCode = 1
    }
  }
}
