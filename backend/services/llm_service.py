from __future__ import annotations

"""DeepSeek LLM服务封装 - API调用、流式响应、Prompt管理"""

from typing import Optional, List
from openai import OpenAI
from openai._base_client import AsyncHttpxClientWrapper
import httpx
from config import DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL, DEEPSEEK_MODEL
import json

# 复用 HTTP 连接池
_http_client = httpx.Client(
    timeout=httpx.Timeout(120.0, connect=10.0),
    limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
)


class LLMService:
    """大模型调用服务"""
    
    def __init__(self):
        self.client = OpenAI(
            api_key=DEEPSEEK_API_KEY,
            base_url=DEEPSEEK_BASE_URL,
            http_client=_http_client,
        )
        self.model = DEEPSEEK_MODEL
    
    def generate_stream(self, messages: List[dict], **kwargs):
        """流式生成响应（SSE格式）"""
        kwargs.setdefault('temperature', 0.7)
        kwargs.setdefault('max_tokens', 4096)
        stream = self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            stream=True,
            **kwargs
        )
        for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
    
    def generate(self, messages: List[dict], **kwargs) -> str:
        """非流式生成完整响应"""
        kwargs.setdefault('temperature', 0.7)
        kwargs.setdefault('max_tokens', 4096)
        response = self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            **kwargs
        )
        return response.choices[0].message.content or ""
    
    def build_plan_messages(
        self,
        activity_type: str,
        activity_name: str,
        activity_theme: str = "",
        objective_desc: str = "",
        objective_metrics: dict = None,
        activity_background: str = "",
        budget: float = 0,
        budget_flexibility: str = "",
        budget_priority: list = None,
        budget_priority_extra: str = "",
        funnel_data: dict = None,
        audience_identity: str = "",
        audience_identity_extra: str = "",
        audience_region: str = "",
        audience_needs: str = "",
        audience_needs_extra: str = "",
        audience_source: str = "",
        audience_source_extra: str = "",
        audience_extra: str = "",
        activity_time: str = "",
        location: str = "",
        available_resources: str = "",
        style_preferences: str = "",
        style_preferences_extra: str = "",
        avoid_directions: str = "",
        reference_style: str = "",
        hard_constraints: str = "",
        soft_constraints: str = "",
        output_prefs: str = "",
        output_preferences_extra: str = "",
        output_depth: str = "",
        knowledge_context: str = "",
        type_specific_data: dict = None,
        ask_history: str = "",
    ) -> List[dict]:
        """构建精简版策划消息（V2）"""
        from models.prompts import build_plan_prompt_v2

        system, user_content = build_plan_prompt_v2(
            activity_type=activity_type,
            activity_name=activity_name,
            activity_theme=activity_theme,
            objective_desc=objective_desc,
            objective_metrics=objective_metrics or {},
            activity_background=activity_background,
            budget=str(budget) if budget else "",
            budget_flexibility=budget_flexibility,
            budget_priority=budget_priority or [],
            budget_priority_extra=budget_priority_extra,
            funnel_data=funnel_data or {},
            audience_identity=audience_identity,
            audience_identity_extra=audience_identity_extra,
            audience_region=audience_region,
            audience_needs=audience_needs,
            audience_needs_extra=audience_needs_extra,
            audience_source=audience_source,
            audience_source_extra=audience_source_extra,
            audience_extra=audience_extra,
            activity_time=activity_time,
            location=location,
            available_resources=available_resources,
            style_preferences=style_preferences,
            style_preferences_extra=style_preferences_extra,
            avoid_directions=avoid_directions,
            reference_style=reference_style,
            hard_constraints=hard_constraints,
            soft_constraints=soft_constraints,
            output_prefs=output_prefs,
            output_preferences_extra=output_preferences_extra,
            output_depth=output_depth,
            knowledge_context=knowledge_context,
            type_specific_data=type_specific_data or {},
            ask_history=ask_history,
        )

        # 保留类型专属系统提示
        system_prompt = self._get_plan_system_prompt(activity_type)

        return [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content}
        ]

    @staticmethod
    def _get_plan_system_prompt(activity_type: str) -> str:
        """根据活动类型返回对应的系统角色提示"""
        system_prompts = {
            "招商会": (
                "你是一位资深的企业级招商活动策划顾问，拥有15年+B端商务活动策划经验。"
                "你精通合作伙伴招募策略、渠道政策设计、B端销售漏斗搭建。"
                "你的方案以商业结果为导向，注重ROI和LTV分析。输出必须专业严谨、数据驱动。"
            ),
            "线下沙龙": (
                "你是一位资深的线下活动与私域运营专家，擅长打造高体验感、高转化的精品沙龙。"
                "你深谙成人学习心理学、社群运营方法论、现场氛围营造技巧。"
                "你的方案注重参与者的情感体验和行为转化。输出必须生动具体、可落地执行。"
            ),
            "线上直播": (
                "你是一位资深的直播运营专家，熟悉抖音/视频号/B站等主流平台的流量规则和算法机制。"
                "你擅长直播脚本撰写、流量投放策略、直播间节奏把控。"
                "你的方案紧跟平台最新玩法趋势，注重视觉冲击和即时转化。输出必须实操性强、紧跟热点。"
            ),
        }
        return system_prompts.get(
            activity_type,
            "你是一位专业的活动策划全案专家，擅长各类商业活动的策划与执行方案设计。"
            "你的输出专业详实、逻辑清晰、可操作性强。",
        )
    
    def build_review_messages(
        self,
        activity_name: str,
        activity_type: str,
        original_objective: str = "",
        original_budget: float = 0,
        target_audience: str = "",
        actual_participants: int = 0,
        actual_conversions: int = 0,
        actual_budget_used: float = 0,
        nps_score: int = 0,
        feedback_keywords: list = None,
        additional_notes: str = "",
        knowledge_context: str = "",
        # 新增：完整字段支持
        objective: str = "",
        activity_time: str = "",
        location: str = "",
        metrics_data: dict = None,
        target_data: dict = None,
        custom_metrics: list = None,
        process_observation: dict = None,
        positive_feedback: str = "",
        negative_feedback: str = "",
        highlights: str = "",
        main_issues: str = "",
        improvement_actions: str = "",
        satisfaction_overall: str = "",
        satisfaction_content: str = "",
        satisfaction_execution: str = "",
        follow_up_data: dict = None,
        problem_attribution: dict = None,
        optimization_items: list = None,
        ask_history: str = "",
    ) -> List[dict]:
        """构建精简版复盘消息（V2）"""
        from models.prompts import build_review_prompt_v2

        system, user_content = build_review_prompt_v2(
            activity_type=activity_type,
            activity_name=activity_name,
            objective=objective or original_objective,
            activity_time=activity_time,
            location=location,
            original_budget=str(original_budget) if original_budget else "",
            target_audience=target_audience,
            metrics_data=metrics_data or {},
            target_data=target_data or {},
            custom_metrics=custom_metrics or [],
            process_observation=process_observation or {},
            positive_feedback=positive_feedback,
            negative_feedback=negative_feedback,
            highlights=highlights,
            main_issues=main_issues,
            improvement_actions=improvement_actions,
            satisfaction_overall=str(satisfaction_overall) if satisfaction_overall else "",
            satisfaction_content=str(satisfaction_content) if satisfaction_content else "",
            satisfaction_execution=str(satisfaction_execution) if satisfaction_execution else "",
            feedback_keywords=feedback_keywords or [],
            follow_up_data=follow_up_data or {},
            additional_notes=additional_notes,
            knowledge_context=knowledge_context,
        )

        return [
            {"role": "system", "content": "你是一位资深的数据分析师和活动复盘专家。你擅长通过数据洞察问题本质，产出有深度、可落地的复盘报告。分析要客观公正，结论要有数据支撑。"},
            {"role": "user", "content": user_content + (f"\n\nAI追问对话摘要:\n{ask_history}" if ask_history else "")}
        ]
    
    def build_custom_messages(self, formatted_prompt: str) -> List[dict]:
        """使用已格式化的完整Prompt构建消息（用于动态类型复盘）"""
        return [
            {"role": "system", "content": "你是一位资深的业务数据分析师和活动复盘专家。你擅长通过多维度数据深度分析问题本质，产出有洞察力、可落地的专业复盘报告。请用Markdown格式输出，确保结构清晰、数据准确、建议具体。"},
            {"role": "user", "content": formatted_prompt}
        ]


# 全局单例
_llm_service: Optional[LLMService] = None

def get_llm_service() -> LLMService:
    """获取LLM服务单例"""
    global _llm_service
    if _llm_service is None:
        _llm_service = LLMService()
    return _llm_service
