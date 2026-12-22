-- Cancellazione automatica delle richieste QR: la pagina Privacy promette "entro 30 giorni dalla fine della serata".
-- Gira una volta al giorno e prende le serate finite da almeno 29 giorni, così il limite di 30 non si supera mai.
-- Con la serata spariscono (on delete cascade) le sue richieste, i nomi scritti dal pubblico, i voti e i codici dei telefoni.
-- Non tocca account, abbonamenti né altro. Si può rieseguire: il lavoro programmato con lo stesso nome viene sostituito.
-- Per fermarla: select cron.unschedule('mm-pulizia-richieste');
create extension if not exists pg_cron;

create or replace function public.mm_req_cleanup() returns integer language sql security definer set search_path = '' as $$
  with via as (
    -- fine = chiusura del DJ oppure scadenza, quella che arriva prima
    delete from public.mm_req_sessions where least(closed_at, expires_at) < now() - interval '29 days' returning 1
  ) select count(*)::int from via;
$$;
revoke all on function public.mm_req_cleanup() from public, anon, authenticated;

select cron.schedule('mm-pulizia-richieste', '15 4 * * *', 'select public.mm_req_cleanup()');  -- 04:15 UTC
