import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, asUser, createTeam, pool, rejects, type Team } from './helpers'

let t: Team

async function createTask(user: string, assignee: string, title = 'Task', extra = '') {
  const [{ create_task: id }] = await asUser<{ create_task: string }>(
    user, `select public.create_task($1, $2${extra})`, [title, assignee])
  return id
}
async function status(id: string) {
  return (await admin(`select status from public.tasks where id = $1`, [id]))[0].status
}

beforeAll(async () => {
  t = await createTeam()
})
afterAll(async () => {
  await pool.end()
})

describe('task assignment', () => {
  it('self-assigned tasks are active immediately', async () => {
    const id = await createTask(t.salesA, t.salesA, 'Research 20 clinics')
    expect(await status(id)).toBe('not_started')
  })

  it('founder/manager assignments are active and notify the assignee', async () => {
    const id = await createTask(t.founder, t.content, 'Draft reel script')
    expect(await status(id)).toBe('not_started')
    const notes = await asUser(t.content, `select kind from public.notifications`)
    expect(notes.map((n) => n.kind)).toContain('task.assigned')
  })

  it('cross-employee proposals need founder approval and stay hidden from the assignee until then', async () => {
    const id = await createTask(t.salesA, t.salesB, 'Call list for Adyar')
    expect(await status(id)).toBe('awaiting_approval')
    expect(await asUser(t.salesB, `select id from public.tasks where id = $1`, [id])).toHaveLength(0)
    const [req] = await admin(`select id from public.task_assignment_requests where task_id = $1 and status = 'pending'`, [id])
    await rejects(asUser(t.salesB, `select public.decide_task_assignment($1, true)`, [req.id]), /permission to approve/)
    await rejects(asUser(t.manager, `select public.decide_task_assignment($1, true)`, [req.id]), /permission to approve/)
    await asUser(t.founder, `select public.decide_task_assignment($1, true)`, [req.id])
    expect(await status(id)).toBe('not_started')
    expect(await asUser(t.salesB, `select id from public.tasks where id = $1`, [id])).toHaveLength(1)
    await rejects(asUser(t.founder, `select public.decide_task_assignment($1, false, 'late')`, [req.id]), /already been decided/)
  })

  it('rejection requires a reason and creates no active assignment', async () => {
    const id = await createTask(t.salesA, t.content, 'Design something')
    const [req] = await admin(`select id from public.task_assignment_requests where task_id = $1`, [id])
    await rejects(asUser(t.founder, `select public.decide_task_assignment($1, false)`, [req.id]), /reason/)
    await asUser(t.founder, `select public.decide_task_assignment($1, false, 'Content team is full this week')`, [req.id])
    expect(await status(id)).toBe('assignment_rejected')
    expect(await asUser(t.content, `select id from public.tasks where id = $1`, [id])).toHaveLength(0)
    const [r] = await admin(`select decision_reason from public.task_assignment_requests where id = $1`, [req.id])
    expect(r.decision_reason).toBe('Content team is full this week')
  })

  it('status and assignee cannot be changed directly', async () => {
    const id = await createTask(t.salesA, t.salesA)
    await rejects(asUser(t.salesA, `update public.tasks set status = 'approved' where id = $1`, [id]), /permission denied/)
    await rejects(asUser(t.salesA, `update public.tasks set assignee_id = $2 where id = $1`, [id, t.salesB]), /permission denied/)
    await asUser(t.salesA, `update public.tasks set title = 'Renamed' where id = $1`, [id])
  })
})

