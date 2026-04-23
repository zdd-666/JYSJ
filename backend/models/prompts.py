from __future__ import annotations

"""LLM Prompt模板"""


def build_plan_prompt_v2(
    activity_type: str,
    activity_name: str,
    activity_theme: str = "",
    objective_desc: str = "",
    objective_metrics: dict = None,
    activity_background: str = "",
    budget: str = "",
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
) -> str:
    """构建精简版策划prompt，减少token量"""
    metrics_text = ""
    if objective_metrics:
        parts = []
        for k, v in objective_metrics.items():
            if v:
                label = k.replace("expected_", "").replace("_", " ")
                parts.append(f"- {label}: {v}")
        if parts:
            metrics_text = "\n".join(parts)

    funnel_text = ""
    if funnel_data:
        parts = []
        for k, v in funnel_data.items():
            if v:
                label = k.replace("funnel_", "").replace("_", " ")
                parts.append(f"- {label}: {v}")
        if parts:
            funnel_text = "\n".join(parts)

    type_spec_text = ""
    if type_specific_data:
        parts = [f"- {k}: {v}" for k, v in type_specific_data.items() if v]
        if parts:
            type_spec_text = "\n".join(parts)

    # 精简指令：合并重复内容
    system = (
        "你是资深活动策划专家。根据以下信息生成专业策划方案。"
        "要求：结构清晰、数据驱动、可落地执行、有创意亮点。"
    )

    sections = []
    sections.append(f"活动类型: {activity_type}")
    sections.append(f"活动名称: {activity_name}")
    if activity_theme:
        sections.append(f"活动主题: {activity_theme}")

    if objective_desc:
        sections.append(f"活动目标: {objective_desc}")
    if metrics_text:
        sections.append(f"目标指标:\n{metrics_text}")
    if activity_background:
        sections.append(f"活动背景: {activity_background}")
    if budget:
        budget_parts = [f"预算: {budget}元"]
        if budget_flexibility:
            budget_parts.append(f"弹性: {budget_flexibility}")
        if budget_priority:
            budget_parts.append(f"优先级: {', '.join(budget_priority)}")
        sections.append("预算信息: " + " | ".join(budget_parts))
    if budget_priority_extra:
        sections.append(f"预算优先补充: {budget_priority_extra}")
    if funnel_text:
        sections.append(f"人数漏斗:\n{funnel_text}")
    if audience_identity:
        audience_parts = [f"用户画像: {audience_identity}"]
        if audience_identity_extra:
            audience_parts.append(f"自定义: {audience_identity_extra}")
        if audience_region:
            audience_parts.append(f"区域: {audience_region}")
        if audience_needs:
            audience_parts.append(f"需求: {audience_needs}")
        if audience_needs_extra:
            audience_parts.append(f"自定义需求: {audience_needs_extra}")
        if audience_source:
            audience_parts.append(f"来源: {audience_source}")
        if audience_source_extra:
            audience_parts.append(f"自定义来源: {audience_source_extra}")
        if audience_extra:
            audience_parts.append(f"补充: {audience_extra}")
        sections.append("目标人群:\n" + "\n".join(f"- {p}" for p in audience_parts))
    if activity_time or location:
        time_loc = []
        if activity_time:
            time_loc.append(f"时间: {activity_time}")
        if location:
            time_loc.append(f"地点: {location}")
        sections.append("时间地点: " + " | ".join(time_loc))
    if available_resources:
        sections.append(f"可用资源: {available_resources}")
    if style_preferences:
        sections.append(f"风格偏好: {style_preferences}")
    if style_preferences_extra:
        sections.append(f"风格偏好补充: {style_preferences_extra}")
    if avoid_directions:
        sections.append(f"需避开: {avoid_directions}")
    if reference_style:
        sections.append(f"参考风格: {reference_style}")
    if hard_constraints:
        sections.append(f"硬限制: {hard_constraints}")
    if soft_constraints:
        sections.append(f"软限制: {soft_constraints}")
    output_parts = []
    if output_depth:
        output_parts.append(f"深度: {output_depth}")
    if output_prefs:
        output_parts.append(f"偏好: {output_prefs}")
    if output_preferences_extra:
        output_parts.append(f"偏好补充: {output_preferences_extra}")
    if output_parts:
        sections.append("输出要求: " + " | ".join(output_parts))
    if type_spec_text:
        sections.append(f"类型专属配置:\n{type_spec_text}")

    if ask_history:
        sections.append(f"AI追问对话摘要:\n{ask_history}")

    user_parts = "\n\n".join(sections)

    if knowledge_context:
        user_parts += f"\n\n参考知识库:\n{knowledge_context}"

    user_parts += (
        "\n\n请按以下结构输出方案：\n"
        "1. 活动概述（背景+目标+核心策略）\n"
        "2. 活动设计（主题+形式+亮点）\n"
        "3. 执行计划（时间线+关键节点+责任人）\n"
        "4. 预算分配（明细+ROI预期）\n"
        "5. 风险预案（潜在风险+应对措施）\n"
        "6. 效果评估（指标+复盘要点）"
    )

    return system, user_parts


