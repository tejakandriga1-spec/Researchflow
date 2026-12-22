"""
ResearchFlow AI — Seven Specialized AI Agent Nodes for LangGraph
Configure GROQ_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in backend/.env.
"""
import asyncio
from typing import Any, Dict
from services.literature_service import search_openalex
from services.stats_service import inspect_and_clean_dataset, run_test


def research_lead_node(state: Dict[str, Any]) -> Dict[str, Any]:
    plan = {
        "summary": f"Coordinating {state['research_type']} {state['research_approach']} workflow for {state['title']}.",
        "phases": ["Literature Review", "Data Analysis", "Hypothesis Generation", "Statistical Experiments", "Critic Review", "Report"],
    }
    return {"lead_output": plan, "status": "running"}


def literature_agent_node(state: Dict[str, Any]) -> Dict[str, Any]:
    papers = asyncio.run(search_openalex(f"{state['title']} {state['domain']}", limit=8))
    return {"literature_output": {"papers": papers, "count": len(papers)}}


def data_agent_node(state: Dict[str, Any]) -> Dict[str, Any]:
    path = state.get("dataset_path")
    if not path:
        return {"data_output": {"note": "No uploaded dataset path provided; attach CSV/XLSX to run Pandas cleaning."}}
    _, summary = inspect_and_clean_dataset(path)
    return {"data_output": summary}


def hypothesis_agent_node(state: Dict[str, Any]) -> Dict[str, Any]:
    num_cols = state.get("data_output", {}).get("numeric_columns", [])
    dep = num_cols[-1] if num_cols else "outcome"
    ind = num_cols[0] if len(num_cols) > 1 else "predictor"
    return {
        "hypothesis_output": {
            "hypotheses": [
                {
                    "id": "H1",
                    "null": f"H0: No linear relationship exists between {ind} and {dep}.",
                    "alternative": f"H1: A significant linear relationship exists between {ind} and {dep}.",
                    "test": "Pearson Correlation",
                    "x": ind,
                    "y": dep,
                }
            ]
        }
    }


def experiment_agent_node(state: Dict[str, Any]) -> Dict[str, Any]:
    path = state.get("dataset_path")
    hyps = state.get("hypothesis_output", {}).get("hypotheses", [])
    if not path or not hyps:
        return {"experiment_output": {"results": [], "note": "Dataset required for SciPy calculation."}}
    df, _ = inspect_and_clean_dataset(path)
    h = hyps[0]
    result = run_test(df, h["test"], h["x"], h["y"])
    return {"experiment_output": {"results": [result]}}


def critic_agent_node(state: Dict[str, Any]) -> Dict[str, Any]:
    papers = state.get("literature_output", {}).get("papers", [])
    issues = []
    if not papers:
        issues.append("No real scholarly papers retrieved.")
    status = "Needs Revision" if issues else "Approved with Limitations"
    return {
        "critic_output": {"reviewStatus": status, "issues": issues, "revisionTargets": ["literature"] if issues else []},
        "revision_count": state.get("revision_count", 0) + (1 if issues else 0),
    }


def report_agent_node(state: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "report_output": {
            "title": state["title"],
            "abstract": state.get("lead_output", {}).get("summary", ""),
            "paper_count": len(state.get("literature_output", {}).get("papers", [])),
            "experiments": state.get("experiment_output", {}).get("results", []),
        },
        "status": "completed",
    }