describe('submission and review', () => {
  it('submission is distinct from approval; revisions are tracked', async () => {
    const id = await createTask(t.founder, t.content, 'Carousel post')
    await rejects(asUser(t.salesA, `select public.submit_task($1)`, [id]), /Task not found|Only the assignee/)
    await asUser(t.content, `select public.update_task_progress($1, 'in_progress')`, [id])
    await asUser(t.content, `select public.submit_task($1, 'Draft ready', 'https://drive.example/file')`, [id])
    expect(await status(id)).toBe('submitted')

    await rejects(asUser(t.content, `select public.review_task($1, true)`, [id]), /permission to review/)
    await rejects(asUser(t.manager, `select public.review_task($1, false)`, [id]), /explain/)
    await asUser(t.manager, `select public.review_task($1, false, 'Fix the hook in slide 1')`, [id])
    expect(await status(id)).toBe('revision_required')

    await asUser(t.content, `select public.submit_task($1, 'Updated')`, [id])
    await asUser(t.founder, `select public.review_task($1, true, 'Great')`, [id])
    const [task] = await admin(`select status, revision_count, approved_by from public.tasks where id = $1`, [id])
    expect(task).toMatchObject({ status: 'approved', revision_count: 1, approved_by: t.founder })
    await asUser(t.content, `select public.complete_task($1)`, [id])
    expect(await status(id)).toBe('completed')

    const history = await admin(`select to_status from public.task_status_history where task_id = $1 order by created_at`, [id])
    expect(history.map((h) => h.to_status)).toEqual(
      ['not_started', 'in_progress', 'submitted', 'revision_required', 'submitted', 'approved', 'completed'])
    const reviews = await admin(`select decision from public.task_reviews where task_id = $1 order by created_at`, [id])
    expect(reviews.map((r) => r.decision)).toEqual(['revision_required', 'approved'])
  })

  it('reviewers cannot approve their own work unless explicitly authorised', async () => {
    const id = await createTask(t.manager, t.manager, 'Manager own task')
    await asUser(t.manager, `select public.submit_task($1)`, [id])
    await rejects(asUser(t.manager, `select public.review_task($1, true)`, [id]), /own work/)
    await asUser(t.founder, `select public.review_task($1, true)`, [id])
    expect(await status(id)).toBe('approved')
  })

  it('blocking requires a reason; tasks without review complete on submit', async () => {
    const id = await createTask(t.salesA, t.salesA, 'Quick task', ', p_requires_review => false')
    await rejects(asUser(t.salesA, `select public.update_task_progress($1, 'blocked')`, [id]), /blocking/)
    await asUser(t.salesA, `select public.update_task_progress($1, 'blocked', 'Waiting for login')`, [id])
    await asUser(t.salesA, `select public.submit_task($1)`, [id])
    expect(await status(id)).toBe('completed')
  })

  it('task visibility follows involvement', async () => {
    const id = await createTask(t.founder, t.salesA, 'Private to A')
    expect(await asUser(t.salesB, `select id from public.tasks where id = $1`, [id])).toHaveLength(0)
    expect(await asUser(t.content, `select id from public.tasks where id = $1`, [id])).toHaveLength(0)
    expect(await asUser(t.manager, `select id from public.tasks where id = $1`, [id])).toHaveLength(1)
    await rejects(asUser(t.salesB, `insert into public.task_comments (task_id, author_id, body) values ($1, $2, 'hi')`, [id, t.salesB]), /row-level security/)
    await asUser(t.salesA, `insert into public.task_comments (task_id, author_id, body) values ($1, $2, 'On it')`, [id, t.salesA])
  })

  it('cancelling is limited to the creator', async () => {
    const id = await createTask(t.founder, t.salesA, 'Cancel me')
    await rejects(asUser(t.salesA, `select public.cancel_task($1)`, [id]), /creator/)
    await asUser(t.founder, `select public.cancel_task($1, 'No longer needed')`, [id])
    expect(await status(id)).toBe('cancelled')
  })
})

describe('recurring tasks', () => {
  it('generation is idempotent', async () => {
    const [{ id: rid }] = await asUser(t.founder,
      `insert into public.task_recurrences (title, assignee_id, created_by, frequency, start_date)
       values ('Daily calling', $1, $2, 'daily', (now() at time zone 'Asia/Kolkata')::date - 2) returning id`, [t.salesA, t.founder])
    await asUser(t.salesA, `select public.generate_recurring_tasks()`)
    await asUser(t.salesA, `select public.generate_recurring_tasks()`)
    await admin(`select public.generate_recurring_tasks()`)
    const rows = await admin(`select occurrence_date from public.tasks where recurrence_id = $1`, [rid])
    expect(rows).toHaveLength(3)
  })

  it('weekly and monthly rules pick the right days', async () => {
    const [w] = await admin(`select public.recurrence_occurs_on(row(null,'t',null,null,null,null,'medium',true,'weekly',1,array[1,3],null,'18:00','Asia/Kolkata','2026-11-02',null,true,now(),now())::public.task_recurrences, d) as hit, d
      from (values ('2026-11-02'::date), ('2026-11-03'::date), ('2026-11-04'::date)) v(d) order by d`).then((r) => [r])
    expect(w.map((x) => x.hit)).toEqual([true, false, true])
    const m = await admin(`select public.recurrence_occurs_on(row(null,'t',null,null,null,null,'medium',true,'monthly',1,null,31,'18:00','Asia/Kolkata','2026-01-31',null,true,now(),now())::public.task_recurrences, d) as hit
      from (values ('2026-02-28'::date), ('2026-02-27'::date), ('2026-03-31'::date)) v(d)`)
    expect(m.map((x) => x.hit)).toEqual([true, false, true])
  })

  it('interns cannot create recurring tasks for others', async () => {
    await rejects(asUser(t.salesA,
      `insert into public.task_recurrences (title, assignee_id, created_by, frequency, start_date) values ('x', $1, $2, 'daily', current_date)`,
      [t.salesB, t.salesA]), /row-level security/)
  })
})