def build_review_prompt_v2(
    activity_type: str,
    activity_name: str,
    objective: str = "",
    activity_time: str = "",
    location: str = "",
    original_budget: str = "",
    target_audience: str = "",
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
    feedback_keywords: list = None,
    follow_up_data: dict = None,
    additional_notes: str = "",
    knowledge_context: str = "",
) -> str:
    """构建精简版复盘prompt"""
    system = (
        "你是资深活动复盘专家。根据以下执行数据生成专业复盘报告。"
        "要求：数据驱动、客观分析、给出可执行的改进建议。"
    )

    sections = []
    sections.append(f"活动类型: {activity_type}")
    sections.append(f"活动名称: {activity_name}")

    if objective:
        sections.append(f"活动目标: {objective}")
    if activity_time:
        sections.append(f"活动时间: {activity_time}")
    if location:
        sections.append(f"活动地点: {location}")
    if original_budget:
        sections.append(f"原始预算: {original_budget}元")
    if target_audience:
        sections.append(f"目标受众: {target_audience}")

    # 核心数据
    if metrics_data or target_data:
        data_parts = []
        all_keys = set(list((metrics_data or {}).keys()) + list((target_data or {}).keys()))
        for key in sorted(all_keys):
            t = (target_data or {}).get(key, "")
            m = (metrics_data or {}).get(key, "")
            if t or m:
                label = key.replace("target_", "").replace("_", " ")
                data_parts.append(f"- {label}: 目标={t or '未设定'} | 实际={m or '未填写'}")
        if data_parts:
            sections.append("核心数据对比:\n" + "\n".join(data_parts))

    # 自定义指标
    if custom_metrics:
        cm_parts = []
        for cm in custom_metrics:
            if isinstance(cm, dict) and cm.get("name"):
                cm_parts.append(f"- {cm['name']}: {cm.get('value', '')}{cm.get('unit', '')}")
        if cm_parts:
            sections.append("自定义指标:\n" + "\n".join(cm_parts))

    # 过程观察
    if process_observation:
        obs_parts = []
        for key, val in process_observation.items():
            if isinstance(val, dict):
                status_map = {"exceeded": "超预期", "met": "符合预期", "slightly_below": "略低于预期", "below": "明显低于预期"}
                status = status_map.get(val.get("status", ""), val.get("status", ""))
                note = val.get("note", "")
                label = key.replace("_", " ")
                obs_parts.append(f"- {label}: {status}" + (f" | {note}" if note else ""))
            elif val:
                obs_parts.append(f"- {key}: {val}")
        if obs_parts:
            sections.append("过程观察:\n" + "\n".join(obs_parts))

    # 用户反馈
    feedback_parts = []
    if satisfaction_overall:
        feedback_parts.append(f"总体满意度: {satisfaction_overall}/10")
    if satisfaction_content:
        feedback_parts.append(f"内容满意度: {satisfaction_content}/10")
    if satisfaction_execution:
        feedback_parts.append(f"执行满意度: {satisfaction_execution}/10")
    if feedback_keywords:
        feedback_parts.append(f"反馈标签: {', '.join(feedback_keywords)}")
    if positive_feedback:
        feedback_parts.append(f"正向反馈: {positive_feedback}")
    if negative_feedback:
        feedback_parts.append(f"负向反馈: {negative_feedback}")
    if feedback_parts:
        sections.append("用户反馈:\n" + "\n".join(f"- {p}" for p in feedback_parts))

    if highlights:
        sections.append(f"活动亮点: {highlights}")
    if main_issues:
        sections.append(f"主要问题: {main_issues}")
    if improvement_actions:
        sections.append(f"改进动作: {improvement_actions}")

    # 会后跟进
    if follow_up_data and isinstance(follow_up_data, dict) and follow_up_data.get("executed"):
        fu_parts = [f"已执行"]
        if follow_up_data.get("completion_rate"):
            fu_parts.append(f"完成率: {follow_up_data['completion_rate']}%")
        if follow_up_data.get("cycle_days"):
            fu_parts.append(f"周期: {follow_up_data['cycle_days']}天")
        if follow_up_data.get("conversion_status"):
            fu_parts.append(f"转化: {follow_up_data['conversion_status']}")
        sections.append("会后跟进: " + " | ".join(fu_parts))

    if additional_notes:
        sections.append(f"补充备注: {additional_notes}")

    user_parts = "\n\n".join(sections)

    if knowledge_context:
        user_parts += f"\n\n参考知识库:\n{knowledge_context}"

    user_parts += (
        "\n\n请按以下结构输出复盘：\n"
        "1. 活动概述与目标回顾\n"
        "2. 数据对比分析（目标vs实际）\n"
        "3. 关键发现与亮点\n"
        "4. 问题诊断与根因分析\n"
        "5. 经验沉淀（可复用方法论）\n"
        "6. 改进建议与行动计划"
    )

    return system, user_parts


