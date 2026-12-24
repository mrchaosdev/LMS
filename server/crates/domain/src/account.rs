//! Luật về email, mật khẩu và vai trò.

pub const PASSWORD_MIN: usize = 12;
pub const PASSWORD_MAX: usize = 128;

/// Email đã bỏ khoảng trắng hai đầu. `None` khi sai dạng.
pub fn clean_email(raw: &str) -> Option<&str> {
    let email = raw.trim();
    let (local, host) = email.split_once('@')?;
    let bad = email.chars().count() > 254
        || local.is_empty()
        || host.is_empty()
        || host.contains('@')
        || email.chars().any(|c| c.is_whitespace() || c.is_control() || "<>,;\"".contains(c));
    (!bad).then_some(email)
}

pub fn password_ok(password: &str) -> bool {
    (PASSWORD_MIN..=PASSWORD_MAX).contains(&password.chars().count())
}

/// Vai trò `employer` bắt buộc có tổ chức, `learner` tùy chọn, vai trò nội bộ cấm.
pub fn check_grant(role: &str, has_organization: bool) -> Result<(), &'static str> {
    match (role, has_organization) {
        ("employer", false) => Err("Vai trò doanh nghiệp phải có tổ chức."),
        ("employer" | "learner", _) => Ok(()),
        ("instructor" | "coordinator" | "course_owner" | "finance" | "admin", false) => Ok(()),
        ("instructor" | "coordinator" | "course_owner" | "finance" | "admin", true) => {
            Err("Vai trò nội bộ không gắn với tổ chức.")
        }
        _ => Err("Vai trò không tồn tại."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grants_follow_organization_rule() {
        assert!(check_grant("employer", true).is_ok());
        assert!(check_grant("employer", false).is_err());
        assert!(check_grant("learner", true).is_ok());
        assert!(check_grant("learner", false).is_ok());
        assert!(check_grant("admin", false).is_ok());
        assert!(check_grant("admin", true).is_err());
        assert!(check_grant("root", false).is_err());
    }

    #[test]
    fn email_shape() {
        assert_eq!(clean_email(" a@b.vn "), Some("a@b.vn"));
        for bad in ["", "a", "@b", "a@", "a@b@c", "a b@c", "a@b\r\nBcc: x@y"] {
            assert_eq!(clean_email(bad), None, "{bad}");
        }
    }
}
