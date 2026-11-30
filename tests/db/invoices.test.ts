import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, asUser, createTeam, pool, rejects, type Team } from './helpers'

let t: Team
const rupees = (n: number) => Math.round(n * 100)
const save = (user: string, data: Record<string, unknown>, id: string | null = null) =>
  asUser<{ save_invoice: string }>(user, `select public.save_invoice($1, $2::jsonb)`, [id, JSON.stringify(data)]).then((r) => r[0]!.save_invoice)
const get = async (id: string) => (await admin(`select * from public.invoices where id = $1`, [id]))[0]!
const base = { bill_to_name: 'Nandhinee Muthu', issue_date: '2026-11-06', layout: 'standard' }

beforeAll(async () => {
  t = await createTeam()
  await admin(`insert into public.business_profile (id, display_name, invoice_prefix) values (true, 'Gari Tech', 'GT') on conflict do nothing`)
})
afterAll(async () => { await pool.end() })

describe('maths matches the real Gari Tech invoices', () => {
  it('KMC: website redesign 3000 + template 200 = ₹3,200', async () => {
    const id = await save(t.founder, { ...base, items: [{ description: 'Website Redesign (KMC)', qty: 1, unit_price_paise: rupees(3000) }, { description: 'Website Template', qty: 1, unit_price_paise: rupees(200) }] })
    expect(Number((await get(id)).total_paise)).toBe(320000)
  })
  it('Essential Counseling: 3866.40 + 4499 + 1199 = ₹9,564.40 (kept exact), and rounds to ₹9,564 only when asked', async () => {
    const items = [{ description: 'DOMAIN + HOSTING (2 YEAR)', qty: 1, unit_price_paise: 386640 }, { description: 'WEBSITE DEVELOPMENT', qty: 1, unit_price_paise: 449900 }, { description: 'LANDING PAGE', qty: 1, unit_price_paise: 119900 }]
    expect(Number((await get(await save(t.founder, { ...base, items }))).total_paise)).toBe(956440)
    expect(Number((await get(await save(t.founder, { ...base, round_total: true, items }))).total_paise)).toBe(956400)
  })
  it('Commission invoice: ₹5,698 × 20% = ₹1,139.60 → ₹1,140 when rounded', async () => {
    const items = [{ description: 'Website Referral Commission', base_paise: rupees(5698), percent: 20 }]
    const a = await get(await save(t.founder, { ...base, layout: 'commission', items }))
    expect(Number(a.total_paise)).toBe(113960)
    const b = await get(await save(t.founder, { ...base, layout: 'commission', round_total: true, items }))
    expect(Number(b.total_paise)).toBe(114000)
  })
  it('discount never takes the total below zero; client-sent totals are ignored', async () => {
    const id = await save(t.founder, { ...base, discount_paise: rupees(5000), total_paise: 1, items: [{ description: 'x', qty: 2, unit_price_paise: rupees(100), amount_paise: 99 }] })
    const inv = await get(id); expect(Number(inv.total_paise)).toBe(0)
    const id2 = await save(t.founder, { ...base, discount_paise: rupees(50), items: [{ description: 'x', qty: 2, unit_price_paise: rupees(100) }] })
    expect(Number((await get(id2)).total_paise)).toBe(rupees(150))
  })
})

describe('numbering', () => {
  it('numbers are unique, sequential per year and never reused', async () => {
    const mk = (date: string) => save(t.founder, { ...base, issue_date: date, items: [{ description: 'x', qty: 1, unit_price_paise: 100 }] })
    const a = await get(await mk('2027-01-05')), b = await get(await mk('2027-02-01')), c = await get(await mk('2028-01-01'))
    expect(a.number).toBe('GT-2027-001'); expect(b.number).toBe('GT-2027-002'); expect(c.number).toBe('GT-2028-001')
  })
})

