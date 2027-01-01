// Alert notices on the iPhone and iPad apps. A device belongs to the session that registered it, so signing out ends its notices.
export const PUSH_MIGRATION = `
CREATE TABLE push_devices (
  token TEXT NOT NULL PRIMARY KEY, session_id TEXT NOT NULL UNIQUE REFERENCES sessions (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE, sandbox BOOLEAN NOT NULL, created_ms DOUBLE PRECISION NOT NULL
);
CREATE INDEX ix_push_devices_user ON push_devices (user_id);
CREATE TABLE push_off (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, project_id)
);
`;
