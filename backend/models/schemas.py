from __future__ import annotations
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime


# ==================== 活动方案相关模型 ====================

class PlanFieldDef(BaseModel):
    """策划页动态字段定义"""
    key: str                                    # 字段标识
    label: str                                  # 显示名称
    placeholder: str = ""                       # 占位提示
    unit: str = ""                              # 单位后缀（如 元/人）
    field_type: str = "text"                    # text / textarea / number / select / checkbox
    options: List[str] = []                     # select/checkbox 的选项
    required: bool = False                      # 是否必填
    default_value: Any = None                   # 默认值
    group: str = "scale"                        # 归属分组: basic/scale/preference


class PlanTypeConfig(BaseModel):
    """某活动类型的策划字段配置"""
    activity_type: str                          # 类型值
    type_label: str                             # 类型显示名
    extra_fields: List[PlanFieldDef] = []       # 该类型额外显示的字段


class PlanSchemaResponse(BaseModel):
    """策划页schema接口响应"""
    types: List[PlanTypeConfig]
    universal_groups: List[Dict[str, Any]]      # 通用分组信息


class ActivityPlanRequest(BaseModel):
    """活动方案生成请求 — 第二版（结构化深度版）"""
    activity_type: str = Field(..., description="活动类型: 通用")

    # ====== 第一组：基础信息 ======
    activity_name: str = Field(..., description="活动名称")
    activity_theme: Optional[str] = Field(None, description="活动主题，一句话点明核心亮点")
    # 目标拆分：描述 + 结构化指标
    objective_desc: str = Field(..., description="目标文字描述")
    objective_metrics: Dict[str, Any] = Field(default_factory=dict,
        description="目标指标（按类型动态变化），如 {expected_sign_count: 30, expected_sign_amount: 500000}")
    activity_background: Optional[str] = Field(None, description="活动背景与发起原因")

    # ====== 第二组：规模与资源（增强版） ======
    budget: float = Field(..., description="预算金额（元）")
    budget_flexibility: Optional[str] = Field(None,
        description="预算弹性: strict/flexible_10%/flexible_adaptive")
    budget_priority: Optional[List[str]] = Field(None,
        description="预算优先方向(多选): venue/content/promo/materials/sales/cost_control")
    budget_priority_extra: Optional[str] = Field(None, description="预算优先补充说明")
    # 人数漏斗（按类型动态）
    funnel_data: Dict[str, Any] = Field(default_factory=dict,
        description="人数漏斗数据，按活动类型不同而变")

    # ====== 第三组：目标用户画像（结构化） ======
    audience_identity: Optional[List[str]] = Field(None, description="用户身份(多选)")
    audience_identity_extra: Optional[str] = Field(None, description="用户身份补充")
    audience_region: Optional[str] = Field(None, description="地域范围")
    audience_needs: Optional[List[str]] = Field(None, description="主要需求(多选)")
    audience_needs_extra: Optional[str] = Field(None, description="主要需求补充")
    audience_source: Optional[List[str]] = Field(None, description="线索来源(多选)")
    audience_source_extra: Optional[str] = Field(None, description="线索来源补充")
    audience_extra: Optional[str] = Field(None, description="补充描述")

    # ====== 时间地点 ======
    activity_time: Optional[str] = Field(None, description="计划活动时间")
    location: Optional[str] = Field(None, description="活动地点/平台")

    # ====== 第四组：可用资源 ======
    available_resources: Optional[List[str]] = Field(None, description="可用资源(多选)")

    # ====== 第五组：方案偏好（含反向约束） ======
    style_preferences: Optional[List[str]] = Field(None, description="方案风格偏好(多选)")
    style_preferences_extra: Optional[str] = Field(None, description="方案风格偏好补充说明")
    avoid_directions: Optional[str] = Field(None, description="不希望采用的方式/明确避开的方向")
    reference_style: Optional[str] = Field(None, description="参考案例或期望风格描述")

    # ====== 第六组：限制条件（硬+软） ======
    hard_constraints: Optional[str] = Field(None, description="硬限制（必须满足）")
    soft_constraints: Optional[str] = Field(None, description="软限制（尽量满足）")

    # ====== 第七组：期望输出（增强） ======
    output_preferences: Optional[List[str]] = Field(None, description="期望输出内容(多选)")
    output_preferences_extra: Optional[str] = Field(None, description="期望输出内容补充说明")
    output_depth: Optional[str] = Field(None, description="输出深度: brief/standard/professional")

    # ====== 动态：按活动类型扩展的字段 ======
    type_specific_data: Dict[str, Any] = Field(default_factory=dict,
        description="按活动类型动态扩展的额外数据，key为字段标识")

    # ====== AI追问对话历史 ======
    ask_history: Optional[str] = Field(None, description="AI追问对话历史摘要，用于方案生成时参考")


