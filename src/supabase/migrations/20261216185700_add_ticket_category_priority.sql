alter table public."Tickets"
    add column "Category" text not null default 'general',
    add column "Priority" text not null default 'low',
    add constraint "Tickets_Category_allowed" check (
        "Category" in ('auth', 'billing', 'bug', 'feature', 'general')
    ),
    add constraint "Tickets_Priority_allowed" check (
        "Priority" in ('low', 'medium', 'high')
    );