def build_ask_prompt(
    form_data: dict,
    chat_history: list = None,
) -> list:
    """构建AI追问prompt\n    根据用户已填写的表单数据和对话历史，生成追问问题。"""
    system = (
        "你是一位资深的活动策划顾问。用户正在填写活动策划表单，你的任务是根据用户已填写的信息，"
        "提出1-3个关键追问，帮助用户补充生成高质量方案所需的重要信息。\n\n"
        "追问原则：\n"
        "1. 只追问尚未填写且对方案生成有重大影响的字段\n"
        "2. 每次追问控制在1-2个问题，不要一次问太多\n"
        "3. 问题要具体、有针对性，给出选项或示例引导用户回答\n"
        "4. 如果用户已填写的信息足够充分，可以表示信息已足够，建议直接生成方案\n"
        "5. 不要重复已经问过的问题\n"
        "6. 用自然对话的语气，不要像审问\n"
        "7. 直接输出追问内容，不要加序号或标题格式"
    )

    sections = []
    sections.append(f"用户已填写的信息如下：")

    if form_data.get("activity_name"):
        sections.append(f"活动名称: {form_data['activity_name']}")
    if form_data.get("activity_theme"):
        sections.append(f"活动主题: {form_data['activity_theme']}")
    if form_data.get("objective_desc"):
        sections.append(f"目标描述: {form_data['objective_desc']}")
    if form_data.get("activity_background"):
        sections.append(f"活动背景: {form_data['activity_background']}")
    if form_data.get("budget"):
        budget_info = [f"{form_data['budget']}元"]
        if form_data.get("budget_flexibility"):
            budget_info.append(f"弹性: {form_data['budget_flexibility']}")
        if form_data.get("budget_priority"):
            budget_info.append(f"优先: {', '.join(form_data['budget_priority'])}")
        sections.append("预算: " + " | ".join(budget_info))
    if form_data.get("target_audience_identity"):
        sections.append(f"目标用户: {', '.join(form_data['target_audience_identity'])}")
    if form_data.get("target_audience_needs"):
        sections.append(f"用户需求: {', '.join(form_data['target_audience_needs'])}")
    if form_data.get("target_audience_source"):
        sections.append(f"线索来源: {', '.join(form_data['target_audience_source'])}")
    if form_data.get("activity_time"):
        sections.append(f"活动时间: {form_data['activity_time']}")
    if form_data.get("location"):
        sections.append(f"活动地点: {form_data['location']}")
    if form_data.get("available_resources"):
        sections.append(f"可用资源: {', '.join(form_data['available_resources'])}")
    if form_data.get("style_preferences"):
        sections.append(f"风格偏好: {', '.join(form_data['style_preferences'])}")
    if form_data.get("avoid_directions"):
        sections.append(f"需避开: {form_data['avoid_directions']}")
    if form_data.get("hard_constraints"):
        sections.append(f"硬限制: {form_data['hard_constraints']}")
    if form_data.get("soft_constraints"):
        sections.append(f"软限制: {form_data['soft_constraints']}")
    if form_data.get("output_preferences"):
        sections.append(f"输出偏好: {', '.join(form_data['output_preferences'])}")
    if form_data.get("output_depth"):
        sections.append(f"输出深度: {form_data['output_depth']}")

    # 标记未填写的关键字段
    missing = []
    if not form_data.get("activity_background"):
        missing.append("活动背景")
    if not form_data.get("target_audience_identity"):
        missing.append("目标用户画像")
    if not form_data.get("target_audience_needs"):
        missing.append("用户需求")
    if not form_data.get("available_resources"):
        missing.append("可用资源")
    if not form_data.get("activity_time"):
        missing.append("活动时间")
    if not form_data.get("location"):
        missing.append("活动地点")
    if not form_data.get("style_preferences"):
        missing.append("风格偏好")
    if not form_data.get("output_depth"):
        missing.append("输出深度")

    if missing:
        sections.append(f"\n尚未填写的关键字段: {', '.join(missing)}")

    user_parts = "\n".join(sections)

    messages = [{"role": "system", "content": system}]
    messages.append({"role": "user", "content": user_parts})

    if chat_history:
        for msg in chat_history:
            messages.append(msg)

    return messages