class ActivityPlanResponse(BaseModel):
    """活动方案生成响应"""
    plan_id: str
    activity_type: str
    activity_name: str
    content: str
    created_at: str
    status: str = "completed"


class PlanAskRequest(BaseModel):
    """AI追问请求"""
    form_data: Dict[str, Any] = Field(default_factory=dict, description="用户已填写的表单数据")
    chat_history: Optional[List[Dict[str, str]]] = Field(None, description="对话历史，每项包含role和content")


# ==================== 复盘字段配置模型 ====================

class FieldDef(BaseModel):
    """单个字段定义"""
    key: str                          # 字段标识符
    label: str                        # 显示名称
    placeholder: str = ""             # 占位提示
    unit: str = ""                    # 单位（元/人/% 等）
    field_type: str = "number"        # 字段类型：number / text / select
    options: List[str] = []           # select 类型的选项
    required: bool = False            # 是否必填
    default_value: Any = None         # 默认值


class FormulaDef(BaseModel):
    """计算公式定义"""
    result_label: str                 # 结果显示标签
    formula: str                      # 公式表达式，如 "{field_a} / {field_b} * 100"
    display_format: str = "{value}%"  # 显示格式


class TypeFieldConfig(BaseModel):
    """某活动类型的完整字段配置（V2）"""
    activity_type: str                     # 类型key: salon/livestream/investment/general
    type_name: str                         # 显示名: 线下沙龙/线上直播等
    type_description: str                  # 描述
    icon: str = "activity"                 # 图标标识
    color: str = "indigo"                  # 主题色
    fields: List[FieldDef] = []            # 核心执行指标字段
    target_fields: List[FieldDef] = []     # 目标指标字段(V2)
    process_fields: List[FieldDef] = []    # 过程表现字段(V2)
    formulas: List[FormulaDef] = []        # 自动计算公式


class ReviewSchemaResponse(BaseModel):
    """复盘schema接口响应"""
    activity_types: List[TypeFieldConfig]
    universal_fields: List[FieldDef]  # 通用字段定义
    feedback_options: List[str]       # 反馈关键词选项


# ==================== 复盘报告相关模型 ====================

class ReviewDataRequest(BaseModel):
    """复盘数据请求 - V2深度结构化版"""
    # 来源信息
    plan_id: Optional[str] = Field(None, description="关联的活动方案ID（选择已有活动时使用）")
    source_type: Optional[str] = Field(None, description="来源类型: select/manual/upload")
    # ===== 基础信息 =====
    activity_name: Optional[str] = Field(None, description="活动名称")
    activity_type: Optional[str] = Field(None, description="活动类型: salon/livestream/investment/general")
    objective: Optional[str] = Field(None, description="活动目标")
    objective_desc: Optional[str] = Field(None, description="目标文字描述(策划阶段)")
    activity_time: Optional[str] = Field(None, description="活动时间")
    location: Optional[str] = Field(None, description="活动地点/平台")
    original_budget: Optional[float] = Field(None, description="原定预算金额（元）")
    target_audience: Optional[str] = Field(None, description="目标用户画像")

    # ===== 目标数据（策划阶段设定，选择已有活动自动带出） =====
    target_data: Dict[str, Any] = Field(default_factory=dict,
        description="目标指标数据，按类型动态变化，如 {expected_sign_count: 30}")

    # ===== 实际执行数据（按类型动态） =====
    metrics_data: Dict[str, Any] = Field(default_factory=dict, description="实际执行指标数据，key为字段标识")

    # ===== 过程表现/执行观察（按类型动态字段） =====
    process_observation: Dict[str, Any] = Field(default_factory=dict,
        description="过程表现数据：签到情况、互动表现、预热效果等")

    # ===== 增强反馈模块 =====
    satisfaction_overall: Optional[int] = Field(None, description="总体满意度评分(0-10)")
    satisfaction_content: Optional[int] = Field(None, description="内容满意度评分(0-10)")
    satisfaction_execution: Optional[int] = Field(None, description="执行满意度评分(0-10)")
    feedback_keywords: Optional[List[str]] = Field(None, description="用户反馈关键词标签")
    positive_feedback: Optional[str] = Field(None, description="用户正向反馈摘要")
    negative_feedback: Optional[str] = Field(None, description="用户负向反馈摘要")
    activity_highlights: Optional[str] = Field(None, description="活动亮点总结")
    main_issues: Optional[str] = Field(None, description="主要问题描述")
    improvement_actions: Optional[str] = Field(None, description="下一步改进动作")

    # ===== 自定义指标（可动态新增列表） =====
    custom_metrics: List[Dict[str, Any]] = Field(default_factory=list,
        description="自定义指标列表，每项: {name, value, unit, note, include_in_analysis}")

    # ===== 文件上传 =====
    file_content: Optional[str] = Field(None, description="上传文件解析后的文本内容")
    file_name: Optional[str] = Field(None, description="上传的文件名")

    # ===== 会后跟进 =====
    followup_data: Optional[Dict[str, Any]] = Field(default_factory=dict,
        description="会后跟进数据: {executed: bool, completion_rate: str, cycle_days: str, conversion_status: str}")

    # ===== 补充备注 =====
    additional_notes: Optional[str] = Field(None, description="补充备注")

    # ===== AI追问对话历史 =====
    ask_history: Optional[str] = Field(None, description="AI追问对话历史摘要，用于复盘报告生成时参考")


