# 活动策划与复盘智能体

基于 DeepSeek 大模型的活动策划方案生成 + 活动复盘分析智能助手。

## 技术栈

- **后端**：Python 3.x + FastAPI（流式 SSE 响应）
- **前端**：React + TypeScript + Vite + TailwindCSS
- **LLM**：DeepSeek API
- **知识库**：docx/txt/md 文件解析，关键词匹配检索

## 项目结构

```
backend/
├── main.py                  # FastAPI 入口
├── config.py                # 配置（API Key 等）
├── models/
│   ├── schemas.py           # 数据模型（请求/响应 Schema）
│   └── prompts.py           # Prompt 模板定义（策划4套 + 复盘4套）
├── routes/
│   ├── plan.py              # 策划 API（生成 + schema 配置接口）
│   └── review.py            # 复盘 API（生成 + schema + 文件上传）
├── services/
│   ├── llm_service.py       # LLM 调用封装（流式/非流式）
│   ├── knowledge_service.py # 知识库检索服务
│   └── storage_service.py   # 本地存储服务
└── data/                    # 数据存储目录

frontend/
├── src/
│   ├── pages/
│   │   ├── HomePage.tsx     # 活动策划页（动态字段渲染）
│   │   └── ReviewPage.tsx   # 复盘分析页（动态表单+公式计算）
│   ├── components/
│   │   └── StreamingOutput.tsx  # 流式 Markdown 输出组件
│   ├── api/client.ts        # SSE 流式请求客户端
│   └── types.ts             # 类型定义
└── package.json
```

## 启动方式

```bash
# 后端（端口 8000）
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000

# 前端（端口 5173）
cd frontend
npm install
npm run dev
```

访问 http://localhost:5173

---

## 功能说明

### 一、活动策划（`HomePage.tsx` → `/plan/generate`）

#### 核心流程
1. 用户选择 **活动类型**（招商会 / 线下沙龙 / 线上直播 / 其他）
2. 页面根据类型 **动态显示不同的专属字段**
3. 用户填写通用信息（名称、目标、预算、用户画像等）+ 专属字段
4. 提交后后端按 **对应类型的 Prompt 模板** 调用 LLM 生成完整策划方案
5. 流式输出 Markdown 格式的方案内容

#### 字段配置体系（结构化、可扩展）

| 层级 | 说明 | 文件位置 |
|------|------|----------|
| **Schema 定义** | `PlanFieldDef` / `PlanTypeConfig` | `models/schemas.py` |
| **字段数据** | `PLAN_TYPE_CONFIGS`（4种类型 × 各自字段） | `routes/plan.py` |
| **API 接口** | `GET /plan/schema` 返回字段配置给前端 | `routes/plan.py` |
| **Prompt 模板** | 4套独立模板，每套有专属输出要求 | `models/prompts.py` |
| **Prompt 构建器** | `build_plan_messages()` 类型路由 + 条件拼接 | `services/llm_service.py` |
| **前端渲染** | `renderDynamicField()` 按 field_type 动态渲染控件 | `pages/HomePage.tsx` |

#### 通用字段（所有类型共用）

| 分组 | 字段 | 必填 | 说明 |
|------|------|------|------|
| 基础信息 | activity_name | ✅ | 活动名称 |
| 基础信息 | objective | ✅ | 核心目标/KPI |
| 基础信息 | activity_background | - | 发起原因与业务契机 |
| 规模与资源 | budget | ✅ | 总预算(元) |
| 规模与资源 | expected_count | - | 预期参与人数 |
| 规模与资源 | target_audience | ✅ | 目标用户画像 |
| 规模与资源 | activity_time | - | 计划时间 |
| 规模与资源 | location | - | 地点/平台 |
| 方案偏好 | style_preferences | - | 风格偏好（多选） |
| 方案偏好 | reference_style | - | 参考案例描述 |
| 限制条件 | constraints | - | 红线/禁忌/合规要求 |
| 期望输出 | output_preferences | - | 重点输出内容（多选） |

#### 类型专属字段（动态显示）

**招商会** — 5个额外字段：

| 字段 key | 显示名 | 控件类型 | 用途 |
|----------|--------|----------|------|
| `investor_type` | 招商对象类型 | 下拉选择 | 决定政策设计和话术方向 |
| `recruit_region` | 招募区域 | 文本输入 | 影响邀约策略和场地选址 |
| `expected_sign_count` | 预期签约数 | 数字 | 核心KPI，驱动预算分配和转化路径设计 |
| `expected_sign_amount` | 预期签约金额 | 数字 | 影响投入产出分析和政策力度设计 |
| `policy_focus` | 招商政策重点 | 多行文本 | Prompt 中作为"政策体系"章节的输入 |

**线下沙龙** — 5个额外字段：

