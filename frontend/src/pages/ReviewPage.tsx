import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import {
  ClipboardList, Search, Users,
  FileText, Loader2, Upload, FileUp, PencilLine,
  Sparkles,
  Target, Eye, Smile,
  CheckCircle2, Plus, Trash2, BarChart3, Activity,
  ChevronDown, ChevronRight, AlertCircle, TrendingUp, TrendingDown, Minus,
  MessageCircle, X, Send
} from 'lucide-react'
import { apiGet, fetchStream, apiPost } from '../api/client'
import StreamingOutput from '../components/StreamingOutput'
import { diagnoseReview } from '../utils/reviewDiagnosis'


// ==================== 类型定义 ====================

interface PlanOption {
  plan_id: string; activity_name: string; activity_type: string;
  budget: number; objective?: string; objective_desc?: string;
  activity_time?: string; location?: string;
  target_audience?: string;
  objective_metrics?: Record<string, any>;
  funnel_data?: Record<string, any>;
}

interface FieldDef {
  key: string; label: string; placeholder?: string; unit?: string;
  field_type?: string; options?: string[]; required?: boolean; default_value?: any;
}

interface FormulaDef {
  result_label: string; formula: string; display_format: string;
}

interface TypeFieldConfigV2 {
  activity_type: string; type_name: string; type_description: string;
  icon: string; color: string;
  fields: FieldDef[];
  target_fields: FieldDef[];
  process_fields: FieldDef[];
  formulas: FormulaDef[];
}

interface ReviewSchemaData {
  activity_types: TypeFieldConfigV2[];
  universal_fields: FieldDef[];
  feedback_options: string[];
}

interface CustomMetricItem {
  id: string; name: string; value: string; unit: string; note: string; include_in_analysis: boolean;
}

type SourceType = 'select' | 'manual' | 'upload'

interface ComparisonRow {
  key: string;
  label: string;
  target: string;
  actual: string;
  rate: number | null;
  status: 'achieved' | 'close' | 'below' | 'no_data';
  unit: string;
}

interface ProcessObsItem {
  status: 'exceeded' | 'met' | 'slightly_below' | 'below';
  note: string;
}

interface FollowUpData {
  executed: boolean;
  completion_rate: string;
  cycle_days: string;
  conversion_status: string;
}

interface FileUploadData {
  name: string;
  content: string;
  status: 'uploading' | 'parsing' | 'parsed' | 'error';
  parsed_fields: string[];
  field_mapping: Record<string, string>;
}

interface CompletenessInfo {
  basic: { pct: number; missing: string[]; total: number; filled: number };
  core: { pct: number; missing: string[]; total: number; filled: number };
  auxiliary: { pct: number; missing: string[]; total: number; filled: number };
  overall: number;
}

// 问题归因数据结构
interface AttributionItem {
  category: string;  // 'traffic' | 'conversion' | 'content' | 'execution' | 'followup'
  tags: string[];
  note: string;
}

// 下次优化计划数据结构
interface OptimizationItem {
  id: string;
  keep: string;       // 继续保留的做法
  problem: string;    // 必须改进的问题
  action: string;     // 优化动作
  priority: 'high' | 'medium' | 'low';
  metric: string;     // 验证指标
}


// ==================== 安全计算比率 ====================
const GENERAL_METRICS: FieldDef[] = [
  { key: 'participants', label: '参与人数', placeholder: '实际参与人数', field_type: 'number', unit: '人' },
  { key: 'conversion_result', label: '核心结果数', placeholder: '描述转化情况或数量', field_type: 'text' },
  { key: 'total_cost', label: '总成本', placeholder: '活动总花费', field_type: 'number', unit: '元' },
]

const GENERAL_TARGETS: FieldDef[] = [
  { key: 'target_participants', label: '目标参与人数', placeholder: '', field_type: 'number', unit: '人' },
  { key: 'target_conversion', label: '目标核心结果', placeholder: '', field_type: 'text' },
]

// 问题归因配置
interface AttributionCategory {
  key: string;
  label: string;
  icon: string;
  color: string;
  tags: string[];
}

const ATTRIBUTION_CATEGORIES: AttributionCategory[] = [
  {
    key: 'traffic',
    label: '流量问题',
    icon: '📊',
    color: 'blue',
    tags: ['曝光不足', '渠道不准', '宣传周期太短', '触达频次不足'],
  },
  {
    key: 'conversion',
    label: '转化问题',
    icon: '🎯',
    color: 'amber',
    tags: ['邀约话术不强', '权益设计不足', '人群不精准', '转化链路不顺'],
  },
  {
    key: 'content',
    label: '内容问题',
    icon: '📝',
    color: 'purple',
    tags: ['主题吸引力不足', '嘉宾匹配度不足', '流程节奏不佳', '互动设计不足'],
  },
  {
    key: 'execution',
    label: '执行问题',
    icon: '⚙️',
    color: 'rose',
    tags: ['分工不清', '物料准备不足', '现场流程混乱', '技术支持不足'],
  },
  {
    key: 'followup',
    label: '跟进问题',
    icon: '🔄',
    color: 'teal',
    tags: ['跟进不及时', '客户分层不清', '销售承接不足', '缺少后续动作'],
  },
]

// ==================== 比率计算配置 ====================
interface RatioDef {
  key: string;
  label: string;
  numeratorKey: string;
  denominatorKey: string;
  formulaHint: string;
}

const RATIO_TEMPLATES: Record<string, RatioDef[]> = {
  general: [],
}

// 安全计算比率
const calcRatio = (value: number, total: number): number | null => {
  if (!total || total <= 0 || value < 0) return null
  return value / total
}

// 根据活动类型计算关键比率
const calculateRatios = (typeKey: string, metrics: Record<string, string>): { key: string; label: string; pct: number | null; formulaHint: string }[] => {
  const ratios = RATIO_TEMPLATES[typeKey] || []
  return ratios.map(r => {
    const numVal = parseFloat(metrics[r.numeratorKey] || '0')
    const denVal = parseFloat(metrics[r.denominatorKey] || '0')
    const pct = isNaN(numVal) || isNaN(denVal) ? null : calcRatio(numVal, denVal)
    return { key: r.key, label: r.label, pct: pct !== null ? pct * 100 : null, formulaHint: r.formulaHint }
  })
}


// ==================== 图标映射 ====================

const COLOR_MAP: Record<string, { bg: string; border: string; text: string; shadow: string }> = {
  indigo:   { bg: 'bg-indigo-50', border: 'border-indigo-500', text: 'text-indigo-700', shadow: 'shadow-indigo-100' },
  rose:     { bg: 'bg-rose-50', border: 'border-rose-500', text: 'text-rose-700', shadow: 'shadow-rose-100' },
  amber:    { bg: 'bg-amber-50', border: 'border-amber-500', text: 'text-amber-700', shadow: 'shadow-amber-100' },
  emerald:  { bg: 'bg-emerald-50', border: 'border-emerald-500', text: 'text-emerald-700', shadow: 'shadow-emerald-100' },
}


// ==================== 主组件 ====================

