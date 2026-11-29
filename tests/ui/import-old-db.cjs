// Regression check: the import page must not go blank when the database lacks the latest update. Needs a mock build served on :4173 (see smoke.cjs) and data/leads_clean.csv.
const { chromium, devices } = require('playwright')
;(async () => {
  const strip = process.argv[2] === 'old-db'
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage()
  const errors = []; page.on('pageerror', (e) => errors.push(e.message))
  const src = require('fs').readFileSync('tests/ui/smoke.cjs', 'utf8')
  const { mockSupabase, session, TABLES } = new Function('require', 'module', src.split(';(async () => {')[0] + '\nreturn { mockSupabase, session, TABLES }')(require, {})
  if (strip) TABLES.pipeline_stages.forEach((s) => delete s.channels)   // simulate a database that has NOT run migration 0009
  await mockSupabase(page)
  await page.addInitScript((s) => localStorage.setItem('sb-mock-auth-token', JSON.stringify(s)), session)
  await page.goto('http://localhost:4173/leads/import', { waitUntil: 'networkidle' })
  await page.setInputFiles('input[type=file]', 'data/leads_clean.csv'); await page.waitForTimeout(600)
  const text = (await page.locator('body').innerText()).trim()
  console.log(strip ? 'OLD DB (no channels column):' : 'UP-TO-DATE DB:', text ? `page shows ${text.length} chars, h1="${await page.locator('h1').first().textContent().catch(() => '')}"` : 'BLANK SCREEN', '| errors:', errors.join(' | ').slice(0, 160))
  await b.close()
})()