| 字段 key | 显示名 | 控件类型 | 用途 |
|----------|--------|----------|------|
| `expected_registrations` | 预期报名人数 | 数字 | 影响场地规模和物料准备量 |
| `expected_attendance` | 预期到场人数 | 数字 | 用于到场率预估和座位规划 |
| `need_lead_capture` | 是否现场留资 | 单选按钮 | 决定是否设计留资环节和工具 |
| `need_sales_handoff` | 是否销售承接 | 单选按钮 | 决定会后跟进流程的设计深度 |
| `has_guest_sharing` | 是否嘉宾分享 | 单选按钮 | 影响议程设计和嘉宾邀约建议 |

**线上直播** — 6个额外字段：

| 字段 key | 显示名 | 控件类型 | 用途 |
|----------|--------|----------|------|
| `live_platform` | 直播平台 | 下拉选择 | 决定脚本风格、互动方式、技术参数 |
| `expected_reservations` | 预期预约人数 | 数字 | 影响预热策略和投放预算 |
| `expected_viewers` | 预期观看人数 | 数字 | 用于流量规划和并发准备 |
| `is_ecommerce` | 是否带货 | 单选按钮 | 决定是否加入商品介绍和转化环节 |
| `need_private_traffic` | 是否导流私域 | 单选按钮 | 决定私域承接机制设计 |
| `need_live_script` | 是否需要直播脚本 | 单选按钮 | 为"是"时额外输出完整逐字稿 |

### 二、Prompt 构建逻辑（核心）

#### 类型路由
```python
# models/prompts.py — PLAN_PROMPT_MAP
PLAN_PROMPT_MAP = {
    "招商会": "PLAN_PROMPT_INVESTMENT",
    "线下沙龙": "PLAN_PROMPT_SALON",
    "线上直播": "PLAN_PROMPT_LIVESTREAM",
    # 其他 → PLAN_PROMPT_GENERAL
}
```

#### 条件拼接规则（不编造信息）

1. **必填字段**：始终出现在 Prompt 中
2. **可选基础字段**（时间/地点/背景/人数）：**有值才拼入**，无值则该段落完全不出现
3. **方案偏好** (`style_preferences`)：
   - 用户选择了 → 生成独立 `## 方案偏好` 段落，明确告知 AI 遵循
   - 未选择 → 不出现，AI 自由发挥
4. **限制条件** (`constraints`)：
   - 用户填写了 → 生成带 ⚠️ 标记的 `## 限制条件 & 红线要求` 段落
   - 未填写 → 不出现
5. **期望输出** (`output_preferences`)：
   - 用户选择了 → 生成 `## 期望输出的内容` 段落
   - 未选择 → 不出现
6. **类型专属字段** (`type_specific_data`)：
   - 遍历 dict，跳过空值
   - 有值的字段通过 label 映射转为可读文本拼入
   - 全部为空时显示 `*（未填写类型专属配置）*`
7. **直播脚本专项**：仅当直播类型 + `need_live_script == "是"` 时追加逐字稿要求

#### System Prompt 也按类型区分

每种活动类型有不同的系统角色设定：
- **招商会**：B端商务顾问风格（强调ROI/LTV/数据驱动）
- **线下沙龙**：体验设计师风格（强调氛围/互动/情感连接）
- **线上直播**：运营专家风格（强调平台规则/即时转化/热点）
- **通用**：专业全案策划师风格

### 三、扩展新活动类型的步骤

1. 在 `routes/plan.py` 的 `PLAN_TYPE_CONFIGS` 中新增一个 `PlanTypeConfig`
2. 在 `models/prompts.py` 中新增对应的 `PLAN_PROMPT_XXX` 模板
3. 在 `PLAN_PROMPT_MAP` 中注册映射关系
4. 在 `llm_service.py` 的 `_get_plan_system_prompt()` 和 `_get_type_field_labels()` 中补充
5. 前端无需修改（从 `/plan/schema` 接口自动获取配置）

### 四、活动复盘（`ReviewPage.tsx` → `/review/generate`）

支持三种数据来源：
- 选择已生成的活动方案记录
- 手动填写活动信息
- 上传活动方案/执行总结文件（docx/txt/md）

按活动类型展示不同指标字段和计算公式，支持实时公式预览。

---

## API 接口一览

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/plan/schema` | 返回策划页动态字段配置 |
| POST | `/plan/generate` | 生成活动策划方案（SSE 流式） |
| GET | `/review/schema?activity_type=xxx` | 返回复盘页动态字段配置 |
| GET | `/review/types` | 返回支持的复盘类型列表 |
| POST | `/review/upload-file` | 上传并解析文件 |
| POST | `/review/generate` | 生成复盘报告（SSE 流式） |
