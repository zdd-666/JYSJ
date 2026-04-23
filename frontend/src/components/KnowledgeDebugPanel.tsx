import React, { useState } from 'react'
import { ChevronDown, ChevronRight, Database, Eye, EyeOff } from 'lucide-react'

// ==================== 类型定义 ====================

interface DebugChunk {
  source: string
  content: string
  relevance_score: number
  kb_category: string
}

interface DebugRouteDetail {
  label: string
  kb_category: string
  resolved_kb: string
  count: number
  quota: number
}

interface DebugInfo {
  hit_routes: string[]
  route_details: DebugRouteDetail[]
  total_chunks: number
}

interface KnowledgeDebugPanelProps {
  taskType: 'plan' | 'review' | 'copywriting'
  activityType: string
  query: string
}

// ==================== 知识库分类标签映射 ====================

const KB_LABELS: Record<string, string> = {
  offline_salon: '线下沙龙',
  online_livestream: '线上直播',
  investment_meeting: '招商会',
  review: '复盘',
  general_template: '通用模板',
  copywriting_material: '文案素材',
}

const KB_COLORS: Record<string, string> = {
  offline_salon: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  online_livestream: 'bg-sky-100 text-sky-700 border-sky-200',
  investment_meeting: 'bg-amber-100 text-amber-700 border-amber-200',
  review: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  general_template: 'bg-slate-100 text-slate-700 border-slate-200',
  copywriting_material: 'bg-pink-100 text-pink-700 border-pink-200',
}

// ==================== 主组件 ====================

const KnowledgeDebugPanel: React.FC<KnowledgeDebugPanelProps> = ({
  taskType,
  activityType,
  query,
}) => {
  const [debugData, setDebugData] = useState<DebugInfo | null>(null)
  const [groupedResults, setGroupedResults] = useState<Record<string, DebugChunk[]>>({})
  const [loading, setLoading] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [showContent, setShowContent] = useState(false)
  const [expandedChunks, setExpandedChunks] = useState<Set<string>>(new Set())

  const fetchDebug = async () => {
    setLoading(true)
    setExpanded(true)
    try {
      const params = new URLSearchParams({
        query: query || `${activityType} ${taskType === 'plan' ? '策划方案' : '复盘分析'}`,
        task_type: taskType,
        activity_type: activityType,
        debug: 'true',
      })
      const res = await fetch(`/api/knowledge/search-by-task?${params.toString()}`)
      const data = await res.json()
      setDebugData(data.debug)
      setGroupedResults(data.grouped_results || {})
    } catch (e) {
      console.error('调试数据获取失败:', e)
    } finally {
      setLoading(false)
    }
  }

  const toggleChunk = (key: string) => {
    setExpandedChunks(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div className="mt-4 border border-slate-200 rounded-xl bg-slate-50/50 overflow-hidden">
      {/* 头部 */}
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Database size={16} className="text-slate-500" />
          <span className="text-sm font-semibold text-slate-700">知识库检索调试</span>
          <span className="text-xs text-slate-400">
            {taskType === 'plan' ? '策划' : taskType === 'review' ? '复盘' : '文案'} · {activityType || '未指定'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {debugData && (
            <button
              onClick={() => setShowContent(!showContent)}
              className="flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
            >
              {showContent ? <EyeOff size={12} /> : <Eye size={12} />}
              {showContent ? '隐藏内容' : '查看内容'}
            </button>
          )}
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1 hover:bg-slate-100 rounded-lg transition-colors"
          >
            {expanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
          </button>
        </div>
      </div>

      {/* 展开内容 */}
      {expanded && (
        <div className="p-4 space-y-3">
          {/* 触发按钮 */}
          {!debugData && !loading && (
            <button
              onClick={fetchDebug}
              className="w-full px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-sm font-medium rounded-lg transition-colors border border-indigo-200"
            >
              点击获取检索调试数据
            </button>
          )}

          {loading && (
            <div className="flex items-center justify-center py-6 text-sm text-slate-500">
              <span className="animate-spin mr-2">⏳</span> 正在检索知识库...
            </div>
          )}

          {/* 调试结果 */}
          {debugData && (
            <>
              {/* 汇总统计 */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-400 mb-1">命中库数</div>
                  <div className="text-lg font-bold text-indigo-600">{debugData.hit_routes.length}</div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-400 mb-1">召回总数</div>
                  <div className="text-lg font-bold text-emerald-600">{debugData.total_chunks}</div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-400 mb-1">任务类型</div>
                  <div className="text-sm font-bold text-slate-600 mt-0.5">
                    {taskType === 'plan' ? '策划' : taskType === 'review' ? '复盘' : '文案'}
                  </div>
                </div>
              </div>

              {/* 路由详情 */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">检索路由详情</h4>
                <div className="space-y-2">
                  {debugData.route_details.map((route, idx) => {
                    const colorClass = KB_COLORS[route.resolved_kb] || 'bg-slate-100 text-slate-600 border-slate-200'
                    const label = KB_LABELS[route.resolved_kb] || route.resolved_kb
                    const isSkipped = route.count === 0

                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                          isSkipped ? 'bg-slate-50 border-slate-100 opacity-60' : 'bg-white border-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 text-xs rounded-full border ${colorClass}`}>
                            {label || route.label}
                          </span>
                          <span className="text-xs text-slate-400">{route.label}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-700">
                            {isSkipped ? '跳过' : `${route.count}条`}
                          </span>
                          <span className="text-xs text-slate-400">/ 配额{route.quota}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* 分组内容预览 */}
              {showContent && Object.keys(groupedResults).length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">召回内容预览</h4>
                  <div className="space-y-3">
                    {Object.entries(groupedResults).map(([kbCat, chunks]) => {
                      const label = KB_LABELS[kbCat] || kbCat
                      const colorClass = KB_COLORS[kbCat] || 'bg-slate-100 text-slate-600 border-slate-200'

                      return (
                        <div key={kbCat}>
                          <div className="flex items-center gap-2 mb-2">
                            <span className={`px-2 py-0.5 text-xs rounded-full border ${colorClass}`}>
                              {label}
                            </span>
                            <span className="text-xs text-slate-400">{chunks.length}条</span>
                          </div>
                          <div className="space-y-1.5 ml-2">
                            {chunks.map((chunk, cIdx) => {
                              const chunkKey = `${kbCat}-${cIdx}`
                              const isExpanded = expandedChunks.has(chunkKey)

                              return (
                                <div
                                  key={chunkKey}
                                  className="bg-white rounded-lg border border-slate-100 overflow-hidden"
                                >
                                  <button
                                    onClick={() => toggleChunk(chunkKey)}
                                    className="w-full flex items-center justify-between px-3 py-2 hover:bg-slate-50 transition-colors text-left"
                                  >
                                    <div className="flex items-center gap-2">
                                      {isExpanded ? <ChevronDown size={12} className="text-slate-400" /> : <ChevronRight size={12} className="text-slate-400" />}
                                      <span className="text-xs text-slate-600 font-medium truncate max-w-[200px]">
                                        {chunk.source}
                                      </span>
                                    </div>
                                    <span className="text-xs text-slate-400">
                                      相关度: {chunk.relevance_score.toFixed(1)}
                                    </span>
                                  </button>
                                  {isExpanded && (
                                    <div className="px-3 pb-3 text-xs text-slate-600 leading-relaxed bg-slate-50/50 border-t border-slate-50">
                                      {chunk.content.length > 500
                                        ? chunk.content.slice(0, 500) + '...'
                                        : chunk.content}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default KnowledgeDebugPanel
