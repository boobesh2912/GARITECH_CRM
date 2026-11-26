# Gari Tech HQ

## Product Requirements Document (PRD) and Technical Specification

**Version:** 1.0\
**Date:** 26 November 2026\
**Product owner:** Boobesh AG\
**Business:** Gari Tech\
**Product type:** Internal agency operating system with CRM
capabilities\
**Deployment target:** Private GitHub repository + Vercel\
**Budget target:** ₹0 using free tiers where practical\
**Status:** Requirements baseline for MVP planning

------------------------------------------------------------------------

# 1. Executive summary

Gari Tech HQ is an internal, mobile-friendly web application for
managing Gari Tech's sales pipeline, team operations, client delivery,
projects, proposals, invoices, and business finances.

The immediate problem is operational fragmentation. Leads, cold-calling
activity, employee work, follow-ups, and business information are
currently spread across Google Sheets and other tools. The system should
create one reliable place to record work and understand what needs
attention.

The product must be useful at Gari Tech's current size: a founder-led
business with two cold-calling interns scheduled to join on **1 December
2026** and **17 December 2026**, no currently active clients, and plans
to add content-production capacity later. It must not assume a large
agency structure.

The system should grow in phases. The first release prioritises lead
management, call tracking, employee access, task assignment and review,
follow-ups, and a founder dashboard. Client delivery, finance, document
generation, integrations, and AI follow later.

## 1.1 Product vision

Create a repeatable operating system so Gari Tech can grow its team and
client base without relying on the founder to remember every lead, call,
task, deadline, approval, or payment.

## 1.2 Product objectives

1.  Replace the current lead and activity Google Sheets with a central
    database.
2.  Give the founder visibility into daily and historical calling
    performance.
3.  Make lead ownership and employee contributions traceable.
4.  Assign work with clear instructions, deadlines, deliverables, and
    review states.
5.  Make employee onboarding simple but controlled.
6.  Establish a consistent client onboarding and content-delivery
    process.
7.  Track proposals, invoices, collections, expenses, and stipends.
8.  Provide useful reports and, later, an AI assistant grounded in
    authorised business data.
9.  Work comfortably on desktop and mobile, with an installable
    Progressive Web App experience where supported.

## 1.3 Non-goals for the initial release

-   A public SaaS product for other agencies.
-   A native Android or iOS application.
-   Automated WhatsApp messaging or bulk cold-calling.
-   Automatic call recording or surveillance.
-   Full payroll, statutory HR, leave, or attendance management.
-   Automated client approvals through public links in the first
    release.
-   Complex accounting or GST filing.
-   AI making business decisions or changing records without human
    approval.
-   Replacing the existing Gari Tech marketing website.

------------------------------------------------------------------------

# 2. Business context

## 2.1 Business profile

Gari Tech is a content marketing and web services business based in
Mylapore, Chennai, Tamil Nadu, India. It serves founders, coaches,
counsellors, clinics, practitioners, and small businesses.

The business began in February 2024 and has evolved from design work
into content, social media, and website services.

The supplied business brief records historical proof including 20+
clients served, 10+ websites live, six five-star Google reviews, and
awards/recognition. These are historical business credentials and must
not be treated as current active-client or recurring-revenue figures.

**Current operating position for CRM planning:** zero active clients,
two cold-calling interns planned, and future content-team hiring
planned.

## 2.2 Services to sell

Primary offers:

1.  Website development.
2.  End-to-end content marketing intended to help a business generate
    relevant enquiries and grow through content.

Content marketing may include: - Video content. - Text-based content. -
Content strategy and planning. - Content calendars. - Content creation
and repurposing. - Social media management and distribution. - Paid
advertising support.

The exact scope of each client engagement must be defined in the
proposal and project record. Do not assume every client buys every
service.

## 2.3 Initial target customer segments

-   Doctors and healthcare practitioners.
-   Nutritionists.
-   Psychologists.
-   Mentors.
-   Coaches.

The system should support additional industries later through
configurable lead categories rather than hard-coded industry
assumptions.

## 2.4 Acquisition channels

Current and planned channels:

-   Google Maps prospect research.
-   Cold calling.
-   Review-based prospect research.
-   Paid advertising at a later stage.
-   Other channels such as referrals, LinkedIn, Instagram, email, and
    website enquiries may be added as sources.

Each lead must have a source field. The source list should be
configurable.

## 2.5 Sales approach

Cold-calling interns research prospects and make initial contact. If a
prospect is interested, the intern may:

-   Book a meeting with the founder or an authorised employee; or
-   Continue an initial discovery conversation to understand the
    business and its needs.

If the prospect requests portfolio information or pricing, the intended
next step is generally to book a meeting and discuss requirements and
pricing. The CRM must allow the founder to decide the actual next action
rather than forcing a single rigid script.

The founder owns the commercial conversation, proposal, negotiation, and
close unless responsibility is explicitly delegated.

------------------------------------------------------------------------

# 3. Users, roles, and permissions

## 3.1 User roles

  -----------------------------------------------------------------------
  Role                                Primary responsibility
  ----------------------------------- -----------------------------------
  Founder                             Full system access, business
                                      oversight, approvals, sales,
                                      finance, configuration

  Authorised manager                  Access to assigned operational
                                      areas and authority explicitly
                                      granted by founder

  Sales intern                        Lead research, calling, call
                                      outcomes, follow-ups, assigned
                                      tasks, meetings

  Content intern                      Assigned content tasks, production
                                      updates, submissions, project
                                      information permitted by role

  Future employee roles               Configurable role-based access, not
                                      hard-coded to current team
  -----------------------------------------------------------------------

