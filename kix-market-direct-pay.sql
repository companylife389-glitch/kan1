-- KIX Market: direct buyer -> seller payment (KIX is NOT a payment party) + order chat.
-- Run once in the Supabase SQL editor. Safe to re-run.

-- 1) Seller payment methods (card / InstaPay / wallet / bank) shown to the buyer only after an order exists.
alter table public.brands   add column if not exists pay_methods jsonb not null default '[]'::jsonb;
alter table public.brands   add column if not exists cover text;
alter table public.products add column if not exists compare_price numeric;          -- price before discount
alter table public.orders   add column if not exists proof_url text;                 -- buyer's transfer receipt screenshot
alter table public.orders   add column if not exists paid_at timestamptz;
alter table public.orders   add column if not exists tracking text default '';       -- seller's shipping note / tracking no.

-- 2) Allow the new payment method value ('transfer') and keep old ones.
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add  constraint orders_payment_method_check check (payment_method in ('cod','card','transfer'));

-- 3) Order chat (buyer <-> seller, private to the two of them).
create table if not exists public.order_messages (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  sender_id  uuid not null default auth.uid(),
  body       text not null default '' check (char_length(body) <= 1000),
  image      text,
  created_at timestamptz not null default now()
);
create index if not exists order_messages_order_idx on public.order_messages(order_id, created_at);
alter table public.order_messages enable row level security;

drop policy if exists om_select on public.order_messages;
create policy om_select on public.order_messages for select using (
  exists (select 1 from public.orders o where o.id = order_id and auth.uid() in (o.buyer_id, o.seller_id)));
drop policy if exists om_insert on public.order_messages;
create policy om_insert on public.order_messages for insert with check (
  sender_id = auth.uid() and
  exists (select 1 from public.orders o where o.id = order_id and auth.uid() in (o.buyer_id, o.seller_id)));

do $$ begin
  alter publication supabase_realtime add table public.order_messages;
exception when duplicate_object then null; end $$;

-- 4) Who may change what on an order (client calls come from the browser, so enforce it here):
--    buyer : may attach a receipt and move payment to 'pending', or cancel an unpaid order.
--    seller: may confirm / reject the payment and move the order status.
create or replace function public.orders_guard() returns trigger language plpgsql security definer as $$
begin
  if auth.uid() is null then return new; end if;                         -- service role / dashboard
  if auth.uid() = old.buyer_id and auth.uid() <> old.seller_id then
    if new.payment_status is distinct from old.payment_status and new.payment_status not in ('pending') then
      raise exception 'buyer cannot set payment_status %', new.payment_status; end if;
    if new.status is distinct from old.status and not (new.status = 'cancelled' and old.payment_status <> 'paid') then
      raise exception 'buyer cannot set status %', new.status; end if;
    new.amount := old.amount; new.qty := old.qty; new.tracking := old.tracking;
  elsif auth.uid() = old.seller_id then
    new.proof_url := old.proof_url; new.amount := old.amount; new.qty := old.qty;
    if new.payment_status = 'paid' and old.payment_status <> 'paid' then new.paid_at := now(); end if;
  else
    raise exception 'not allowed';
  end if;
  return new;
end $$;
drop trigger if exists orders_guard_trg on public.orders;
create trigger orders_guard_trg before update on public.orders for each row execute function public.orders_guard();

-- 5) Storage: receipts and order-chat pictures use the existing public 'market' bucket (folder = uploader id). Nothing to add.
