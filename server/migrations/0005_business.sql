-- GĐ2: chỗ học của doanh nghiệp.
create index orders_org_idx on orders (organization_id, created_at desc);
create index invitations_seat_idx on invitations (seat_id);
-- Mỗi chỗ chỉ có một thư mời còn hiệu lực.
create unique index invitations_one_open on invitations (seat_id) where accepted_at is null and revoked_at is null;

-- Chỗ đang học hoặc đã xong thì không đổi người. Chỗ hoàn thành chỉ từ kết quả đã công bố.
create function guard_seat() returns trigger language plpgsql as $$
begin
  -- Người đã rút hoặc lớp đã hủy thì chỗ được trả lại.
  if old.state in ('learning', 'completed')
     and not exists (select 1 from enrollments e join classes c on c.id = e.class_id
                     where e.id = old.enrollment_id and (e.withdrawn_at is not null or c.cancelled_at is not null))
     and (new.assignee_email is distinct from old.assignee_email or new.enrollment_id is distinct from old.enrollment_id
          or new.state in ('unassigned', 'invited')) then
    raise exception 'Người này đã bắt đầu học' using errcode = 'LM011';
  end if;
  if new.state = 'completed' and not exists (select 1 from decisions where enrollment_id = new.enrollment_id) then
    raise exception 'Chưa công bố kết quả' using errcode = 'LM012';
  end if;
  return new;
end $$;
create trigger seats_guard before update on seats
  for each row execute function guard_seat();

create function complete_seat() returns trigger language plpgsql as $$
begin
  update seats set state = 'completed', updated_at = now() where enrollment_id = new.enrollment_id;
  return null;
end $$;
create trigger decisions_complete_seat after insert on decisions
  for each row execute function complete_seat();

-- Sửa, hủy lớp. Rút học viên giữ lịch sử.
alter table classes add column row_version int not null default 1,
  add column cancelled_at timestamptz, add column cancel_reason text,
  add constraint classes_cancel_reason check ((cancelled_at is null) = (cancel_reason is null));
alter table enrollments add column withdrawn_at timestamptz, add column withdraw_reason text,
  add column transferred_from uuid references enrollments,
  add constraint enrollments_withdraw_reason check ((withdrawn_at is null) = (withdraw_reason is null));
alter table organizations add column deactivated_at timestamptz;
create index organizations_search_idx on organizations using gin (search_text(name || ' ' || coalesce(tax_code, '')) gin_trgm_ops);

-- Chứng chỉ giữ tên lúc cấp, đổi tên tài khoản về sau không đổi chứng chỉ.
alter table certificates add column holder_name text;
update certificates t set holder_name = u.full_name from enrollments e join users u on u.id = e.user_id where e.id = t.enrollment_id;
create function set_holder_name() returns trigger language plpgsql as $$
begin
  select u.full_name into new.holder_name from enrollments e join users u on u.id = e.user_id where e.id = new.enrollment_id;
  return new;
end $$;
create trigger certificates_holder before insert on certificates for each row execute function set_holder_name();
alter table certificates alter column holder_name set not null;

-- Lớp đã hủy hoặc người đã rút thì không phát sinh kết quả mới.
create function guard_active_enrollment() returns trigger language plpgsql as $$
begin
  if exists (select 1 from enrollments e join classes c on c.id = e.class_id
             where e.id = new.enrollment_id and (e.withdrawn_at is not null or c.cancelled_at is not null)) then
    raise exception 'Lớp đã hủy hoặc học viên đã rút' using errcode = 'LM014';
  end if;
  return new;
end $$;
create trigger attempts_active before insert on attempts for each row execute function guard_active_enrollment();
create trigger scorm_active before insert or update on scorm_states for each row execute function guard_active_enrollment();
create trigger evidence_active before insert on evidence for each row execute function guard_active_enrollment();
create trigger decisions_active before insert on decisions for each row execute function guard_active_enrollment();

-- Đăng ký của công ty chuyển thành đơn đào tạo.
alter table registrations add column order_id uuid unique references orders;
create index orders_class_idx on orders (class_id);
