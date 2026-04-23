from __future__ import annotations

"""活动策划方案生成API"""

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from models.schemas import (
    ActivityPlanRequest, ActivityPlanResponse,
    PlanFieldDef, PlanTypeConfig, PlanSchemaResponse,
    PlanAskRequest,
)
from services.knowledge_service import get_knowledge_service
from services.llm_service import get_llm_service
from services.storage_service import StorageService
import json

router = APIRouter(prefix="/plan", tags=["活动策划"])


# ==================== 通用选项常量（前后端共享） ====================

BUDGET_FLEX_OPTIONS = [
    {"value": "strict", "label": "严格不能超支"},
    {"value": "flexible_10%", "label": "可上下浮动10%"},
    {"value": "flexible_adaptive", "label": "可根据效果适当增加"},
]

BUDGET_PRIORITY_OPTIONS = [
    "场地体验优先", "嘉宾内容优先", "宣传投放优先",
    "礼品物料优先", "销售转化优先", "控制总成本",
]

AUDIENCE_IDENTITY_OPTIONS = {
    "通用": ["企业客户", "个人消费者", "合作伙伴", "内部员工", "媒体记者", "社区成员"],
}

AUDIENCE_NEEDS_OPTIONS = [
    "降本增效", "拓展人脉/资源", "学习新知/技能", "寻找合作机会",
    "产品采购/选型", "品牌曝光/营销", "娱乐休闲体验", "解决具体业务痛点",
]

AUDIENCE_SOURCE_OPTIONS = [
    "自有私域社群", "老客户推荐", "付费广告投放", "SEO/内容引流",
    "合作伙伴转介绍", "线下地推", "电话/短信邀约", "行业活动获客",
]

RESOURCE_OPTIONS = [
    "销售团队可配合", "私域社群基础（>500人）", "老客户名单（>200条）",
    "设计物料支持", "视频/摄影支持", "外部合作渠道/KOL资源",
    "现成场地资源", "嘉宾/讲师资源", "礼品/赞助商资源", "预算充足无压力",
]

OUTPUT_DEPTH_OPTIONS = [
    {"value": "brief", "label": "简版（核心框架+关键数据，约3000字）"},
    {"value": "standard", "label": "标准版（完整方案+详细执行表，约6000字）"},
    {"value": "professional", "label": "专业版（全案深度+多场景预案+SOP，约10000字）"},
]

OUTPUT_FORMAT_OPTIONS = [
    {"value": "formal", "label": "正式方案文档（Word风格）"},
    {"value": "checklist", "label": "清单式执行版（行动项+负责人+时间线）"},
    {"value": "ppt", "label": "PPT提纲风格（要点化+视觉结构）"},
    {"value": "table", "label": "表格化结构（大量数据表格+对比分析）"},
]

# 通用模板的目标指标定义（无额外指标）
OBJECTIVE_METRICS_CONFIG: dict[str, list[PlanFieldDef]] = {
    "通用": [],
}

# 通用模板的人数漏斗字段（无额外漏斗）
FUNNEL_CONFIG: dict[str, list[PlanFieldDef]] = {
    "通用": [],
}


# 策划页动态字段配置（仅通用模板）
PLAN_TYPE_CONFIGS = [
    PlanTypeConfig(
        activity_type="通用",
        type_label="通用模板",
        extra_fields=[],
    ),
]

UNIVERSAL_GROUPS = [
    {"key": "basic", "title": "基础信息", "subtitle": "活动的基本身份标识与核心目标"},
    {"key": "scale", "title": "规模与资源", "subtitle": "预算、人数漏斗、可用资源配置"},
    {"key": "audience", "title": "目标人群画像", "subtitle": "精准定位目标参与者特征"},
    {"key": "type_specific", "title": "类型专属配置", "subtitle": "根据活动类型动态显示的专属字段"},
    {"key": "preference", "title": "方案偏好 & 约束", "subtitle": "期望的风格方向和明确避开的坑"},
    {"key": "constraints", "title": "限制条件", "subtitle": "硬限制（必须满足）& 软限制（尽量满足）"},
    {"key": "output", "title": "期望输出", "subtitle": "输出深度、格式、重点内容"},
]


@router.get("/schema", response_model=PlanSchemaResponse)
async def get_plan_schema():
    """获取策划页动态字段配置"""
    return PlanSchemaResponse(
        types=PLAN_TYPE_CONFIGS,
        universal_groups=UNIVERSAL_GROUPS,
    )


@router.post("/ask")
async def ask_followup(request: PlanAskRequest):
    """AI追问接口 — 根据用户已填写的表单数据和对话历史，生成追问"""
    from models.prompts import build_ask_prompt

    llm_svc = get_llm_service()
    messages = build_ask_prompt(
        form_data=request.form_data,
        chat_history=request.chat_history,
    )

    try:
        content = llm_svc.generate(messages, temperature=0.6, max_tokens=512)
        return {"question": content}
    except Exception as e:
        return {"question": f"追问生成失败: {str(e)}"}


