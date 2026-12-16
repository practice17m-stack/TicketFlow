create table public."Tickets" (
    "Id" bigint generated always as identity primary key,
    "Title" text not null,
    "Description" text not null,
    "Status" text not null,
    constraint "Tickets_Title_not_blank" check (btrim("Title") <> ''),
    constraint "Tickets_Status_allowed" check (
        "Status" in ('нова', 'в роботі', 'вирішена')
    ),
    constraint "Tickets_Title_max_length" check (char_length("Title") <= 200),
    constraint "Tickets_Description_max_length" check (char_length("Description") <= 5000)
);
