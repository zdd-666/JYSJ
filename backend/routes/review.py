from __future__ import annotations

"""复盘报告生成API V2 - 深度结构化版（类型适配+目标对比+过程分析）"""

import math
from fastapi import APIRouter, File, UploadFile, Query, HTTPException
from fastapi.responses import StreamingResponse
from models.schemas import (
    ReviewDataRequest, ReviewReportResponse,
    TypeFieldConfig, FieldDef, FormulaDef, ReviewSchemaResponse,
    ReviewAskRequest,
)
from services.knowledge_service import get_knowledge_service
from services.llm_service import get_llm_service
from services.storage_service import StorageService
import json
import os

router = APIRouter(prefix="/review", tags=["复盘报告"])

# ==================== 文件上传支持 ====================

ALLOWED_EXTENSIONS = {".docx", ".txt", ".md"}


@router.post("/upload-file")
async def upload_review_file(file: UploadFile = File(...)):
    """上传活动方案或执行总结文件，返回解析后的文本内容"""
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return {"error": f"不支持的文件格式，仅支持: {', '.join(ALLOWED_EXTENSIONS)}", "content": None}

    try:
        content_bytes = await file.read()
        text_content = ""

        if ext == ".docx":
            try:
                from docx import Document
                import io
                doc = Document(io.BytesIO(content_bytes))
                paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
                text_content = "\n".join(paragraphs)
            except ImportError:
                return {"error": "缺少python-docx库，无法解析docx文件", "content": None}
        elif ext == ".txt":
            text_content = content_bytes.decode("utf-8")
        elif ext == ".md":
            text_content = content_bytes.decode("utf-8")

        if not text_content.strip():
            return {"error": "文件内容为空，请检查文件是否有效", "content": None}

        preview = text_content[:5000] + ("..." if len(text_content) > 5000 else "")
        return {
            "success": True,
            "file_name": file.filename,
            "content": preview,
            "char_count": len(text_content),
        }
    except Exception as e:
        return {"error": f"文件解析失败: {str(e)}", "content": None}


