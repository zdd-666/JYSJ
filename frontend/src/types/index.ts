/** TypeScript 类型定义 */

export interface ActivityPlanRequest {
  activity_type: string       // 活动类型: 招商会/线下沙龙/线上直播
  activity_name: string       // 活动名称
  objective: string           // 活动目标描述
  budget: number              // 预算金额（元）
  target_audience: string     // 目标用户画像
  activity_time?: string      // 计划活动时间
  location?: string           // 活动地点
  past_reference?: string     // 往期参考数据
}

export interface ActivityPlanResponse {
  plan_id: string
  activity_type: string
  activity_name: string
  content: string
  created_at: string
  status: string
}

export interface ReviewDataRequest {
  plan_id: string             // 关联的活动方案ID
  actual_participants: number // 实际参与人数
  actual_conversions: number  // 实际转化人数
  actual_budget_used: number  // 实际花费（元）
  nps_score?: number          // NPS评分(0-10)
  feedback_keywords?: string[] // 反馈关键词
  additional_notes?: string   // 补充备注
}

export interface ReviewReportResponse {
  report_id: string
  plan_id: string
  content: string
  created_at: string
  status: string
}

export interface HistorySummary {
  objective?: string
  budget?: string
  scale?: string
  completion_rate?: string
  satisfaction?: string
  main_issues?: string
}

export interface HistoryRelation {
  has_related_plan: boolean
  has_related_review: boolean
  related_plan_id?: string
  related_review_id?: string
}

export interface HistoryItem {
  id: string
  type: 'plan' | 'review'
  title: string
  activity_type?: string
  status: 'draft' | 'completed' | 'archived'
  source_type: 'manual' | 'upload' | 'system'
  created_at: string
  updated_at?: string
  summary?: HistorySummary
  tags: string[]
  relation?: HistoryRelation
  content_preview?: string
}

export interface HistoryListResponse {
  items: HistoryItem[]
  total: number
  page: number
  page_size: number
  has_more: boolean
}

// 活动类型配置（仅保留通用模板）
export const ACTIVITY_TYPES = [
  {
    value: '通用',
    label: '通用模板',
    description: '适用于各类活动场景的通用策划模板',
    icon: '🎯',
    gradient: 'from-slate-500 to-slate-600'
  }
] as const

export type ActivityTypeValue = typeof ACTIVITY_TYPES[number]['value']
