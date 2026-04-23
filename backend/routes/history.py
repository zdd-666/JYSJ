from __future__ import annotations

"""历史记录API V2 - 增强版（筛选/排序/分页/批量操作/关联查询）"""

import uuid
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query
from models.schemas import (
    HistoryItem, HistoryListRequest, HistoryListResponse,
    BatchOperationRequest, RenameRequest, DuplicateRequest,
    HistorySummary, HistoryRelation,
)
from services.storage_service import StorageService

router = APIRouter(prefix="/history", tags=["历史记录"])


@router.get("/list", response_model=HistoryListResponse)
async def list_history(
    type: Optional[str] = Query(None, description="记录类型: plan/review"),
    activity_type: Optional[str] = Query(None, description="活动类型筛选"),
    status: Optional[str] = Query(None, description="状态筛选: draft/completed/archived"),
    source_type: Optional[str] = Query(None, description="来源筛选: manual/upload/system"),
    tags: Optional[str] = Query(None, description="标签筛选（逗号分隔）"),
    search_query: Optional[str] = Query(None, description="搜索关键词"),
    sort_by: str = Query("updated_at", description="排序字段: created_at/updated_at/title"),
    sort_order: str = Query("desc", description="排序方向: asc/desc"),
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(20, ge=1, le=100, description="每页数量"),
):
    """获取历史记录列表（支持筛选、排序、分页）"""
    records = StorageService.get_all_history()
    
    # 筛选
    filtered = records
    if type:
        filtered = [r for r in filtered if r["type"] == type]
    if activity_type:
        filtered = [r for r in filtered if r.get("activity_type") == activity_type]
    if status:
        filtered = [r for r in filtered if r.get("status") == status]
    if source_type:
        filtered = [r for r in filtered if r.get("source_type") == source_type]
    if tags:
        tag_list = [t.strip() for t in tags.split(",") if t.strip()]
        filtered = [r for r in filtered if any(t in r.get("tags", []) for t in tag_list)]
    if search_query:
        query_lower = search_query.lower()
        filtered = [
            r for r in filtered
            if query_lower in r.get("title", "").lower()
            or query_lower in (r.get("activity_type") or "").lower()
            or any(query_lower in t.lower() for t in r.get("tags", []))
        ]
    
    # 排序
    reverse = sort_order == "desc"
    if sort_by == "title":
        filtered.sort(key=lambda x: x.get("title", ""), reverse=reverse)
    elif sort_by == "updated_at":
        filtered.sort(key=lambda x: x.get("updated_at") or x.get("created_at", ""), reverse=reverse)
    else:
        filtered.sort(key=lambda x: x.get("created_at", ""), reverse=reverse)
    
    # 分页
    total = len(filtered)
    start = (page - 1) * page_size
    end = start + page_size
    page_items = filtered[start:end]
    
    return HistoryListResponse(
        items=[HistoryItem(**r) for r in page_items],
        total=total,
        page=page,
        page_size=page_size,
        has_more=end < total,
    )


@router.get("/plans")
async def list_plans():
    """获取所有活动方案"""
    plans = StorageService.list_plans()
    return plans


@router.get("/reviews")
async def list_reviews():
    """获取所有复盘报告"""
    reviews = StorageService.list_reviews()
    return reviews


@router.get("/detail/{item_id}")
async def get_detail(item_id: str, item_type: str = "plan"):
    """获取详情"""
    if item_type == "plan":
        detail = StorageService.load_plan(item_id)
    elif item_type == "review":
        detail = StorageService.load_review(item_id)
    else:
        raise HTTPException(status_code=400, detail="type 必须为 plan 或 review")
    
    if not detail:
        raise HTTPException(status_code=404, detail="未找到记录")
    return detail


@router.get("/relation/{item_id}")
async def get_relation(item_id: str, item_type: str = "plan"):
    """获取关联信息"""
    if item_type == "plan":
        plan = StorageService.load_plan(item_id)
        if not plan:
            raise HTTPException(status_code=404, detail="未找到方案")
        
        # 查找关联的复盘
        reviews = StorageService.list_reviews()
        related_review = next((r for r in reviews if r.get("plan_id") == item_id), None)
        
        return {
            "has_related_review": bool(related_review),
            "related_review_id": related_review["report_id"] if related_review else None,
            "related_review_title": f"复盘: {related_review.get('activity_name', '未知活动')}" if related_review else None,
        }
    
    elif item_type == "review":
        review = StorageService.load_review(item_id)
        if not review:
            raise HTTPException(status_code=404, detail="未找到复盘")
        
        plan_id = review.get("plan_id")
        plan = StorageService.load_plan(plan_id) if plan_id else None
        
        return {
            "has_related_plan": bool(plan),
            "related_plan_id": plan_id,
            "related_plan_title": plan.get("activity_name") if plan else None,
        }
    
    raise HTTPException(status_code=400, detail="type 必须为 plan 或 review")


