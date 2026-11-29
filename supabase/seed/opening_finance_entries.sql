-- Gari Tech HQ: opening money-board entries (owner-provided numbers, 29 Nov 2026).
--   Invested  ₹10,000  (last 3 months)
--   Returns   ₹3,000   (last 3 months)
--   Expenses  ₹15,000  (last 3 months)
-- Safe to run twice (skips if already present). Needs the founder account to exist.
insert into public.finance_entries (kind, amount_paise, entry_date, period_start, category, note, created_by)
select v.kind, v.amount, date '2026-11-29', date '2026-08-29', v.category, 'Opening summary — last 3 months', f.id
from (values ('investment', 1000000::bigint, 'Investment'),
             ('return',      300000::bigint, 'Returns'),
             ('expense',    1500000::bigint, 'Overall expenses')) as v(kind, amount, category)
cross join (select p.id from public.profiles p join public.roles r on r.id = p.role_id where r.is_founder and p.status = 'active' limit 1) f
where not exists (select 1 from public.finance_entries e where e.note = 'Opening summary — last 3 months' and e.kind = v.kind);

select kind, amount_paise / 100 as rupees from public.finance_entries where archived_at is null order by kind;
