"""
ResearchFlow AI — Live Scholarly Literature Retrieval (OpenAlex, Crossref, Semantic Scholar)
"""
from typing import Any, Dict, List
import httpx


async def search_openalex(query: str, limit: int = 8) -> List[Dict[str, Any]]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(
            "https://api.openalex.org/works",
            params={"search": query, "per-page": limit, "sort": "relevance_score:desc"},
        )
        r.raise_for_status()
        results = r.json().get("results", [])
        return [
            {
                "id": w.get("id"),
                "title": w.get("title"),
                "year": w.get("publication_year"),
                "authors": [a["author"]["display_name"] for a in w.get("authorships", [])[:5]],
                "doi": w.get("doi"),
                "citations": w.get("cited_by_count", 0),
                "source": "OpenAlex",
            }
            for w in results
            if w.get("title")
        ]


async def search_semantic_scholar(query: str, limit: int = 5) -> List[Dict[str, Any]]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(
            "https://api.semanticscholar.org/graph/v1/paper/search",
            params={"query": query, "limit": limit, "fields": "title,authors,year,abstract,citationCount,url"},
        )
        r.raise_for_status()
        return [
            {
                "id": p.get("paperId"),
                "title": p.get("title"),
                "year": p.get("year"),
                "authors": [a["name"] for a in p.get("authors", [])[:5]],
                "abstract": p.get("abstract", ""),
                "citations": p.get("citationCount", 0),
                "url": p.get("url"),
                "source": "Semantic Scholar",
            }
            for p in r.json().get("data", [])
        ]
