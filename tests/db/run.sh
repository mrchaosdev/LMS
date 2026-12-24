#!/usr/bin/env bash
# Tạo database tạm, nạp lược đồ, thử các luật, rồi xóa. Dùng biến PG* của môi trường.
set -euo pipefail
db="lms_rules_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
psql -qX -v ON_ERROR_STOP=1 -d "$db" -f contracts/schema.sql
psql -qX -d "$db" -f tests/db/rules.sql | grep -q LUAT_DATABASE_DAT
echo "Luật database: đạt"
