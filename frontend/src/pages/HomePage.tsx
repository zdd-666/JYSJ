import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import {
  Send, Loader2, Target, Users, Wallet, Calendar, MapPin,
  FileText, Lightbulb, AlertTriangle, CheckSquare, Sparkles,
  ChevronDown, ChevronRight, Settings, Package, Shield, Ban, BarChart3,
  TrendingUp, UserCheck, Layers, FileOutput, Info, CircleDot,
  ArrowUp, CheckCircle2, AlertCircle, X, MessageCircle
} from 'lucide-react'
import { ActivityTypeValue } from '../types'
import { fetchStream, apiPost } from '../api/client'
import StreamingOutput from '../components/StreamingOutput'


// ==================== 类型定义 ====================

interface PlanFieldDef {
  key: string; label: string; placeholder: string; unit: string;
  field_type: string; options: string[]; required: boolean; default_value: any; group: string;
}

interface PlanTypeConfig {
  activity_type: string; type_label: string; extra_fields: PlanFieldDef[];
}


const STYLE_OPTIONS = [
  '正式商务', '轻松活泼', '科技感', '高端奢华',
  '亲民接地气', '创意新颖', '互动性强', '内容深度优先',
]

const OUTPUT_OPTIONS = [
  '完整方案文档', '预算明细表', '流程时间线', '推广策略',
  '风险预案', '效果评估指标', '物料清单', '话术脚本',
]

const BUDGET_FLEX_OPTIONS = [
  { value: 'strict', label: '严格不能超支' },
  { value: 'flexible_10%', label: '可上下浮动10%' },
  { value: 'flexible_adaptive', label: '可根据效果适当增加' },
]

const BUDGET_PRIORITY_OPTIONS = [
  '场地体验优先', '嘉宾内容优先', '宣传投放优先',
  '礼品物料优先', '销售转化优先', '控制总成本',
]

const AUDIENCE_IDENTITY_MAP: Record<string, string[]> = {
  '通用': ['企业客户', '个人消费者', '合作伙伴', '内部员工', '媒体记者', '社区成员'],
}

const AUDIENCE_NEEDS_OPTIONS = [
  '降本增效', '拓展人脉/资源', '学习新知/技能', '寻找合作机会',
  '产品采购/选型', '品牌曝光/营销', '娱乐休闲体验', '解决具体业务痛点',
]

const AUDIENCE_SOURCE_OPTIONS = [
  '自有私域社群', '老客户推荐', '付费广告投放', 'SEO/内容引流',
  '合作伙伴转介绍', '线下地推', '电话/短信邀约', '行业活动获客',
]

const RESOURCE_OPTIONS = [
  '销售团队可配合', '私域社群基础(>500人)', '老客户名单(>200条)',
  '设计物料支持', '视频/摄影支持', '外部合作渠道/KOL资源',
  '现成场地资源', '嘉宾/讲师资源', '礼品/赞助商资源', '预算充足无压力',
]

const OUTPUT_DEPTH_OPTIONS = [
  { value: 'brief', label: '简版 — 核心框架+关键数据 (~3000字)' },
  { value: 'standard', label: '标准 — 完整方案+详细执行表 (~6000字)' },
  { value: 'professional', label: '专业 — 全案深度+多场景预案+SOP (~10000字)' },
]

const OUTPUT_FORMAT_OPTIONS = [
  { value: 'formal', label: '正式方案文档(Word风格)' },
  { value: 'checklist', label: '清单式执行版(行动项+负责人+时间线)' },
  { value: 'ppt', label: 'PPT提纲风格(要点化+视觉结构)' },
  { value: 'table', label: '表格化结构(大量数据表格+对比分析)' },
]


const OBJECTIVE_METRICS_CONFIG: Record<string, PlanFieldDef[]> = {
  '通用': [],
}

const FUNNEL_CONFIG: Record<string, PlanFieldDef[]> = {
  '通用': [],
}


// 类型专属字段配置（通用模板无额外字段）
const DEFAULT_TYPE_CONFIGS: PlanTypeConfig[] = [
  { activity_type: '通用', type_label: '通用模板', extra_fields: [] },
]





// ==================== 主组件 ====================

