alter policy entries_owner on public.herstel_entries
  using ((select auth.uid()) = user_id and (select auth.jwt()) #> '{app_metadata,mijn_herstel}' = 'true'::jsonb)
  with check ((select auth.uid()) = user_id and (select auth.jwt()) #> '{app_metadata,mijn_herstel}' = 'true'::jsonb);
alter policy push_owner on public.herstel_push
  using ((select auth.uid()) = user_id and (select auth.jwt()) #> '{app_metadata,mijn_herstel}' = 'true'::jsonb)
  with check ((select auth.uid()) = user_id and (select auth.jwt()) #> '{app_metadata,mijn_herstel}' = 'true'::jsonb);