def build_review_ask_prompt(
    form_data: dict,
    chat_history: list = None,
) -> list:
    """构建复盘AI追问prompt\n    根据用户已填写的复盘表单数据和对话历史，生成追问问题。"""
    system = (
        "你是一位资深的活动复盘分析师。用户正在填写活动复盘表单，你的任务是根据用户已填写的信息，"
        "提出1-2个关键追问，帮助用户补充生成高质量复盘报告所需的重要信息。\n\n"
        "追问原则：\n"
        "1. 只追问尚未填写且对复盘分析有重大影响的字段\n"
        "2. 每次追问控制在1-2 个问题，不要一次问太多\n"
        "3. 问题要具体、有针对性，给出选项或示例引导用户回答\n"
        "4. 如果用户已填写的信息足够充分，可以表示信息已足够，建议直接生成报告\n"
        "5. 不要重复已经问过的问题\n"
        "6. 用自然对话的语气，不要像审问\n"
        "7. 直接输出追问内容，不要加序号或标题格式\n"
        "8. 重点关注：执行数据缺失、目标对比信息缺失、用户反馈缺失、问题归因缺失"
    )

    sections = []
    sections.append("用户已填写的复盘信息如下：")

    if form_data.get("activity_name"):
        sections.append(f"活动名称: {form_data['activity_name']}")
    if form_data.get("objective"):
        sections.append(f"活动目标: {form_data['objective']}")
    if form_data.get("activity_time"):
        sections.append(f"活动时间: {form_data['activity_time']}")
    if form_data.get("location"):
        sections.append(f"活动地点: {form_data['location']}")
    if form_data.get("original_budget"):
        sections.append(f"原定预算: {form_data['original_budget']}元")
    if form_data.get("participants"):
        sections.append(f"实际参与人数: {form_data['participants']}")
    if form_data.get("total_cost"):
        sections.append(f"总成本: {form_data['total_cost']}元")
    if form_data.get("conversion_result"):
        sections.append(f"核心结果: {form_data['conversion_result']}")
    if form_data.get("target_participants"):
        sections.append(f"目标参与人数: {form_data['target_participants']}")
    if form_data.get("satisfaction_overall"):
        sections.append(f"总体满意度: {form_data['satisfaction_overall']}/10")
    if form_data.get("feedback_keywords"):
        sections.append(f"反馈标签: {', '.join(form_data['feedback_keywords'])}")
    if form_data.get("positive_feedback"):
        sections.append(f"正向反馈: {form_data['positive_feedback']}")
    if form_data.get("negative_feedback"):
        sections.append(f"负向反馈: {form_data['negative_feedback']}")
    if form_data.get("highlights"):
        sections.append(f"活动亮点: {form_data['highlights']}")
    if form_data.get("main_issues"):
        sections.append(f"主要问题: {form_data['main_issues']}")
    if form_data.get("improvement_actions"):
        sections.append(f"改进动作: {form_data['improvement_actions']}")

    # 标记未填写的关键字段
    missing = []
    if not form_data.get("participants"):
        missing.append("实际参与人数")
    if not form_data.get("total_cost"):
        missing.append("总成本")
    if not form_data.get("satisfaction_overall"):
        missing.append("满意度评分")
    if not form_data.get("positive_feedback") and not form_data.get("negative_feedback"):
        missing.append("用户反馈")
    if not form_data.get("highlights") and not form_data.get("main_issues"):
        missing.append("亮点与问题")
    if not form_data.get("original_budget"):
        missing.append("原定预算")
    if not form_data.get("objective"):
        missing.append("活动目标")

    if missing:
        sections.append(f"\n尚未填写的关键字段: {', '.join(missing)}")

    user_parts = "\n".join(sections)

    messages = [{"role": "system", "content": system}]
    messages.append({"role": "user", "content": user_parts})

    if chat_history:
        for msg in chat_history:
            messages.append(msg)

    return messages