@router.post("/parse-file")
async def parse_file_with_llm(request: dict):
    """使用LLM智能解析文件内容，提取复盘相关字段"""
    file_content = request.get("content", "")
    activity_type = request.get("activity_type", "general")
    
    if not file_content:
        return {"error": "文件内容为空", "parsed_fields": {}}
    
    llm_svc = get_llm_service()
    
    # 构建解析Prompt
    system_prompt = (
        "你是一位专业的活动数据分析助手。你的任务是从活动方案或复盘文档中提取关键信息，"
        "并将其结构化为JSON格式。请仔细分析文档内容，尽可能多地提取以下字段。"
        "如果某个字段在文档中没有提及或无法确定，请将该字段设为null。"
        "只输出JSON，不要输出其他内容。"
    )
    
    # 根据活动类型定义需要提取的字段
    type_fields = {
        "salon": {
            "target_signups": "目标报名人数",
            "target_attendees": "目标到场人数", 
            "target_leads": "目标留资数",
            "target_conversions": "目标成交数",
            "signups": "实际报名人数",
            "attendees": "实际到场人数",
            "leads": "实际留资人数",
            "conversions": "实际成交人数",
            "total_cost": "总成本/花费金额",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "活动地点",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
        "livestream": {
            "target_exposure": "目标曝光量",
            "target_reservations": "目标预约人数",
            "target_viewers": "目标观看人数",
            "target_peak_online": "目标峰值在线人数",
            "target_interactions": "目标互动数",
            "target_leads": "目标留资数",
            "target_conversions": "目标成交数",
            "target_gmv": "目标GMV/成交金额",
            "actual_exposure": "实际曝光量",
            "actual_reservations": "实际预约人数",
            "actual_viewers": "实际观看人数",
            "actual_peak_online": "实际峰值在线人数",
            "actual_interactions": "实际互动数",
            "actual_leads": "实际留资数",
            "actual_conversions": "实际成交数",
            "actual_gmv": "实际GMV/成交金额",
            "total_cost": "总成本/花费金额",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "直播平台",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
        "investment": {
            "target_sign_count": "目标签约数",
            "target_sign_amount": "目标签约金额",
            "actual_sign_count": "实际签约数",
            "actual_sign_amount": "实际签约金额",
            "total_cost": "总成本/花费金额",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "活动地点",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
        "general": {
            "participants": "参与人数",
            "conversion_result": "核心结果/转化数",
            "total_cost": "总成本/花费金额",
            "target_participants": "目标参与人数",
            "target_conversion": "目标核心结果",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "活动地点",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
    }
    
    fields_to_extract = type_fields.get(activity_type, type_fields["general"])
    
    user_prompt = f"""请从以下文档内容中提取活动相关信息。

需要提取的字段说明：
{json.dumps(fields_to_extract, ensure_ascii=False, indent=2)}

文档内容：
{file_content[:8000]}

请输出JSON格式，key为上述字段名，value为提取到的值（数字类型请直接输出数字，不要加引号；如果无法确定则输出null）。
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


@router.post("/parse-text")
async def parse_text_with_llm(request: dict):
    """使用LLM智能解析用户输入的文本内容，提取复盘相关字段"""
    text_content = request.get("content", "")
    activity_type = request.get("activity_type", "general")

    if not text_content or not text_content.strip():
        return {"success": False, "error": "文本内容为空", "parsed_fields": {}}

    llm_svc = get_llm_service()

    system_prompt = (
        "你是一位专业的活动数据分析助手。你的任务是从用户输入的活动需求、复盘数据或相关文档中提取关键信息，"
        "并将其结构化为JSON格式。请仔细分析文本内容，尽可能多地提取以下字段。"
        "如果某个字段在文本中没有提及或无法确定，请将该字段设为null。"
        "只输出JSON，不要输出其他内容。"
    )

    type_fields = {
        "salon": {
            "target_signups": "目标报名人数",
            "target_attendees": "目标到场人数",
            "target_leads": "目标留资数",
            "target_conversions": "目标成交数",
            "signups": "实际报名人数",
            "attendees": "实际到场人数",
            "leads": "实际留资人数",
            "conversions": "实际成交人数",
            "total_cost": "总成本/花费金额",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "活动地点",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
        "livestream": {
            "target_exposure": "目标曝光量",
            "target_reservations": "目标预约人数",
            "target_viewers": "目标观看人数",
            "target_peak_online": "目标峰值在线人数",
            "target_interactions": "目标互动数",
            "target_leads": "目标留资数",
            "target_conversions": "目标成交数",
            "target_gmv": "目标GMV/成交金额",
            "actual_exposure": "实际曝光量",
            "actual_reservations": "实际预约人数",
            "actual_viewers": "实际观看人数",
            "actual_peak_online": "实际峰值在线人数",
            "actual_interactions": "实际互动数",
            "actual_leads": "实际留资数",
            "actual_conversions": "实际成交数",
            "actual_gmv": "实际GMV/成交金额",
            "total_cost": "总成本/花费金额",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "直播平台",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
        "investment": {
            "target_sign_count": "目标签约数",
            "target_sign_amount": "目标签约金额",
            "actual_sign_count": "实际签约数",
            "actual_sign_amount": "实际签约金额",
            "total_cost": "总成本/花费金额",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "活动地点",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
        "general": {
            "participants": "参与人数",
            "conversion_result": "核心结果/转化数",
            "total_cost": "总成本/花费金额",
            "target_participants": "目标参与人数",
            "target_conversion": "目标核心结果",
            "activity_name": "活动名称",
            "objective": "活动目标",
            "activity_time": "活动时间",
            "location": "活动地点",
            "original_budget": "原定预算",
            "target_audience": "目标用户画像",
        },
    }

    fields_to_extract = type_fields.get(activity_type, type_fields["general"])

    user_prompt = f"""请从以下文本内容中提取活动相关信息。

需要提取的字段说明：
{json.dumps(fields_to_extract, ensure_ascii=False, indent=2)}

文本内容：
{text_content[:8000]}

请输出JSON格式，key为上述字段名，value为提取到的值（数字类型请直接输出数字，不要加引号；如果无法确定则输出null）。
只输出JSON，不要输出其他内容。"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt}
    ]

    try:
        response = llm_svc.generate(messages, temperature=0.3, max_tokens=2048)

        import re
        json_match = re.search(r'\{.*\}', response, re.DOTALL)
        if json_match:
            parsed_json = json.loads(json_match.group())
            parsed_fields = {k: v for k, v in parsed_json.items() if v is not None}
            return {"success": True, "parsed_fields": parsed_fields}
        else:
            return {"success": False, "error": "LLM返回格式不正确", "parsed_fields": {}}
    except Exception as e:
        return {"success": False, "error": f"解析失败: {str(e)}", "parsed_fields": {}}


# ==================== 一、执行数据字段配置（按活动类型动态变化） ====================

UNIVERSAL_FIELDS = [
    FieldDef(key="activity_name", label="活动名称", placeholder="例如：2026春季产品发布会",
             field_type="text", required=True),
    FieldDef(key="objective", label="活动目标", placeholder="例如：获取200+有效线索，提升品牌知名度",
             field_type="text"),
    FieldDef(key="activity_time", label="活动时间", placeholder="例如：2026-05-20 14:00",
             field_type="text"),
    FieldDef(key="location", label="活动地点/平台", placeholder="例如：上海国际会议中心 / 抖音直播间",
             field_type="text"),
    FieldDef(key="original_budget", label="原定预算（元）", placeholder="50000",
             field_type="number", unit="元"),
]

# --- 线下沙龙：报名/到场/留资/成交/总成本 ---
SALON_METRIC_FIELDS = [
    FieldDef(key="signups", label="报名人数", placeholder="实际报名人数", field_type="number", unit="人"),
    FieldDef(key="attendees", label="到场人数", placeholder="实际到场人数", field_type="number", unit="人"),
    FieldDef(key="leads", label="留资人数", placeholder="留下联系方式的数量", field_type="number", unit="人"),
    FieldDef(key="conversions", label="成交人数", placeholder="最终成交客户数", field_type="number", unit="人"),
    FieldDef(key="total_cost", label="总成本", placeholder="活动总花费金额", field_type="number", unit="元"),
]

SALON_TARGET_FIELDS = [
    FieldDef(key="target_signups", label="目标报名人数", placeholder="策划阶段设定", field_type="number", unit="人"),
    FieldDef(key="target_attendees", label="目标到场人数", placeholder="策划阶段设定", field_type="number", unit="人"),
    FieldDef(key="target_leads", label="目标留资数", placeholder="策划阶段设定", field_type="number", unit="人"),
    FieldDef(key="target_conversions", label="目标成交数", placeholder="策划阶段设定", field_type="number", unit="人"),
]

SALON_FORMULAS = [
    FormulaDef(result_label="到场率", formula="{attendees} / {signups} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="留资率", formula="{leads} / {attendees} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="成交转化率", formula="{conversions} / {attendees} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="人均获客成本", formula="{total_cost} / {leads}", display_format="{value:.0f}元"),
]

SALON_PROCESS_FIELDS = [
    FieldDef(key="checkin_rate_note", label="签到情况", placeholder="如：准时到90%，迟到5%，未到5%", field_type="textarea"),
    FieldDef(key="interaction_note", label="现场互动情况", placeholder="如：Q&A环节参与度、讨论热烈程度等", field_type="textarea"),
    FieldDef(key="sales_handoff_note", label="销售承接情况", placeholder="如：线索分配及时性、跟进反馈速度等", field_type="textarea"),
]

# --- 线上直播：曝光/预约/观看/峰值在线/互动/留资/成交/金额/总成本 ---
LIVESTREAM_METRIC_FIELDS = [
    FieldDef(key="impressions", label="曝光人数", placeholder="各渠道总展示触达", field_type="number", unit="次"),
    FieldDef(key="reservations", label="预约人数", placeholder="开播前预约数", field_type="number", unit="人"),
    FieldDef(key="viewers", label="观看人数", placeholder="累计观看PV", field_type="number", unit="人次"),
    FieldDef(key="peak_viewers", label="峰值在线人数", placeholder="同时在线最高值", field_type="number", unit="人"),
    FieldDef(key="interactions", label="互动人次", placeholder="评论+点赞+分享总量", field_type="number", unit="次"),
    FieldDef(key="leads", label="留资人数", placeholder="加粉/填表总数", field_type="number", unit="人"),
    FieldDef(key="conversions", label="成交人数", placeholder="下单购买人数", field_type="number", unit="人"),
    FieldDef(key="revenue", label="成交金额(GMV)", placeholder="总成交额", field_type="number", unit="元"),
    FieldDef(key="total_cost", label="总成本", placeholder="活动总花费", field_type="number", unit="元"),
]

LIVESTREAM_TARGET_FIELDS = [
    FieldDef(key="target_reservations", label="目标预约人数", placeholder="", field_type="number", unit="人"),
    FieldDef(key="target_viewers", label="目标观看人数", placeholder="", field_type="number", unit="人次"),
    FieldDef(key="target_interactions", label="目标互动人次", placeholder="", field_type="number", unit="次"),
    FieldDef(key="target_leads", label="目标留资数", placeholder="", field_type="number", unit="人"),
    FieldDef(key="target_revenue", label="目标成交金额", placeholder="", field_type="number", unit="元"),
]

LIVESTREAM_FORMULAS = [
    FormulaDef(result_label="预约→观看转化率", formula="{viewers} / {reservations} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="互动率", formula="{interactions} / {viewers} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="留资率", formula="{leads} / {viewers} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="成交转化率", formula="{conversions} / {viewers} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="ROI", formula="{revenue} / {total_cost} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="客单价", formula="{revenue} / {conversions}", display_format="{value:.0f}元"),
]

LIVESTREAM_PROCESS_FIELDS = [
    FieldDef(key="preheat_note", label="预热效果", placeholder="如：私域激活率、预告点击量、预约转化等", field_type="textarea"),
    FieldDef(key="opening_note", label="开场表现", placeholder="如：前5分钟进入率、开场互动情况等", field_type="textarea"),
    FieldDef(key="retention_note", label="中后段留存", placeholder="如：30分钟留存率、掉线原因分析等", field_type="textarea"),
    FieldDef(key="engagement_note", label="互动表现", placeholder="如：福袋参与率、弹幕活跃度、连麦质量等", field_type="textarea"),
]

# --- 招商会：邀约/报名/到场/意向/签约/签约金额/总成本 ---
INVESTMENT_METRIC_FIELDS = [
    FieldDef(key="invitations", label="邀约人数", placeholder="发出邀约总数", field_type="number", unit="家"),
    FieldDef(key="signups", label="报名人数", placeholder="确认报名数", field_type="number", unit="家"),
    FieldDef(key="attendees", label="到场人数", placeholder="实际到场签到", field_type="number", unit="家"),
    FieldDef(key="prospects", label="有效意向客户数", placeholder="表达合作意向的", field_type="number", unit="家"),
    FieldDef(key="signed_deals", label="签约数", placeholder="正式签约数量", field_type="number", unit="家"),
    FieldDef(key="signed_amount", label="签约金额", placeholder="签约总金额", field_type="number", unit="元"),
    FieldDef(key="total_cost", label="总成本", placeholder="活动总花费", field_type="number", unit="元"),
]

INVESTMENT_TARGET_FIELDS = [
    FieldDef(key="target_invitations", label="目标邀约数量", placeholder="", field_type="number", unit="家"),
    FieldDef(key="target_attendees", label="目标到场数", placeholder="", field_type="number", unit="家"),
    FieldDef(key="target_prospects", label="目标意向客户数", placeholder="", field_type="number", unit="家"),
    FieldDef(key="target_signed_deals", label="目标签约数", placeholder="", field_type="number", unit="家"),
    FieldDef(key="target_signed_amount", label="目标签约金额(元)", placeholder="", field_type="number", unit="元"),
]

INVESTMENT_FORMULAS = [
    FormulaDef(result_label="邀约确认率", formula="{signups} / {invitations} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="到场率", formula="{attendees} / {signups} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="意向率", formula="{prospects} / {attendees} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="签约率", formula="{signed_deals} / {attendees} * 100", display_format="{value:.1f}%"),
    FormulaDef(result_label="人均获客成本", formula="{total_cost} / {signed_deals}", display_format="{value:.0f}元"),
    FormulaDef(result_label="ROI", formula="{signed_amount} / {total_cost} * 100", display_format="{value:.1f}%"),
]

INVESTMENT_PROCESS_FIELDS = [
    FieldDef(key="invite_confirm_note", label="邀约确认率分析", placeholder="如：电话接通率、确认到场承诺比例等", field_type="textarea"),
    FieldDef(key="customer_quality_note", label="客户质量评估", placeholder="如：决策人到场率、预算匹配度、行业相关性等", field_type="textarea"),
    FieldDef(key="policy_acceptance_note", label="政策接受度", placeholder="如：对招商政策的提问焦点、顾虑点、认可度等", field_type="textarea"),
    FieldDef(key="followup_efficiency_note", label="会后跟进效率", placeholder="如：24h跟进率、线索分级完成度等", field_type="textarea"),
]

# --- 通用：参与人数/核心结果/总成本/满意度 ---
GENERAL_METRIC_FIELDS = [
    FieldDef(key="participants", label="参与人数", placeholder="实际参与人数", field_type="number", unit="人"),
    FieldDef(key="conversion_result", label="核心结果数", placeholder="描述转化情况或数量", field_type="text"),
    FieldDef(key="total_cost", label="总成本", placeholder="活动总花费", field_type="number", unit="元"),
]

GENERAL_TARGET_FIELDS = [
    FieldDef(key="target_participants", label="目标参与人数", placeholder="", field_type="number", unit="人"),
    FieldDef(key="target_conversion", label="目标核心结果", placeholder="", field_type="text"),
]

GENERAL_FORMULAS = [
    FormulaDef(result_label="人均成本", formula="{total_cost} / {participants}", display_format="{value:.0f}元"),
]

GENERAL_PROCESS_FIELDS = [
    FieldDef(key="process_summary", label="执行过程观察", placeholder="记录关键过程表现和异常情况", field_type="textarea"),
]


# ==================== 二、各类型完整配置 ====================

TYPE_CONFIGS: list[TypeFieldConfig] = [
    # 通用活动
    TypeFieldConfig(
        activity_type="general",
        type_name="通用活动",
        type_description="各类活动的通用复盘分析",
        icon="sparkles",
        color="emerald",
        fields=GENERAL_METRIC_FIELDS,
        target_fields=GENERAL_TARGET_FIELDS,
        process_fields=GENERAL_PROCESS_FIELDS,
        formulas=GENERAL_FORMULAS,
    ),
    # 线下沙龙
    TypeFieldConfig(
        activity_type="salon",
        type_name="线下沙龙",
        type_description="线下沙龙/私享会/闭门会复盘",
        icon="users",
        color="indigo",
        fields=SALON_METRIC_FIELDS,
        target_fields=SALON_TARGET_FIELDS,
        process_fields=SALON_PROCESS_FIELDS,
        formulas=SALON_FORMULAS,
    ),
    # 线上直播
    TypeFieldConfig(
        activity_type="livestream",
        type_name="线上直播",
        type_description="抖音/视频号/B站等直播复盘",
        icon="video",
        color="purple",
        fields=LIVESTREAM_METRIC_FIELDS,
        target_fields=LIVESTREAM_TARGET_FIELDS,
        process_fields=LIVESTREAM_PROCESS_FIELDS,
        formulas=LIVESTREAM_FORMULAS,
    ),
    # 招商会
    TypeFieldConfig(
        activity_type="investment",
        type_name="招商会",
        type_description="招商会/发布会/推介会复盘",
        icon="target",
        color="amber",
        fields=INVESTMENT_METRIC_FIELDS,
        target_fields=INVESTMENT_TARGET_FIELDS,
        process_fields=INVESTMENT_PROCESS_FIELDS,
        formulas=INVESTMENT_FORMULAS,
    ),
]


# ==================== 三、增强反馈选项 ====================

FEEDBACK_OPTIONS = [
    '内容质量高', '互动体验好', '组织有序', '场地优秀',
    '讲师专业', '资料实用', '网络流畅', '餐饮满意',
    '时间合理', '流程顺畅', '响应及时', '价值感强',
]

SATISFACTION_LABELS = {
    "overall": "总体满意度",
    "content": "内容满意度",
    "execution": "执行满意度",
}


# ==================== Schema 接口 ====================

@router.post("/ask")
async def ask_followup(request: ReviewAskRequest):
    """AI追问接口 — 根据用户已填写的复盘表单数据和对话历史，生成追问"""
    from models.prompts import build_review_ask_prompt

    llm_svc = get_llm_service()
    messages = build_review_ask_prompt(
        form_data=request.form_data,
        chat_history=request.chat_history,
    )

    try:
        content = llm_svc.generate(messages, temperature=0.6, max_tokens=512)
        return {"question": content}
    except Exception as e:
        return {"question": f"追问生成失败: {str(e)}"}


@router.get("/schema", response_model=ReviewSchemaResponse)
async def get_review_schema(activity_type: str = Query(None, description="可选：指定活动类型获取对应字段")):
    """
    获取复盘表单的字段配置（V2 - 含目标数据、过程表现、增强反馈）
    不传 activity_type 返回全部类型配置；
    传入 activity_type 返回该类型的完整配置。
    """
    if activity_type:
        config = next((c for c in TYPE_CONFIGS if c.activity_type == activity_type), None)
        if not config:
            raise HTTPException(status_code=404, detail=f"不支持的活动类型: {activity_type}")
        return ReviewSchemaResponse(
            activity_types=[config],
            universal_fields=[f.model_dump() for f in UNIVERSAL_FIELDS],
            feedback_options=FEEDBACK_OPTIONS,
        )

    return ReviewSchemaResponse(
        activity_types=TYPE_CONFIGS,
        universal_fields=[f.model_dump() for f in UNIVERSAL_FIELDS],
        feedback_options=FEEDBACK_OPTIONS,
    )


@router.get("/types")
async def list_activity_types():
    """列出所有支持的复盘活动类型（精简信息）"""
    return {
        "types": [
            {"key": c.activity_type, "name": c.type_name, "description": c.type_description,
             "icon": c.icon, "color": c.color}
            for c in TYPE_CONFIGS
        ]
    }


@router.get("/plan-detail/{plan_id}")
async def get_plan_detail(plan_id: str):
    """
    获取已有方案的完整详情（用于来源联动时自动带出数据）
    返回基础信息 + 目标指标 + 类型专属字段数据
    """
    plan = StorageService.load_plan(plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail=f"未找到活动方案: {plan_id}")

    # 提取策划阶段的目标数据
    activity_type = plan.get("activity_type", "general")
    # 映射中文名到英文key
    type_map = {"线下沙龙": "salon", "线上直播": "livestream", "招商会": "investment"}
    type_key = type_map.get(activity_type, activity_type)

    # 从方案数据中提取目标指标
    objective_metrics = plan.get("objective_metrics", {})
    funnel_data = plan.get("funnel_data", {})

    # 合并为目标数据（供复盘页的目标对比模块使用）
    target_data = {}
    if objective_metrics:
        target_data.update(objective_metrics)
    # 如果有漏斗数据也加入
    if funnel_data:
        target_data.update(funnel_data)

    return {
        **{k: v for k, v in plan.items() if k != "content"},
        "type_key": type_key,
        "objective_metrics": objective_metrics,
        "funnel_data": funnel_data,
        "target_data": target_data,
        "has_target_data": bool(bool(target_data)),
    }


# ==================== 四、复盘报告生成接口 (V2) ====================

@router.post("/generate", response_model=ReviewReportResponse)
async def generate_review(request: ReviewDataRequest):
    """
    生成活动复盘报告（流式响应）- V2深度版
    支持目标对比、过程表现、增强反馈、自定义指标、自动计算
    """

    # ---- 1. 获取活动基本信息 ----
    plan = None
    activity_name = request.activity_name or ""
    activity_type = request.activity_type or "general"
    objective = request.objective or request.objective_desc or ""
    original_budget = request.original_budget or 0
    target_audience = request.target_audience or ""

    # 来源联动：选择已有活动时加载完整数据
    if request.plan_id:
        plan = StorageService.load_plan(request.plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail=f"未找到活动方案: {request.plan_id}")
        activity_name = plan.get("activity_name", activity_name)
        activity_type = plan.get("activity_type", activity_type) or "general"
        objective = plan.get("objective_desc", objective) or plan.get("objective", objective)
        original_budget = plan.get("budget", original_budget)
        target_audience = plan.get("target_audience", target_audience)

        # 自动带出策划阶段的目标数据（如果用户没有手动填写）
        if not request.target_data:
            obj_m = plan.get("objective_metrics") or {}
            fn_d = plan.get("funnel_data") or {}
            if obj_m or fn_d:
                request.target_data = {**obj_m, **fn_d}

    # ---- 2. 获取该类型的配置 ----
    type_config = next((c for c in TYPE_CONFIGS if c.activity_type == activity_type), None)
    type_name = type_config.type_name if type_config else activity_type

    # ---- 3. 构建实际执行指标展示文本 ----
    metrics_lines = _build_metrics_section(type_config, request.metrics_data or {})

    # ---- 4. 构建目标数据展示文本 ----
    target_lines = _build_target_section(type_config, request.target_data or {})

    # ---- 5. 目标达成对比 ----
    comparison_lines = _build_comparison_section(type_config, request.target_data or {}, request.metrics_data or {})

    # ---- 6. 过程表现 ----
    process_lines = _build_process_section(type_config, request.process_observation or {})

    # ---- 7. 会后跟进 ----
    followup_lines = _build_followup_section(request.followup_data or {})

    # ---- 8. 增强反馈模块 ----
    feedback_lines = _build_feedback_section(request)

    # ---- 9. 自定义指标 ----
    custom_lines = _build_custom_metrics_section(request.custom_metrics or [])

    # ---- 10. 公式自动计算结果 ----
    calc_lines = _build_calc_results(type_config, request.metrics_data or {})

    # ---- 11. 合并所有部分为备注 ----
    notes = request.additional_notes or ""

    # ---- 12. 文件内容追加 ----
    if request.file_content:
        file_section = f"\n\n--- 上传文件《{request.file_name}》内容 ---\n{request.file_content}"
        notes += file_section

    # ---- 12. 知识库检索（分任务分库） ----
    knowledge_svc = get_knowledge_service()
    search_result = knowledge_svc.search_by_task(
        query=f"{activity_type} 复盘分析",
        task_type="review",
        activity_type=activity_type,
    )
    knowledge_context = knowledge_svc.get_context_text_grouped(search_result["results"])

    # ---- 13. 构建复盘消息并调用LLM ----
    llm_svc = get_llm_service()
    
    # 处理过程观察数据：将文本格式转换为结构化格式
    process_observation = request.process_observation or {}
    
    # 构建会后跟进数据
    follow_up_data = request.followup_data or {}
    
    messages = llm_svc.build_review_messages(
        activity_name=activity_name,
        activity_type=type_name,
        objective=objective,
        activity_time=request.activity_time or "",
        location=request.location or "",
        original_budget=original_budget,
        target_audience=target_audience,
        metrics_data=request.metrics_data or {},
        target_data=request.target_data or {},
        custom_metrics=request.custom_metrics or [],
        process_observation=process_observation,
        positive_feedback=request.positive_feedback or "",
        negative_feedback=request.negative_feedback or "",
        highlights=request.activity_highlights or "",
        main_issues=request.main_issues or "",
        improvement_actions=request.improvement_actions or "",
        satisfaction_overall=request.satisfaction_overall,
        satisfaction_content=request.satisfaction_content,
        satisfaction_execution=request.satisfaction_execution,
        feedback_keywords=request.feedback_keywords or [],
        follow_up_data=follow_up_data,
        additional_notes=notes,
        knowledge_context=knowledge_context,
        ask_history=request.ask_history or "",
    )

    # ---- 14. 流式生成响应 ----
    full_content = ""

    def event_stream():
        nonlocal full_content
        try:
            for token in llm_svc.generate_stream(messages):
                full_content += token
                yield f"data: {json.dumps({'token': token}, ensure_ascii=False)}\n\n"

            # 保存复盘报告
            review_data = {
                "plan_id": request.plan_id or "manual",
                "source_type": request.source_type or "manual",
                "activity_name": activity_name,
                "activity_type": activity_type,
                "metrics_data": request.metrics_data or {},
                "target_data": request.target_data or {},
                "process_observation": request.process_observation or {},
                "satisfaction_overall": request.satisfaction_overall,
                "feedback_keywords": request.feedback_keywords or [],
                "content": full_content,
            }
            saved = StorageService.save_review(review_data)
            yield f"data: {json.dumps({'done': True, 'report_id': saved['report_id'], 'created_at': saved['created_at']}, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            error_msg = f"复盘报告生成失败: {str(e)}"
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


# ==================== 内部构建辅助函数 ====================

def _build_metrics_section(type_config, metrics_data: dict) -> str:
    """构建实际执行数据的Markdown展示"""
    lines = []
    if type_config and type_config.fields:
        for fd in type_config.fields:
            val = metrics_data.get(fd.key)
            if val is not None and str(val).strip() != "":
                unit_str = fd.unit or ""
                lines.append(f"- **{fd.label}**: {val}{unit_str}")
    return "\n".join(lines) if lines else "(暂无具体执行指标数据)"


def _build_target_section(type_config, target_data: dict) -> str:
    """构建目标数据的Markdown展示"""
    lines = []
    if type_config and hasattr(type_config, "target_fields") and type_config.target_fields:
        for fd in type_config.target_fields:
            val = target_data.get(fd.key)
            if val is not None and str(val).strip() != "":
                unit_str = fd.unit or ""
                lines.append(f"- **{fd.label}**: {val}{unit_str}")
    return "\n".join(lines) if lines else "(未提供策划阶段目标数据)"


def _build_comparison_section(type_config, target_data: dict, metrics_data: dict) -> str:
    """构建目标 vs 实际 对比表格"""
    if not type_config or not hasattr(type_config, "target_fields"):
        return "(无法进行目标对比)"

    # 建立目标字段 key → 实际字段的映射关系
    key_mapping = {
        "salon": {
            "target_signups": "signups", "target_attendees": "attendees",
            "target_leads": "leads", "target_conversions": "conversions",
        },
        "livestream": {
            "target_reservations": "reservations", "target_viewers": "viewers",
            "target_interactions": "interactions", "target_leads": "leads",
            "target_revenue": "revenue",
        },
        "investment": {
            "target_invitations": "invitations", "target_attendees": "attendees",
            "target_prospects": "prospects", "target_signed_deals": "signed_deals",
            "target_signed_amount": "signed_amount",
        },
        "general": {
            "target_participants": "participants", "target_conversion": "conversion_result",
        },
    }

    mapping = key_mapping.get(type_config.activity_type, {})
    rows = []

    for target_key, actual_key in mapping.items():
        target_val = target_data.get(target_key)
        actual_val = metrics_data.get(actual_key)
        if target_val is not None and actual_val is not None:
            try:
                t_num = float(target_val)
                a_num = float(actual_val)
                rate = (a_num / t_num * 100) if t_num > 0 else 0
                status = "✅ 达成" if rate >= 100 else ("⚠️ 接近" if rate >= 70 else "❌ 未达标")
                rows.append(f"| {actual_key} | {target_val} | {actual_val} | {rate:.1f}% | {status} |")
            except (ValueError, TypeError):
                pass

    if not rows:
        return "(目标数据不完整，无法进行对比)"

    header = "| 指标 | 目标值 | 实际值 | 达成率 | 状态 |"
    separator = "|------|--------|--------|--------|------|"
    return "\n".join([header, separator] + rows)


def _build_process_section(type_config, process_data: dict) -> str:
    """构建过程表现的Markdown展示（支持结构化状态）"""
    lines = []
    if type_config and hasattr(type_config, "process_fields") and type_config.process_fields:
        for fd in type_config.process_fields:
            val = process_data.get(fd.key)
            if val is not None and str(val).strip() != "":
                # 检查是否为结构化数据
                if isinstance(val, dict):
                    status = val.get("status", "")
                    note = val.get("note", "")
                    status_map = {
                        "exceeded": "超预期",
                        "met": "符合预期",
                        "slightly_below": "略低于预期",
                        "below": "明显低于预期"
                    }
                    status_text = status_map.get(status, status)
                    lines.append(f"### {fd.label}\n- **状态**: {status_text}\n- **说明**: {note}\n")
                else:
                    lines.append(f"### {fd.label}\n{val}\n")
    return "\n".join(lines) if lines else "(未填写过程表现信息)"


def _build_followup_section(followup_data: dict) -> str:
    """构建会后跟进模块的Markdown展示"""
    if not followup_data or not followup_data.get("executed"):
        return "(会后跟进未执行或未填写)"
    
    parts = []
    parts.append("### 会后跟进执行情况")
    if followup_data.get("completion_rate"):
        parts.append(f"- **跟进完成率**: {followup_data['completion_rate']}%")
    if followup_data.get("cycle_days"):
        parts.append(f"- **跟进周期**: {followup_data['cycle_days']}天")
    if followup_data.get("conversion_status"):
        parts.append(f"- **当前转化状态**: {followup_data['conversion_status']}")
    
    return "\n".join(parts) if parts else "(会后跟进信息不完整)"


def _build_feedback_section(request: ReviewDataRequest) -> str:
    """构建增强反馈模块的Markdown展示"""
    parts = []

    # 满意度评分（三维）
    sat_items = []
    if request.satisfaction_overall is not None:
        sat_items.append(f"- **总体满意度**: {request.satisfaction_overall}/10")
    if request.satisfaction_content is not None:
        sat_items.append(f"- **内容满意度**: {request.satisfaction_content}/10")
    if request.satisfaction_execution is not None:
        sat_items.append(f"- **执行满意度**: {request.satisfaction_execution}/10")
    if sat_items:
        parts.append("### 满意度评分\n" + "\n".join(sat_items))

    # 反馈关键词
    if request.feedback_keywords:
        parts.append(f"### 用户反馈标签\n- {', '.join(request.feedback_keywords)}")

    # 正向/负向反馈摘要
    if request.positive_feedback:
        parts.append(f"### 正向反馈摘要\n{request.positive_feedback}")
    if request.negative_feedback:
        parts.append(f"### 负向反馈摘要\n{request.negative_feedback}")

    # 亮点与问题
    if request.activity_highlights:
        parts.append(f"### 活动亮点\n{request.activity_highlights}")
    if request.main_issues:
        parts.append(f"### 主要问题\n{request.main_issues}")

    # 改进动作
    if request.improvement_actions:
        parts.append(f"### 下一步改进动作\n{request.improvement_actions}")

    return "\n\n".join(parts) if parts else "(未填写增强反馈信息)"


def _build_custom_metrics_section(custom_metrics: list) -> str:
    """构建自定义指标的Markdown展示"""
    if not custom_metrics:
        return "(无自定义指标)"

    lines = ["| 指标名称 | 数值 | 单位 | 说明 | 参与分析 |"]
    lines.append("|---------|------|------|------|----------|")

    included_count = 0
    for m in custom_metrics:
        name = m.get("name", "-")
        value = m.get("value", "-")
        unit = m.get("unit", "")
        note = m.get("note", "")
        inc = "是" if m.get("include_in_analysis", True) else "否"
        if m.get("include_in_analysis", True):
            included_count += 1
        lines.append(f"| {name} | {value}{unit} | {unit} | {note or '-'} | {inc} |")

    lines.append(f"\n> 共 {len(custom_metrics)} 项自定义指标，其中 {included_count} 项参与AI分析")
    return "\n".join(lines)


def _build_calc_results(type_config, metrics_data: dict) -> str:
    """自动计算公式结果并格式化"""
    if not type_config or not hasattr(type_config, "formulas") or not type_config.formulas:
        return ""

    results = []
    for formula in type_config.formulas:
        try:
            vals = {}
            # 同时从 metrics_data 取值（优先用实际执行数据）
            all_fields = getattr(type_config, "fields", [])
            for fd in all_fields:
                v = metrics_data.get(fd.key)
                vals[fd.key] = float(v) if v is not None and str(v).strip() != "" else 0.0
            result = eval(formula.formula.format(**vals))
            if not math.isfinite(result):
                results.append(f"- **{formula.result_label}**: 无法计算（除零或数据缺失）")
            else:
                results.append(f"- **{formula.result_label}**: {formula.display_format.format(value=result)}")
        except (ZeroDivisionError, ValueError, KeyError):
            results.append(f"- **{formula.result_label}**: 无法计算（数据缺失）")

    return "\n".join(results) if results else ""
