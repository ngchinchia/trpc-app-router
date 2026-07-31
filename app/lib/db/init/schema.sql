CREATE TABLE todos (
  id      SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  done    INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_todos_user_id ON todos(user_id);