## 3.2 Permission principles

-   Anyone with an authorised account may access the lead database,
    subject to role permissions.
-   Lead assignments must be tracked. A lead can be visible to multiple
    permitted users while its assigned owner and assignment history
    remain clear.
-   Founder can view and manage all records.
-   Employees must not access financial records, private employee
    information, or restricted settings unless explicitly permitted.
-   Only the founder or a user granted the relevant permission may
    approve employee access, task delegations, content, proposals,
    invoices, or financial actions.
-   Permissions must be enforced by the backend/database, not merely by
    hiding buttons in the interface.

## 3.3 Employee registration and onboarding

Expected workflow:

1.  Founder creates an invitation for a new employee.
2.  System generates a one-time invitation code with an expiry.
3.  Founder shares the code with the intended employee.
4.  Employee registers using the code.
5.  Employee submits their name, email, profile picture, and other
    required profile details.
6.  Employee selects or is assigned the role specified by the
    invitation. Employees must not be able to grant themselves elevated
    permissions.
7.  Founder reviews and activates the profile.
8.  Employee can access only the features permitted by their role.

Invitation requirements: - Code must be single-use. - Code must
expire. - Code must be stored securely, preferably as a hash. - Founder
can revoke an unused invitation. - The system must prevent an invitation
from being reused. - Email verification should be enabled where
supported by the authentication provider.

## 3.4 Employee profile fields

-   Full name.
-   Email address.
-   Contact number (optional).
-   Profile picture.
-   Role/designation.
-   Department or team.
-   Joining date.
-   Internship/employment duration.
-   Stipend amount and payment frequency.
-   Employment status: invited, pending approval, active, paused,
    completed, or exited.
-   Offer letter and relevant documents.
-   Competition certificates or other achievement documents.
-   Notes visible only to authorised users.

Stipend changes must be stored as dated history records, not by
overwriting the previous amount. The system should support
month-by-month changes and preserve historical values.

**Out of scope for MVP:** leave records, strict attendance, fixed
working-hour enforcement, and invasive activity tracking. The team is
remote and flexible. Task records and work submissions are the initial
source of operational visibility.

------------------------------------------------------------------------

# 4. Functional requirements

Priority definitions:

-   **P0:** Required for MVP.
-   **P1:** Important next phase.
-   **P2:** Later enhancement.

## 4.1 Founder dashboard

**Priority: P0**

The dashboard is the founder's daily operating view.

It should show:

-   Total leads.
-   New leads added today and this week.
-   Leads by pipeline stage.
-   Calls made today and over a selected period.
-   Calls connected and not connected.
-   Interested prospects.
-   Follow-ups due today and overdue.
-   Meetings scheduled.
-   Tasks pending, overdue, submitted for review, and blocked.
-   Employee activity summary.
-   Active clients and projects when client management is introduced.
-   Pending invoices and payments when finance is introduced.

Dashboard requirements: - Date filters: today, this week, this month,
custom range. - Filters by employee, source, industry, and status where
relevant. - Click-through from each metric to the underlying records. -
Clear empty states. Zero values must not be represented as errors. -
Mobile layout must prioritise urgent follow-ups, tasks, and calls.

## 4.2 Lead management

**Priority: P0**

A lead is a prospective customer or business.

### Lead fields

Required or recommended fields:

-   Business/person name.
-   Contact person.
-   Phone number.
-   Email address.
-   Website.
-   Instagram, LinkedIn, and other social links.
-   Business address/location.
-   City and service area.
-   Industry/category.
-   Lead source.
-   Date added.
-   Added by.
-   Assigned employee(s), with a clear primary owner.
-   Pipeline stage.
-   Interest level.
-   Service interest.
-   Business problem or requirement.
-   Estimated deal value (optional).
-   Last contacted date.
-   Next follow-up date.
-   Notes.
-   Lost reason, where applicable.
-   Related call and meeting history.

### Lead pipeline

Initial suggested stages:

1.  New.
2.  Researching.
3.  Ready to Call.
4.  Attempted Contact.
5.  Connected.
6.  Interested.
7.  Qualified.
8.  Meeting Booked.
9.  Proposal Sent.
10. Negotiation.
11. Won.
12. Lost.
13. Nurture / Follow Later.

Stages should be configurable in a later settings release. The MVP can
ship with this default list.

### Lead ownership

-   Users with permission can view the shared lead database.
-   Lead assignment is explicit and recorded.
-   Assignment history records who assigned the lead, to whom, and when.
-   A lead may be reassigned without losing prior history.
-   Reports must distinguish lead creator, current assigned owner, and
    user who made each call.

### Duplicate warnings

The user chose to allow duplicate leads but warn before saving.

Duplicate detection should compare available identifiers such as: -
Normalised phone number. - Business name plus location. - Website
domain. - Email address.

When a possible duplicate is detected: - Show the likely matching
record(s). - Allow the user to open and compare them. - Allow the user
to continue saving if the record is genuinely separate. - Record the
duplicate warning decision where practical. - Do not silently merge or
block records.

## 4.3 Calling and activity tracking

**Priority: P0**

Every call attempt must create a separate activity record associated
with a lead and the employee who made the call.

### Call activity fields

