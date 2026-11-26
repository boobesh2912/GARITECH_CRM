-- =====================================================================
-- Gari Tech HQ — 0002 Default roles and permissions (configuration only)
-- =====================================================================

insert into public.permissions (key, category, description) values
  ('dashboard.view_team',        'Dashboard', 'See team-wide dashboard metrics'),
  ('reports.view',               'Reports',   'View team reports and employee performance'),
  ('leads.view',                 'Sales',     'View the shared lead database'),
  ('leads.create',               'Sales',     'Create leads'),
  ('leads.edit',                 'Sales',     'Edit leads you own or created'),
  ('leads.edit_all',             'Sales',     'Edit any lead'),
  ('leads.assign',               'Sales',     'Assign and reassign leads to anyone'),
  ('leads.archive',              'Sales',     'Archive and restore leads'),
  ('leads.import',               'Sales',     'Import leads from CSV'),
  ('leads.export',               'Sales',     'Export leads and call activity to CSV'),
  ('calls.log',                  'Sales',     'Record call activities'),
  ('followups.manage_all',       'Sales',     'Manage follow-ups owned by anyone'),
  ('tasks.create',               'Tasks',     'Create tasks and propose assignments'),
  ('tasks.assign',               'Tasks',     'Assign tasks to others without approval'),
  ('tasks.approve_assignments',  'Tasks',     'Approve or reject proposed cross-employee assignments'),
  ('tasks.review',               'Tasks',     'Review submitted work'),
  ('tasks.review_own',           'Tasks',     'Approve your own submitted work'),
  ('tasks.view_all',             'Tasks',     'See every task'),
  ('tasks.manage',               'Tasks',     'Edit or cancel any task and manage recurring tasks'),
  ('employees.view',             'People',    'View the employee directory'),
  ('employees.manage',           'People',    'Activate, pause and update employees'),
  ('employees.private',          'People',    'View and edit stipends, private notes and documents'),
  ('invitations.manage',         'People',    'Create and revoke employee invitations'),
  ('settings.manage',            'Settings',  'Manage lead sources, industries and other lists'),
  ('audit.view',                 'Settings',  'View the audit log');

insert into public.roles (key, name, description, is_founder, is_system) values
  ('founder',        'Founder',            'Full access to every area of Gari Tech HQ', true,  true),
  ('manager',        'Authorised manager', 'Operational oversight as granted by the founder', false, true),
  ('sales_intern',   'Sales intern',       'Lead research, calling, follow-ups and assigned tasks', false, true),
  ('content_intern', 'Content intern',     'Assigned content tasks and submissions', false, true);

-- The founder role is implicitly granted every permission (see has_permission).
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r
join (values
  ('manager', 'dashboard.view_team'), ('manager', 'reports.view'),
  ('manager', 'leads.view'), ('manager', 'leads.create'), ('manager', 'leads.edit'), ('manager', 'leads.edit_all'),
  ('manager', 'leads.assign'), ('manager', 'leads.export'), ('manager', 'calls.log'),
  ('manager', 'followups.manage_all'),
  ('manager', 'tasks.create'), ('manager', 'tasks.assign'), ('manager', 'tasks.review'),
  ('manager', 'tasks.view_all'), ('manager', 'employees.view'),

  ('sales_intern', 'leads.view'), ('sales_intern', 'leads.create'), ('sales_intern', 'leads.edit'),
  ('sales_intern', 'calls.log'), ('sales_intern', 'tasks.create'), ('sales_intern', 'employees.view'),

  ('content_intern', 'tasks.create'), ('content_intern', 'employees.view')
) as m(role_key, perm) on m.role_key = r.key
join public.permissions p on p.key = m.perm;
