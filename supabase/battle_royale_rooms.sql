-- Salas do Battle Royale. AINDA NÃO APLICADA: espera o sim do Nando. Depois de aplicar, ligar ROYALE_ROOMS em src/lobby.js.
-- Só acrescenta: contas, amigos e salas da Destruição seguem iguais.
alter table public.rooms add column if not exists opts jsonb not null default '{}'::jsonb;
alter table public.room_members add column if not exists squad smallint not null default 0 check (squad between 0 and 8);
alter table public.rooms drop constraint rooms_map_check, add constraint rooms_map_check check (map in ('fabrica', 'paraiso', 'ilha'));

create or replace function public.set_map(place text) returns void language plpgsql security definer set search_path to '' as $$
declare c text;
begin
  if place not in ('fabrica', 'paraiso', 'ilha') then return; end if;
  select code into c from public.rooms where owner = private.me() and code = private.my_room() and phase = 'lobby' for update;
  if c is null then return; end if;
  if place = 'ilha' and (select count(*) from public.room_members where code = c) > 8 then raise exception 'sala_cheia'; end if;
  update public.rooms set map = place where code = c;
end $$;

create or replace function public.set_opts(options jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare r public.rooms; o jsonb;
begin
  select * into r from public.rooms where owner = private.me() and code = private.my_room() for update;
  if not found then raise exception 'so_o_dono'; end if;
  if r.phase <> 'lobby' then raise exception 'partida_andando'; end if;
  o := jsonb_build_object(
    'size', case when options->>'size' = 'mini' then 'mini' else 'big' end,
    'team', case when options->>'team' in ('dupla', 'esquadrao') then options->>'team' else 'solo' end,
    'games', case when options->>'games' = '2' then 2 else 1 end);
  update public.rooms set opts = o, touched_at = now() where code = r.code;
  if coalesce(r.opts->>'team', 'solo') <> o->>'team' then update public.room_members set squad = 0 where code = r.code and squad <> 0; end if;
end $$;

create or replace function public.set_squad(to_squad int) returns void language plpgsql security definer set search_path to '' as $$
declare p uuid := private.me(); c text; r public.rooms; cap int; n int;
begin
  if to_squad is null or to_squad not between 0 and 8 then raise exception 'lado_invalido'; end if;
  select code into c from public.room_members where player = p;
  if c is null then raise exception 'fora_da_sala'; end if;
  select * into r from public.rooms where code = c and phase = 'lobby' for update;
  if not found then raise exception 'partida_andando'; end if;
  cap := case r.opts->>'team' when 'dupla' then 2 when 'esquadrao' then 4 else 1 end;
  select count(*) into n from public.room_members where code = c and squad = to_squad and player <> p;
  if to_squad > 0 and n >= cap then raise exception 'equipe_cheia'; end if;
  update public.room_members set squad = to_squad, seen_at = now() where player = p and squad <> to_squad;
end $$;

revoke all on function public.set_opts(jsonb), public.set_squad(int) from public, anon;
grant execute on function public.set_opts(jsonb), public.set_squad(int) to authenticated;

-- Igual à de antes; só o limite muda: 8 na ilha, 10 nos outros mapas.
create or replace function private.enter(c text) returns text language plpgsql security definer set search_path to '' as $$
declare p uuid := private.me(); tr int; ct int; r public.rooms;
begin
  select * into r from public.rooms where code = c for update;
  if not found then raise exception 'sala_nao_existe'; end if;
  if exists (select 1 from public.room_members where player = p and code = c) then
    update public.room_members set seen_at = now() where player = p; return c;
  end if;
  perform private.tidy(c);
  if not exists (select 1 from public.rooms where code = c) then raise exception 'sala_nao_existe'; end if;
  select count(*) filter (where side = 'tr'), count(*) filter (where side = 'ct') into tr, ct from public.room_members where code = c;
  if tr + ct >= (case when r.map = 'ilha' then 8 else 10 end) then raise exception 'sala_cheia'; end if;
  perform private.exit_room(p);
  insert into public.room_members (code, player, name, side)
    select c, p, pr.name, case when tr <= ct and tr < 5 then 'tr' when ct < 5 then 'ct' else 'tr' end from public.profiles pr where pr.id = p;
  if not found then raise exception 'sem_perfil'; end if;
  delete from public.invites where receiver = p and code = c;
  return c;
end $$;