@router.post("/batch")
async def batch_operation(req: BatchOperationRequest):
    """批量操作（删除/归档/加标签/去标签）"""
    if not req.ids:
        raise HTTPException(status_code=400, detail="请选择要操作的记录")
    
    results = {"success": 0, "failed": 0, "errors": []}
    
    for item_id in req.ids:
        try:
            # 尝试查找是方案还是复盘
            plan = StorageService.load_plan(item_id)
            review = StorageService.load_review(item_id)
            
            if req.operation == "delete":
                if plan:
                    StorageService.delete_plan(item_id)
                elif review:
                    StorageService.delete_review(item_id)
                results["success"] += 1
            
            elif req.operation == "archive":
                updates = {"status": "archived"}
                if plan:
                    StorageService.update_plan(item_id, updates)
                elif review:
                    StorageService.update_review(item_id, updates)
                results["success"] += 1
            
            elif req.operation == "add_tags" and req.tags:
                updates = {"tags": list(set((plan or review or {}).get("tags", []) + req.tags))}
                if plan:
                    StorageService.update_plan(item_id, updates)
                elif review:
                    StorageService.update_review(item_id, updates)
                results["success"] += 1
            
            elif req.operation == "remove_tags" and req.tags:
                current_tags = (plan or review or {}).get("tags", [])
                updates = {"tags": [t for t in current_tags if t not in req.tags]}
                if plan:
                    StorageService.update_plan(item_id, updates)
                elif review:
                    StorageService.update_review(item_id, updates)
                results["success"] += 1
            
            else:
                results["failed"] += 1
                results["errors"].append(f"记录 {item_id} 操作失败：不支持的操作或缺少参数")
        
        except Exception as e:
            results["failed"] += 1
            results["errors"].append(f"记录 {item_id} 操作失败：{str(e)}")
    
    return results


@router.post("/rename/{item_id}")
async def rename_item(item_id: str, req: RenameRequest, item_type: str = "plan"):
    """重命名记录"""
    if item_type == "plan":
        plan = StorageService.load_plan(item_id)
        if not plan:
            raise HTTPException(status_code=404, detail="未找到方案")
        StorageService.update_plan(item_id, {"activity_name": req.new_title})
        return {"success": True, "new_title": req.new_title}
    
    elif item_type == "review":
        review = StorageService.load_review(item_id)
        if not review:
            raise HTTPException(status_code=404, detail="未找到复盘")
        StorageService.update_review(item_id, {"activity_name": req.new_title})
        return {"success": True, "new_title": req.new_title}
    
    raise HTTPException(status_code=400, detail="type 必须为 plan 或 review")


@router.post("/duplicate/{item_id}")
async def duplicate_item(item_id: str, req: DuplicateRequest = None, item_type: str = "plan"):
    """复制记录"""
    if item_type == "plan":
        plan = StorageService.load_plan(item_id)
        if not plan:
            raise HTTPException(status_code=404, detail="未找到方案")
        
        new_plan = {**plan}
        new_plan.pop("plan_id", None)
        new_plan.pop("created_at", None)
        new_plan.pop("updated_at", None)
        if req and req.new_title:
            new_plan["activity_name"] = req.new_title
        else:
            new_plan["activity_name"] = f"{plan.get('activity_name', '未命名')} (副本)"
        
        saved = StorageService.save_plan(new_plan)
        return {"success": True, "new_id": saved["plan_id"]}
    
    elif item_type == "review":
        review = StorageService.load_review(item_id)
        if not review:
            raise HTTPException(status_code=404, detail="未找到复盘")
        
        new_review = {**review}
        new_review.pop("report_id", None)
        new_review.pop("created_at", None)
        new_review.pop("updated_at", None)
        if req and req.new_title:
            new_review["activity_name"] = req.new_title
        else:
            new_review["activity_name"] = f"{review.get('activity_name', '未知活动')} (副本)"
        
        saved = StorageService.save_review(new_review)
        return {"success": True, "new_id": saved["report_id"]}
    
    raise HTTPException(status_code=400, detail="type 必须为 plan 或 review")


@router.get("/tags")
async def get_all_tags():
    """获取所有标签"""
    tags = set()
    for plan in StorageService.list_plans():
        tags.update(plan.get("tags", []))
    for review in StorageService.list_reviews():
        tags.update(review.get("tags", []))
    return {"tags": sorted(list(tags))}