const ReviewPage: React.FC = () => {
  // ---- 状态：Schema ----
  const [schema, setSchema] = useState<ReviewSchemaData | null>(null)
  const [schemaLoading, setSchemaLoading] = useState(true)
  // 活动类型状态（默认通用活动）
  const [selectedTypeKey, setSelectedTypeKey] = useState<string>('general')
  const [typeConfig, setTypeConfig] = useState<TypeFieldConfigV2 | null>(null)

  // ---- 状态：来源 ----
  const [sourceType, setSourceType] = useState<SourceType>('manual')
  const [plans, setPlans] = useState<PlanOption[]>([])
  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [selectedPlanDetail, setSelectedPlanDetail] = useState<any>(null)

  // ---- 状态：表单数据 ----
  const [universalData, setUniversalData] = useState<Record<string, string>>({})
  const [targetData, setTargetData] = useState<Record<string, string>>({})
  const [metricsData, setMetricsData] = useState<Record<string, string>>({})
  const [processObs, setProcessObs] = useState<Record<string, string>>({})

  // ---- 状态：增强反馈 ----
  const [satOverall, setSatOverall] = useState<number | null>(null)
  const [satContent, setSatContent] = useState<number | null>(null)
  const [satExecution, setSatExecution] = useState<number | null>(null)
  const [feedbackKeywords, setFeedbackKeywords] = useState<string[]>([])
  const [feedbackKeywordsExtra, setFeedbackKeywordsExtra] = useState('')
  const [positiveFb, setPositiveFb] = useState('')
  const [negativeFb, setNegativeFb] = useState('')
  const [highlights, setHighlights] = useState('')
  const [mainIssues, setMainIssues] = useState('')
  const [improveActions, setImproveActions] = useState('')

  // ---- 状态：自定义指标 ----
  const [customMetrics, setCustomMetrics] = useState<CustomMetricItem[]>([])
  let _cmCounter = 0

  // ---- 状态：文件上传（增强） ----
  const [fileUpload, setFileUpload] = useState<FileUploadData | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ---- 状态：文本智能解析 ----
  const [parseText, setParseText] = useState('')
  const [parseTextStatus, setParseTextStatus] = useState<'idle' | 'parsing' | 'parsed' | 'error'>('idle')
  const [parseTextFields, setParseTextFields] = useState<string[]>([])

  // ---- 状态：过程观察（结构化） ----
  const [processObsStructured, setProcessObsStructured] = useState<Record<string, ProcessObsItem>>({})

  // ---- 状态：会后跟进 ----
  const [followUpData, setFollowUpData] = useState<FollowUpData>({
    executed: false,
    completion_rate: '',
    cycle_days: '',
    conversion_status: '',
  })

  // ---- 状态：模块折叠 ----
  const [collapsedModules, setCollapsedModules] = useState<Set<string>>(
    new Set(['feedback_execution', 'supplementary', 'attribution', 'optimization'])
  )

  // ---- 状态：复盘模式 ----
  const [reviewMode, setReviewMode] = useState<'quick' | 'pro'>('quick')

  // ---- 状态：问题归因 ----
  const [attribution, setAttribution] = useState<Record<string, AttributionItem>>({})
  const [attributionExtra, setAttributionExtra] = useState('')
  let _attrCounter = 0

  // ---- 状态：下次优化计划 ----
  const [optimizationItems, setOptimizationItems] = useState<OptimizationItem[]>([])
  let _optCounter = 0

  // ---- 状态：输出 ----
  const [output, setOutput] = useState('')
  const [loading, setLoading] = useState(false)

  // ---- 状态：AI追问 ----
  const [askOpen, setAskOpen] = useState(false)
  const [askMessages, setAskMessages] = useState<{role: 'ai'|'user'; content: string}[]>([])
  const [askInput, setAskInput] = useState('')
  const [askLoading, setAskLoading] = useState(false)
  const askEndRef = useRef<HTMLDivElement>(null)

  // ---- 状态：补充备注 ----
  const [supplementaryNotes, setSupplementaryNotes] = useState('')

  // ---- Ref: 活动信息模块 ----
  const activityInfoRef = useRef<HTMLDivElement>(null)

  const scrollToActivityInfo = useCallback(() => {
    activityInfoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])


  // ==================== 初始化 ====================

  useEffect(() => {
    apiGet<ReviewSchemaData>('/review/schema')
      .then(data => {
        setSchema(data)
        setSchemaLoading(false)
      })
      .catch(() => setSchemaLoading(false))
  }, [])

  useEffect(() => {
    apiGet<PlanOption[]>('/history/plans').then(setPlans).catch(console.error)
  }, [])


  // ==================== 类型切换联动 ====================

  useEffect(() => {
    if (!selectedTypeKey || !schema) return
    const tc = schema.activity_types.find(t => t.activity_type === selectedTypeKey)
    setTypeConfig(tc || null)
    if (tc) {
      const defaults: Record<string, string> = {}
      tc.fields.forEach(f => {
        if (f.default_value !== undefined && f.default_value !== null) defaults[f.key] = String(f.default_value)
      })
      tc.target_fields?.forEach(f => {
        if (f.default_value !== undefined && f.default_value !== null) defaults[f.key] = String(f.default_value)
      })
      tc.process_fields?.forEach(f => {
        if (f.default_value !== undefined && f.default_value !== null) defaults[f.key] = String(f.default_value)
      })
      setMetricsData(defaults)
      setTargetData({})
      setProcessObs({})
    }
  }, [selectedTypeKey, schema])

  // 选择已有方案 -> 自动带出策划数据
  useEffect(() => {
    if (!selectedPlanId) { setSelectedPlanDetail(null); return }
    apiGet<any>(`/review/plan-detail/${selectedPlanId}`).then(detail => {
      setSelectedPlanDetail(detail)
      
      // 1. 填充通用字段
      setUniversalData(p => ({
        ...p,
        activity_name: detail.activity_name || p.activity_name,
        objective: detail.objective_desc || detail.objective || p.objective,
        activity_time: detail.activity_time || p.activity_time,
        location: detail.location || p.location,
        original_budget: detail.budget ? String(detail.budget) : p.original_budget,
        target_audience: detail.target_audience || p.target_audience,
        // 用户画像详情
        audience_identity: Array.isArray(detail.audience_identity) ? detail.audience_identity.join(',') : (detail.audience_identity || ''),
        audience_identity_extra: detail.audience_identity_extra || '',
        audience_region: detail.audience_region || '',
        audience_needs: Array.isArray(detail.audience_needs) ? detail.audience_needs.join(',') : (detail.audience_needs || ''),
        audience_needs_extra: detail.audience_needs_extra || '',
        audience_source: Array.isArray(detail.audience_source) ? detail.audience_source.join(',') : (detail.audience_source || ''),
        audience_source_extra: detail.audience_source_extra || '',
        audience_extra: detail.audience_extra || '',
        // 可用资源
        available_resources: Array.isArray(detail.available_resources) ? detail.available_resources.join(',') : (detail.available_resources || ''),
        // 方案偏好
        style_preferences: Array.isArray(detail.style_preferences) ? detail.style_preferences.join(',') : (detail.style_preferences || ''),
        style_preferences_extra: detail.style_preferences_extra || '',
        avoid_directions: detail.avoid_directions || '',
        reference_style: detail.reference_style || '',
        // 限制条件
        hard_constraints: detail.hard_constraints || '',
        soft_constraints: detail.soft_constraints || '',
        // 期望输出
        output_preferences: Array.isArray(detail.output_preferences) ? detail.output_preferences.join(',') : (detail.output_preferences || ''),
        output_preferences_extra: detail.output_preferences_extra || '',
        output_depth: detail.output_depth || '',
        // 其他
        activity_theme: detail.activity_theme || '',
        activity_background: detail.activity_background || '',
        budget_flexibility: detail.budget_flexibility || '',
        budget_priority: Array.isArray(detail.budget_priority) ? detail.budget_priority.join(',') : (detail.budget_priority || ''),
        budget_priority_extra: detail.budget_priority_extra || '',
      }))
      
      // 2. 填充目标数据（策划阶段设定的目标指标）
      if (detail.target_data && Object.keys(detail.target_data).length > 0) {
        const mapped: Record<string, string> = {}
        for (const [k, v] of Object.entries(detail.target_data)) {
          if (v !== null && v !== undefined && v !== '') mapped[k] = String(v)
        }
        setTargetData(mapped)
      }
      
      // 3. 填充漏斗数据（如果有）
      if (detail.funnel_data && Object.keys(detail.funnel_data).length > 0) {
        const funnelMapped: Record<string, string> = {}
        for (const [k, v] of Object.entries(detail.funnel_data)) {
          if (v !== null && v !== undefined && v !== '') funnelMapped[k] = String(v)
        }
        setTargetData(prev => ({ ...prev, ...funnelMapped }))
      }
      
      // 4. 填充类型专属字段数据（如果有）
      if (detail.type_specific_data && Object.keys(detail.type_specific_data).length > 0) {
        const typeMapped: Record<string, string> = {}
        for (const [k, v] of Object.entries(detail.type_specific_data)) {
          if (v !== null && v !== undefined && v !== '') typeMapped[k] = String(v)
        }
        setTargetData(prev => ({ ...prev, ...typeMapped }))
      }
      
      // 5. 根据活动类型自动切换复盘类型
      if (detail.activity_type) {
        const typeMap: Record<string, string> = {
          "线下沙龙": "salon",
          "线上直播": "livestream",
          "招商会": "investment",
          "通用": "general",
        }
        const mappedType = typeMap[detail.activity_type] || detail.activity_type
        setSelectedTypeKey(mappedType)
      }
    }).catch(console.error)
  }, [selectedPlanId])


  // ==================== 辅助函数 ====================

  const updateU = useCallback((key: string, val: string) => { setUniversalData(p => ({ ...p, [key]: val })) }, [])
  const updateT = useCallback((key: string, val: string) => { setTargetData(p => ({ ...p, [key]: val })) }, [])
  const updateM = useCallback((key: string, val: string) => { setMetricsData(p => ({ ...p, [key]: val })) }, [])
  const updateP = useCallback((key: string, val: string) => { setProcessObs(p => ({ ...p, [key]: val })) }, [])

  // 根据字段key解析值 - 避免深层嵌套三元表达式
  const resolveFieldValue = useCallback((fk: string): string => {
    if (fk.startsWith('t_')) return targetData[fk.slice(2)] || ''
    if (fk.startsWith('m_')) return metricsData[fk.slice(2)] || ''
    if (fk.startsWith('p_')) return processObs[fk.slice(2)] || ''
    return universalData[fk] || ''
  }, [targetData, metricsData, processObs, universalData])

  // 根据字段key解析更新函数
  const resolveUpdater = useCallback((fk: string): ((k: string, v: string) => void) => {
    if (fk.startsWith('t_')) return updateT
    if (fk.startsWith('m_')) return updateM
    if (fk.startsWith('p_')) return updateP
    return updateU
  }, [updateT, updateM, updateP, updateU])

  // 解析真实key
  const resolveRealKey = useCallback((fk: string): string => {
    if (fk.startsWith('t_') || fk.startsWith('m_') || fk.startsWith('p_')) return fk.slice(2)
    return fk
  }, [])

  const toggleKeyword = useCallback((kw: string) => {
    setFeedbackKeywords(prev => prev.includes(kw) ? prev.filter(k => k !== kw) : [...prev, kw])
  }, [])

  const toggleModule = useCallback((key: string) => {
    setCollapsedModules(prev => { const n = new Set(prev); if(n.has(key))n.delete(key); else n.add(key); return n })
  }, [])

  // 自定义指标操作
  const addCustomMetric = () => {
    _cmCounter++
    setCustomMetrics(prev => [...prev, {
      id: `cm_${Date.now()}_${_cmCounter}`,
      name: '', value: '', unit: '', note: '',
      include_in_analysis: true
    }])
  }

  const removeCustomMetric = (id: string) => {
    setCustomMetrics(prev => prev.filter(m => m.id !== id))
  }

  const updateCustomMetric = (id: string, field: keyof CustomMetricItem, val: any) => {
    setCustomMetrics(prev => prev.map(m => m.id === id ? { ...m, [field]: val } : m))
  }

  // 公式安全计算
  const calcFormula = useCallback((formula: FormulaDef): { value: number; error: boolean } => {
    try {
      let expr = formula.formula
      for (const key of Object.keys(metricsData)) {
        const v = metricsData[key]
        const numVal = parseFloat(v)
        const replacement = isNaN(numVal) ? '0' : String(numVal)
        expr = expr.replace(new RegExp(`\\{${key}\\}`, 'g'), replacement)
      }
      /* eslint-disable-next-line no-eval */
      const result = eval(expr)
      return { value: isFinite(result) ? result : 0, error: !isFinite(result) }
    } catch {
      return { value: 0, error: true }
    }
  }, [metricsData])

  // 获取完成率状态提示
  const getRateStatus = (rate: number | null, label: string): { text: string; color: string; icon: React.ElementType } => {
    if (rate === null) return { text: '数据不足', color: 'text-slate-400', icon: Minus }
    if (rate >= 100) return { text: '已达成', color: 'text-emerald-600', icon: TrendingUp }
    if (rate >= 80) return { text: '接近目标', color: 'text-amber-600', icon: TrendingUp }
    if (rate >= 60) return { text: '偏低', color: 'text-orange-600', icon: TrendingDown }
    return { text: '较弱', color: 'text-rose-600', icon: TrendingDown }
  }

  // 获取公式解释
  const getFormulaExplanation = (formula: FormulaDef, value: number, error: boolean): { text: string; color: string } => {
    if (error) return { text: '无法计算（数据缺失）', color: 'text-slate-400' }
    
    const label = formula.result_label
    if (label.includes('到场率')) {
      if (value >= 85) return { text: '到场率表现优秀', color: 'text-emerald-600' }
      if (value >= 70) return { text: '到场率中等', color: 'text-amber-600' }
      return { text: '到场率偏低，需优化邀约策略', color: 'text-rose-600' }
    }
    if (label.includes('留资率')) {
      if (value >= 60) return { text: '留资率良好', color: 'text-emerald-600' }
      if (value >= 40) return { text: '留资率中等', color: 'text-amber-600' }
      return { text: '留资率较弱，需优化现场引导', color: 'text-rose-600' }
    }
    if (label.includes('成交') || label.includes('转化')) {
      if (value >= 30) return { text: '转化率优秀', color: 'text-emerald-600' }
      if (value >= 15) return { text: '转化率中等', color: 'text-amber-600' }
      return { text: '转化率较弱，需优化销售承接', color: 'text-rose-600' }
    }
    if (label.includes('ROI')) {
      if (value >= 200) return { text: 'ROI表现优秀', color: 'text-emerald-600' }
      if (value >= 100) return { text: 'ROI收支平衡', color: 'text-amber-600' }
      return { text: 'ROI为负，需优化成本控制', color: 'text-rose-600' }
    }
    return { text: '', color: 'text-slate-400' }
  }

  // 构建目标/实际对比数据（基于指标模板）
  const comparisonRows = useMemo<ComparisonRow[]>(() => {
    if (!typeConfig) return []

    // 使用后端 schema 或通用模板
    const targetDefs = typeConfig.target_fields || GENERAL_TARGETS
    const actualDefs = typeConfig.fields || GENERAL_METRICS

    // 构建目标 key -> 实际 key 的映射
    const targetToActualKey: Record<string, string> = {}
    for (const tf of targetDefs) {
      // 从 target key 去掉 'target_' 前缀，在实际字段中找
      const actualKey = tf.key.replace(/^target_/, '')
      // 精确匹配
      const match = actualDefs.find(f => f.key === actualKey)
      if (match) {
        targetToActualKey[tf.key] = actualKey
        continue
      }
      // 模糊匹配：实际字段名包含在 target key 中
      const fuzzyMatch = actualDefs.find(f => tf.key.includes(f.key) && f.key !== 'target')
      if (fuzzyMatch) {
        targetToActualKey[tf.key] = fuzzyMatch.key
      }
    }

    const rows: ComparisonRow[] = []
    for (const [targetKey, actualKey] of Object.entries(targetToActualKey)) {
      const targetField = targetDefs.find(f => f.key === targetKey)
      const actualField = actualDefs.find(f => f.key === actualKey)
      if (!targetField || !actualField) continue

      const targetVal = targetData[targetKey]
      const actualVal = metricsData[actualKey]

      if (!targetVal && !actualVal) continue

      const tNum = parseFloat(targetVal || '0')
      const aNum = parseFloat(actualVal || '0')
      const rate = (tNum > 0 && aNum > 0) ? (aNum / tNum * 100) : null

      let status: ComparisonRow['status'] = 'no_data'
      if (rate !== null) {
        if (rate >= 100) status = 'achieved'
        else if (rate >= 80) status = 'close'
        else status = 'below'
      }

      rows.push({
        key: actualKey,
        label: actualField.label,
        target: targetVal || '-',
        actual: actualVal || '-',
        rate,
        status,
        unit: actualField.unit || '',
      })
    }

    return rows
  }, [typeConfig, targetData, metricsData])

  // 数据完整度计算（分模块）
  const completenessInfo = useMemo<CompletenessInfo>(() => {
    // 基础信息完整度
    const basicFields = [
      { key: 'activity_name', label: '活动名称', required: true },
      { key: 'objective', label: '活动目标', required: true },
      { key: 'activity_time', label: '活动时间', required: false },
      { key: 'location', label: '活动地点', required: false },
    ]
    const basicTotal = basicFields.length
    const basicFilled = basicFields.filter(f => universalData[f.key]?.trim()).length
    const basicMissing = basicFields.filter(f => !universalData[f.key]?.trim()).map(f => f.label)

    // 核心数据完整度
    const coreFields = typeConfig?.fields || []
    const coreTotal = coreFields.length + 1 // +1 for target_data
    let coreFilled = 0
    const coreMissing: string[] = []
    
    coreFields.forEach(f => {
      if (metricsData[f.key]?.trim()) coreFilled++
      else coreMissing.push(f.label)
    })
    if (Object.values(targetData).some(v => v?.trim())) coreFilled++
    else coreMissing.push('目标数据')

    // 分析辅助信息完整度
    const auxFields = [
      { key: 'process', check: () => Object.values(processObsStructured).some(p => p.note.trim()), label: '过程观察' },
      { key: 'satisfaction', check: () => satOverall !== null, label: '满意度评分' },
      { key: 'feedback', check: () => feedbackKeywords.length > 0 || positiveFb.trim(), label: '用户反馈' },
      { key: 'followup', check: () => followUpData.executed, label: '会后跟进' },
    ]
    const auxTotal = auxFields.length
    const auxFilled = auxFields.filter(f => f.check()).length
    const auxMissing = auxFields.filter(f => !f.check()).map(f => f.label)

    const basicPct = basicTotal > 0 ? Math.round(basicFilled / basicTotal * 100) : 0
    const corePct = coreTotal > 0 ? Math.round(coreFilled / coreTotal * 100) : 0
    const auxPct = auxTotal > 0 ? Math.round(auxFilled / auxTotal * 100) : 0
    const overall = Math.round(basicPct * 0.25 + corePct * 0.5 + auxPct * 0.25)

    return {
      basic: { pct: basicPct, missing: basicMissing, total: basicTotal, filled: basicFilled },
      core: { pct: corePct, missing: coreMissing, total: coreTotal, filled: coreFilled },
      auxiliary: { pct: auxPct, missing: auxMissing, total: auxTotal, filled: auxFilled },
      overall,
    }
  }, [universalData, metricsData, targetData, processObsStructured, satOverall, feedbackKeywords, positiveFb, followUpData, typeConfig])


  // 文件上传（增强流程 - 使用LLM智能解析）
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    
    setFileUpload({ name: file.name, content: '', status: 'uploading', parsed_fields: [], field_mapping: {} })
    
    try {
      setFileUpload(prev => prev ? { ...prev, status: 'parsing' } : null)
      
      // 1. 先上传文件获取文本内容
      const form = new FormData()
      form.append('file', file)
      const apiUrl = import.meta.env.VITE_API_BASE || '/api'
      const uploadRes = await fetch(`${apiUrl}/review/upload-file`, { method: 'POST', body: form })
      const uploadData = await uploadRes.json()
      
      if (!uploadData.success) {
        alert(uploadData.error || '文件上传失败')
        setFileUpload(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }
      
      // 2. 调用LLM智能解析接口
      setFileUpload(prev => prev ? { ...prev, status: 'parsing' } : null)
      const parseRes = await fetch(`${apiUrl}/review/parse-file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: uploadData.content,
          activity_type: selectedTypeKey,
        }),
      })
      const parseData = await parseRes.json()
      
      if (parseData.success && parseData.parsed_fields) {
        const parsedFields = Object.keys(parseData.parsed_fields)
        const fieldMapping = parseData.parsed_fields
        
        setFileUpload({
          name: uploadData.file_name,
          content: uploadData.content,
          status: 'parsed',
          parsed_fields: parsedFields,
          field_mapping: fieldMapping,
        })
        
        // 3. 自动填充识别出的字段到对应表单
        const parsed = fieldMapping
        
        // 填充通用字段
        if (parsed.activity_name) updateU('activity_name', String(parsed.activity_name))
        if (parsed.objective) updateU('objective', String(parsed.objective))
        if (parsed.activity_time) updateU('activity_time', String(parsed.activity_time))
        if (parsed.location) updateU('location', String(parsed.location))
        if (parsed.original_budget) updateU('original_budget', String(parsed.original_budget))
        if (parsed.target_audience) updateU('target_audience', String(parsed.target_audience))
        
        // 填充目标数据
        const targetFields = ['target_signups', 'target_attendees', 'target_leads', 'target_conversions',
          'target_exposure', 'target_reservations', 'target_viewers', 'target_peak_online',
          'target_interactions', 'target_gmv', 'target_sign_count', 'target_sign_amount',
          'target_participants', 'target_conversion']
        const newTargetData: Record<string, string> = {}
        targetFields.forEach(key => {
          if (parsed[key] !== undefined && parsed[key] !== null) {
            newTargetData[key] = String(parsed[key])
          }
        })
        if (Object.keys(newTargetData).length > 0) {
          setTargetData(prev => ({ ...prev, ...newTargetData }))
        }
        
        // 填充实际执行数据
        const metricFields = ['signups', 'attendees', 'leads', 'conversions', 'total_cost',
          'actual_exposure', 'actual_reservations', 'actual_viewers', 'actual_peak_online',
          'actual_interactions', 'actual_leads', 'actual_conversions', 'actual_gmv',
          'actual_sign_count', 'actual_sign_amount', 'participants', 'conversion_result']
        const newMetricsData: Record<string, string> = {}
        metricFields.forEach(key => {
          if (parsed[key] !== undefined && parsed[key] !== null) {
            newMetricsData[key] = String(parsed[key])
          }
        })
        if (Object.keys(newMetricsData).length > 0) {
          setMetricsData(prev => ({ ...prev, ...newMetricsData }))
        }
        
        // 显示解析结果提示
        if (parsedFields.length > 0) {
          alert(`✅ 文件解析成功！已自动填充 ${parsedFields.length} 个字段：\n${parsedFields.join('、')}`)
        }
      } else {
        // LLM解析失败，回退到简单正则匹配
        const content = uploadData.content
        const parsedFields: string[] = []
        const fieldMapping: Record<string, string> = {}
        
        const nameMatch = content.match(/活动名称[：:]\s*(.+)/)
        if (nameMatch) {
          parsedFields.push('activity_name')
          fieldMapping['activity_name'] = nameMatch[1].trim().slice(0, 50)
        }
        
        const objMatch = content.match(/目标[：:]\s*(.+)/)
        if (objMatch) {
          parsedFields.push('objective')
          fieldMapping['objective'] = objMatch[1].trim().slice(0, 100)
        }
        
        const budgetMatch = content.match(/预算[：:]?\s*(\d+)/)
        if (budgetMatch) {
          parsedFields.push('original_budget')
          fieldMapping['original_budget'] = budgetMatch[1]
        }
        
        setFileUpload({
          name: uploadData.file_name,
          content: uploadData.content,
          status: 'parsed',
          parsed_fields: parsedFields,
          field_mapping: fieldMapping,
        })
        
        if (fieldMapping['activity_name']) updateU('activity_name', fieldMapping['activity_name'])
        if (fieldMapping['objective']) updateU('objective', fieldMapping['objective'])
        if (fieldMapping['original_budget']) updateU('original_budget', fieldMapping['original_budget'])
        
        if (parsedFields.length === 0) {
          alert('⚠️ 文件解析完成，但未能自动识别字段。请手动填写表单。')
        }
      }
    } catch (err: any) {
      alert(`上传失败: ${err.message}`)
      setFileUpload(null)
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ---- 文本智能解析 ----
  const handleTextParse = async () => {
    if (!parseText.trim()) {
      alert('请先输入文本内容')
      return
    }

    setParseTextStatus('parsing')
    try {
      const apiUrl = import.meta.env.VITE_API_BASE || '/api'
      const res = await fetch(`${apiUrl}/review/parse-text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: parseText,
          activity_type: selectedTypeKey,
        }),
      })
      const data = await res.json()

      if (data.success && data.parsed_fields) {
        const parsedFields = Object.keys(data.parsed_fields)
        setParseTextFields(parsedFields)
        setParseTextStatus('parsed')

        const parsed = data.parsed_fields

        // 填充通用字段
        if (parsed.activity_name) updateU('activity_name', String(parsed.activity_name))
        if (parsed.objective) updateU('objective', String(parsed.objective))
        if (parsed.activity_time) updateU('activity_time', String(parsed.activity_time))
        if (parsed.location) updateU('location', String(parsed.location))
        if (parsed.original_budget) updateU('original_budget', String(parsed.original_budget))
        if (parsed.target_audience) updateU('target_audience', String(parsed.target_audience))

        // 填充目标数据
        const targetFields = ['target_signups', 'target_attendees', 'target_leads', 'target_conversions',
          'target_participants', 'target_conversion', 'target_exposure', 'target_reservations',
          'target_viewers', 'target_peak_online', 'target_interactions', 'target_gmv',
          'target_sign_count', 'target_sign_amount']
        for (const fk of targetFields) {
          if (parsed[fk] !== undefined && parsed[fk] !== null) {
            updateT(fk, String(parsed[fk]))
          }
        }

        // 填充实际数据
        const actualFields = ['signups', 'attendees', 'leads', 'conversions',
          'participants', 'conversion_result', 'total_cost', 'actual_exposure',
          'actual_reservations', 'actual_viewers', 'actual_peak_online',
          'actual_interactions', 'actual_leads', 'actual_conversions', 'actual_gmv',
          'actual_sign_count', 'actual_sign_amount']
        for (const fk of actualFields) {
          if (parsed[fk] !== undefined && parsed[fk] !== null) {
            updateM(fk, String(parsed[fk]))
          }
        }

        alert(`✅ 文本解析成功！已自动填充 ${parsedFields.length} 个字段：\n${parsedFields.join('、')}`)
      } else {
        setParseTextStatus('error')
        alert(data.error || '文本解析失败')
      }
    } catch (err: any) {
      setParseTextStatus('error')
      alert(`解析失败: ${err.message}`)
    }
  }

  // ---- AI追问 ----
  const buildReviewFormData = useCallback(() => ({
    activity_name: universalData.activity_name,
    objective: universalData.objective,
    activity_time: universalData.activity_time,
    location: universalData.location,
    original_budget: universalData.original_budget,
    participants: metricsData.participants,
    conversion_result: metricsData.conversion_result,
    total_cost: metricsData.total_cost,
    target_participants: targetData.target_participants,
    satisfaction_overall: satOverall,
    feedback_keywords: feedbackKeywordsExtra ? [...feedbackKeywords, feedbackKeywordsExtra] : feedbackKeywords,
    positive_feedback: positiveFb,
    negative_feedback: negativeFb,
    highlights: highlights,
    main_issues: mainIssues,
    improvement_actions: improveActions,
  }), [universalData, metricsData, targetData, satOverall, feedbackKeywords, feedbackKeywordsExtra, positiveFb, negativeFb, highlights, mainIssues, improveActions])

  const buildChatHistory = useCallback(() => {
    return askMessages.map(m => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.content,
    }))
  }, [askMessages])

  const handleAskAI = useCallback(async () => {
    if (!universalData.activity_name?.trim() && !universalData.objective?.trim()) {
      alert('请至少填写活动名称或活动目标后再追问')
      return
    }
    setAskOpen(true)
    setAskLoading(true)
    try {
      const res = await apiPost<{question: string}>('/review/ask', {
        form_data: buildReviewFormData(),
        chat_history: [],
      })
      setAskMessages([{ role: 'ai', content: res.question }])
    } catch {
      setAskMessages([{ role: 'ai', content: '追问生成失败，请重试' }])
    }
    setAskLoading(false)
  }, [buildReviewFormData, universalData])

  const handleAskContinue = useCallback(async () => {
    if (!askInput.trim()) return
    const userMsg = askInput.trim()
    setAskMessages(prev => [...prev, { role: 'user', content: userMsg }])
    setAskInput('')
    setAskLoading(true)
    try {
      const history = buildChatHistory()
      history.push({ role: 'user', content: userMsg })
      const res = await apiPost<{question: string}>('/review/ask', {
        form_data: buildReviewFormData(),
        chat_history: history,
      })
      setAskMessages(prev => [...prev, { role: 'ai', content: res.question }])
    } catch {
      setAskMessages(prev => [...prev, { role: 'ai', content: '追问生成失败，请重试' }])
    }
    setAskLoading(false)
  }, [askInput, buildChatHistory, buildReviewFormData])

  // 自动滚动追问面板到底部
  useEffect(() => {
    askEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [askMessages])


  // 提交生成
  const handleGenerate = async () => {
    if (!universalData.activity_name?.trim()) { alert('请填写活动名称'); return }
    if (sourceType === 'select' && !selectedPlanId) { alert('请选择要复盘的活动'); return }

    setLoading(true)
    setOutput('')

    const validCm = customMetrics.filter((m: CustomMetricItem) => m.name.trim())

    const payload: Record<string, any> = {
      source_type: sourceType,
      activity_type: selectedTypeKey,
      activity_name: universalData.activity_name || '',
      objective: universalData.objective || '',
      objective_desc: universalData.objective || '',
      activity_time: universalData.activity_time || '',
      location: universalData.location || '',
      original_budget: universalData.original_budget ? Number(universalData.original_budget) : undefined,
      target_audience: universalData.target_audience || '',
      target_data: targetData,
      metrics_data: metricsData,
      process_observation: processObsStructured,
      process_observation_text: processObs,
      followup_data: followUpData,
      satisfaction_overall: satOverall,
      satisfaction_content: satContent,
      satisfaction_execution: satExecution,
      feedback_keywords: feedbackKeywordsExtra ? [...feedbackKeywords, feedbackKeywordsExtra] : feedbackKeywords,
      positive_feedback: positiveFb,
      negative_feedback: negativeFb,
      activity_highlights: highlights,
      main_issues: mainIssues,
      improvement_actions: improveActions,
      custom_metrics: validCm.map(m => ({
        name: m.name, value: m.value, unit: m.unit,
        note: m.note, include_in_analysis: m.include_in_analysis
      })),
      additional_notes: supplementaryNotes,
      problem_attribution: attribution,
      problem_attribution_extra: attributionExtra,
      optimization_items: optimizationItems,
      ask_history: askMessages.length > 0
        ? askMessages.map(m => `${m.role === 'ai' ? 'AI' : '用户'}: ${m.content}`).join('\n')
        : '',
    }

    if (sourceType === 'select') payload.plan_id = selectedPlanId
    if (fileUpload) {
      payload.file_content = fileUpload.content
      payload.file_name = fileUpload.name
    }

    await fetchStream(
      '/review/generate', payload,
      (t) => setOutput(p => p + t),
      () => setLoading(false),
      (e) => { setOutput(p => p + '\n\n生成失败: ' + e); setLoading(false) }
    )
  }


  // ==================== 渲染组件 ====================

  const colors = typeConfig ? COLOR_MAP[typeConfig.color || 'emerald'] : COLOR_MAP.emerald

  // --- 来源选择 ---
  const renderSourceSelector = () => {
    if (!typeConfig) return null
    return (
      <div className={`rounded-2xl border shadow-sm p-6 ${colors.bg}`}>
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-4">
          <PencilLine size={15} className={colors.text} /> 第二步：活动信息来源
        </div>

        {/* 来源三选一 */}
        <div className="grid grid-cols-3 gap-3 mb-4">
          {([
            ['select', '选择已有活动', Search],
            ['manual', '手动填写信息', PencilLine],
            ['upload', '上传文件', Upload],
          ] as [SourceType, string, React.ElementType][]).map(([st, label, IconComp]) => (
            <button
              key={st}
              onClick={() => setSourceType(st)}
              className={`flex flex-col items-center gap-1 px-3 py-3 rounded-xl border-2 transition-all cursor-pointer ${
                sourceType === st
                  ? `border-violet-400 ${colors.bg} ${colors.text} shadow-sm`
                  : 'border-white bg-white/70 text-slate-400 hover:bg-white hover:text-slate-600'
              }`}
            >
              <IconComp size={18} />
              <span className="text-[11px] font-medium">{label}</span>
            </button>
          ))}
        </div>

        {/* 选择已有 */}
        {sourceType === 'select' && (
          <div>
            <select
              value={selectedPlanId}
              onChange={e => setSelectedPlanId(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 outline-none appearance-none cursor-pointer"
            >
              <option value="">-- 请选择已生成的活动方案 --</option>
              {plans.length === 0 && <option disabled>暂无历史方案</option>}
              {plans.map(p => (
                <option key={p.plan_id} value={p.plan_id}>
                  [{p.activity_type}] {p.activity_name}
                </option>
              ))}
            </select>
            {selectedPlanDetail && (
              <div className="mt-3 p-3 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50 to-purple-50">
                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  <div>
                    <p className="text-slate-400">类型</p>
                    <p className="font-bold text-indigo-600">{selectedPlanDetail.activity_type}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">预算</p>
                    <p className="font-bold text-purple-600">¥{Number(selectedPlanDetail.budget || 0).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">时间</p>
                    <p className="font-bold text-teal-600">{selectedPlanDetail.activity_time || '-'}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">状态</p>
                    <p className="font-bold text-emerald-600">已加载</p>
                  </div>
                </div>
                {selectedPlanDetail.has_target_data && (
                  <p className="text-[10px] text-indigo-500 mt-1.5">
                    * 已自动带出策划阶段的目标指标，可在下方目标数据模块查看和修正
                  </p>
                )}
                <div className="mt-2 text-center">
                  <button
                    onClick={scrollToActivityInfo}
                    className="px-3 py-1.5 rounded-lg bg-violet-500 text-white text-[11px] font-medium hover:bg-violet-600 transition-all cursor-pointer"
                  >
                    查看/修改活动信息 ↓
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 手动填写 */}
        {sourceType === 'manual' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 to-purple-50/30 overflow-hidden">
              <div className="px-5 py-3 bg-indigo-50/60 border-b border-indigo-100">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-indigo-500" />
                  <h3 className="text-sm font-bold text-indigo-700">智能解析</h3>
                  <span className="text-[10px] text-indigo-400 ml-1">粘贴活动信息，AI自动填充表单</span>
                </div>
              </div>
              <div className="px-5 py-4">
                <textarea
                  value={parseText}
                  onChange={e => setParseText(e.target.value)}
                  placeholder="在此粘贴你的活动信息、数据记录、会议总结等...&#10;&#10;例如：&#10;活动名称：2026春季产品发布会&#10;目标：吸引200+行业客户到场，现场签约30家合作伙伴&#10;实际到场180人，现场签约25家&#10;总花费85000元，超出预算5000元&#10;活动时间：5月15日&#10;地点：上海浦东嘉里大酒店"
                  rows={5}
                  className="w-full px-4 py-3 rounded-xl border border-indigo-200 bg-white text-sm focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none transition-all resize-none"
                />
                <div className="flex items-center justify-between mt-3">
                  <div className="flex items-center gap-2">
                    {parseTextStatus === 'parsed' && (
                      <span className="text-[11px] text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
                        ✓ 已填充 {parseTextFields.length} 个字段
                      </span>
                    )}
                    {parseTextStatus === 'error' && (
                      <span className="text-[11px] text-rose-600 bg-rose-50 px-2 py-1 rounded-full">
                        解析失败
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {parseText.trim() && (
                      <button
                        onClick={() => { setParseText(''); setParseTextStatus('idle'); setParseTextFields([]) }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-500 text-xs hover:bg-slate-200 transition-all cursor-pointer"
                      >
                        清空
                      </button>
                    )}
                    <button
                      onClick={handleTextParse}
                      disabled={parseTextStatus === 'parsing' || !parseText.trim()}
                      className="px-4 py-1.5 rounded-lg bg-indigo-500 text-white text-xs font-medium hover:bg-indigo-600 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      {parseTextStatus === 'parsing' ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          解析中...
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          智能解析
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="text-center py-2">
              <p className="text-sm text-slate-500 mb-2">
                已选择手动填写信息，也可以使用上方智能解析自动填充字段
              </p>
              <button
                onClick={scrollToActivityInfo}
                className="px-4 py-2 rounded-lg bg-violet-500 text-white text-xs font-medium hover:bg-violet-600 transition-all cursor-pointer shadow-sm"
              >
                去手动填写活动信息 ↓
              </button>
            </div>
          </div>
        )}

        {/* 上传文件（增强流程） */}
        {sourceType === 'upload' && (
          <div className="space-y-3">
            {!fileUpload ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center cursor-pointer hover:border-orange-400 hover:bg-orange-50/30 transition-all"
              >
                <Upload size={32} className="mx-auto text-slate-300" />
                <p className="mt-2 text-sm text-slate-500">点击上传活动方案或执行总结文件</p>
                <p className="text-[11px] text-slate-400 mt-0.5">支持 .docx / .txt / .md</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* 上传状态 */}
                <div className={`relative bg-white rounded-xl border p-4 ${
                  fileUpload.status === 'parsed' ? 'border-emerald-200' :
                  fileUpload.status === 'error' ? 'border-rose-200' : 'border-orange-200'
                }`}>
                  <button
                    onClick={() => setFileUpload(null)}
                    className="absolute top-2 right-2 w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-xs cursor-pointer hover:bg-red-50 hover:text-red-500"
                  >
                    x
                  </button>
                  <div className="flex items-start gap-3 pr-6">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      fileUpload.status === 'parsed' ? 'bg-emerald-100' :
                      fileUpload.status === 'error' ? 'bg-rose-100' : 'bg-orange-100'
                    }`}>
                      <FileUp size={18} className={
                        fileUpload.status === 'parsed' ? 'text-emerald-500' :
                        fileUpload.status === 'error' ? 'text-rose-500' : 'text-orange-500'
                      }/>
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold truncate">{fileUpload.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        {fileUpload.status === 'uploading' && (
                          <span className="text-[11px] text-orange-500 flex items-center gap-1">
                            <Loader2 size={12} className="animate-spin"/> 上传中...
                          </span>
                        )}
                        {fileUpload.status === 'parsing' && (
                          <span className="text-[11px] text-blue-500 flex items-center gap-1">
                            <Loader2 size={12} className="animate-spin"/> 解析中...
                          </span>
                        )}
                        {fileUpload.status === 'parsed' && (
                          <span className="text-[11px] text-emerald-500 flex items-center gap-1">
                            <CheckCircle2 size={12}/> 解析完成
                          </span>
                        )}
                      </div>
                      {/* 解析出的字段 */}
                      {fileUpload.status === 'parsed' && fileUpload.parsed_fields.length > 0 && (
                        <div className="mt-2">
                          <p className="text-[10px] text-slate-500 mb-1">识别出的字段：</p>
                          <div className="flex flex-wrap gap-1">
                            {fileUpload.parsed_fields.map(fk => (
                              <span key={fk} className="px-2 py-0.5 bg-blue-50 text-blue-600 text-[10px] rounded-full flex items-center gap-1">
                                <CheckCircle2 size={10}/> {fk === 'activity_name' ? '活动名称' : fk === 'objective' ? '活动目标' : fk === 'original_budget' ? '预算' : fk}
                                <span className="text-[9px] opacity-60">(来自文件)</span>
                              </span>
                            ))}
                          </div>
                          <button
                            onClick={scrollToActivityInfo}
                            className="mt-2 px-3 py-1.5 rounded-lg bg-violet-500 text-white text-[11px] font-medium hover:bg-violet-600 transition-all cursor-pointer"
                          >
                            去确认/修改活动信息 ↓
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.txt,.md"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>
        )}
      </div>
    )
  }

  // --- 字段列表渲染 ---
  const renderFieldList = (fields: FieldDef[], updater: (k: string, v: string) => void, data: Record<string, string>) => (
    <div className="space-y-3">
      {fields.map(field => (
        <div key={field.key} className="flex items-center gap-3">
          <label className="w-36 shrink-0 text-[12px] text-slate-600 font-medium">
            {field.label}{field.required ? ' *' : ''}
          </label>
          <div className="flex-1 relative">
            {field.field_type === 'textarea' ? (
              <textarea
                value={data[field.key] || ''}
                onChange={e => updater(field.key, e.target.value)}
                placeholder={field.placeholder}
                rows={2}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none resize-none"
              />
            ) : (
              <input
                type={field.field_type || 'number'}
                value={data[field.key] || ''}
                onChange={e => updater(field.key, e.target.value)}
                placeholder={field.placeholder}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none pr-10"
              />
            )}
            {field.unit && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                {field.unit}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  )


  // ==================== 主表单区域 ====================
  const renderMainForm = () => {
    if (!typeConfig) return null

    const isModuleCollapsed = (key: string) => collapsedModules.has(key)

    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-5">

        {/* 引导文案 */}
        <div className="px-1 py-2 bg-gradient-to-r from-teal-50 to-emerald-50 rounded-xl border border-teal-100">
          <p className="text-sm text-teal-700 font-medium text-center">
            {reviewMode === 'quick'
              ? '你可以先填写关键结果，快速生成复盘初稿，再继续补充完整分析。'
              : '先填写基础信息和关键结果，即可生成复盘初稿；其他信息可继续补充优化。'}
          </p>
        </div>

        {/* 模块1：活动信息（默认展开） */}
        <div ref={activityInfoRef} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => toggleModule('activity_info')}
            className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center">
                <FileText size={16} className="text-indigo-600"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-slate-700">活动信息</h3>
                <p className="text-[11px] text-slate-400">活动名称、目标、时间、地点等基础信息</p>
              </div>
            </div>
            {isModuleCollapsed('activity_info') ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
          </button>

          {!isModuleCollapsed('activity_info') && (
            <div className="px-5 pb-5 border-t border-slate-100 pt-4">
              {reviewMode === 'quick' && (
                <p className="text-[11px] text-slate-400 mb-3 flex items-center gap-1">
                  <Sparkles size={12} className="text-amber-400"/> 快速模式：填写以下 4 个核心字段即可生成简版复盘
                </p>
              )}
              {/* 活动基本信息 */}
              <div className="grid grid-cols-2 gap-3">
                {['activity_name', 'objective', 'activity_time', 'location', ...(reviewMode === 'pro' ? ['original_budget'] : [])].map(key => {
                  const field = schema?.universal_fields.find(f => f.key === key)
                  if (!field) return null
                  return (
                    <label key={key} className="block col-span-2">
                      <span className="text-[11px] text-slate-500">
                        {field.label}{field.required ? ' *' : ''}
                      </span>
                      <input
                        type={field.field_type === 'number' ? 'number' : 'text'}
                        value={universalData[key] || ''}
                        onChange={e => updateU(key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none"
                      />
                    </label>
                  )
                })}
              </div>

              {/* 目标受众（仅专业模式） */}
              {reviewMode === 'pro' && schema?.universal_fields.find(f => f.key === 'target_audience') && (
                <label className="block mt-3">
                  <span className="text-[11px] text-slate-500">目标受众</span>
                  <input
                    type="text"
                    value={universalData.target_audience || ''}
                    onChange={e => updateU('target_audience', e.target.value)}
                    placeholder={schema?.universal_fields.find(f => f.key === 'target_audience')?.placeholder}
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none"
                  />
                </label>
              )}
            </div>
          )}
        </div>

        {/* 模块2：关键结果数据（默认展开） */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => toggleModule('key_results')}
            className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                <BarChart3 size={16} className="text-emerald-600"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-slate-700">关键结果数据</h3>
                <p className="text-[11px] text-slate-400">目标数据 vs 实际数据</p>
              </div>
            </div>
            {isModuleCollapsed('key_results') ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
          </button>

          {!isModuleCollapsed('key_results') && (
            <div className="px-5 pb-5 border-t border-slate-100 pt-4 space-y-4">
              {/* 类型指标说明 */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50/50 border border-emerald-100">
                <BarChart3 size={14} className="text-emerald-500"/>
                <p className="text-[11px] text-emerald-600">
                  系统会展示通用活动的复盘指标
                </p>
              </div>

              {/* 类型专项指标（按链路顺序展示目标+实际） */}
              {(() => {
                const targetDefs = typeConfig?.target_fields || GENERAL_TARGETS
                const actualDefs = typeConfig?.fields || GENERAL_METRICS

                // 构建目标 key -> 实际 key 的映射
                const targetToActual: Record<string, string> = {}
                for (const tf of targetDefs) {
                  const actualKey = tf.key.replace(/^target_/, '')
                  const match = actualDefs.find(f => f.key === actualKey)
                  if (match) { targetToActual[tf.key] = actualKey; continue }
                  const fuzzyMatch = actualDefs.find(f => tf.key.includes(f.key) && f.key !== 'target')
                  if (fuzzyMatch) { targetToActual[tf.key] = fuzzyMatch.key }
                }

                const allTargets = [...targetDefs]
                // 过滤掉已映射的实际字段对应的目标字段，保留无匹配的目标字段
                const extraTargets = targetDefs.filter(tf => !targetToActual[tf.key])

                return (
                  <div>
                    {/* 目标值区域 */}
                    {allTargets.length > 0 && (
                      <div className="mb-3">
                        <p className="text-[12px] font-semibold text-slate-600 mb-2">目标数据</p>
                        <div className="grid grid-cols-2 gap-2">
                          {allTargets.map(tf => (
                            <div key={tf.key}>
                              <label className="text-[10px] text-slate-400 mb-0.5 block">{tf.label}</label>
                              <input
                                type="number"
                                value={targetData[tf.key] || ''}
                                onChange={e => updateT(tf.key, e.target.value)}
                                placeholder={tf.placeholder || '0'}
                                className="w-full px-2 py-1.5 rounded border border-slate-200 text-sm bg-amber-50/30 focus:bg-white focus:border-emerald-400 focus:ring-1 focus:ring-emerald-100 outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 实际值区域（按链路顺序） */}
                    <div>
                      <p className="text-[12px] font-semibold text-slate-600 mb-2">实际执行数据</p>
                      <div className="grid grid-cols-2 gap-2">
                        {actualDefs.map(af => (
                          <div key={af.key}>
                            <label className="text-[10px] text-slate-400 mb-0.5 block">{af.label}{af.unit ? `（${af.unit}）` : ''}</label>
                            <input
                              type="number"
                              value={metricsData[af.key] || ''}
                              onChange={e => updateM(af.key, e.target.value)}
                              placeholder={af.placeholder || '0'}
                              className="w-full px-2 py-1.5 rounded border border-slate-200 text-sm bg-emerald-50/30 focus:bg-white focus:border-emerald-400 focus:ring-1 focus:ring-emerald-100 outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* 目标/实际对比表 */}
              {comparisonRows.length > 0 ? (
                <div>
                  <p className="text-[12px] font-semibold text-slate-600 mb-3">核心数据对比</p>
                  <div className="space-y-2">
                    <div className="grid grid-cols-5 gap-2 text-[11px] font-semibold text-slate-500 px-3 py-2 bg-slate-50 rounded-lg">
                      <div>指标名称</div>
                      <div className="text-center">目标值</div>
                      <div className="text-center">实际值</div>
                      <div className="text-center">完成率</div>
                      <div className="text-center">状态</div>
                    </div>
                    {comparisonRows.map(row => {
                      const rateStatus = getRateStatus(row.rate, row.label)
                      const StatusIcon = rateStatus.icon
                      return (
                        <div key={row.key} className="grid grid-cols-5 gap-2 items-center px-3 py-2.5 bg-white rounded-lg border border-slate-100">
                          <div className="text-sm font-medium text-slate-700">{row.label}</div>
                          <div className="text-center text-sm text-slate-600">
                            {row.target !== '-' ? `${row.target}${row.unit}` : <span className="text-slate-300">-</span>}
                          </div>
                          <div className="text-center">
                            <input
                              type="number"
                              value={metricsData[row.key] || ''}
                              onChange={e => updateM(row.key, e.target.value)}
                              placeholder="实际值"
                              className="w-full px-2 py-1 rounded border border-slate-200 text-sm text-center focus:border-emerald-400 focus:ring-1 focus:ring-emerald-100 outline-none"
                            />
                          </div>
                          <div className={`text-center text-sm font-bold ${rateStatus.color}`}>
                            {row.rate !== null ? `${row.rate.toFixed(1)}%` : <span className="text-slate-300">-</span>}
                          </div>
                          <div className="flex items-center justify-center gap-1">
                            <StatusIcon size={14} className={rateStatus.color}/>
                            <span className={`text-[11px] font-medium ${rateStatus.color}`}>{rateStatus.text}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-slate-400 text-sm">
                  <p>暂无对比数据</p>
                  <p className="text-[11px] mt-1">请填写目标数据和实际执行数据以生成对比分析</p>
                </div>
              )}

              {/* 关键指标分析（比率计算） */}
              {(() => {
                const ratios = calculateRatios(selectedTypeKey, metricsData)
                const hasData = ratios.some(r => r.pct !== null)
                if (!hasData) return null

                return (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[12px] font-semibold text-slate-600 flex items-center gap-1">
                        <Activity size={14} className="text-violet-500"/> 关键指标分析
                      </p>
                      <span className="text-[10px] text-slate-400">自动计算 · 数据变化时实时更新</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ratios.map(r => {
                        const isValid = r.pct !== null
                        const color = isValid
                          ? r.pct >= 80 ? 'text-emerald-600' : r.pct >= 50 ? 'text-amber-600' : 'text-rose-600'
                          : 'text-slate-300'
                        const bgColor = isValid
                          ? r.pct >= 80 ? 'bg-emerald-50/60 border-emerald-100' : r.pct >= 50 ? 'bg-amber-50/60 border-amber-100' : 'bg-rose-50/60 border-rose-100'
                          : 'bg-slate-50 border-slate-100'
                        return (
                          <div key={r.key} className={`rounded-xl border px-3 py-2.5 ${bgColor}`}>
                            <div className="flex items-center justify-between mb-0.5">
                              <span className="text-[11px] text-slate-500">{r.label}</span>
                              <span className={`text-lg font-bold ${color}`}>
                                {isValid ? `${r.pct!.toFixed(1)}%` : '—'}
                              </span>
                            </div>
                            <p className="text-[9px] text-slate-400">{r.formulaHint}</p>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}

              {/* AI 初步诊断 */}
              {(() => {
                const ratios = calculateRatios(selectedTypeKey, metricsData)
                const hasData = ratios.some(r => r.pct !== null)
                const diagnosis = diagnoseReview(selectedTypeKey, ratios)

                if (!hasData) return null

                const overallColor = diagnosis.overall.includes('偏低') || diagnosis.overall.includes('短板')
                  ? 'text-amber-700'
                  : diagnosis.overall.includes('不足') || diagnosis.overall.includes('数据不足')
                    ? 'text-slate-500'
                    : 'text-emerald-700'

                return (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/30 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Sparkles size={16} className="text-violet-500"/>
                      <h4 className="text-[13px] font-bold text-violet-700">AI 初步诊断</h4>
                      <span className="text-[10px] text-violet-400">规则版 · 基于当前数据</span>
                    </div>

                    {/* 整体表现 */}
                    <div className={`px-3 py-2 rounded-lg bg-white/80 border ${
                      diagnosis.overall.includes('不足') ? 'border-slate-200' :
                      diagnosis.overall.includes('偏低') || diagnosis.overall.includes('短板') ? 'border-amber-200' :
                      'border-emerald-200'
                    }`}>
                      <span className="text-[10px] text-slate-500 mr-2">整体表现</span>
                      <span className={`text-sm font-bold ${overallColor}`}>{diagnosis.overall}</span>
                    </div>

                    {/* 关键发现 */}
                    {diagnosis.findings.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-600 mb-2">关键发现</p>
                        <div className="space-y-1.5">
                          {diagnosis.findings.map((f, i) => (
                            <div key={i} className="flex items-start gap-2 px-2 py-1.5 rounded bg-white/60">
                              <ChevronRight size={12} className="text-violet-400 mt-0.5 shrink-0"/>
                              <span className="text-[11px] text-slate-600">{f}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 建议补充项 */}
                    {diagnosis.suggestions.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-600 mb-2">建议补充项</p>
                        <div className="flex flex-wrap gap-1.5">
                          {diagnosis.suggestions.map((s, i) => (
                            <span key={i} className="px-2.5 py-1 rounded-full bg-violet-100/60 text-[10px] text-violet-700 border border-violet-100">
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* 自定义指标 */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-[12px] font-semibold text-slate-600 flex items-center gap-1">
                    <Plus size={14} className="text-cyan-600"/> 自定义指标
                  </h4>
                  <button
                    onClick={addCustomMetric}
                    className="px-3 py-1.5 rounded-lg border border-dashed border-cyan-300 text-cyan-600 text-xs font-medium hover:bg-cyan-50 cursor-pointer transition-all flex items-center gap-1"
                  >
                    <Plus size={12}/> 添加指标
                  </button>
                </div>

                {customMetrics.length > 0 && (
                  <div className="space-y-2">
                    {customMetrics.map(cm => (
                      <div key={cm.id} className="relative rounded-lg border border-cyan-100 bg-cyan-50/20 p-3">
                        <button
                          onClick={() => removeCustomMetric(cm.id)}
                          className="absolute top-1 right-1 text-slate-300 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 size={12}/>
                        </button>
                        <div className="grid grid-cols-4 gap-2 pr-4">
                          <div>
                            <label className="text-[10px] text-slate-400 mb-0.5 block">名称*</label>
                            <input
                              type="text"
                              value={cm.name}
                              onChange={e => updateCustomMetric(cm.id, 'name', e.target.value)}
                              placeholder="如：转化率"
                              className="w-full px-2 py-1.5 rounded border border-slate-200 text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-400 mb-0.5 block">数值</label>
                            <input
                              type="text"
                              value={cm.value}
                              onChange={e => updateCustomMetric(cm.id, 'value', e.target.value)}
                              placeholder="85%"
                              className="w-full px-2 py-1.5 rounded border border-slate-200 text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-400 mb-0.5 block">单位</label>
                            <input
                              type="text"
                              value={cm.unit}
                              onChange={e => updateCustomMetric(cm.id, 'unit', e.target.value)}
                              placeholder="%"
                              className="w-full px-2 py-1.5 rounded border border-slate-200 text-sm"
                            />
                          </div>
                          <div className="flex items-end">
                            <label className="flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={cm.include_in_analysis}
                                onChange={e => updateCustomMetric(cm.id, 'include_in_analysis', e.target.checked)}
                                className="rounded"
                              />
                              参与分析
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 模块3：用户反馈与执行情况（仅专业模式显示） */}
        {reviewMode === 'pro' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => toggleModule('feedback_execution')}
            className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                <Eye size={16} className="text-amber-600"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-slate-700">用户反馈与执行情况</h3>
                <p className="text-[11px] text-slate-400">过程观察 | 用户满意度 | 会后跟进</p>
              </div>
            </div>
            {isModuleCollapsed('feedback_execution') ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
          </button>

          {!isModuleCollapsed('feedback_execution') && (
            <div className="px-5 pb-5 border-t border-slate-100 pt-4 space-y-5">
              {/* 过程观察（结构化） */}
              {typeConfig.process_fields && typeConfig.process_fields.length > 0 && (
                <div>
                  <h4 className="text-[12px] font-semibold text-slate-600 mb-3 flex items-center gap-1">
                    <Eye size={14} className="text-amber-600"/> 过程观察
                  </h4>
                  <div className="space-y-3">
                    {typeConfig.process_fields.map(pf => {
                      const item = processObsStructured[pf.key] || { status: 'met' as const, note: '' }
                      return (
                        <div key={pf.key} className="rounded-lg border border-slate-200 bg-white p-3">
                          <label className="text-[12px] font-medium text-slate-600 mb-2 block">
                            {pf.label}
                          </label>
                          <div className="flex gap-2 mb-2">
                            {[
                              ['exceeded', '超预期', 'bg-emerald-500'],
                              ['met', '符合预期', 'bg-blue-500'],
                              ['slightly_below', '略低于预期', 'bg-amber-500'],
                              ['below', '明显低于预期', 'bg-rose-500'],
                            ].map(([status, label, colorClass]) => (
                              <button
                                key={status}
                                onClick={() => setProcessObsStructured(prev => ({
                                  ...prev,
                                  [pf.key]: { ...item, status: status as ProcessObsItem['status'] }
                                }))}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                  item.status === status
                                    ? `${colorClass} text-white shadow-md`
                                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={item.note}
                            onChange={e => setProcessObsStructured(prev => ({
                              ...prev,
                              [pf.key]: { ...item, note: e.target.value }
                            }))}
                            placeholder={pf.placeholder}
                            rows={2}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 text-sm focus:border-amber-400 focus:bg-white focus:ring-2 focus:ring-amber-100 outline-none resize-none"
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 会后跟进 */}
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h4 className="text-[12px] font-semibold text-slate-600 mb-3 flex items-center gap-1">
                  <CheckCircle2 size={14} className="text-teal-600"/> 会后跟进
                </h4>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-[12px] text-slate-600">会后跟进是否已执行？</span>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setFollowUpData(prev => ({ ...prev, executed: true }))}
                        className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                          followUpData.executed ? 'bg-teal-500 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        已执行
                      </button>
                      <button
                        onClick={() => setFollowUpData(prev => ({ ...prev, executed: false }))}
                        className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                          !followUpData.executed ? 'bg-slate-500 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        未执行
                      </button>
                    </div>
                  </div>

                  {followUpData.executed && (
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] text-slate-500 mb-1 block">跟进完成率(%)</label>
                        <input
                          type="number"
                          value={followUpData.completion_rate}
                          onChange={e => setFollowUpData(prev => ({ ...prev, completion_rate: e.target.value }))}
                          placeholder="85"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:border-teal-400 focus:ring-1 focus:ring-teal-100 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500 mb-1 block">跟进周期(天)</label>
                        <input
                          type="number"
                          value={followUpData.cycle_days}
                          onChange={e => setFollowUpData(prev => ({ ...prev, cycle_days: e.target.value }))}
                          placeholder="7"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:border-teal-400 focus:ring-1 focus:ring-teal-100 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500 mb-1 block">当前转化状态</label>
                        <input
                          type="text"
                          value={followUpData.conversion_status}
                          onChange={e => setFollowUpData(prev => ({ ...prev, conversion_status: e.target.value }))}
                          placeholder="已转化30%"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:border-teal-400 focus:ring-1 focus:ring-teal-100 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 用户反馈 */}
              <div>
                <h4 className="text-[12px] font-semibold text-slate-600 mb-3 flex items-center gap-1">
                  <Smile size={14} className="text-pink-500"/> 用户反馈与评价
                </h4>

                <div className="grid grid-cols-3 gap-3 mb-4">
                  {(() => {
                    type SatItem = [string, number | null, React.Dispatch<React.SetStateAction<number | null>>]
                    const satItems: SatItem[] = [
                      ['总体满意度', satOverall, setSatOverall],
                      ['内容满意度', satContent, setSatContent],
                      ['执行满意度', satExecution, setSatExecution],
                    ]
                    return satItems.map(([label, val, setter]) => (
                      <div key={label} className="rounded-xl border border-pink-100 bg-pink-50/20 p-3">
                        <span className="text-[11px] text-pink-600 font-medium mb-2 block">
                          {label}(0-10)
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="10"
                          value={val ?? 5}
                          onChange={e => setter(Number(e.target.value))}
                          className="w-full accent-pink-500"
                        />
                        <div className="text-center text-sm font-bold text-pink-600 mt-1">
                          {val ?? '--'}/10
                        </div>
                      </div>
                    ))
                  })()}
                </div>

                <div className="mb-4">
                  <span className="text-[12px] font-semibold text-slate-600 mb-1.5 block">
                    用户反馈标签（多选）
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(schema?.feedback_options || []).map(kw => {
                      const sel = feedbackKeywords.includes(kw)
                      return (
                        <button
                          key={kw}
                          onClick={() => toggleKeyword(kw)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                            sel
                              ? 'bg-pink-500 text-white shadow-md shadow-pink-200'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {kw}
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-2">
                    <textarea
                      value={feedbackKeywordsExtra}
                      onChange={e => setFeedbackKeywordsExtra(e.target.value)}
                      placeholder="如选项中没有你想要的标签，可在此输入..."
                      rows={2}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-xs focus:ring-2 outline-none resize-none"
                    />
                  </div>
                </div>

                  <div className="grid grid-cols-2 gap-3">
                    {(() => {
                      type FeedbackItem = [string, string, React.Dispatch<React.SetStateAction<string>>, string]
                      const feedbackItems: FeedbackItem[] = [
                        ['正向反馈摘要', positiveFb, setPositiveFb, '用户觉得做得好的方面'],
                        ['负向反馈摘要', negativeFb, setNegativeFb, '用户抱怨或不满意的点'],
                        ['活动亮点', highlights, setHighlights, '本次活动的成功亮点'],
                        ['主要问题', mainIssues, setMainIssues, '需要改进的问题'],
                        ['下一步改进动作', improveActions, setImproveActions, '具体可执行的改进计划'],
                      ]
                      return feedbackItems.map(([label, val, setter, ph]) => (
                        <div key={label}>
                          <label className="text-[11px] font-medium text-slate-500 mb-1 block">
                            {label}
                          </label>
                          <textarea
                            value={val || ''}
                            onChange={e => setter(e.target.value)}
                            placeholder={ph}
                            rows={2}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none resize-none"
                          />
                        </div>
                      ))
                    })()}
                  </div>
              </div>
            </div>
          )}
        </div>
        )}

        {/* 模块4：补充资料 / 其他信息（仅专业模式显示） */}
        {reviewMode === 'pro' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => toggleModule('supplementary')}
            className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center">
                <FileText size={16} className="text-slate-500"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-slate-700">补充资料 / 其他信息</h3>
                <p className="text-[11px] text-slate-400">文件上传、补充备注等辅助信息</p>
              </div>
            </div>
            {isModuleCollapsed('supplementary') ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
          </button>

          {!isModuleCollapsed('supplementary') && (
            <div className="px-5 pb-5 border-t border-slate-100 pt-4 space-y-4">
              {/* 文件上传 */}
              <div>
                <h4 className="text-[12px] font-semibold text-slate-600 mb-3 flex items-center gap-1">
                  <Upload size={14} className="text-blue-500"/> 上传文件
                </h4>
                {!fileUpload ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/30 transition-all"
                  >
                    <Upload size={32} className="mx-auto text-slate-300" />
                    <p className="mt-2 text-sm text-slate-500">点击上传活动方案或执行总结文件</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">支持 .docx / .txt / .md</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className={`relative bg-white rounded-xl border p-4 ${
                      fileUpload.status === 'parsed' ? 'border-emerald-200' :
                      fileUpload.status === 'error' ? 'border-rose-200' : 'border-orange-200'
                    }`}>
                      <button
                        onClick={() => setFileUpload(null)}
                        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-xs cursor-pointer hover:bg-red-50 hover:text-red-500"
                      >
                        x
                      </button>
                      <div className="flex items-start gap-3 pr-6">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          fileUpload.status === 'parsed' ? 'bg-emerald-100' :
                          fileUpload.status === 'error' ? 'bg-rose-100' : 'bg-orange-100'
                        }`}>
                          <FileUp size={18} className={
                            fileUpload.status === 'parsed' ? 'text-emerald-500' :
                            fileUpload.status === 'error' ? 'text-rose-500' : 'text-orange-500'
                          }/>
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-semibold truncate">{fileUpload.name}</p>
                          <div className="flex items-center gap-2 mt-1">
                            {fileUpload.status === 'uploading' && (
                              <span className="text-[11px] text-orange-500 flex items-center gap-1">
                                <Loader2 size={12} className="animate-spin"/> 上传中...
                              </span>
                            )}
                            {fileUpload.status === 'parsing' && (
                              <span className="text-[11px] text-blue-500 flex items-center gap-1">
                                <Loader2 size={12} className="animate-spin"/> 解析中...
                              </span>
                            )}
                            {fileUpload.status === 'parsed' && (
                              <span className="text-[11px] text-emerald-500 flex items-center gap-1">
                                <CheckCircle2 size={12}/> 解析完成
                              </span>
                            )}
                          </div>
                          {fileUpload.status === 'parsed' && fileUpload.parsed_fields.length > 0 && (
                            <div className="mt-2">
                              <p className="text-[10px] text-slate-500 mb-1">识别出的字段：</p>
                              <div className="flex flex-wrap gap-1">
                                {fileUpload.parsed_fields.map(fk => (
                                  <span key={fk} className="px-2 py-0.5 bg-blue-50 text-blue-600 text-[10px] rounded-full flex items-center gap-1">
                                    <CheckCircle2 size={10}/> {fk === 'activity_name' ? '活动名称' : fk === 'objective' ? '活动目标' : fk === 'original_budget' ? '预算' : fk}
                                    <span className="text-[9px] opacity-60">(来自文件)</span>
                                  </span>
                                ))}
                              </div>
                              <button
                                onClick={scrollToActivityInfo}
                                className="mt-2 px-3 py-1.5 rounded-lg bg-violet-500 text-white text-[11px] font-medium hover:bg-violet-600 transition-all cursor-pointer"
                              >
                                去确认/修改活动信息 ↓
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,.txt,.md"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>

              {/* 补充备注 */}
              <div>
                <h4 className="text-[12px] font-semibold text-slate-600 mb-3 flex items-center gap-1">
                  <FileText size={14} className="text-slate-500"/> 补充备注
                </h4>
                <textarea
                  value={supplementaryNotes}
                  onChange={e => setSupplementaryNotes(e.target.value)}
                  placeholder="其他需要说明的情况..."
                  rows={2}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none resize-none"
                />
              </div>
            </div>
          )}
        </div>
        )}

        {/* 快速模式：补充点评（替代专业模块） */}
        {reviewMode === 'quick' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/20 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-amber-100">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                <Sparkles size={16} className="text-amber-600"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-amber-800">快速点评</h3>
                <p className="text-[11px] text-amber-500">用两三句话快速概括本次活动感受</p>
              </div>
            </div>
          </div>
          <div className="px-5 pb-5 pt-4 space-y-3">
            <div>
              <label className="text-[11px] font-medium text-slate-500 mb-1 block">
                一句话整体评价
              </label>
              <textarea
                value={positiveFb || ''}
                onChange={e => setPositiveFb(e.target.value)}
                placeholder="用一句话概括你对这次活动的整体感受..."
                rows={2}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none resize-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-slate-500 mb-1 block">
                  最大亮点
                </label>
                <textarea
                  value={highlights || ''}
                  onChange={e => setHighlights(e.target.value)}
                  placeholder="本次活动中最成功的地方..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none resize-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-500 mb-1 block">
                  最大问题
                </label>
                <textarea
                  value={mainIssues || ''}
                  onChange={e => setMainIssues(e.target.value)}
                  placeholder="本次活动中最需要改进的问题..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-sm focus:ring-2 outline-none resize-none"
                />
              </div>
            </div>
          </div>
        </div>
        )}

        {/* 模块5：问题归因（仅专业模式显示） */}
        {reviewMode === 'pro' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => toggleModule('attribution')}
            className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-rose-100 flex items-center justify-center">
                <AlertCircle size={16} className="text-rose-600"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-slate-700">问题归因</h3>
                <p className="text-[11px] text-slate-400">分析本次活动中出现问题的根本原因</p>
              </div>
            </div>
            {isModuleCollapsed('attribution') ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
          </button>

          {!isModuleCollapsed('attribution') && (
            <div className="px-5 pb-5 border-t border-slate-100 pt-4 space-y-4">
              {ATTRIBUTION_CATEGORIES.map(cat => {
                const item = attribution[cat.key] || { category: cat.key, tags: [], note: '' }
                return (
                  <div key={cat.key} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-lg">{cat.icon}</span>
                      <span className="text-sm font-semibold text-slate-700">{cat.label}</span>
                    </div>
                    {/* 标签选择 */}
                    <div className="flex flex-wrap gap-2 mb-3">
                      {cat.tags.map(tag => {
                        const isSelected = item.tags.includes(tag)
                        return (
                          <button
                            key={tag}
                            onClick={() => {
                              const newTags = isSelected
                                ? item.tags.filter(t => t !== tag)
                                : [...item.tags, tag]
                              setAttribution(prev => ({
                                ...prev,
                                [cat.key]: { ...item, tags: newTags }
                              }))
                            }}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                              isSelected
                                ? cat.color === 'blue' ? 'bg-blue-500 text-white shadow-md'
                                  : cat.color === 'amber' ? 'bg-amber-500 text-white shadow-md'
                                  : cat.color === 'purple' ? 'bg-purple-500 text-white shadow-md'
                                  : cat.color === 'rose' ? 'bg-rose-500 text-white shadow-md'
                                  : 'bg-teal-500 text-white shadow-md'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            {tag}
                          </button>
                        )
                      })}
                    </div>
                    {/* 补充说明 */}
                    <input
                      type="text"
                      value={item.note}
                      onChange={e => setAttribution(prev => ({
                        ...prev,
                        [cat.key]: { ...item, note: e.target.value }
                      }))}
                      placeholder="补充说明（可选）"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 text-sm focus:bg-white focus:ring-2 outline-none"
                    />
                  </div>
                )
              })}
              <div className="mt-2">
                <textarea
                  value={attributionExtra}
                  onChange={e => setAttributionExtra(e.target.value)}
                  placeholder="如以上分类中没有你想要的问题，可在此补充..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/50 text-xs focus:ring-2 outline-none resize-none"
                />
              </div>
            </div>
          )}
        </div>
        )}

        {/* 模块6：下次优化计划（仅专业模式显示） */}
        {reviewMode === 'pro' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => toggleModule('optimization')}
            className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                <Target size={16} className="text-emerald-600"/>
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-slate-700">下次优化计划</h3>
                <p className="text-[11px] text-slate-400">记录下次活动的改进方向和具体措施</p>
              </div>
            </div>
            {isModuleCollapsed('optimization') ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
          </button>

          {!isModuleCollapsed('optimization') && (
            <div className="px-5 pb-5 border-t border-slate-100 pt-4">
              {/* 添加优化项按钮 */}
              <div className="flex items-center justify-between mb-3">
                <p className="text-[11px] text-slate-400">支持录入多条优化计划，便于后续跟踪执行</p>
                <button
                  onClick={() => {
                    _optCounter++
                    const newItem: OptimizationItem = {
                      id: `opt_${Date.now()}`,
                      keep: '',
                      problem: '',
                      action: '',
                      priority: 'medium',
                      metric: '',
                    }
                    setOptimizationItems(prev => [...prev, newItem])
                  }}
                  className="px-3 py-1.5 rounded-lg border border-dashed border-emerald-300 text-emerald-600 text-xs font-medium hover:bg-emerald-50 cursor-pointer transition-all flex items-center gap-1"
                >
                  <Plus size={12}/> 添加优化项
                </button>
              </div>

              {optimizationItems.length > 0 && (
                <div className="space-y-3">
                  {optimizationItems.map((item, idx) => (
                    <div key={item.id} className="relative rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                      <button
                        onClick={() => setOptimizationItems(prev => prev.filter(o => o.id !== item.id))}
                        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-xs cursor-pointer hover:bg-red-50 hover:text-red-500"
                      >
                        x
                      </button>
                      <div className="flex items-center gap-2 mb-3 pr-6">
                        <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 text-xs font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-semibold text-slate-700">优化项 {idx + 1}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">继续保留的做法</label>
                          <input
                            type="text"
                            value={item.keep}
                            onChange={e => setOptimizationItems(prev => prev.map(o => o.id === item.id ? { ...o, keep: e.target.value } : o))}
                            placeholder="如：嘉宾互动环节"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">必须改进的问题</label>
                          <input
                            type="text"
                            value={item.problem}
                            onChange={e => setOptimizationItems(prev => prev.map(o => o.id === item.id ? { ...o, problem: e.target.value } : o))}
                            placeholder="如：到场率偏低"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="text-[10px] text-slate-400 mb-0.5 block">优化动作</label>
                          <input
                            type="text"
                            value={item.action}
                            onChange={e => setOptimizationItems(prev => prev.map(o => o.id === item.id ? { ...o, action: e.target.value } : o))}
                            placeholder="具体可执行的改进步骤"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">优先级</label>
                          <select
                            value={item.priority}
                            onChange={e => setOptimizationItems(prev => prev.map(o => o.id === item.id ? { ...o, priority: e.target.value as 'high' | 'medium' | 'low' } : o))}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none"
                          >
                            <option value="high">高 - 必须优先处理</option>
                            <option value="medium">中 - 计划内优化</option>
                            <option value="low">低 - 可延后处理</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">验证指标</label>
                          <input
                            type="text"
                            value={item.metric}
                            onChange={e => setOptimizationItems(prev => prev.map(o => o.id === item.id ? { ...o, metric: e.target.value } : o))}
                            placeholder="如：到场率提升至60%"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* 复盘准备度 */}
        {(() => {
          // 计算准备度
          const hasCoreData = comparisonRows.some(r => r.rate !== null)
          const hasActivityName = !!universalData.activity_name?.trim()
          const hasObjective = !!universalData.objective?.trim()
          const hasFeedback = satOverall !== null || positiveFb.trim() || highlights.trim()
          const hasAttribution = Object.values(attribution).some(item => item.tags.length > 0)
          const hasOptimization = optimizationItems.length > 0

          let level: 'basic' | 'suggested' | 'high' = 'basic'
          const suggestions: string[] = []

          if (hasCoreData && hasActivityName && hasObjective) {
            level = 'basic'
            if (hasFeedback) {
              level = 'suggested'
              if (hasAttribution || hasOptimization) {
                level = 'high'
              }
            }
          }

          if (!hasActivityName) suggestions.push('活动名称')
          if (!hasObjective) suggestions.push('活动目标')
          if (!hasCoreData) suggestions.push('关键结果数据')
          if (!hasFeedback) suggestions.push('用户反馈')
          if (!hasAttribution) suggestions.push('问题归因')
          if (!hasOptimization) suggestions.push('下次优化动作')

          const levelConfig = {
            basic: { label: '基础可生成', color: 'amber', desc: '已填写核心数据，可生成基础复盘报告' },
            suggested: { label: '建议补充', color: 'blue', desc: '数据较完整，建议补充以下项提升质量' },
            high: { label: '高质量复盘', color: 'emerald', desc: '数据完整，可生成全面深入的复盘报告' },
          }
          const cfg = levelConfig[level]

          return (
            <div className={`rounded-xl border p-5 bg-${cfg.color}-50/40 border-${cfg.color}-200`}>
              <div className="flex items-center gap-4 mb-4">
                <div className={`w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold ${
                  cfg.color === 'emerald' ? 'bg-emerald-100 text-emerald-600' :
                  cfg.color === 'blue' ? 'bg-blue-100 text-blue-600' :
                  'bg-amber-100 text-amber-600'
                }`}>
                  {cfg.color === 'emerald' ? '✓' : cfg.color === 'blue' ? '☆' : '!'}
                </div>
                <div className="flex-1">
                  <p className={`text-[14px] font-bold ${
                    cfg.color === 'emerald' ? 'text-emerald-700' :
                    cfg.color === 'blue' ? 'text-blue-700' :
                    'text-amber-700'
                  }`}>复盘准备度：{cfg.label}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{cfg.desc}</p>
                </div>
              </div>

              {suggestions.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-2">最值得补充的内容</p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.slice(0, 4).map(s => (
                      <span key={s} className="px-3 py-1 rounded-full bg-white/80 text-[11px] text-slate-600 border border-slate-200">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-3">
                <AlertCircle size={11}/> 准备度越高，AI生成的复盘报告越全面、越有参考价值
              </p>
            </div>
          )
        })()}

        {/* AI追问对话面板 */}
        {askOpen && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/20 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-emerald-50/60">
              <div className="flex items-center gap-2">
                <MessageCircle size={16} className="text-emerald-500" />
                <h3 className="text-sm font-bold text-emerald-700">AI 追问对话</h3>
              </div>
              <button
                onClick={() => setAskOpen(false)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-5 py-4 max-h-72 overflow-y-auto space-y-3">
              {askMessages.map((msg, idx) => (
                <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    msg.role === 'ai'
                      ? 'bg-white border border-emerald-100 text-slate-700 rounded-tl-sm'
                      : 'bg-emerald-500 text-white rounded-tr-sm'
                  }`}>
                    {msg.content}
                  </div>
                </div>
              ))}
              {askLoading && (
                <div className="flex justify-start">
                  <div className="bg-white border border-emerald-100 px-4 py-2.5 rounded-2xl rounded-tl-sm">
                    <div className="flex items-center gap-1.5 text-sm text-slate-400">
                      <Loader2 size={14} className="animate-spin" />
                      AI 正在思考...
                    </div>
                  </div>
                </div>
              )}
              <div ref={askEndRef} />
            </div>
            <div className="px-5 pb-4 flex gap-2">
              <input
                type="text"
                value={askInput}
                onChange={e => setAskInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !askLoading && askInput.trim()) { e.preventDefault(); handleAskContinue() } }}
                placeholder={askLoading ? 'AI 正在思考...' : '输入你的回答，按回车继续追问...'}
                disabled={askLoading}
                className="flex-1 px-4 py-2.5 rounded-xl border border-emerald-200 bg-white text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 outline-none transition-all disabled:opacity-50"
              />
              <button
                onClick={handleAskContinue}
                disabled={askLoading || !askInput.trim()}
                className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-1.5 ${
                  askLoading || !askInput.trim()
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-md'
                }`}
              >
                <Send size={14} />
                继续追问
              </button>
            </div>
          </div>
        )}

        {/* 生成按钮 + AI追问按钮 */}
        <div className="flex gap-3">
          <button
            onClick={handleAskAI}
            disabled={askLoading || loading}
            className={`flex-1 py-4 rounded-2xl font-bold text-base shadow-lg transition-all duration-300 cursor-pointer flex items-center justify-center gap-2 ${
              askLoading
                ? 'bg-slate-300 text-white cursor-wait'
                : 'bg-white border-2 border-emerald-300 text-emerald-600 hover:bg-emerald-50 hover:border-emerald-400 shadow-sm'
            }`}
          >
            {askLoading ? <Loader2 size={18} className="animate-spin" /> : <MessageCircle size={18} />}
            {askLoading ? '追问中...' : 'AI追问'}
          </button>
          <button
            onClick={handleGenerate}
            disabled={loading}
            className={`flex-[2] py-4 rounded-2xl font-bold text-base shadow-lg transition-all duration-300 cursor-pointer ${
              loading
                ? 'bg-slate-300 text-white cursor-wait'
                : 'bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 text-white hover:shadow-xl active:scale-[0.98]'
            }`}
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 size={20} className="animate-spin"/> AI 分析中...
              </span>
            ) : reviewMode === 'quick' ? (
              <span className="flex items-center justify-center gap-2">
                <ClipboardList size={18}/> 立即生成简版复盘
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <ClipboardList size={18}/> 生成复盘报告
              </span>
            )}
          </button>
        </div>
      </div>
    )
  }


  // ==================== 主渲染 ====================
  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-8">
      <div className="text-center pt-2 pb-2">
        <h1 className="text-3xl font-bold bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 bg-clip-text text-transparent">
          活动复盘分析
        </h1>
        <p className="text-slate-500 mt-1 text-sm">
          填入执行数据和反馈 {'->'} AI生成专业复盘报告
        </p>
      </div>

      {renderSourceSelector()}

      {/* 模式切换 */}
      <div className="flex items-center justify-center gap-2">
        <button
          onClick={() => setReviewMode('quick')}
          className={`px-5 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
            reviewMode === 'quick'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md'
              : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300 hover:text-slate-700'
          }`}
        >
          快速复盘
        </button>
        <button
          onClick={() => setReviewMode('pro')}
          className={`px-5 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
            reviewMode === 'pro'
              ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md'
              : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300 hover:text-slate-700'
          }`}
        >
          专业复盘
        </button>
      </div>

      {typeConfig && renderMainForm()}

      <StreamingOutput content={output} isLoading={loading} />
    </div>
  )
}


// ==================== 导出 ====================

export default ReviewPage
