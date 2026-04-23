from __future__ import annotations

"""JSON文件存储服务（带缓存优化）"""

import json
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Optional, List

from config import PLANS_DIR, REVIEWS_DIR


# 缓存配置
CACHE_MAX_SIZE = 128
_cache_plan: dict = {}
_cache_review: dict = {}


class StorageService:
    """基于JSON文件的轻量级存储服务"""
    
    @staticmethod
    def save_plan(data: dict) -> dict:
        """保存活动方案（清除相关缓存）"""
        plan_id = data.get("plan_id") or str(uuid.uuid4())[:8]
        now = datetime.now().isoformat()
        plan_data = {
            **data,
            "plan_id": plan_id,
            "created_at": data.get("created_at") or now,
            "updated_at": now,
            "status": data.get("status", "completed"),
            "source_type": data.get("source_type", "manual"),
            "tags": data.get("tags", []),
        }
        file_path = PLANS_DIR / f"{plan_id}.json"
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(plan_data, f, ensure_ascii=False, indent=2)
        if plan_id in _cache_plan:
            del _cache_plan[plan_id]
        StorageService._list_plans_cache = None
        StorageService._all_history_cache = None
        return plan_data
    
    @staticmethod
    def load_plan(plan_id: str) -> Optional[dict]:
        """加载活动方案（带缓存）"""
        if plan_id in _cache_plan:
            return _cache_plan[plan_id]
        file_path = PLANS_DIR / f"{plan_id}.json"
        if file_path.exists():
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            _cache_plan[plan_id] = data
            if len(_cache_plan) > CACHE_MAX_SIZE:
                _cache_plan.pop(next(iter(_cache_plan)))
            return data
        return None
    
    @staticmethod
    def update_plan(plan_id: str, updates: dict) -> Optional[dict]:
        """更新活动方案（清除缓存）"""
        plan = StorageService.load_plan(plan_id)
        if not plan:
            return None
        plan.update(updates)
        plan["updated_at"] = datetime.now().isoformat()
        file_path = PLANS_DIR / f"{plan_id}.json"
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(plan, f, ensure_ascii=False, indent=2)
        _cache_plan[plan_id] = plan
        StorageService._list_plans_cache = None
        StorageService._all_history_cache = None
        return plan
    
    @staticmethod
    def delete_plan(plan_id: str) -> bool:
        """删除活动方案（清除缓存）"""
        file_path = PLANS_DIR / f"{plan_id}.json"
        if file_path.exists():
            file_path.unlink()
            _cache_plan.pop(plan_id, None)
            StorageService._list_plans_cache = None
            StorageService._all_history_cache = None
            return True
        return False
    
    @staticmethod
    def save_review(data: dict) -> dict:
        """保存复盘报告（清除相关缓存）"""
        review_id = data.get("review_id") or data.get("report_id") or str(uuid.uuid4())[:8]
        now = datetime.now().isoformat()
        review_data = {
            **data,
            "review_id": review_id,
            "report_id": review_id,
            "created_at": data.get("created_at") or now,
            "updated_at": now,
            "status": data.get("status", "completed"),
            "source_type": data.get("source_type", "manual"),
            "tags": data.get("tags", []),
        }
        file_path = REVIEWS_DIR / f"{review_id}.json"
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(review_data, f, ensure_ascii=False, indent=2)
        if review_id in _cache_review:
            del _cache_review[review_id]
        StorageService._list_reviews_cache = None
        StorageService._all_history_cache = None
        return review_data
    
    @staticmethod
    def load_review(review_id: str) -> Optional[dict]:
        """加载复盘报告（带缓存）"""
        if review_id in _cache_review:
            return _cache_review[review_id]
        file_path = REVIEWS_DIR / f"{review_id}.json"
        if file_path.exists():
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            _cache_review[review_id] = data
            if len(_cache_review) > CACHE_MAX_SIZE:
                _cache_review.pop(next(iter(_cache_review)))
            return data
        return None
    
    @staticmethod
    def update_review(review_id: str, updates: dict) -> Optional[dict]:
        """更新复盘报告（清除缓存）"""
        review = StorageService.load_review(review_id)
        if not review:
            return None
        review.update(updates)
        review["updated_at"] = datetime.now().isoformat()
        file_path = REVIEWS_DIR / f"{review_id}.json"
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(review, f, ensure_ascii=False, indent=2)
        _cache_review[review_id] = review
        StorageService._list_reviews_cache = None
        StorageService._all_history_cache = None
        return review
    
    @staticmethod
    def delete_review(review_id: str) -> bool:
        """删除复盘报告（清除缓存）"""
        file_path = REVIEWS_DIR / f"{review_id}.json"
        if file_path.exists():
            file_path.unlink()
            _cache_review.pop(review_id, None)
            StorageService._list_reviews_cache = None
            StorageService._all_history_cache = None
            return True
        return False
    
    _list_plans_cache: Optional[List[dict]] = None

    @staticmethod
    def list_plans() -> List[dict]:
        """列出所有活动方案（带缓存）"""
        if StorageService._list_plans_cache is not None:
            return StorageService._list_plans_cache
        plans = []
        if PLANS_DIR.exists():
            for f in PLANS_DIR.glob("*.json"):
                with open(f, "r", encoding="utf-8") as fp:
                    plans.append(json.load(fp))
        plans.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        StorageService._list_plans_cache = plans
        return plans

    _list_reviews_cache: Optional[List[dict]] = None

    @staticmethod
    def list_reviews() -> List[dict]:
        """列出所有复盘报告（带缓存）"""
        if StorageService._list_reviews_cache is not None:
            return StorageService._list_reviews_cache
        reviews = []
        if REVIEWS_DIR.exists():
            for f in REVIEWS_DIR.glob("*.json"):
                with open(f, "r", encoding="utf-8") as fp:
                    reviews.append(json.load(fp))
        reviews.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        StorageService._list_reviews_cache = reviews
        return reviews
    
    @staticmethod
    def _build_plan_summary(plan: dict) -> dict:
        """构建方案的结构化摘要"""
        return {
            "objective": plan.get("objective_desc", ""),
            "budget": f"{plan.get('budget', 0)}元" if plan.get("budget") else None,
            "scale": None,
            "completion_rate": None,
            "satisfaction": None,
            "main_issues": None,
        }
    
    @staticmethod
    def _build_review_summary(review: dict) -> dict:
        """构建复盘的结构化摘要"""
        satisfaction = review.get("satisfaction_overall")
        return {
            "objective": review.get("objective", ""),
            "budget": None,
            "scale": None,
            "completion_rate": None,
            "satisfaction": f"{satisfaction}/10" if satisfaction else None,
            "main_issues": review.get("main_issues", ""),
        }
    
    _all_history_cache: Optional[List[dict]] = None

    @staticmethod
    def get_all_history() -> List[dict]:
        """获取全部历史记录（方案+报告合并，带缓存）"""
        if StorageService._all_history_cache is not None:
            return StorageService._all_history_cache
        
        history = []
        reviews = StorageService.list_reviews()
        plan_to_review = {}
        for review in reviews:
            plan_id = review.get("plan_id")
            if plan_id:
                plan_to_review[plan_id] = review.get("review_id") or review.get("report_id", "")
        
        for plan in StorageService.list_plans():
            related_review_id = plan_to_review.get(plan["plan_id"])
            history.append({
                "id": plan["plan_id"],
                "type": "plan",
                "title": plan.get("activity_name", "未命名活动"),
                "activity_type": plan.get("activity_type", ""),
                "status": plan.get("status", "completed"),
                "source_type": plan.get("source_type", "manual"),
                "created_at": plan.get("created_at", ""),
                "updated_at": plan.get("updated_at", plan.get("created_at", "")),
                "summary": StorageService._build_plan_summary(plan),
                "tags": plan.get("tags", []),
                "relation": {
                    "has_related_plan": False,
                    "has_related_review": bool(related_review_id),
                    "related_plan_id": None,
                    "related_review_id": related_review_id,
                },
                "content_preview": plan.get("content", "")[:200] if plan.get("content") else "",
            })
        
        for review in reviews:
            plan_id = review.get("plan_id")
            plan_name = ""
            if plan_id:
                plan = StorageService.load_plan(plan_id)
                if plan:
                    plan_name = plan.get("activity_name", "")
            
            history.append({
                "id": review.get("review_id") or review.get("report_id", ""),
                "type": "review",
                "title": f"复盘: {review.get('activity_name', plan_name) or '未知活动'}",
                "activity_type": review.get("activity_type", ""),
                "status": review.get("status", "completed"),
                "source_type": review.get("source_type", "manual"),
                "created_at": review.get("created_at", ""),
                "updated_at": review.get("updated_at", review.get("created_at", "")),
                "summary": StorageService._build_review_summary(review),
                "tags": review.get("tags", []),
                "relation": {
                    "has_related_plan": bool(plan_id),
                    "has_related_review": False,
                    "related_plan_id": plan_id,
                    "related_review_id": None,
                },
                "content_preview": review.get("content", "")[:200] if review.get("content") else "",
            })
        
        history.sort(key=lambda x: x.get("updated_at") or x["created_at"], reverse=True)
        StorageService._all_history_cache = history
        return history
