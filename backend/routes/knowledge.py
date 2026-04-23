from __future__ import annotations

"""知识库检索API - 分库索引、分任务检索、调试接口"""

from typing import List, Optional
from fastapi import APIRouter, Query
from models.schemas import KnowledgeChunk
from services.knowledge_service import get_knowledge_service

router = APIRouter(prefix="/knowledge", tags=["知识库"])


@router.get("/search", response_model=List[KnowledgeChunk])
async def search_knowledge(query: str, top_k: int = 3):
    """搜索知识库相关内容（兼容旧接口）"""
    svc = get_knowledge_service()
    results = svc.search(query, top_k=top_k)
    return [
        KnowledgeChunk(
            source=r["source"],
            content=r["content"],
            relevance_score=round(r["relevance_score"], 4)
        )
        for r in results
    ]


@router.get("/search-by-task")
async def search_by_task(
    query: str = Query(..., description="搜索关键词"),
    task_type: str = Query("plan", description="任务类型: plan / review / copywriting"),
    activity_type: str = Query("", description="活动类型: 线下沙龙 / 线上直播 / 招商会"),
    debug: bool = Query(False, description="是否返回调试信息"),
):
    """分任务分库检索"""
    svc = get_knowledge_service()
    result = svc.search_by_task(query, task_type, activity_type, debug=debug)

    # 转换为响应格式
    grouped = {}
    for kb_cat, chunks in result["results"].items():
        grouped[kb_cat] = [
            {
                "source": c["source"],
                "content": c["content"],
                "relevance_score": round(c["relevance_score"], 4),
                "kb_category": c["kb_category"],
            }
            for c in chunks
        ]

    response = {
        "grouped_results": grouped,
        "total_count": len(result["all_results"]),
    }

    if debug:
        response["debug"] = result["debug"]

    return response


@router.get("/status")
async def knowledge_status():
    """查看知识库加载状态"""
    svc = get_knowledge_service()
    return svc.get_status()