const HomePage: React.FC = () => {
  // ---- 状态 ----
  const selectedType: ActivityTypeValue = '通用'

  const [form, setForm] = useState<Record<string, any>>({
    activity_name: '',
    activity_theme: '',
    objective_desc: '',
    objective_metrics: {},
    activity_background: '',
    budget: '50000',
    budget_flexibility: '',
    budget_priority: [] as string[],
    budget_priority_extra: '',
    funnel_data: {},
    target_audience_identity: [] as string[],
    target_audience_identity_extra: '',
    target_audience_region: '',
    target_audience_needs: [] as string[],
    target_audience_needs_extra: '',
    target_audience_source: [] as string[],
    target_audience_source_extra: '',
    target_audience_extra: '',
    activity_time: '',
    location: '',
    available_resources: [] as string[],
    style_preferences: [] as string[],
    style_preferences_extra: '',
    avoid_directions: '',
    reference_style: '',
    hard_constraints: '',
    soft_constraints: '',
    output_preferences: [] as string[],
    output_preferences_extra: '',
    output_depth: '',
    output_format: '',
  })

  const [output, setOutput] = useState('')
  const [loading, setLoading] = useState(false)
  const [planId, setPlanId] = useState('')

  // ---- 智能解析状态 ----
  const [parseText, setParseText] = useState('')
  const [parseLoading, setParseLoading] = useState(false)
  const [parseResult, setParseResult] = useState<{success: boolean; fields: Record<string, any>; count: number} | null>(null)

  // ---- AI追问状态 ----
  const [askOpen, setAskOpen] = useState(false)
  const [askMessages, setAskMessages] = useState<{role: 'ai'|'user'; content: string}[]>([])
  const [askInput, setAskInput] = useState('')
  const [askLoading, setAskLoading] = useState(false)
  const askEndRef = useRef<HTMLDivElement>(null)

  // ---- 模块折叠状态（basic和scale默认展开，其他默认收起） ----
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    new Set(['audience', 'preference', 'constraints', 'output'])
  )
  const toggleSection = useCallback((key: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }, [])


  // ---- 计算属性 ----
  const currentMetricsFields = useMemo(() => OBJECTIVE_METRICS_CONFIG[selectedType] || [], [selectedType])
  const currentFunnelFields = useMemo(() => FUNNEL_CONFIG[selectedType] || [], [selectedType])

  const hasMetrics = currentMetricsFields.length > 0
  const hasFunnel = currentFunnelFields.length > 0


  // ---- 辅助方法 ----
  const updateField = useCallback((field: string, value: any) => {
    setForm(p => ({ ...p, [field]: value }))
  }, [])

  const toggleMultiSelect = useCallback((field: string, val: string) => {
    setForm(p => {
      const arr = p[field] as string[] || []
      return arr.includes(val) ? { ...p, [field]: arr.filter(v => v !== val) } : { ...p, [field]: [...arr, val] }
    })
  }, [])


  // ---- 生成准备度 ----
  const readinessInfo = useMemo(() => {
    let score = 0
    let maxScore = 100
    const suggestions: string[] = []
    const completed: string[] = []

    // 核心字段（60分）
    if (form.activity_name?.trim()) { score += 20; completed.push('活动名称') } else { suggestions.push('给活动起个名字吧') }
    if (form.objective_desc?.trim()) { score += 25; completed.push('目标描述') } else { suggestions.push('告诉我你想通过活动达成什么') }
    if (form.budget && Number(form.budget) > 0) { score += 15; completed.push('预算金额') } else { suggestions.push('告诉我你的预算范围') }

    // 加分项（40分）
    if (hasMetrics && Object.values(form.objective_metrics || {}).some(v => v)) { score += 10; completed.push('目标指标') } else { suggestions.push('设定目标指标会让方案更精准') }
    if (hasFunnel && Object.values(form.funnel_data || {}).some(v => v)) { score += 8; completed.push('人数漏斗') }
    if (form.target_audience_identity?.length) { score += 8; completed.push('用户画像') } else { suggestions.push('选一下目标人群，AI会更懂你的用户') }
    if (form.available_resources?.length) { score += 7; completed.push('可用资源') } else { suggestions.push('勾选可用资源，方案会更落地') }
    if (form.activity_time?.trim()) { score += 4; completed.push('活动时间') }
    if (form.location?.trim()) { score += 3; completed.push('活动地点') }

    const level = score >= 80 ? 'excellent' : score >= 50 ? 'good' : score >= 30 ? 'basic' : 'empty'

    return { score, level, suggestions, completed, maxScore }
  }, [form, hasMetrics, hasFunnel])


  // ---- 一键应用推荐 ----
  const applyRecommended = useCallback(() => {
    setForm(p => ({
      ...p,
      target_audience_identity: ['企业客户', '合作伙伴'],
      available_resources: ['预算充足无压力'],
      output_depth: 'standard',
      output_format: 'formal',
    }))
  }, [])

  // ---- AI追问 ----
  const buildFormData = useCallback(() => ({
    activity_name: form.activity_name,
    activity_theme: form.activity_theme,
    objective_desc: form.objective_desc,
    activity_background: form.activity_background,
    budget: form.budget,
    budget_flexibility: form.budget_flexibility,
    budget_priority: form.budget_priority,
    target_audience_identity: form.target_audience_identity,
    target_audience_needs: form.target_audience_needs,
    target_audience_source: form.target_audience_source,
    activity_time: form.activity_time,
    location: form.location,
    available_resources: form.available_resources,
    style_preferences: form.style_preferences,
    avoid_directions: form.avoid_directions,
    hard_constraints: form.hard_constraints,
    soft_constraints: form.soft_constraints,
    output_preferences: form.output_preferences,
    output_depth: form.output_depth,
  }), [form])

  const buildChatHistory = useCallback(() => {
    return askMessages.map(m => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.content,
    }))
  }, [askMessages])

  const handleAskAI = useCallback(async () => {
    if (!form.activity_name?.trim() && !form.objective_desc?.trim()) {
      alert('请至少填写活动名称或目标描述后再追问')
      return
    }
    setAskOpen(true)
    setAskLoading(true)
    try {
      const res = await apiPost<{question: string}>('/plan/ask', {
        form_data: buildFormData(),
        chat_history: [],
      })
      setAskMessages([{ role: 'ai', content: res.question }])
    } catch {
      setAskMessages([{ role: 'ai', content: '追问生成失败，请重试' }])
    }
    setAskLoading(false)
  }, [buildFormData])

  const handleAskContinue = useCallback(async () => {
    if (!askInput.trim()) return
    const userMsg = askInput.trim()
    setAskMessages(prev => [...prev, { role: 'user', content: userMsg }])
    setAskInput('')
    setAskLoading(true)
    try {
      const history = buildChatHistory()
      history.push({ role: 'user', content: userMsg })
      const res = await apiPost<{question: string}>('/plan/ask', {
        form_data: buildFormData(),
        chat_history: history,
      })
      setAskMessages(prev => [...prev, { role: 'ai', content: res.question }])
    } catch {
      setAskMessages(prev => [...prev, { role: 'ai', content: '追问生成失败，请重试' }])
    }
    setAskLoading(false)
  }, [askInput, buildChatHistory, buildFormData])

  // 自动滚动追问面板到底部
  useEffect(() => {
    askEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [askMessages])

  // ---- 智能解析 ----
  const handleParseText = async () => {
    if (!parseText.trim()) {
      alert('请输入需要解析的文本内容')
      return
    }
    setParseLoading(true)
    setParseResult(null)
    try {
      const res = await apiPost<any>('/plan/parse-text', { content: parseText })
      if (res.success && res.parsed_fields) {
        const fields = res.parsed_fields
        const filledCount = Object.keys(fields).length
        
        // 自动填充表单
        setForm(prev => {
          const next = { ...prev }
          for (const [key, value] of Object.entries(fields)) {
            if (value !== null && value !== undefined && value !== '') {
              if (key === 'budget' && typeof value === 'number') {
                next[key] = String(value)
              } else if (Array.isArray(value)) {
                next[key] = value
              } else {
                next[key] = String(value)
              }
            }
          }
          return next
        })
        
        setParseResult({ success: true, fields, count: filledCount })
      } else {
        setParseResult({ success: false, fields: {}, count: 0 })
        alert(res.error || '解析失败，请重试')
      }
    } catch (err: any) {
      setParseResult({ success: false, fields: {}, count: 0 })
      alert(`解析失败: ${err.message}`)
    }
    setParseLoading(false)
  }

  // ---- 提交生成 ----
  const handleGenerate = async () => {
    if (!form.activity_name?.trim() || !form.objective_desc?.trim()) {
      alert('请至少填写：活动名称、目标描述')
      return
    }

    if (typeof fetchStream !== 'function') {
      setOutput(p => p + '\n\n错误：请刷新页面后重试 (Ctrl+Shift+R)')
      setLoading(false)
      return
    }

    setLoading(true); setOutput(''); setPlanId('')

    const typeSpecificData: Record<string, any> = {}

    try {
      await fetchStream('/plan/generate', {
        activity_type: selectedType,
        activity_name: form.activity_name,
        activity_theme: form.activity_theme || '',
        objective_desc: form.objective_desc,
        objective_metrics: form.objective_metrics || {},
        activity_background: form.activity_background || '',
        budget: Number(form.budget),
        budget_flexibility: form.budget_flexibility || '',
        budget_priority: form.budget_priority || [],
        budget_priority_extra: form.budget_priority_extra || '',
        funnel_data: form.funnel_data || {},
        audience_identity: form.target_audience_identity || [],
        audience_identity_extra: form.target_audience_identity_extra || '',
        audience_region: form.target_audience_region || '',
        audience_needs: form.target_audience_needs || [],
        audience_needs_extra: form.target_audience_needs_extra || '',
        audience_source: form.target_audience_source || [],
        audience_source_extra: form.target_audience_source_extra || '',
        audience_extra: form.target_audience_extra || '',
        activity_time: form.activity_time || '',
        location: form.location || '',
        available_resources: form.available_resources || [],
        style_preferences: form.style_preferences || [],
        style_preferences_extra: form.style_preferences_extra || '',
        avoid_directions: form.avoid_directions || '',
        reference_style: form.reference_style || '',
        hard_constraints: form.hard_constraints || '',
        soft_constraints: form.soft_constraints || '',
        output_preferences: form.output_preferences || [],
        output_preferences_extra: form.output_preferences_extra || '',
        output_depth: form.output_depth || '',
        type_specific_data: typeSpecificData,
        ask_history: askMessages.length > 0
          ? askMessages.map(m => `${m.role === 'ai' ? 'AI' : '用户'}: ${m.content}`).join('\n')
          : '',
      },
        (t) => setOutput(p => p + t),
        (r) => { if (r.plan_id) setPlanId(r.plan_id); setLoading(false) },
        (e) => { setOutput(p => p + `\n\n生成失败: ${e}`); setLoading(false) }
      )
    } catch (err) {
      setOutput(p => p + `\n\n发生错误: ${err}`)
      setLoading(false)
    }
  }


  // ==================== 渲染组件 ====================

  const renderField = (label: string, req: boolean, fk: string, ph: string, ft: 'text'|'textarea'|'number' = 'text') => (
    <label className="block">
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">
        {label} {req ? <span className="text-rose-400">*</span> : <span className="text-slate-300 text-xs">(选填)</span>}
      </span>
      {ft === 'textarea' ? (
        <textarea value={form[fk]||''} onChange={e=>updateField(fk,e.target.value)} placeholder={ph} rows={3}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 outline-none transition-all resize-none" />
      ) : (
        <input type={ft} value={form[fk]||''} onChange={e=>updateField(fk,e.target.value)} placeholder={ph}
          className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 outline-none transition-all ${ft==='number'?'[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none':''}`} />
        )}
    </label>
  )

  const renderTagGroup = (label: string, fk: string, opts: string[], subLabel?: string) => (
    <div>
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">
        {label}
        <span className="text-slate-300 text-xs">(多选)</span>
        {subLabel && <span className="text-[10px] ml-1">{subLabel}</span>}
      </span>
      <div className="flex flex-wrap gap-2">
        {opts.map(opt => {
          const sel = (form[fk] as string[]||[]).includes(opt)
          return (<button key={opt} onClick={()=>toggleMultiSelect(fk,opt)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${sel?'bg-indigo-500 text-white shadow-md shadow-indigo-200':'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
            {opt}</button>)
        })}
      </div>
    </div>
  )

  const renderDynamicField = (fdef: PlanFieldDef): React.ReactNode => {
    const cv = form[fdef.key]
    switch (fdef.field_type) {
      case 'select':
        return (<label key={fdef.key} className="block">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">
            {fdef.label} {fdef.required&&<span className="text-rose-400">*</span>}
            {!fdef.required&&<span className="text-slate-300 text-xs">(选填)</span>}
            <span className="text-[10px] text-slate-400 ml-1">（可选择或手动输入）</span>
          </span>
          <div className="relative">
            <input list={`dl-${fdef.key}`} value={(cv as string)||''} onChange={e=>updateField(fdef.key,e.target.value)} placeholder={`-- 请选择或输入${fdef.label} --`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 outline-none transition-all" />
            <datalist id={`dl-${fdef.key}`}>{fdef.options.map(o=><option key={o} value={o}/>)}</datalist>
          </div>
        </label>)
      case 'checkbox':
        return (<div key={fdef.key}>
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">{fdef.label}</span>
          <div className="flex gap-3">{fdef.options.map(opt=>(
            <label key={opt} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg border-2 cursor-pointer transition-all text-sm ${cv===opt?'border-blue-500 bg-blue-50 text-blue-700 font-medium':'border-slate-200 bg-white text-slate-500 hover:border-slate-300'}`}>
              <input type="radio" name={fdef.key} value={opt} checked={cv===opt} onChange={()=>updateField(fdef.key,opt)} className="sr-only" />{opt}
            </label>
          ))}</div>
        </div>)
      case 'textarea':
        return (<label key={fdef.key} className="block">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">{fdef.label} {fdef.required&&<span className="text-rose-400">*</span>}</span>
          <textarea value={(cv as string)||''} onChange={e=>updateField(fdef.key,e.target.value)} placeholder={fdef.placeholder} rows={3}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 outline-none transition-all resize-none" />
        </label>)
      case 'number':
        return (<label key={fdef.key} className="block relative">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">{fdef.label} {fdef.unit&&`(${fdef.unit})`}</span>
          <input type="number" value={(cv as string)||''} onChange={e=>updateField(fdef.key,e.target.value)} placeholder={fdef.placeholder}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 outline-none transition-all [appearance:textfield]" />
          {fdef.unit && <span className="absolute right-3 top-[34px] text-xs text-slate-400">{fdef.unit}</span>}
        </label>)
      default:
        return <React.Fragment key={fdef.key}>{renderField(fdef.label, fdef.required, fdef.key, fdef.placeholder, fdef.field_type as any)}</React.Fragment>
    }
  }

  const renderSection = (secKey: string) => {
    if (secKey === 'type_specific') return null

    const sectionMap: Record<string, { title: string; subtitle: string; icon: React.ElementType; color: string }> = {
      basic: { title: '基础信息', subtitle: '活动名称、核心目标与背景', icon: Target, color: 'indigo' },
      scale: { title: '规模 & 资源', subtitle: '预算、人数漏斗、可用资源配置', icon: Wallet, color: 'emerald' },
      audience: { title: '目标人群画像', subtitle: '精准定位参与者特征与需求', icon: UserCheck, color: 'sky' },
      preference: { title: '偏好 & 约束', subtitle: '期望风格、反向约束、参考案例', icon: Lightbulb, color: 'amber' },
      constraints: { title: '限制条件', subtitle: '硬限制(必须满足) & 软限制(尽量满足)', icon: AlertTriangle, color: 'rose' },
      output: { title: '期望输出', subtitle: '输出深度、格式、重点内容', icon: FileOutput, color: 'violet' },
    }

    const sec = sectionMap[secKey]
    if (!sec) return null

    const SecIcon = sec.icon
    const isCollapsed = collapsedSections.has(secKey)

    return (
      <div key={secKey} className="rounded-2xl border shadow-sm overflow-hidden transition-all border-slate-200/80 bg-white">
        <button
          onClick={() => toggleSection(secKey)}
          className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center bg-${sec.color}-100`}>
              <SecIcon size={16} className={`text-${sec.color}-600`} />
            </div>
            <div className="text-left">
              <h3 className="text-sm font-bold text-slate-800">{sec.title}</h3>
              <p className="text-[11px] text-slate-400">{sec.subtitle}</p>
            </div>
          </div>
          {isCollapsed ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
        </button>

        {!isCollapsed ? (
        <div className="px-5 pb-5 space-y-4 pt-1 border-t border-slate-100/80">

            {secKey === 'basic' && <>
              {renderField('活动名称', true, 'activity_name', '例：2026春季城市合伙人招商大会')}
              <div className="mt-3">
                {renderField('目标描述', true, 'objective_desc', '用一句话概括本次活动的核心目的和期望成果。例：“在华东区域签约30家优质合作伙伴，完成GMV 500万"', 'textarea')}
              </div>
              {renderField('活动主题', false, 'activity_theme', '一句话点明活动核心亮点，如：新品发布 / 渠道赋能 / 品牌升级')}
              {renderField('活动背景', false, 'activity_background', '发起原因、业务契机、为何现在做...', 'textarea')}
            </>}

            {secKey === 'scale' && <>
              <div className="grid grid-cols-2 gap-4">
                {renderField('总预算(元)', true, 'budget', '', 'number')}
              </div>
              <div>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5">预算弹性</span>
                <div className="flex gap-2">
                  {BUDGET_FLEX_OPTIONS.map(opt => (
                    <label key={opt.value} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg border-2 cursor-pointer transition-all text-sm ${form.budget_flexibility===opt.value?'border-emerald-500 bg-emerald-50 text-emerald-700 font-medium':'border-slate-200 bg-white text-slate-500 hover:border-slate-300'}`}>
                      <input type="radio" name="budget_flex" value={opt.value} checked={form.budget_flexibility===opt.value} onChange={e=>updateField('budget_flexibility',e.target.value)} className="sr-only"/>{opt.label}
                    </label>
                  ))}
                </div>
              </div>
              {renderTagGroup('预算优先方向', 'budget_priority', BUDGET_PRIORITY_OPTIONS, '最多选2-3个')}
              <div className="mt-2">
                {renderField('预算优先补充说明', false, 'budget_priority_extra', '如有其他预算分配重点或说明，可在此补充...')}
              </div>
              {hasFunnel && (
                <div>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold text-slate-700 mb-2">
                    <TrendingUp size={14}/> 人数漏斗规划
                    <span className="font-normal text-slate-400 text-xs">（按{selectedType}类型预设）</span>
                  </span>
                  <div className={`${currentFunnelFields.length<=4?'grid grid-cols-2':'grid grid-cols-3'} gap-3`}>
                    {currentFunnelFields.map(renderDynamicField)}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1"><Info size={11}/> 漏斗数据帮助AI规划更合理的获客策略和资源分配</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4 mt-1">
                {renderField('计划时间', false, 'activity_time', '例：2026年5月中旬')}
                {renderField('地点/平台', false, 'location', '例：上海国贸大酒店3F / 抖音直播间')}
              </div>
            </>}

            {secKey === 'audience' && <>
              {renderTagGroup('用户身份(多选)', 'target_audience_identity', AUDIENCE_IDENTITY_MAP['通用'])}
              <div className="mt-2">
                {renderField('用户身份补充', false, 'target_audience_identity_extra', '如选项中没有，可在此输入自定义用户身份描述...')}
              </div>
              {renderField('地域范围', false, 'target_audience_region', '例：全国一二线城市 / 华东地区 / 本地同城')}
              {renderTagGroup('主要需求(多选)', 'target_audience_needs', AUDIENCE_NEEDS_OPTIONS)}
              <div className="mt-2">
                {renderField('主要需求补充', false, 'target_audience_needs_extra', '如选项中没有，可在此输入自定义需求描述...')}
              </div>
              {renderTagGroup('线索来源渠道(多选)', 'target_audience_source', AUDIENCE_SOURCE_OPTIONS)}
              <div className="mt-2">
                {renderField('线索来源补充', false, 'target_audience_source_extra', '如选项中没有，可在此输入自定义渠道来源...')}
              </div>
              {renderField('补充描述', false, 'target_audience_extra', '补充说明用户的年龄层、消费能力、决策角色等特征', 'textarea')}
            </>}

            {secKey === 'type_specific' && null}

            {secKey === 'preference' && <>
              {renderTagGroup('方案风格偏好', 'style_preferences', STYLE_OPTIONS)}
              <div className="mt-2">
                {renderField('方案风格偏好补充', false, 'style_preferences_extra', '如选项中没有你想要的风格，可在此输入自定义描述...')}
              </div>
              {renderField('不希望采用的方向 / 明确避开的坑', false, 'avoid_directions', '明确告诉AI不要做什么。例：不要过于形式化的流程、不要纯理论堆砌、不要超出预算的豪华布置等', 'textarea')}
              {renderField('参考案例/期望风格', false, 'reference_style', '模仿案例或风格描述', 'textarea')}
            </>}

            {secKey === 'constraints' && <>
              <div className="space-y-4">
                <div className="rounded-xl border border-red-200 bg-red-50/30 p-4">
                  <h4 className="text-[12px] font-bold text-red-600 flex items-center gap-1 mb-2"><Shield size={13}/> 硬限制（必须满足）</h4>
                  {renderField('', false, 'hard_constraints', '不可触碰的红线、合规要求、品牌规范等。如：\n- 预算绝对不能超支\n- 必须经过法务审核话术\n- 不能出现竞品logo', 'textarea')}
                  <p className="text-[10px] text-red-400 flex items-center gap-1 mt-1"><AlertTriangle size={11}/> AI生成时会严格遵守硬限制条件</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/30 p-4">
                  <h4 className="text-[12px] font-bold text-amber-600 flex items-center gap-1 mb-2"><Ban size={13}/> 软限制（尽量满足）</h4>
                  {renderField('', false, 'soft_constraints', '希望遵守但可以灵活调整的条件。如：\n- 尽量控制在工作日\n- 场地尽量选择CBD附近', 'textarea')}
                  <p className="text-[10px] text-amber-500 flex items-center gap-1 mt-1">AI会在可行范围内尽量满足软限制</p>
                </div>
              </div>
            </>}

            {secKey === 'output' && <>
              <div>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5"><Package size={14}/> 可用资源</span>
                <p className="text-[10px] text-slate-400 -mt-1 mb-2">勾选你拥有的资源，帮助AI制定更落地的方案</p>
                <div className="grid grid-cols-2 gap-2">
                  {RESOURCE_OPTIONS.map(res => {
                    const sel = (form.available_resources as string[]||[]).includes(res)
                    return (                    <label key={res} className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-all text-xs ${sel?'border-violet-400 bg-violet-50 text-violet-700':'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                      <input type="checkbox" checked={sel} onChange={() => toggleMultiSelect('available_resources', res)} className="rounded"/> {res}
                    </label>)
                  })}
                </div>
              </div>

              {renderTagGroup('重点输出内容', 'output_preferences', OUTPUT_OPTIONS)}
              <div className="mt-2">
                {renderField('重点输出内容补充', false, 'output_preferences_extra', '如选项中没有你想要的内容，可在此输入自定义描述...')}
              </div>

              <div>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 mb-1.5"><Layers size={14}/> 输出深度</span>
                <div className="space-y-2">
                  {OUTPUT_DEPTH_OPTIONS.map(opt => (
                    <label key={opt.value} className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border-2 cursor-pointer transition-all ${form.output_depth===opt.value?'border-violet-500 bg-violet-50':'border-slate-200 hover:border-slate-300'}`}>
                      <input type="radio" name="outDepth" value={opt.value} checked={form.output_depth===opt.value} onChange={e=>updateField('output_depth',e.target.value)} className="mt-0.5"/>
                      <span className="text-xs text-slate-600">{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </>}

          </div>
        ) : null}
      </div>
    )
  }


  // ==================== 主渲染 ====================
  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-28">
      {/* 页面标题 */}
      <div className="text-center pt-2 pb-2">
        <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-500 bg-clip-text text-transparent">
          AI 活动策划助手
        </h1>
        <p className="text-slate-500 mt-1 text-sm">告诉我你的活动想法，我来帮你生成专业方案</p>
      </div>

      {/* 生成准备度 */}
      <div className={`rounded-xl border p-4 ${
        readinessInfo.level === 'excellent' ? 'border-emerald-200 bg-emerald-50/40' :
        readinessInfo.level === 'good' ? 'border-amber-200 bg-amber-50/40' :
        readinessInfo.level === 'basic' ? 'border-blue-200 bg-blue-50/40' :
        'border-slate-200 bg-slate-50/40'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold ${
            readinessInfo.level === 'excellent' ? 'bg-emerald-100 text-emerald-600' :
            readinessInfo.level === 'good' ? 'bg-amber-100 text-amber-600' :
            readinessInfo.level === 'basic' ? 'bg-blue-100 text-blue-600' :
            'bg-slate-100 text-slate-400'
          }`}>
            {readinessInfo.score}%
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-semibold text-slate-700">
              {readinessInfo.level === 'excellent' && '信息很充分，可以生成高质量方案了'}
              {readinessInfo.level === 'good' && '基本信息已就绪，生成初稿没问题'}
              {readinessInfo.level === 'basic' && '核心信息已填写，可以先生成初稿'}
              {readinessInfo.level === 'empty' && '先告诉我你的活动想法吧'}
            </p>
            {readinessInfo.completed.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {readinessInfo.completed.map(item => (
                  <span key={item} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-600 flex items-center gap-0.5">
                    <CheckCircle2 size={10} /> {item}
                  </span>
                ))}
              </div>
            )}
            {readinessInfo.suggestions.length > 0 && (
              <p className="text-[11px] text-amber-600 mt-1 flex items-center gap-1">
                <AlertCircle size={11} />
                {readinessInfo.suggestions[0]}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 智能解析输入框 */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 to-purple-50/30 overflow-hidden">
        <div className="px-5 py-3 bg-indigo-50/60 border-b border-indigo-100">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-indigo-500" />
            <h3 className="text-sm font-bold text-indigo-700">智能解析</h3>
            <span className="text-[10px] text-indigo-400 ml-1">粘贴活动方案/需求文档，AI自动填充表单</span>
          </div>
        </div>
        <div className="px-5 py-4">
          <textarea
            value={parseText}
            onChange={e => setParseText(e.target.value)}
            placeholder="在此粘贴你的活动方案、需求文档、会议记录等内容...&#10;&#10;例如：&#10;活动名称：2026春季产品发布会&#10;活动时间：5月15日&#10;预算：80000元&#10;目标：吸引200+行业客户到场，现场签约30家合作伙伴&#10;地点：上海浦东嘉里大酒店&#10;目标人群：企业客户、合作伙伴&#10;风格偏好：科技感、高端奢华"
            rows={6}
            className="w-full px-4 py-3 rounded-xl border border-indigo-200 bg-white text-sm focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none transition-all resize-none"
          />
          <div className="flex items-center justify-between mt-3">
            <div className="flex items-center gap-2">
              {parseResult && parseResult.success && (
                <span className="text-xs text-emerald-600 flex items-center gap-1">
                  <CheckCircle2 size={12} /> 已识别 {parseResult.count} 个字段并自动填充
                </span>
              )}
              {parseResult && !parseResult.success && (
                <span className="text-xs text-red-500 flex items-center gap-1">
                  <AlertCircle size={12} /> 解析失败，请检查文本内容
                </span>
              )}
            </div>
            <button
              onClick={handleParseText}
              disabled={parseLoading || !parseText.trim()}
              className={`px-5 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${
                parseLoading || !parseText.trim()
                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  : 'bg-indigo-500 text-white hover:bg-indigo-600 shadow-md shadow-indigo-200'
              }`}
            >
              {parseLoading ? (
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

      {/* 核心模块 */}
      {renderSection('basic')}
      {renderSection('scale')}

      {/* 更多配置模块 */}
      {['audience', 'preference', 'constraints', 'output'].map(secKey => renderSection(secKey))}

      {/* 推荐配置 */}
      {readinessInfo.level === 'basic' && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles size={14} className="text-indigo-500" />
            <span className="text-xs font-semibold text-indigo-600">AI 推荐配置</span>
          </div>
          <p className="text-[11px] text-slate-500 mb-3">
            根据你选择的「{selectedType}」类型，我为你推荐一套常用配置，一键应用后可直接生成
          </p>
          <button
            onClick={applyRecommended}
            className="px-4 py-2 rounded-lg bg-indigo-500 text-white text-xs font-medium hover:bg-indigo-600 transition-colors flex items-center gap-1.5"
          >
            <Sparkles size={12} /> 一键应用推荐配置
          </button>
        </div>
      )}

      {/* AI追问对话面板 */}
      {askOpen && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/20 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 bg-indigo-50/60">
            <div className="flex items-center gap-2">
              <MessageCircle size={16} className="text-indigo-500" />
              <h3 className="text-sm font-bold text-indigo-700">AI 追问对话</h3>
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
                    ? 'bg-white border border-indigo-100 text-slate-700 rounded-tl-sm'
                    : 'bg-indigo-500 text-white rounded-tr-sm'
                }`}>
                  {msg.content}
                </div>
              </div>
            ))}
            {askLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-indigo-100 px-4 py-2.5 rounded-2xl rounded-tl-sm">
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
              className="flex-1 px-4 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none transition-all disabled:opacity-50"
            />
            <button
              onClick={handleAskContinue}
              disabled={askLoading || !askInput.trim()}
              className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-1.5 ${
                askLoading || !askInput.trim()
                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  : 'bg-indigo-500 text-white hover:bg-indigo-600 shadow-md'
              }`}
            >
              <Send size={14} />
              继续追问
            </button>
          </div>
        </div>
      )}

      {/* 流式输出 */}
      <StreamingOutput content={output} isLoading={loading} />

      {/* 方案已保存提示 */}
      {planId && !loading && (
        <div className="text-center py-3">
          <a href="/review" className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-50 text-emerald-600 rounded-xl font-medium text-sm hover:bg-emerald-100 transition-colors">
            方案已保存 → 前往复盘分析
          </a>
        </div>
      )}

      {/* 底部固定操作区 */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-sm border-t border-slate-200 py-3 px-4 z-50">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${
                readinessInfo.level === 'excellent' ? 'bg-emerald-500' :
                readinessInfo.level === 'good' ? 'bg-amber-500' :
                readinessInfo.level === 'basic' ? 'bg-blue-500' : 'bg-slate-300'
              }`} />
              <span className="text-xs text-slate-500 truncate">
                {readinessInfo.level === 'excellent' && '信息充分，可以生成了'}
                {readinessInfo.level === 'good' && '可以生成初稿'}
                {readinessInfo.level === 'basic' && '填写核心信息即可生成'}
                {readinessInfo.level === 'empty' && '请先填写活动名称和目标'}
              </span>
            </div>
          </div>
          <button
            onClick={handleAskAI}
            disabled={askLoading || loading}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
              askLoading
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-white border-2 border-indigo-200 text-indigo-600 hover:bg-indigo-50 hover:border-indigo-300 shadow-sm'
            }`}
          >
            {askLoading ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />}
            {askLoading ? '追问中...' : 'AI追问'}
          </button>
          <button
            onClick={handleGenerate}
            disabled={loading || !form.activity_name?.trim() || !form.objective_desc?.trim()}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold transition-all ${
              loading || !form.activity_name?.trim() || !form.objective_desc?.trim()
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                : 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-lg shadow-indigo-200 hover:shadow-xl hover:scale-[1.02]'
            }`}
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {loading ? 'AI 正在生成...' : '生成方案'}
          </button>
        </div>
      </div>
    </div>
  )
}


export default HomePage
