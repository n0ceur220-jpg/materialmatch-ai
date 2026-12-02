"""
SQLite storage: search history and chosen materials.
The database file (materialmatch.db) is created next to this script.
"""

import json
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).with_name("materialmatch.db")


def _connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with closing(_connect()) as conn, conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS searches (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id    TEXT NOT NULL,
                kind       TEXT NOT NULL,       -- select | analogs | compare | estimate | chat
                query      TEXT NOT NULL,       -- JSON with the user's input
                answer     TEXT NOT NULL,       -- JSON or text returned to the user
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS selections (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id    TEXT NOT NULL,
                material   TEXT NOT NULL,
                project    TEXT NOT NULL,       -- JSON with the project data
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_searches_user ON searches(user_id, kind);
            CREATE INDEX IF NOT EXISTS idx_selections_user ON selections(user_id);
            """
        )


def _now():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def save_search(user_id, kind, query, answer):
    with closing(_connect()) as conn, conn:
        conn.execute(
            "INSERT INTO searches (user_id, kind, query, answer, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                user_id,
                kind,
                json.dumps(query, ensure_ascii=False),
                answer if isinstance(answer, str) else json.dumps(answer, ensure_ascii=False),
                _now(),
            ),
        )


def get_last_search(user_id, kind):
    """Latest search of this kind for this user, or None."""
    with closing(_connect()) as conn:
        row = conn.execute(
            "SELECT query, answer FROM searches WHERE user_id = ? AND kind = ? "
            "ORDER BY id DESC LIMIT 1",
            (user_id, kind),
        ).fetchone()
    if not row:
        return None
    return {"query": json.loads(row["query"]), "answer": row["answer"]}


def save_selection(user_id, material, project):
    with closing(_connect()) as conn, conn:
        conn.execute(
            "INSERT INTO selections (user_id, material, project, created_at) "
            "VALUES (?, ?, ?, ?)",
            (user_id, material, json.dumps(project, ensure_ascii=False), _now()),
        )


def get_history(user_id, limit=50):
    """Chosen materials, newest first."""
    with closing(_connect()) as conn:
        rows = conn.execute(
            "SELECT material, project, created_at FROM selections "
            "WHERE user_id = ? ORDER BY id DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    return [
        {
            "material": r["material"],
            "project": json.loads(r["project"]),
            "date": r["created_at"],
        }
        for r in rows
    ]
