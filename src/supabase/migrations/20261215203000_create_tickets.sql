create table public."Tickets" (
    "Id" bigint generated always as identity primary key,
    "Title" text not null,
    "Description" text not null,
    "Status" text not null
);
