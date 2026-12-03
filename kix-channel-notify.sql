-- شغّل الملف ده مرة واحدة في Supabase > SQL Editor عشان جرس إشعارات القناة يشتغل.
alter table public.channel_subs add column if not exists notify boolean not null default false;

-- لو جدول notifications عنده check على عمود type، ضيف القيمة الجديدة 'new_video' (غيّر اسم الـ constraint لاسمه عندك):
-- alter table public.notifications drop constraint notifications_type_check;
-- alter table public.notifications add constraint notifications_type_check
--   check (type in ('like','comment','reply','follow','group_add','new_video'));

-- أول ما ينزل فيديو جديد: إشعار جوه التطبيق لكل مشترك مفعّل الجرس
create or replace function public.notify_channel_new_video() returns trigger
language plpgsql security definer as $$
begin
  if new.is_video then
    insert into public.notifications (user_id, type, actor_id, post_id, snippet)
    select s.user_id, 'new_video', new.user_id, new.id, left(coalesce(new.title, ''), 80)
    from public.channel_subs s
    where s.channel_id = new.user_id and s.notify = true;
  end if;
  return new;
end $$;

drop trigger if exists trg_channel_new_video on public.posts;
create trigger trg_channel_new_video after insert on public.posts
for each row execute function public.notify_channel_new_video();
-- ملاحظة: لو الإشعارات الخارجية (push) عندك بتتبعت من function على جدول notifications، هتشتغل تلقائي للنوع الجديد.
