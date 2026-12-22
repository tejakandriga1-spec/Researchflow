"""
ResearchFlow AI — FastAPI Server Entry Point
Exposes REST API endpoints for the separated Python + LangGraph + SQLite backend.
"""
import uuid
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from graph.workflow import research_workflow
from services.db_service import get_project, init_db, list_projects_by_owner, save_project
from services.literature_service import search_openalex, search_semantic_scholar

app = FastAPI(
    title="ResearchFlow AI Backend",
    description="FastAPI + LangGraph + SQLite multi-agent scientific research backend",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    init_db()


class CreateProjectRequest(BaseModel):
    owner_id: str
    title: str
    domain: str
    subdomain: Optional[str] = ""
    research_question: str
    description: Optional[str] = ""
    objectives: Optional[str] = ""
    research_type: str = "Quantitative"
    research_approach: str = "Experimental"
    llm_provider: str = "openai"
    dataset_path: Optional[str] = None


@app.get("/health")
def health():
    return {"status": "ok", "engine": "FastAPI + LangGraph + SQLite"}


@app.get("/api/projects/{owner_id}")
def get_projects(owner_id: str):
    return {"projects": list_projects_by_owner(owner_id)}


@app.post("/api/projects/run")
def create_and_run_project(req: CreateProjectRequest):
    project_id = f"rf-{uuid.uuid4().hex[:10]}"
    initial_state = {
        "project_id": project_id,
        **req.model_dump(),
        "revision_count": 0,
        "status": "running",
        "errors": [],
    }
    final_state = research_workflow.invoke(initial_state)
    save_project({**req.model_dump(), "project_id": project_id, "status": final_state.get("status", "completed"), "progress": 100, "state": final_state})
    return {"project_id": project_id, "state": final_state}


@app.get("/api/projects/{owner_id}/{project_id}")
def read_project(owner_id: str, project_id: str):
    proj = get_project(project_id, owner_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return proj


@app.get("/api/literature/search")
async def literature_search(q: str, limit: int = 8):
    papers = await search_openalex(q, limit=limit)
    if len(papers) < 3:
        papers.extend(await search_semantic_scholar(q, limit=limit))
    return {"query": q, "papers": papers}