-   Lead ID.
-   Employee/user ID.
-   Call date and time.
-   Outcome.
-   Call duration (optional/manual initially).
-   Notes.
-   Next action.
-   Follow-up date/time, if applicable.
-   Meeting ID, if booked.

### Initial call outcome categories

-   Connected.
-   Not Answered.
-   Busy.
-   Switched Off.
-   Wrong Number.
-   Call Back.
-   Interested.
-   Not Interested.
-   No Requirement.
-   Meeting Booked.
-   Requested Portfolio.
-   Requested Pricing.
-   Follow-up Required.
-   Do Not Contact.
-   Other.

The category list should be configurable later. A call outcome must not
automatically overwrite the complete lead history.

### Call analytics

Reports must support: - Total calls today. - Total calls over a selected
period. - Calls by employee. - Connected vs not connected. - Outcome
breakdown. - Interested prospects. - Meetings booked. - Follow-ups
generated. - Wrong numbers. - Do-not-contact records. - Rejection and
no-requirement reasons.

The system should distinguish: - **Call attempts:** every recorded
attempt. - **Unique leads contacted:** distinct leads with at least one
call. - **Connected calls:** attempts marked as connected. - **Qualified
leads:** leads meeting the business's qualification criteria. -
**Meetings booked:** meetings created from a sales interaction.

Avoid presenting a call attempt as a unique prospect or a connected call
as a conversion.

### Rejection reasons

When a user selects Not Interested or No Requirement, provide a reason
field. Initial suggested reasons: - No current need. - Already working
with an agency. - Budget concern. - Not the decision-maker. - Not
interested in marketing. - Timing not suitable. - Service mismatch. -
Other.

The reason list should be configurable. Do not force an employee to
invent a reason if the prospect did not provide one.

## 4.4 Follow-up management

**Priority: P0**

-   Create a follow-up from a lead or call activity.
-   Assign an owner.
-   Set date, time, and notes.
-   Show due and overdue follow-ups.
-   Mark completed, rescheduled, or cancelled.
-   Preserve history of completed follow-ups.
-   Prevent accidental loss of a follow-up when a lead is reassigned.
-   Provide a daily follow-up queue.

A follow-up should be a first-class record, not just a date typed into a
lead notes field.

## 4.5 Meetings and calendar

**Priority: P1**

Founder and employees can create meetings, subject to role permissions.

Meeting fields: - Title. - Meeting type: internal, discovery, sales,
client review, or other. - Date/time and timezone. - Participants. -
Related lead/client/project. - Meeting link or location. - Agenda. -
Notes and outcomes. - Follow-up actions.

Google Calendar integration: - Connect through OAuth. - Request the
minimum calendar scopes required. - Create calendar events from the
CRM. - Store the external calendar event ID. - Handle token expiry and
revoked access. - Avoid duplicate events during retries. - Show a clear
connection status. - Do not expose OAuth tokens in the browser or logs.

The first release may use manual meeting records if Google Calendar
integration delays the MVP.

## 4.6 Task management

**Priority: P0**

Tasks can be created by the founder and employees.

Employees may propose or create tasks for other employees, but
cross-employee assignment requires founder approval before it becomes an
active assignment.

### Task fields

-   Task title.
-   Description/instructions.
-   Created by.
-   Assigned to.
-   Related lead, client, project, or deliverable (optional).
-   Priority: low, medium, high, urgent.
-   Start date.
-   Due date/time.
-   Expected output or acceptance criteria.
-   Attachments.
-   Comments.
-   Recurrence settings.
-   Status.
-   Submission date.
-   Reviewer.
-   Review notes.

### Task statuses

1.  Not Started.
2.  In Progress.
3.  Submitted for Review.
4.  Revision Required.
5.  Approved.
6.  Completed.
7.  Blocked.
8.  Cancelled.

### Task workflow

1.  Creator creates task.
2.  If assigning to another employee, it enters approval when required.
3.  Founder approves or rejects the proposed assignment.
4.  Assigned employee works on the task.
5.  Employee submits output and marks it Submitted for Review.
6.  Founder or authorised reviewer approves or requests revision.
7.  Approved work is marked completed.
8.  Task history remains available.

The system must distinguish task submission from task approval.

### Recurring tasks

Support daily, weekly, monthly, and custom recurring tasks. Examples: -
Daily lead research. - Daily calling activity. - Weekly sales report. -
Weekly content planning. - Monthly client performance report.

Recurring task generation must avoid creating duplicate instances if a
scheduled operation retries.

## 4.7 Employee performance

**Priority: P1**

Performance dashboards should use measurable work records, not
subjective or hidden monitoring.

Sales intern metrics: - Leads added. - Leads assigned. - Calls
attempted. - Calls connected. - Interested prospects. - Qualified
leads. - Meetings booked. - Follow-ups completed on time. - Data
completeness and duplicate rate.

Content team metrics: - Tasks assigned/completed. - Deadlines met. -
Submissions approved. - Revision count. - Deliverables completed. -
Content performance metrics when connected or entered.

Reports must provide context. Raw call volume alone must not be treated
as a complete measure of sales performance.

## 4.8 Client management

**Priority: P1**

A won lead can be converted into a client record while preserving its
original lead, call, and proposal history.

### Client fields

-   Client/business name.
-   Main contact.
-   Email and phone.
-   Website and social links.
-   Industry.
-   Address.
-   Services purchased.
-   Contract/engagement type.
-   Start and end dates.
-   Agreed fees and payment terms.
-   Assigned account/project owner.
-   Client status.
-   Communication notes.
-   Related projects, proposals, invoices, and payments.

