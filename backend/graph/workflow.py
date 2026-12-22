"""
ResearchFlow AI — LangGraph Multi-Agent Orchestration Workflow
Coordinates all 7 specialized AI agents via a shared typed ResearchState,
with parallel Literature + Data execution and conditional Critic revision routing.
"""
from typing import Any, Dict, List, Literal, TypedDict
from langgraph.graph import StateGraph, END

from agents.specialized_agents import (
    research_lead_node,
    literature_agent_node,
    data_agent_node,
    hypothesis_agent_node,
    experiment_agent_node,
    critic_agent_node,
    report_agent_node,
)


class ResearchState(TypedDict, total=False):
    project_id: str
    owner_id: str
    title: str
    domain: str
    subdomain: str
    research_question: str
    description: str
    objectives: str
    research_type: str
    research_approach: str
    llm_provider: str
    dataset_path: str | None
    lead_output: Dict[str, Any]
    literature_output: Dict[str, Any]
    data_output: Dict[str, Any]
    hypothesis_output: Dict[str, Any]
    experiment_output: Dict[str, Any]
    critic_output: Dict[str, Any]
    report_output: Dict[str, Any]
    revision_count: int
    revision_targets: List[str]
    status: str
    errors: List[str]


def critic_router(state: ResearchState) -> Literal["revise_experiment", "report_agent"]:
    critic = state.get("critic_output", {})
    revisions = state.get("revision_count", 0)
    if critic.get("reviewStatus") == "Needs Revision" and revisions < 1:
        targets = critic.get("revisionTargets", [])
        if "experiment" in targets or "hypothesis" in targets:
            return "revise_experiment"
    return "report_agent"


def build_research_graph():
    graph = StateGraph(ResearchState)

    graph.add_node("research_lead", research_lead_node)
    graph.add_node("literature_agent", literature_agent_node)
    graph.add_node("data_agent", data_agent_node)
    graph.add_node("hypothesis_agent", hypothesis_agent_node)
    graph.add_node("experiment_agent", experiment_agent_node)
    graph.add_node("critic_agent", critic_agent_node)
    graph.add_node("report_agent", report_agent_node)

    graph.set_entry_point("research_lead")

    # Parallel fan-out from Research Lead to Literature and Data agents
    graph.add_edge("research_lead", "literature_agent")
    graph.add_edge("research_lead", "data_agent")

    # Join into Hypothesis Agent
    graph.add_edge("literature_agent", "hypothesis_agent")
    graph.add_edge("data_agent", "hypothesis_agent")

    graph.add_edge("hypothesis_agent", "experiment_agent")
    graph.add_edge("experiment_agent", "critic_agent")

    # Conditional routing after Critic evaluation
    graph.add_conditional_edges(
        "critic_agent",
        critic_router,
        {
            "revise_experiment": "experiment_agent",
            "report_agent": "report_agent",
        },
    )
    graph.add_edge("report_agent", END)

    return graph.compile()


research_workflow = build_research_graph()
