CREATE TABLE command_receipt (
  scope_key CHAR(64) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_body LONGTEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (scope_key)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
