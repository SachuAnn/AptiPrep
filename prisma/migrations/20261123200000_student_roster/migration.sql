CREATE TABLE "students" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "admission_no" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "class" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "is_registered" BOOLEAN NOT NULL DEFAULT false,
    "password_hash" TEXT,
    "registered_at" DATETIME,
    "last_login_at" DATETIME,
    "disabled_at" DATETIME,
    "reset_required" BOOLEAN NOT NULL DEFAULT false,
    "reset_requested_at" DATETIME,
    "reset_token_hash" TEXT,
    "reset_expires_at" DATETIME,
    "user_id" TEXT NOT NULL,
    CONSTRAINT "students_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "students_admission_no_key" ON "students"("admission_no");
CREATE UNIQUE INDEX "students_reset_token_hash_key" ON "students"("reset_token_hash");
CREATE UNIQUE INDEX "students_user_id_key" ON "students"("user_id");
CREATE INDEX "students_email_idx" ON "students"("email");
CREATE INDEX "students_is_registered_admission_no_idx" ON "students"("is_registered", "admission_no");
