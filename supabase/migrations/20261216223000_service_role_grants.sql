-- Edge Functions обращаются к таблицам через service role.
-- Миграция схемы создавала таблицы без GRANT, поэтому даём service role
-- полный доступ к данным (RLS для service role и так отключён,
-- публичных политик у anon/authenticated намеренно нет).
grant usage on schema public to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