Keep the profile simple and avoid collecting unnecessary personal
information.

## 4.9 Client onboarding and project delivery

**Priority: P1**

### Default content marketing workflow

1.  Client onboarding.
2.  Requirement collection.
3.  Discovery and business research.
4.  Audience, positioning, and competitor study.
5.  Content strategy.
6.  Content pillars and messaging.
7.  Monthly content calendar.
8.  Client review and approval.
9.  Content production.
10. Publishing and distribution.
11. Monthly performance report.
12. Client review meeting.

### Deliverable management

Each deliverable should support: - Title and type (video, reel, post,
article, design, ad creative, website item, report). - Brief and
references. - Assigned employee. - Due date. - Draft/content link or
file. - Internal review status. - Client approval status. - Revision
history. - Publishing date and URL, where applicable.

### Approval rules

-   Founder or an authorised manager approves content before it is
    sent/published, based on permissions.
-   For the first release, client approval is recorded manually by the
    founder or authorised manager.
-   Store approval status, approver, date/time, and relevant notes.
-   Do not assume silence means approval.
-   Keep revision history.

## 4.10 Proposals and quotations

**Priority: P1**

Create branded proposals/quotations with: - Gari Tech logo and business
details. - Document number. - Issue date and validity date. -
Prospect/client details. - Business requirements and objectives. -
Proposed scope. - Deliverables and exclusions. - Timeline. - Fees and
payment milestones. - Terms and conditions. - Acceptance/sign-off area.

The proposal should be exportable as PDF. Store the generated document
against the lead/client record.

No public prices should be assumed. Fees are entered per opportunity.

## 4.11 Invoices and payments

**Priority: P1**

Gari Tech has stated that it is **not currently GST registered**.

Invoice requirements: - Branded Gari Tech invoice template. - Unique
invoice number. - Issue date and due date. - Client details. -
Description of services. - Quantity/rate/amount. - Discount, if
applicable. - Total payable. - Payment instructions. - Payment terms. -
Invoice status. - Downloadable PDF. - Payment history and references.

The system must not add GST or represent Gari Tech as GST registered.
Tax fields and invoice wording must be configurable if registration
status changes. Confirm invoice compliance and required particulars with
a qualified accountant before using the template for actual billing.

Payment tracking: - Unpaid. - Partially Paid. - Paid. - Overdue. -
Cancelled/Void.

Allow multiple payment records against one invoice.

### Retainer payment terms

Recommended default for discussion, not a mandatory policy: - 60% at the
beginning of the monthly engagement. - Remaining 40% before the agreed
final delivery or as stated in the signed agreement.

Payment milestones must be configurable for each client and proposal.

## 4.12 Finance management

**Priority: P1**

Track: - Revenue. - Invoice totals. - Amount collected. - Outstanding
receivables. - Expenses. - Employee stipends. - Software
subscriptions. - Project costs (optional). - Monthly income and expense
summaries. - Estimated operating surplus.

The system is an operational finance tracker, not a replacement for
accounting software or tax advice.

Stipends must use the employee's dated stipend history and a
month-specific payment record.

## 4.13 Reports and analytics

**Priority: P1**

Initial reports: - Lead source performance. - Pipeline conversion. -
Calls by employee and outcome. - Meeting booking rate. - Follow-up
completion. - Lead loss reasons. - Task completion and approval. -
Employee work summary. - Client/project delivery status. - Invoice
collection and outstanding payments. - Monthly revenue and expenses.

Reports must define their metrics and date ranges. Conversion rates
should state their denominator and cohort/date basis.

## 4.14 Notifications

**Priority: P1**

In-app notifications for: - New task assignment. - Assignment
approval/rejection. - Task due soon/overdue. - Submission awaiting
review. - Revision requested. - Follow-up due. - Meeting invitation or
update. - Invoice due/overdue. - Invitation and account activation.

Email notifications may be added if they can be delivered within
available free-tier limits. Do not make the core workflow depend on paid
messaging.

## 4.15 AI assistant

**Priority: P2**

Use the Gemini API only after core records and permissions are reliable.

Example queries: - "How many calls did each intern make this week?" -
"Show prospects that need follow-up today." - "What are the most common
reasons prospects reject us?" - "Which tasks are overdue?" - "Summarise
this month's project delivery." - "Summarise the outstanding invoices."

Requirements: - AI must retrieve data through authorised backend
functions. - Enforce the same permissions as the application. - Never
expose secrets or unrestricted database access to the model. - Do not
let AI create, delete, assign, approve, or send documents without
explicit user confirmation. - Display the period and data basis used for
an answer. - Handle API quota, model availability, and service errors
gracefully. - Do not send sensitive client or employee data
unnecessarily. - Gemini free-tier access and quotas can change. The
application must work without AI if the free tier is unavailable.

------------------------------------------------------------------------

# 5. User journeys

## 5.1 Intern adds and calls a lead

1.  Intern signs in.
2.  Opens Sales CRM.
3.  Searches for a business or creates a lead.
4.  System checks possible duplicates.
5.  Intern reviews the warning and either opens the existing record or
    proceeds.
6.  Intern adds available business/contact information.
7.  Lead is assigned to an owner.
8.  Intern records a call activity.
9.  Intern chooses a detailed call outcome and adds notes.
10. If required, intern creates a follow-up or meeting.
11. Founder can inspect the full lead and activity history.

