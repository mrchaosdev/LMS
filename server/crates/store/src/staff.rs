//! Quyền của nhân sự trên lớp và ghi danh. Không có quyền thì `NotFound`, như không tồn tại.
use sqlx::PgConnection;
use uuid::Uuid;

use crate::StoreError;

#[derive(Clone, Copy)]
pub enum Role {
    Any,
    Instructor,
    Coordinator,
}

impl Role {
    pub(crate) const fn filter(self) -> &'static str {
        match self {
            Self::Any => "",
            Self::Instructor => "instructor",
            Self::Coordinator => "coordinator",
        }
    }
}

/// Người gọi phải được phân vào lớp với vai `role`, hoặc là quản trị. Lớp không tồn tại cũng `NotFound`.
pub(crate) async fn require(db: &mut PgConnection, actor: Uuid, class_id: Uuid, role: Role) -> Result<(), StoreError> {
    let allowed: bool = sqlx::query_scalar(concat!(
        "select exists (select 1 from classes cl where cl.id = $2 and ",
        is_staff!("cl.id", "and ($3 = '' or s.role::text = $3)"),
        ")"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(role.filter())
    .fetch_one(db)
    .await?;
    allowed.then_some(()).ok_or(StoreError::NotFound)
}

/// Lớp đã hủy thì không ghi gì nữa. Giữ khóa chia sẻ để việc hủy lớp đợi tới hết transaction.
pub(crate) async fn require_running(db: &mut PgConnection, class_id: Uuid) -> Result<(), StoreError> {
    let cancelled: bool = sqlx::query_scalar("select cancelled_at is not null from classes where id = $1 for share")
        .bind(class_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    Ok(())
}

/// Khóa để ghi một ghi danh của người khác trong lớp người gọi phụ trách. Trả mã lớp.
/// Lớp đã hủy là `ClassCancelled`, người đã rút là `Conflict`.
pub(crate) async fn lock_enrollment(
    db: &mut PgConnection,
    actor: Uuid,
    enrollment_id: Uuid,
    role: Role,
) -> Result<Uuid, StoreError> {
    let class_id: Uuid = sqlx::query_scalar(concat!(
        "select e.class_id from enrollments e where e.id = $2 and e.user_id <> $1 and ",
        is_staff!("e.class_id", "and ($3 = '' or s.role::text = $3)")
    ))
    .bind(actor)
    .bind(enrollment_id)
    .bind(role.filter())
    .fetch_optional(&mut *db)
    .await?
    .ok_or(StoreError::NotFound)?;
    require_running(&mut *db, class_id).await?;
    let withdrawn: bool =
        sqlx::query_scalar("select withdrawn_at is not null from enrollments where id = $1 for no key update")
            .bind(enrollment_id)
            .fetch_one(db)
            .await?;
    if withdrawn {
        return Err(StoreError::Conflict);
    }
    Ok(class_id)
}

/// Điều phối viên nội bộ hoặc quản trị, dùng cho việc chưa gắn với lớp nào.
pub(crate) async fn require_coordinator(db: &mut PgConnection, actor: Uuid) -> Result<(), StoreError> {
    let allowed: bool = sqlx::query_scalar(
        "select exists (select 1 from memberships
                        where user_id = $1 and role in ('coordinator', 'admin') and organization_id is null)",
    )
    .bind(actor)
    .fetch_one(db)
    .await?;
    allowed.then_some(()).ok_or(StoreError::NotFound)
}