@router.post("/generate", response_model=ActivityPlanResponse)
async def generate_plan(request: ActivityPlanRequest):
    """生成活动策划方案（流式响应）"""
    # 知识库检索（分任务分库）
    knowledge_svc = get_knowledge_service()
    search_result = knowledge_svc.search_by_task(
        query=f"{request.activity_type} {request.activity_name} {request.objective_desc}",
        task_type="plan",
        activity_type=request.activity_type,
    )
    knowledge_context = knowledge_svc.get_context_text_grouped(search_result["results"])

    # LLM服务调用
    llm_svc = get_llm_service()
    messages = llm_svc.build_plan_messages(
        activity_type=request.activity_type,
        activity_name=request.activity_name,
        activity_theme=request.activity_theme or "",
        objective_desc=request.objective_desc,
        objective_metrics=request.objective_metrics or {},
        activity_background=request.activity_background or "",
        budget=request.budget,
        budget_flexibility=request.budget_flexibility or "",
        budget_priority=request.budget_priority or [],
        funnel_data=request.funnel_data or {},
        audience_identity=(", ".join(request.audience_identity) if request.audience_identity else "") + (f"; {request.audience_identity_extra}" if request.audience_identity_extra else ""),
        audience_region=request.audience_region or "",
        audience_needs=(", ".join(request.audience_needs) if request.audience_needs else "") + (f"; {request.audience_needs_extra}" if request.audience_needs_extra else ""),
        audience_source=(", ".join(request.audience_source) if request.audience_source else "") + (f"; {request.audience_source_extra}" if request.audience_source_extra else ""),
        audience_extra=request.audience_extra or "",
        activity_time=request.activity_time or "",
        location=request.location or "",
        available_resources=", ".join(request.available_resources) if request.available_resources else "",
        style_preferences=", ".join(request.style_preferences) if request.style_preferences else "",
        avoid_directions=request.avoid_directions or "",
        reference_style=request.reference_style or "",
        hard_constraints=request.hard_constraints or "",
        soft_constraints=request.soft_constraints or "",
        output_prefs=(", ".join(request.output_preferences) if request.output_preferences else "") + (f"; {request.output_preferences_extra}" if request.output_preferences_extra else ""),
        output_depth=request.output_depth or "",
        style_preferences_extra=request.style_preferences_extra or "",
        budget_priority_extra=request.budget_priority_extra or "",
        knowledge_context=knowledge_context,
        type_specific_data=request.type_specific_data or {},
        ask_history=request.ask_history or "",
    )

    # 流式生成内容
    full_content = ""

    def event_stream():
        nonlocal full_content
        try:
            for token in llm_svc.generate_stream(messages):
                full_content += token
                yield f"data: {json.dumps({'token': token}, ensure_ascii=False)}\n\n"

            # 保存到存储 - 保存所有表单字段供复盘页使用
            plan_data = {
                "activity_type": request.activity_type,
                "activity_name": request.activity_name,
                "activity_theme": request.activity_theme or "",
                "objective_desc": request.objective_desc,
                "objective_metrics": request.objective_metrics or {},
                "activity_background": request.activity_background or "",
                "budget": request.budget,
                "budget_flexibility": request.budget_flexibility or "",
                "budget_priority": request.budget_priority or [],
                "budget_priority_extra": request.budget_priority_extra or "",
                "funnel_data": request.funnel_data or {},
                "audience_identity": request.audience_identity or [],
                "audience_identity_extra": request.audience_identity_extra or "",
                "audience_region": request.audience_region or "",
                "audience_needs": request.audience_needs or [],
                "audience_needs_extra": request.audience_needs_extra or "",
                "audience_source": request.audience_source or [],
                "audience_source_extra": request.audience_source_extra or "",
                "audience_extra": request.audience_extra or "",
                "activity_time": request.activity_time or "",
                "location": request.location or "",
                "available_resources": request.available_resources or [],
                "style_preferences": request.style_preferences or [],
                "style_preferences_extra": request.style_preferences_extra or "",
                "avoid_directions": request.avoid_directions or "",
                "reference_style": request.reference_style or "",
                "hard_constraints": request.hard_constraints or "",
                "soft_constraints": request.soft_constraints or "",
                "output_preferences": request.output_preferences or [],
                "output_preferences_extra": request.output_preferences_extra or "",
                "output_depth": request.output_depth or "",
                "type_specific_data": request.type_specific_data or {},
                "content": full_content
            }
            saved = StorageService.save_plan(plan_data)
            yield f"data: {json.dumps({'done': True, 'plan_id': saved['plan_id'], 'created_at': saved['created_at']}, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            error_msg = f"❌ 生成失败: {str(e)}"
            yield f"data: {json.dumps({'error': error_msg}, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