## 5.2 Interested prospect becomes a client

1.  Intern records interest and books a discovery meeting.
2.  Founder reviews lead history before the meeting.
3.  Founder records discovery notes and requirements.
4.  Founder prepares a proposal.
5.  Proposal is sent outside the CRM or through a later email
    integration.
6.  Founder records negotiation and outcome.
7.  On acceptance, founder converts the lead to a client.
8.  Client onboarding and project records are created.
9.  Proposal and sales history remain linked.

## 5.3 Founder assigns and reviews work

1.  Founder creates a task with instructions, deadline, and expected
    output.
2.  Employee sees the task in their task list.
3.  Employee updates progress.
4.  Employee submits the work.
5.  Founder or authorised reviewer checks it.
6.  Reviewer approves or requests revisions.
7.  The final task history remains available.

## 5.4 Employee requests an assignment for another employee

1.  Employee creates a proposed task and selects another employee.
2.  Task is marked Awaiting Founder Approval.
3.  Founder approves or rejects.
4.  If approved, task becomes active for the assignee.
5.  If rejected, the reason is recorded and no active assignment is
    created.

## 5.5 Monthly client content delivery

1.  Client is onboarded.
2.  Project and monthly cycle are created.
3.  Requirements and research are recorded.
4.  Strategy and calendar tasks are assigned.
5.  Founder/authorised manager reviews the plan.
6.  Client approval is manually recorded.
7.  Production tasks are assigned.
8.  Content is reviewed internally and by the client as required.
9.  Approved content is published.
10. Monthly report and review meeting are recorded.
11. Invoice/payment status is updated.

------------------------------------------------------------------------

# 6. Information architecture and screen inventory

Primary navigation:

1.  Overview.
2.  Sales CRM.
3.  People.
4.  Tasks.
5.  Calendar.
6.  Clients & Projects.
7.  Proposals & Invoices.
8.  Finance.
9.  Reports.
10. AI Assistant.
11. Settings.

### MVP screens

-   Login.
-   Invitation registration.
-   Pending account approval.
-   Founder dashboard.
-   Lead list.
-   Lead detail.
-   Create/edit lead.
-   Duplicate warning.
-   Lead assignment.
-   Call logging.
-   Follow-up list.
-   Employee list.
-   Employee profile.
-   Task list/board.
-   Task detail and submission/review.
-   Basic settings and role management.

### Mobile UX requirements

-   Responsive layouts at common phone widths.
-   Mobile-first lead and call logging.
-   Large touch targets.
-   Minimal typing for call outcomes.
-   Quick actions for call, follow-up, and task update.
-   Tables must become cards or horizontally manageable layouts.
-   Navigation should use a compact mobile menu or bottom navigation
    where appropriate.
-   Forms must preserve data if validation fails.
-   Avoid desktop-only hover interactions.
-   Support install-to-home-screen where PWA capabilities are available.

------------------------------------------------------------------------

# 7. Visual and brand direction

The user requests a clean Gari Tech visual identity using **yellow and
black/blue**.

Recommended direction: - Yellow as the primary accent and action
colour. - Deep navy/blue and near-black for structure and text. - White
or soft neutral surfaces for readability. - Consistent typography and
spacing. - Clear status colours with accessible contrast. - Avoid
excessive gradients, decorative cards, and visual clutter. - Use the
official Gari Tech logo asset supplied by the owner. Do not recreate or
invent a logo.

The application should feel like a professional internal business tool,
not a marketing landing page.

A final design token palette should be confirmed against the actual Gari
Tech logo before implementation.

------------------------------------------------------------------------

# 8. Technical specification

## 8.1 Recommended stack

  -----------------------------------------------------------------------
  Layer                   Technology              Reason
  ----------------------- ----------------------- -----------------------
  Frontend                React + TypeScript +    Familiar ecosystem,
                          Vite                    maintainable SPA

  Routing                 React Router            Application navigation

  Styling                 Tailwind CSS            Responsive design
                                                  system

  UI components           Accessible component    Consistent forms,
                          primitives              menus, dialogs

  Backend platform        Supabase                Managed PostgreSQL,
                                                  authentication, storage

  Database                PostgreSQL              Relational business
                                                  records and reporting

  Authorisation           Supabase RLS +          Enforce data access
                          server-side checks      

  Hosting                 Vercel                  Git-based deployment

  Documents               Server-side PDF         Proposals and invoices
                          generation              

  Calendar                Google Calendar API     Meeting integration

  AI                      Gemini API              Optional business
                                                  assistant

  Source control          Separate private GitHub Isolate CRM from
                          repository              marketing website
  -----------------------------------------------------------------------

This is a proposed stack, not a requirement to use every service in the
first release.

## 8.2 Application architecture

Recommended architecture:

``` text
Browser / Installed PWA
        |
        v
React + TypeScript + Vite
        |
        +---- Supabase Auth
        |
        +---- Supabase Database (PostgreSQL)
        |          |
        |          +---- Row Level Security
        |
        +---- Supabase Storage
        |
        +---- Supabase Edge Functions
                   |
                   +---- Google Calendar API
                   +---- Gemini API
                   +---- PDF generation
```

Vercel hosts the frontend. Supabase provides the managed backend
services. External API credentials must remain server-side.

## 8.3 Repository

Create a separate private repository, for example:

`garitech-hq`

Do not place CRM code inside the existing Gari Tech marketing website
repository.