describe('lifecycle and payments', () => {
  it('draft → sent → partial → paid; overpayment, future dates and pre-send payments are refused', async () => {
    const id = await save(t.founder, { ...base, due_date: '2026-11-20', items: [{ description: 'Site', qty: 1, unit_price_paise: rupees(1000) }] })
    await rejects(asUser(t.founder, `select public.record_invoice_payment($1, 100, current_date)`, [id]), /Mark the invoice as sent/)
    await asUser(t.founder, `select public.mark_invoice_sent($1)`, [id])
    await rejects(asUser(t.founder, `select public.mark_invoice_sent($1)`, [id]), /Only a draft/)
    await rejects(asUser(t.founder, `select public.record_invoice_payment($1, $2, current_date)`, [id, rupees(1001)]), /more than the amount still due/)
    await rejects(asUser(t.founder, `select public.record_invoice_payment($1, 100, current_date + 5)`, [id]), /future/)
    const [{ record_invoice_payment: pay1 }] = await asUser(t.founder, `select public.record_invoice_payment($1, $2, current_date, 'upi', 'UTR123')`, [id, rupees(500)])
    expect(Number((await get(id)).paid_paise)).toBe(rupees(500))
    await asUser(t.founder, `select public.record_invoice_payment($1, $2, current_date)`, [id, rupees(500)])
    expect(Number((await get(id)).paid_paise)).toBe(rupees(1000))
    await rejects(asUser(t.founder, `select public.record_invoice_payment($1, 1, current_date)`, [id]), /more than the amount still due/)
    // locked once payments exist; a voided payment frees it again
    await rejects(save(t.founder, { ...base, items: [{ description: 'Changed', qty: 1, unit_price_paise: 1 }] }, id), /payments recorded/)
    await rejects(asUser(t.founder, `select public.void_invoice($1, 'oops')`, [id]), /Void the payments first/)
    await asUser(t.founder, `select public.void_invoice_payment($1, 'Wrong UTR')`, [pay1])
    expect(Number((await get(id)).paid_paise)).toBe(rupees(500))
    await rejects(asUser(t.founder, `select public.void_invoice_payment($1, 'again')`, [pay1]), /already voided/)
  })
  it('summary counts only sent invoices and flags overdue ones', async () => {
    const id = await save(t.founder, { ...base, issue_date: '2026-01-01', due_date: '2026-01-10', items: [{ description: 'Old', qty: 1, unit_price_paise: rupees(700) }] })
    await asUser(t.founder, `select public.mark_invoice_sent($1)`, [id])
    const [{ invoice_summary: s }] = await asUser(t.founder, `select public.invoice_summary()`)
    expect(s.overdue_count).toBeGreaterThanOrEqual(1); expect(s.outstanding_paise).toBeGreaterThanOrEqual(rupees(700))
    expect(s.draft_count).toBeGreaterThanOrEqual(1)
  })
  it('void needs a reason, blocks edits, and is audited', async () => {
    const id = await save(t.founder, { ...base, items: [{ description: 'Void me', qty: 1, unit_price_paise: 100 }] })
    await rejects(asUser(t.founder, `select public.void_invoice($1, '')`, [id]), /reason/)
    await asUser(t.founder, `select public.void_invoice($1, 'Client cancelled')`, [id])
    await rejects(save(t.founder, { ...base, items: [{ description: 'x', qty: 1, unit_price_paise: 1 }] }, id), /void invoice cannot be edited/)
    expect((await admin(`select 1 from public.audit_logs where action = 'invoice.voided' and entity_id = $1`, [id])).length).toBe(1)
  })
  it('validation: items required, ≤ 40, due date not before issue date', async () => {
    await rejects(save(t.founder, { ...base, items: [] }), /at least one line/)
    await rejects(save(t.founder, { ...base, items: Array.from({ length: 41 }, () => ({ description: 'x', unit_price_paise: 1 })) }), /up to 40/)
    await rejects(save(t.founder, { ...base, due_date: '2026-10-01', items: [{ description: 'x', unit_price_paise: 1 }] }), /check constraint/)
    await rejects(save(t.founder, { ...base, issue_date: null, items: [{ description: 'x', unit_price_paise: 1 }] }), /issue date/)
  })
})

