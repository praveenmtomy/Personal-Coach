-- A chat message can answer another one (reply_to), and a photo from Share photo knows its twin in What's new (shared), so both show the same emojis.
-- Rows from before, and phones that don't know this yet, leave them empty
alter table fb.chat add column if not exists reply_to text not null default '';
alter table fb.chat add column if not exists shared text not null default '';
