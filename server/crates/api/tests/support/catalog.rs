//! Lớp đủ người phụ trách mà khóa đã lên danh mục, lớp còn mười ngày nữa khai giảng.
use serde_json::{Value, json};
use uuid::Uuid;

use super::{
    TestApp,
    classroom::{Classroom, classroom},
};

pub struct Listed {
    pub room: Classroom,
    pub course_id: Uuid,
    pub slug: &'static str,
}

impl Listed {
    /// Thân đăng ký hợp lệ của một cá nhân vào lớp này.
    pub fn registration(&self, email: &str) -> Value {
        json!({ "courseSlug": self.slug, "classId": self.room.class_id, "fullName": "Trần Thị Mai",
                "email": email, "phone": "0901 234 567", "consent": true })
    }
}

pub async fn listed(app: &TestApp, slug: &'static str, title: &str) -> Listed {
    let room = classroom(app, false).await;
    let course_id: Uuid = sqlx::query_scalar("select course_id from course_versions where id = $1")
        .bind(room.version_id)
        .fetch_one(&app.pool)
        .await
        .expect("khóa của lớp");
    sqlx::query(
        "update courses set title = $2, slug = $3, field = 'quality', level = 'foundation', hours = 8,
                summary = 'Tóm tắt khóa', outcomes = array['Một', 'Hai', 'Ba'], price_vnd = 1000000,
                listed_at = now()
         where id = $1",
    )
    .bind(course_id)
    .bind(title)
    .bind(slug)
    .execute(&app.pool)
    .await
    .expect("đưa lên danh mục");
    sqlx::query("update classes set starts_on = current_date + 10, ends_on = current_date + 17 where id = $1")
        .bind(room.class_id)
        .execute(&app.pool)
        .await
        .expect("dời ngày lớp");
    Listed { room, course_id, slug }
}