describe('who can touch money documents', () => {
  it('co-founder can; manager, interns and pending users cannot see or change anything', async () => {
    const id = await save(t.cofounder, { ...base, items: [{ description: 'By cofounder', qty: 1, unit_price_paise: 100 }] })
    expect(await asUser(t.cofounder, `select id from public.invoices where id = $1`, [id])).toHaveLength(1)
    for (const u of [t.manager, t.salesA, t.content, t.pending]) {
      expect(await asUser(u, `select id from public.invoices`)).toHaveLength(0)
      expect(await asUser(u, `select id from public.invoice_items`)).toHaveLength(0)
      expect(await asUser(u, `select id from public.invoice_payments`)).toHaveLength(0)
      expect(await asUser(u, `select id from public.business_profile`)).toHaveLength(0)
      await rejects(save(u, { ...base, items: [{ description: 'nope', unit_price_paise: 1 }] }), /permission/)
      await rejects(asUser(u, `select public.invoice_summary()`), /do not have access/)
      await rejects(asUser(u, `select public.mark_invoice_sent($1)`, [id]), /permission/)
    }
    await rejects(asUser(t.salesA, `insert into public.invoices (number, issue_date, bill_to_name) values ('X', current_date, 'x')`), /permission denied/)
    await rejects(asUser(t.founder, `update public.invoices set total_paise = 1`), /permission denied/)
    await rejects(asUser(t.founder, `delete from public.invoices`), /permission denied/)
  })
  it('an extra-access grant lets a manager create invoices, and expiry takes it away', async () => {
    await asUser(t.founder, `select public.grant_user_permission($1, array['invoices.manage'], 1)`, [t.manager])
    await save(t.manager, { ...base, items: [{ description: 'Granted', qty: 1, unit_price_paise: 100 }] })
    await admin(`update public.user_permissions set expires_at = now() - interval '1 minute' where profile_id = $1`, [t.manager])
    await rejects(save(t.manager, { ...base, items: [{ description: 'Expired', unit_price_paise: 1 }] }), /permission/)
  })
  it('business profile: edited by invoice managers only, prefix validated', async () => {
    await asUser(t.founder, `select public.save_business_profile('Gari Tech', '+91 63821 14988', 'a@b.in', 'www.garitech.in', 'Chennai', null, 'UPI: x@upi', 'GTX', true, 'Thank You!', 'Note A')`)
    expect((await asUser(t.founder, `select invoice_prefix, payment_details from public.business_profile`))[0]).toMatchObject({ invoice_prefix: 'GTX', payment_details: 'UPI: x@upi' })
    await rejects(asUser(t.salesA, `select public.save_business_profile('x', null, null, null, null, null, null, 'GT', true, null, null)`), /permission/)
    await rejects(asUser(t.founder, `select public.save_business_profile('Gari Tech', null, null, null, null, null, null, 'bad prefix!', true, null, null)`), /check constraint/)
    await asUser(t.founder, `select public.save_business_profile('Gari Tech', null, null, null, null, null, null, 'GT', true, null, null)`)
  })
})

describe('motivation wall', () => {
  it('founder/co-founder add and remove; everyone active can see; paths are validated', async () => {
    const [{ add_motivation_image: id }] = await asUser(t.founder, `select public.add_motivation_image('wall/dawn-1.webp', 'Rise early')`)
    await asUser(t.cofounder, `select public.add_motivation_image('wall/dawn-2.webp')`)
    for (const u of [t.salesA, t.content, t.manager]) expect((await asUser(u, `select caption from public.motivation_images where id = $1`, [id]))[0]!.caption).toBe('Rise early')
    expect(await asUser(t.pending, `select id from public.motivation_images`)).toHaveLength(0)
    await rejects(asUser(t.salesA, `select public.add_motivation_image('wall/x.png')`), /permission/)
    await rejects(asUser(t.founder, `select public.add_motivation_image('../../etc/passwd')`), /Invalid picture path/)
    await rejects(asUser(t.founder, `select public.add_motivation_image('wall/dawn-1.webp')`), /unique|duplicate/)
    await rejects(asUser(t.salesA, `select public.archive_motivation_image($1)`, [id]), /permission/)
    await asUser(t.founder, `select public.archive_motivation_image($1)`, [id])
    expect(await asUser(t.salesA, `select id from public.motivation_images where id = $1`, [id])).toHaveLength(0)
  })
})