class ReviewReportResponse(BaseModel):
    """复盘报告响应"""
    report_id: str
    plan_id: str
    content: str
    created_at: str
    status: str = "completed"


# ==================== 知识库相关模型 ====================

class KnowledgeSearchRequest(BaseModel):
    """知识库搜索请求"""
    query: str = Field(..., description="搜索关键词")
    top_k: int = Field(default=3, description="返回结果数量")


class KnowledgeChunk(BaseModel):
    """知识库文本块"""
    source: str
    content: str
    relevance_score: float


# ==================== 历史记录相关模型 ====================

class HistorySummary(BaseModel):
    """结构化摘要"""
    objective: Optional[str] = None           # 活动目标
    budget: Optional[str] = None              # 预算
    scale: Optional[str] = None               # 规模
    completion_rate: Optional[str] = None     # 目标完成率（复盘）
    satisfaction: Optional[str] = None        # 满意度（复盘）
    main_issues: Optional[str] = None         # 主要问题（复盘）

class HistoryRelation(BaseModel):
    """关联关系"""
    has_related_plan: bool = False            # 是否有关联方案
    has_related_review: bool = False          # 是否有关联复盘
    related_plan_id: Optional[str] = None     # 关联方案ID
    related_review_id: Optional[str] = None   # 关联复盘ID

class HistoryItem(BaseModel):
    """历史记录项（增强版）"""
    id: str
    type: str                                 # "plan" 或 "review"
    title: str
    activity_type: Optional[str] = None       # 活动类型
    status: str = "completed"                 # 状态: draft/completed/archived
    source_type: str = "manual"               # 来源: manual/upload/system
    created_at: str
    updated_at: Optional[str] = None          # 最近更新时间
    summary: Optional[HistorySummary] = None  # 结构化摘要
    tags: List[str] = []                      # 标签列表
    relation: Optional[HistoryRelation] = None # 关联关系
    content_preview: Optional[str] = None     # 内容预览（前200字符）


class HistoryListRequest(BaseModel):
    """历史记录列表查询请求"""
    type: Optional[str] = None                # 记录类型筛选: plan/review
    activity_type: Optional[str] = None       # 活动类型筛选
    status: Optional[str] = None              # 状态筛选
    source_type: Optional[str] = None         # 来源筛选
    tags: Optional[List[str]] = None          # 标签筛选
    search_query: Optional[str] = None        # 搜索关键词
    sort_by: str = "created_at"               # 排序字段: created_at/updated_at/title
    sort_order: str = "desc"                  # 排序方向: asc/desc
    page: int = 1                             # 页码
    page_size: int = 20                       # 每页数量


class HistoryListResponse(BaseModel):
    """历史记录列表响应"""
    items: List[HistoryItem]
    total: int
    page: int
    page_size: int
    has_more: bool


class BatchOperationRequest(BaseModel):
    """批量操作请求"""
    ids: List[str]                            # 记录ID列表
    operation: str                            # 操作: delete/archive/add_tags/remove_tags
    tags: Optional[List[str]] = None          # 标签（用于标签操作）


class RenameRequest(BaseModel):
    """重命名请求"""
    new_title: str


class DuplicateRequest(BaseModel):
    """复制请求"""
    new_title: Optional[str] = None           # 新标题（可选）


class ReviewAskRequest(BaseModel):
    """复盘AI追问请求"""
    form_data: Dict[str, Any] = Field(default_factory=dict, description="用户已填写的复盘表单数据")
    chat_history: Optional[List[Dict[str, str]]] = Field(None, description="对话历史，每项包含role和content")
