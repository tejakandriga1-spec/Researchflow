"""
ResearchFlow AI — SQLite Persistence Service
Stores projects, agent artifacts, and workflow activity logs locally in SQLite.
"""
import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

DB_PATH = Path(__file__).resolve().parent.parent / "researchflow.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                project_id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                title TEXT NOT NULL,
                domain TEXT NOT NULL,
                subdomain TEXT DEFAULT '',
                research_question TEXT NOT NULL,
                description TEXT DEFAULT '',
                objectives TEXT DEFAULT '',
                research_type TEXT NOT NULL,
                research_approach TEXT NOT NULL,
                llm_provider TEXT DEFAULT 'openai',
                status TEXT DEFAULT 'draft',
                progress INTEGER DEFAULT 0,
                dataset_path TEXT,
                state_json TEXT DEFAULT '{}',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS agent_runs (
                run_id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id TEXT NOT NULL,
                agent_name TEXT NOT NULL,
                status TEXT NOT NULL,
                output_json TEXT DEFAULT '{}',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
            );
            """
        )


def save_project(data: Dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO projects (
                project_id, owner_id, title, domain, subdomain, research_question,
                description, objectives, research_type, research_approach, llm_provider,
                status, progress, dataset_path, state_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            """,
            (
                data["project_id"],
                data["owner_id"],
                data["title"],
                data["domain"],
                data.get("subdomain", ""),
                data["research_question"],
                data.get("description", ""),
                data.get("objectives", ""),
                data["research_type"],
                data["research_approach"],
                data.get("llm_provider", "openai"),
                data.get("status", "draft"),
                data.get("progress", 0),
                data.get("dataset_path"),
                json.dumps(data.get("state", {})),
            ),
        )


def list_projects_by_owner(owner_id: str) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM projects WHERE owner_id = ? ORDER BY updated_at DESC",
            (owner_id,),
        ).fetchall()
        return [dict(r) for r in rows]


def get_project(project_id: str, owner_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE project_id = ? AND owner_id = ?",
            (project_id, owner_id),
        ).fetchone()
        return dict(row) if row else None