Suggested structure:

``` text
garitech-hq/
├── public/
│   ├── icons/
│   └── manifest.webmanifest
├── src/
│   ├── app/
│   ├── components/
│   ├── features/
│   │   ├── dashboard/
│   │   ├── leads/
│   │   ├── calls/
│   │   ├── follow-ups/
│   │   ├── employees/
│   │   ├── tasks/
│   │   ├── meetings/
│   │   ├── clients/
│   │   ├── projects/
│   │   ├── finance/
│   │   └── reports/
│   ├── hooks/
│   ├── lib/
│   ├── routes/
│   ├── styles/
│   └── types/
├── supabase/
│   ├── migrations/
│   ├── functions/
│   └── seed.sql
├── docs/
│   ├── PRD.md
│   ├── DATABASE.md
│   ├── SECURITY.md
│   └── DEPLOYMENT.md
├── .env.example
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

The exact structure may evolve, but feature boundaries and database
migrations should remain organised.

## 8.4 Database design

Proposed core tables:

  Table                      Purpose
  -------------------------- ----------------------------------------
  profiles                   Authenticated user profile
  roles                      Role definitions
  permissions                Permission definitions
  role_permissions           Role-to-permission mapping
  invitations                One-time registration invitations
  employee_details           Employment and internship details
  stipend_history            Dated stipend changes
  stipend_payments           Month-wise stipend payment records
  leads                      Prospect records
  lead_assignments           Assignment history
  call_activities            Individual call attempts
  follow_ups                 Scheduled next actions
  meetings                   Internal, sales, and client meetings
  tasks                      Work items
  task_assignment_requests   Cross-employee assignment approvals
  task_comments              Task discussion
  task_attachments           Task files
  task_reviews               Approval and revision history
  clients                    Converted customers
  proposals                  Proposal metadata and status
  proposal_items             Proposal scope and fee lines
  projects                   Client engagements
  project_cycles             Monthly or other delivery cycles
  deliverables               Content/website/report outputs
  deliverable_reviews        Internal/client approval history
  invoices                   Invoice metadata
  invoice_items              Invoice line items
  payments                   Payments against invoices
  expenses                   Business expenditure
  notifications              In-app notifications
  audit_logs                 Important user/system actions
  integrations               Connected external services and status

### Relationship principles

-   One lead can have many call activities.
-   One lead can have many follow-ups.
-   One lead can have many assignment-history records.
-   One lead may convert to one client record, while retaining lead
    history.
-   One client can have many projects.
-   One project can have many tasks and deliverables.
-   One invoice can have multiple payment records.
-   One employee can have many stipend history records and stipend
    payment records.
-   One task can have multiple comments, attachments, and reviews.

### Data integrity

-   Use UUID primary keys.
-   Store timestamps in UTC and display in the user's configured
    timezone, initially Asia/Kolkata.
-   Use created_at and updated_at fields on core records.
-   Use foreign keys and appropriate indexes.
-   Use soft deletion or archival for business records where
    audit/history matters.
-   Avoid hard deletion of financial records and completed activity
    history.
-   Use database migrations tracked in Git.
-   Store money as integer minor units (paise) or a carefully defined
    decimal representation, never floating-point values.
-   Store currency explicitly, initially INR.
-   Normalise phone numbers for duplicate matching while preserving the
    entered display value.

## 8.5 Security and privacy

Security is a release requirement, not a later enhancement.

-   Enable Row Level Security on every table exposed to client access.
-   Default deny; explicitly grant permissions.
-   Founder role must be provisioned securely and not self-selected by a
    user.
-   Employee registration must use a valid invitation.
-   Validate role and permissions on the backend.
-   Keep Supabase service-role keys, Gemini keys, and Google OAuth
    secrets in server-side environment variables.
-   Never commit secrets to GitHub.
-   Use least-privilege OAuth scopes.
-   Validate and constrain file uploads.
-   Restrict file access using storage policies.
-   Avoid storing call recordings or unnecessary sensitive information.
-   Maintain audit logs for approvals, role changes, lead reassignment,
    financial changes, and document generation.
-   Provide a way to deactivate employee access immediately.
-   Use secure session handling and account recovery.
-   Test RLS policies using separate founder, sales intern, and content
    intern accounts.

## 8.6 Integrations

### Google Calendar

-   OAuth connection.
-   Event creation and update.
-   External event ID storage.
-   Token refresh handling.
-   Duplicate event prevention.
-   Minimum required scopes.
-   Graceful fallback to CRM-only meeting records.

### Google Sheets

-   Import existing lead sheets.
-   Export leads and reports to CSV or Sheets-compatible formats.
-   Provide field mapping and duplicate warnings during import.
-   Do not make Google Sheets the system of record after migration.

### Google Drive

Potential future integration for client documents and deliverable
storage. Supabase Storage can be used first to avoid integration
complexity.

### Gemini

-   Server-side API invocation.
-   Restricted data retrieval functions.
-   Permission-aware summaries.
-   Usage and quota handling.
-   AI disabled gracefully if quota is unavailable.

### WhatsApp and email

Future integrations only. Do not assume free automated WhatsApp
messaging. Manual copy/share actions may be provided without paid
messaging APIs.

## 8.7 PWA requirements

-   Web app manifest.
-   App icons.
-   Installable experience where supported.
-   Responsive mobile layouts.
-   Service worker for static asset caching.
-   Clear online/offline status.
-   Do not cache private business data indiscriminately.
-   Offline data entry and synchronisation are not required for MVP.
-   Push notifications are a later enhancement and depend on
    browser/platform support.

## 8.8 Free-tier and cost constraints

The target is ₹0 recurring infrastructure cost initially.

Use free tiers where available, but recognise: - Free-tier limits and
policies can change. - Vercel and Supabase quotas may be exceeded. -
Database storage, file storage, bandwidth, function execution, and API
requests have limits. - Gemini free-tier model availability and quotas
can change. - Google OAuth and API configuration may require setup and
verification. - A custom domain, email delivery, WhatsApp automation,
and higher usage may introduce costs.

The application must be designed to show quota/service failures clearly
and must not silently lose business data. Establish backup/export
procedures even during the free-tier phase.

------------------------------------------------------------------------

# 9. Non-functional requirements

## 9.1 Performance

-   Fast initial load on a typical mobile connection.
-   Paginate lead, task, and activity lists.
-   Avoid loading entire datasets into the browser.
-   Add indexes for common filters and reporting queries.
-   Use lazy loading for non-critical modules.
-   Optimise uploaded images and documents.

## 9.2 Reliability

-   Validate forms before saving.
-   Show success and failure states.
-   Prevent duplicate submissions where possible.
-   Use idempotency for operations that may be retried.
-   Preserve activity and approval history.
-   Provide CSV export for critical business records.
-   Document backup and restore procedures.

## 9.3 Accessibility

-   Keyboard-accessible navigation.
-   Visible focus indicators.
-   Form labels and validation messages.
-   Sufficient contrast for yellow, blue, and dark surfaces.
-   Do not use colour alone to communicate status.
-   Accessible dialogs and menus.

## 9.4 Maintainability

-   TypeScript strict mode.
-   Reusable components.
-   Feature-based organisation.
-   Shared validation schemas.
-   Database migrations committed to Git.
-   Environment variables documented.
-   Automated linting and build checks.
-   Clear setup and deployment documentation.

------------------------------------------------------------------------

# 10. MVP scope and release plan

## Release 1: Sales and team foundation

**Must ship first.**

-   Authentication.
-   Founder account and permissions.
-   Employee invitation and approval.
-   Employee profiles.
-   Lead database.
-   Duplicate warnings.
-   Lead assignment history.
-   Call activity tracking and outcomes.
-   Follow-up queue.
-   Basic founder dashboard.
-   Task creation, assignment, submission, and review.
-   Responsive mobile experience.
-   CSV import/export.
-   Basic audit history.

### MVP acceptance criteria

1.  Founder can create and revoke an employee invitation.
2.  An employee cannot register without a valid invitation.
3.  An employee cannot grant themselves founder permissions.
4.  Founder can create, view, edit, assign, and archive leads.
5.  Users receive a duplicate warning when a likely match exists, but
    can proceed.
6.  Each call attempt is stored as an independent activity.
7.  Call analytics distinguish attempts, connections, outcomes, and
    unique leads.
8.  Users can create and complete follow-ups.
9.  Founder can see overdue follow-ups.
10. Employees can submit tasks for review.
11. Employees cannot approve their own work unless explicitly
    authorised.
12. Cross-employee task assignment requires founder approval.
13. Restricted financial and employee data is not exposed to
    unauthorised users.
14. The main workflows function on mobile and desktop.
15. Critical records can be exported.

## Release 2: Meetings and client operations

-   Google Calendar connection.
-   Meeting management.
-   Lead-to-client conversion.
-   Client profiles.
-   Project creation.
-   Content delivery workflow.
-   Content calendar.
-   Deliverable assignments and approvals.
-   Monthly reporting workflow.

## Release 3: Commercial documents and finance

-   Proposal builder.
-   Branded PDF proposal.
-   Invoice generator.
-   Payment tracking.
-   Expense management.
-   Stipend history and payments.
-   Financial dashboards.

## Release 4: Intelligence and automation

-   Gemini assistant.
-   Automated operational summaries.
-   Smart follow-up suggestions.
-   Advanced sales analytics.
-   More integrations.
-   Notification improvements.

------------------------------------------------------------------------

# 11. Testing strategy

## 11.1 Functional testing

Test: - Invitation creation, expiry, revocation, and single use. - Role
and permission changes. - Lead creation and editing. - Duplicate
warnings. - Assignment and reassignment. - Call outcomes and
reporting. - Follow-up scheduling and completion. - Task creation and
approval. - Recurring task generation. - Client conversion. - Proposal
and invoice calculations. - Partial payments. - Calendar event creation
and retry handling.

## 11.2 Security testing

Test using separate accounts: - Founder. - Sales intern. - Content
intern. - Authorised manager.

Verify: - No unauthorised access through direct URLs. - No unauthorised
access through API calls. - RLS prevents restricted database reads and
writes. - Employees cannot elevate their roles. - Invitation codes
cannot be reused. - Secrets are not present in frontend bundles or
repository history. - File storage permissions work as expected.

## 11.3 Mobile testing

Test on: - Android Chrome. - iOS Safari where available. - Desktop
Chrome. - Narrow and wide screen sizes.

Prioritise: - Add lead. - Record call. - Schedule follow-up. - Update
task. - Submit task for review. - View dashboard.

## 11.4 Business acceptance testing

Before launch, use sample data to simulate: - Two sales interns. - 30
sample leads. - Multiple call attempts per lead. - Interested and
rejected prospects. - Follow-ups. - Meetings. - Tasks and review cycles.

Verify that dashboard totals match the underlying records.

------------------------------------------------------------------------

# 12. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Free-tier limits                    Monitor usage, export data, keep
                                      services replaceable

  Poor lead data                      Required fields, validation,
                                      duplicate warnings

  Inflated call metrics               Separate attempts, unique leads,
                                      and connections

  Employee access leakage             RLS, backend permission checks,
                                      security tests

  Founder becomes approval bottleneck Allow explicit authorised managers

  Scope becomes too large             Release in phases; protect MVP
                                      scope

  Calendar OAuth complexity           Start with CRM meeting records as
                                      fallback

  AI quota unavailable                Keep AI optional and non-critical

  Invoice compliance uncertainty      Confirm template with accountant

  Mobile usability suffers            Test core workflows on real mobile
                                      devices
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 13. Open decisions before implementation

These are not blockers to drafting the PRD, but should be resolved
before the corresponding feature is built.

1.  Confirm the official Gari Tech logo file and final colour values.
2.  Confirm the founder's business invoice details and payment
    instructions.
3.  Confirm whether Gari Tech has a separate business email for system
    notifications.
4.  Confirm whether the two interns' exact names, emails, roles, and
    stipend amounts are ready for invitations.
5.  Confirm the final lead qualification definition.
6.  Confirm call targets only after observing a baseline from real
    calling activity.
7.  Confirm the invoice numbering format.
8.  Confirm the business's invoice terms and have the template checked
    for compliance.
9.  Confirm the Google Cloud project and OAuth setup for Calendar.
10. Confirm the Supabase project region and backup/export plan.

------------------------------------------------------------------------

# 14. Recommended implementation sequence

Do not start by building every navigation item. Build and verify one
complete workflow at a time.

1.  Create private GitHub repository.
2.  Create Vercel project and Supabase project.
3.  Configure environment variables and database migrations.
4.  Implement authentication and secure role model.
5.  Implement invitation and employee onboarding.
6.  Implement leads and duplicate warnings.
7.  Implement call logging and activity history.
8.  Implement follow-ups.
9.  Implement tasks and approvals.
10. Build founder dashboard from real database queries.
11. Test permissions and mobile workflows.
12. Import existing Google Sheets lead data.
13. Launch with the two sales interns.
14. Observe real usage and refine before adding client and finance
    modules.

**Do not import uncleaned spreadsheet data directly into production.**
First map columns, normalise phone numbers, review duplicates, and test
with a small sample.

------------------------------------------------------------------------

# 15. Definition of success

Gari Tech HQ MVP is successful when:

-   The founder no longer needs the primary Google Sheet to understand
    lead activity.
-   Both sales interns can use the system independently.
-   Every call attempt and outcome is traceable.
-   Follow-ups are visible and do not depend on memory.
-   Lead assignment and employee contributions are clear.
-   Tasks can be assigned, submitted, reviewed, and approved.
-   The founder can understand daily sales and team activity from one
    dashboard.
-   The application works reliably on a mobile browser.
-   Sensitive employee and business information is protected.

The larger product is successful when Gari Tech can manage the full
lifecycle from prospect research to client delivery and payment
collection in one system.

------------------------------------------------------------------------

# Appendix A: Initial configuration

  Setting                      Initial value
  ---------------------------- -------------------------------------------------
  Product name                 Gari Tech HQ
  Business                     Gari Tech
  Product audience             Internal team only
  Initial timezone             Asia/Kolkata
  Initial currency             INR
  Initial language             English
  Initial sales team           Two cold-calling interns
  First intern joining date    1 December 2026
  Second intern joining date   17 December 2026
  Current active clients       0
  Lead access                  Shared access for authorised users
  Lead assignment              Tracked, reassignment allowed
  Duplicate policy             Warn, allow user to continue
  Call tracking                Detailed outcomes
  Meeting creation             Founder and employees
  Task delegation              Employee may propose; founder approval required
  Content approval             Founder or authorised manager
  Client approval              Recorded manually
  GST registration status      Not registered, as stated by owner
  Hosting target               Vercel
  Repository                   Separate private GitHub repository
  Budget                       ₹0 target, free tiers subject to limits
  Visual identity              Gari Tech yellow + black/blue
  Mobile support               Responsive PWA

# Appendix B: Key product principles

1.  **Record once, reuse everywhere.** A lead's call history should be
    available when it becomes a client.
2.  **No silent history loss.** Reassignment, approval, payment, and
    status changes should be traceable.
3.  **Shared visibility, clear accountability.** Users can access shared
    leads while ownership and actions remain attributable.
4.  **Approval is explicit.** Submission does not mean approval.
5.  **Metrics must be honest.** Attempts, connections, leads, meetings,
    and conversions are different things.
6.  **Mobile is a first-class experience.** Core sales and task
    workflows must work well on a phone.
7.  **Build for today's business, not an imaginary enterprise.** Keep
    the architecture extensible without overengineering the first
    release.
8.  **Free-tier aware, not free-tier dependent.** Avoid unnecessary
    costs, but preserve portability and data ownership.
9.  **AI is optional.** Core operations must work without an AI
    provider.
10. **The founder remains in control.** High-impact actions and access
    permissions require explicit authority.

------------------------------------------------------------------------

**Document owner:** Boobesh AG\
**Product:** Gari Tech HQ\
**Document status:** Requirements baseline ready for technical design
and MVP implementation.