# ==================== 文本智能解析接口 ====================

@router.post("/parse-text")
async def parse_text_with_llm(request: dict):
    """使用LLM智能解析用户输入的文本内容，提取活动策划相关字段"""
    text_content = request.get("content", "")
    
    if not text_content or not text_content.strip():
        return {"success": False, "error": "文本内容为空", "parsed_fields": {}}
    
    llm_svc = get_llm_service()
    
    system_prompt = (
        "你是一位专业的活动策划数据分析助手。你的任务是从用户输入的活动需求、方案草稿或相关文档中提取关键信息，"
        "并将其结构化为JSON格式。请仔细分析文本内容，尽可能多地提取以下字段。"
        "如果某个字段在文本中没有提及或无法确定，请将该字段设为null。"
        "只输出JSON，不要输出其他内容。"
    )
    
    user_prompt = f"""请从以下文本中提取活动策划相关信息。

需要提取的字段说明：
{{
  "activity_name": "活动名称（字符串）",
  "activity_theme": "活动主题（字符串）",
  "objective_desc": "活动目标描述（字符串）",
  "activity_background": "活动背景（字符串）",
  "budget": "预算金额（数字，只提取数字部分，单位默认为元）",
  "budget_flexibility": "预算弹性（字符串，如"严格不能超支"、"可上下浮动10%"等）",
  "budget_priority": "预算优先方向（字符串数组，从以下选项中选择：场地体验优先、嘉宾内容优先、宣传投放优先、礼品物料优先、销售转化优先、控制总成本）",
  "target_audience_identity": "目标用户身份（字符串数组，从以下选项中选择：企业客户、个人消费者、合作伙伴、内部员工、媒体记者、社区成员）",
  "target_audience_region": "目标用户地域（字符串）",
  "target_audience_needs": "用户主要需求（字符串数组，从以下选项中选择：降本增效、拓展人脉/资源、学习新知/技能、寻找合作机会、产品采购/选型、品牌曝光/营销、娱乐休闲体验、解决具体业务痛点）",
  "target_audience_source": "线索来源渠道（字符串数组，从以下选项中选择：自有私域社群、老客户推荐、付费广告投放、SEO/内容引流、合作伙伴转介绍、线下地推、电话/短信邀约、行业活动获客）",
  "activity_time": "活动时间（字符串）",
  "location": "活动地点（字符串）",
  "available_resources": "可用资源（字符串数组，从以下选项中选择：销售团队可配合、私域社群基础（>500人）、老客户名单（>200条）、设计物料支持、视频/摄影支持、外部合作渠道/KOL资源、现成场地资源、嘉宾/讲师资源、礼品/赞助商资源、预算充足无压力）",
  "style_preferences": "方案风格偏好（字符串数组，从以下选项中选择：正式商务、轻松活泼、科技感、高端奢华、亲民接地气、创意新颖、互动性强、内容深度优先）",
  "avoid_directions": "需要避免的方向（字符串）",
  "reference_style": "参考风格/案例（字符串）",
  "hard_constraints": "硬性限制条件（字符串）",
  "soft_constraints": "软性限制条件（字符串）",
  "output_depth": "输出深度（字符串，从以下选项中选择：brief-简版、standard-标准、professional-专业）",
  "output_preferences": "重点输出内容（字符串数组，从以下选项中选择：完整方案文档、预算明细表、流程时间线、推广策略、风险预案、效果评估指标、物料清单、话术脚本）"
}}

文本内容：
{text_content[:8000]}

请输出JSON格式，key为上述字段名，value为提取到的值。
- 字符串字段：直接输出字符串
- 数字字段（如budget）：只输出数字，不要加引号
- 数组字段：输出字符串数组
- 如果无法确定某个字段，输出null

只输出JSON，不要输出其他内容。"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt}
    ]
    
    try:
        response = llm_svc.generate(messages, temperature=0.3, max_tokens=2048)
        
        # 尝试解析JSON
        import re
        json_match = re.search(r'\{.*\}', response, re.DOTALL)
        if json_match:
            parsed_json = json.loads(json_match.group())
            # 过滤掉null值
            parsed_fields = {k: v for k, v in parsed_json.items() if v is not None}
            return {"success": True, "parsed_fields": parsed_fields}
        else:
            return {"success": False, "error": "LLM返回格式不正确", "parsed_fields": {}}
    except Exception as e:
        return {"success": False, "error": f"解析失败: {str(e)}", "parsed_fields": {}}
