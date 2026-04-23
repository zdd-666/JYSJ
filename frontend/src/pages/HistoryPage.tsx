import React, { useState, useEffect, useCallback } from 'react'
import {
  History as HistoryIcon, Search, Trash2, Copy, X, ChevronRight,
  Calendar, Tag, MoreVertical, Eye, Edit3,
  Archive, List, LayoutGrid, CheckSquare, Square,
  ArrowLeft, Link, Plus, FileEdit, RotateCcw
} from 'lucide-react'
import { apiGet, apiPost } from '../api/client'
import { HistoryItem, HistoryListResponse } from '../types'

type ViewMode = 'card' | 'list'
type SortBy = 'created_at' | 'updated_at' | 'title'
type SortOrder = 'asc' | 'desc'
type TimeRange = 'all' | '7d' | '30d' | 'month' | 'custom'

interface HistoryPageProps {}

const HistoryPage: React.FC<HistoryPageProps> = () => {
  const [items, setItems] = useState<HistoryItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)

  const [filterType, setFilterType] = useState<'all' | 'plan' | 'review'>('all')
  const [filterActivityType, setFilterActivityType] = useState<string>('')
  const [filterStatus, setFilterStatus] = useState<string>('')
  const [filterSourceType, setFilterSourceType] = useState<string>('')
  const [filterTags, setFilterTags] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [timeRange, setTimeRange] = useState<TimeRange>('all')

  const [sortBy, setSortBy] = useState<SortBy>('updated_at')
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc')

  const [viewMode, setViewMode] = useState<ViewMode>('card')
  const [page, setPage] = useState(1)
  const pageSize = 20

  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set())
  const [showBatchBar, setShowBatchBar] = useState(false)

  const [selectedItem, setSelectedItem] = useState<HistoryItem | null>(null)
  const [detailContent, setDetailContent] = useState<string | null>(null)

  const [activeMenu, setActiveMenu] = useState<string | null>(null)
  const [showTagModal, setShowTagModal] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [allTags, setAllTags] = useState<string[]>([])
  const [showRenameModal, setShowRenameModal] = useState(false)
  const [renameTitle, setRenameTitle] = useState('')
  const [renameItem, setRenameItem] = useState<HistoryItem | null>(null)

  const ACTIVITY_TYPES = ['线下沙龙', '线上直播', '招商会', '通用活动']
  const SOURCE_TYPES = [
    { value: 'manual', label: '手动填写' },
    { value: 'upload', label: '上传文件' },
    { value: 'system', label: '系统生成' },
  ]

  const STATUS_CONFIG = {
    draft: { label: '草稿', color: 'bg-yellow-100 text-yellow-700' },
    completed: { label: '已完成', color: 'bg-green-100 text-green-700' },
    archived: { label: '已归档', color: 'bg-slate-100 text-slate-600' },
  }

  const loadHistory = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
        sort_by: sortBy,
        sort_order: sortOrder,
      })
      if (filterType !== 'all') params.set('type', filterType)
      if (filterActivityType) params.set('activity_type', filterActivityType)
      if (filterStatus) params.set('status', filterStatus)
      if (filterSourceType) params.set('source_type', filterSourceType)
      if (searchQuery) params.set('search_query', searchQuery)
      if (filterTags.length > 0) params.set('tags', filterTags.join(','))

      const data = await apiGet<HistoryListResponse>(`/history/list?${params.toString()}`)
      setItems(data.items)
      setTotal(data.total)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [page, sortBy, sortOrder, filterType, filterActivityType, filterStatus, filterSourceType, searchQuery, filterTags])

  const loadTags = useCallback(async () => {
    try {
      const data = await apiGet<{ tags: string[] }>('/history/tags')
      setAllTags(data.tags)
    } catch (e) {
      console.error(e)
    }
  }, [])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  useEffect(() => {
    loadTags()
  }, [loadTags])

  const resetFilters = () => {
    setFilterType('all')
    setFilterActivityType('')
    setFilterStatus('')
    setFilterSourceType('')
    setFilterTags([])
    setSearchQuery('')
    setTimeRange('all')
    setPage(1)
  }

  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedItems)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedItems(newSelected)
    setShowBatchBar(newSelected.size > 0)
  }

  const selectAll = () => {
    if (selectedItems.size === items.length) {
      setSelectedItems(new Set())
      setShowBatchBar(false)
    } else {
      setSelectedItems(new Set(items.map(i => i.id)))
      setShowBatchBar(true)
    }
  }

  const handleBatchOperation = async (operation: string) => {
    if (selectedItems.size === 0) return
    try {
      await apiPost('/history/batch', {
        ids: Array.from(selectedItems),
        operation,
      })
      setSelectedItems(new Set())
      setShowBatchBar(false)
      loadHistory()
    } catch (e) {
      console.error(e)
    }
  }

  const openDetail = async (item: HistoryItem) => {
    setSelectedItem(item)
    setActiveMenu(null)
    try {
      const detail = await apiGet<Record<string, unknown>>(`/history/detail/${item.id}?item_type=${item.type}`)
      setDetailContent((detail.content as string) || JSON.stringify(detail, null, 2))
    } catch {
      setDetailContent('无法加载详情')
    }
  }

  const closeDetail = () => {
    setSelectedItem(null)
    setDetailContent(null)
  }

  const handleDuplicate = async (item: HistoryItem) => {
    try {
      await apiPost(`/history/duplicate/${item.id}?item_type=${item.type}`, {
        new_title: `${item.title} (副本)`,
      })
      loadHistory()
    } catch (e) {
      console.error(e)
    }
    setActiveMenu(null)
  }

  const handleDelete = async (item: HistoryItem) => {
    if (!confirm('确定要删除此记录吗？')) return
    try {
      await apiPost('/history/batch', {
        ids: [item.id],
        operation: 'delete',
      })
      loadHistory()
    } catch (e) {
      console.error(e)
    }
    setActiveMenu(null)
  }

  const handleArchive = async (item: HistoryItem) => {
    try {
      await apiPost('/history/batch', {
        ids: [item.id],
        operation: 'archive',
      })
      loadHistory()
    } catch (e) {
      console.error(e)
    }
    setActiveMenu(null)
  }

  const openRename = (item: HistoryItem) => {
    setRenameItem(item)
    setRenameTitle(item.title)
    setShowRenameModal(true)
    setActiveMenu(null)
  }

  const handleRename = async () => {
    if (!renameItem || !renameTitle.trim()) return
    try {
      await apiPost(`/history/rename/${renameItem.id}?item_type=${renameItem.type}`, {
        new_title: renameTitle.trim(),
      })
      setShowRenameModal(false)
      loadHistory()
    } catch (e) {
      console.error(e)
    }
  }

  const handleAddTag = async () => {
    if (!tagInput.trim() || selectedItems.size === 0) return
    try {
      await apiPost('/history/batch', {
        ids: Array.from(selectedItems),
        operation: 'add_tags',
        tags: [tagInput.trim()],
      })
      setTagInput('')
      setShowTagModal(false)
      loadHistory()
      loadTags()
    } catch (e) {
      console.error(e)
    }
  }

  const handleGoToReview = (item: HistoryItem) => {
    window.location.href = `/review?plan_id=${item.id}`
    setActiveMenu(null)
  }

  const handleViewRelatedReview = async (item: HistoryItem) => {
    if (item.relation?.related_review_id) {
      const review = items.find(i => i.id === item.relation?.related_review_id)
      if (review) {
        openDetail(review)
      }
    }
    setActiveMenu(null)
  }

  const handleViewOriginalPlan = async (item: HistoryItem) => {
    if (item.relation?.related_plan_id) {
      const plan = items.find(i => i.id === item.relation?.related_plan_id)
      if (plan) {
        openDetail(plan)
      }
    }
    setActiveMenu(null)
  }

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '未知'
    return dateStr.replace('T', ' ').slice(0, 16)
  }

  const getSourceLabel = (source: string) => {
    const map: Record<string, string> = { manual: '手动', upload: '上传', system: '系统' }
    return map[source] || source
  }

  const getTypeBadgeStyle = (type: string) =>
    type === 'plan'
      ? 'bg-indigo-100 text-indigo-700'
      : 'bg-emerald-100 text-emerald-700'

  const getTypeLabel = (type: string) =>
    type === 'plan' ? '活动方案' : '复盘报告'

  const hasFilters = filterType !== 'all' || filterActivityType || filterStatus || filterSourceType || filterTags.length > 0 || searchQuery

  if (loading && items.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 标题 */}
      <div className="py-4 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-slate-700 to-slate-900 bg-clip-text text-transparent">
            历史记录
          </h1>
          <p className="text-slate-500 mt-1 text-sm">查看和管理所有生成的活动方案与复盘报告</p>
        </div>
        <button
          onClick={() => window.location.href = '/plan'}
          className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-xl hover:shadow-lg transition-all cursor-pointer"
        >
          <Plus size={16} />
          <span className="text-sm font-medium">新建活动方案</span>
        </button>
      </div>

      {/* 筛选栏 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 space-y-4">
        {/* 第一行：搜索 + 类型筛选 + 视图切换 */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative flex-1 min-w-[240px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
              placeholder="搜索活动名称、类型或标签..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:border-indigo-400 outline-none"
            />
          </div>

          <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-1">
            {[
              { key: 'all', label: '全部' },
              { key: 'plan', label: '活动方案' },
              { key: 'review', label: '复盘报告' },
            ].map(f => (
              <button
                key={f.key}
                onClick={() => { setFilterType(f.key as any); setPage(1) }}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                  filterType === f.key
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => setViewMode(viewMode === 'card' ? 'list' : 'card')}
              className="p-2 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              title={viewMode === 'card' ? '切换列表视图' : '切换卡片视图'}
            >
              {viewMode === 'card' ? <List size={18} className="text-slate-500" /> : <LayoutGrid size={18} className="text-slate-500" />}
            </button>
          </div>
        </div>

        {/* 第二行：高级筛选 */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filterSourceType}
            onChange={(e) => { setFilterSourceType(e.target.value); setPage(1) }}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:border-indigo-400 outline-none"
          >
            <option value="">所有来源</option>
            {SOURCE_TYPES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>

          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as TimeRange)}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:border-indigo-400 outline-none"
          >
            <option value="all">所有时间</option>
            <option value="7d">最近7天</option>
            <option value="30d">最近30天</option>
            <option value="month">本月</option>
          </select>

          <select
            value={`${sortBy}-${sortOrder}`}
            onChange={(e) => {
              const [by, order] = e.target.value.split('-')
              setSortBy(by as SortBy)
              setSortOrder(order as SortOrder)
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:border-indigo-400 outline-none"
          >
            <option value="updated_at-desc">最近更新</option>
            <option value="created_at-desc">最新创建</option>
            <option value="title-asc">名称 A-Z</option>
            <option value="title-desc">名称 Z-A</option>
          </select>

          {hasFilters && (
            <button
              onClick={resetFilters}
              className="flex items-center gap-1 px-3 py-2 text-sm text-slate-500 hover:text-indigo-600 transition-colors cursor-pointer"
            >
              <X size={14} />
              清除筛选
            </button>
          )}
        </div>

        {/* 标签筛选 */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Tag size={14} className="text-slate-400" />
            <span className="text-xs text-slate-500">标签:</span>
            {allTags.map(tag => (
              <button
                key={tag}
                onClick={() => {
                  const newTags = filterTags.includes(tag)
                    ? filterTags.filter(t => t !== tag)
                    : [...filterTags, tag]
                  setFilterTags(newTags)
                  setPage(1)
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  filterTags.includes(tag)
                    ? 'bg-indigo-100 text-indigo-700 border border-indigo-300'
                    : 'bg-slate-100 text-slate-500 border border-slate-200 hover:border-indigo-300'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 批量操作栏 */}
      {showBatchBar && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 flex items-center gap-4">
          <span className="text-sm text-indigo-700 font-medium">
            已选择 {selectedItems.size} 项
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleBatchOperation('delete')}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500 text-white rounded-lg text-sm hover:bg-red-600 transition-colors cursor-pointer"
            >
              <Trash2 size={14} />
              删除
            </button>
            <button
              onClick={() => handleBatchOperation('archive')}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-500 text-white rounded-lg text-sm hover:bg-slate-600 transition-colors cursor-pointer"
            >
              <Archive size={14} />
              归档
            </button>
            <button
              onClick={() => setShowTagModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-500 text-white rounded-lg text-sm hover:bg-indigo-600 transition-colors cursor-pointer"
            >
              <Tag size={14} />
              加标签
            </button>
          </div>
          <button
            onClick={() => { setSelectedItems(new Set()); setShowBatchBar(false) }}
            className="ml-auto text-sm text-indigo-600 hover:text-indigo-800 cursor-pointer"
          >
            取消选择
          </button>
        </div>
      )}

      {/* 空状态 */}
      {!loading && items.length === 0 && !hasFilters && (
        <div className="text-center py-20 bg-white rounded-2xl border border-slate-200/80">
          <HistoryIcon size={56} className="mx-auto text-slate-200 mb-4" />
          <h3 className="text-lg font-semibold text-slate-600 mb-2">暂无历史记录</h3>
          <p className="text-slate-400 mb-6">创建您的第一个活动方案开始使用</p>
          <button
            onClick={() => window.location.href = '/plan'}
            className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-xl hover:shadow-lg transition-all cursor-pointer"
          >
            <Plus size={18} />
            创建活动方案
          </button>
        </div>
      )}

      {/* 无搜索结果 */}
      {!loading && items.length === 0 && hasFilters && (
        <div className="text-center py-20 bg-white rounded-2xl border border-slate-200/80">
          <Search size={56} className="mx-auto text-slate-200 mb-4" />
          <h3 className="text-lg font-semibold text-slate-600 mb-2">未找到匹配的记录</h3>
          <p className="text-slate-400 mb-6">尝试调整筛选条件或修改搜索关键词</p>
          <button
            onClick={resetFilters}
            className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-500 text-white rounded-xl hover:bg-indigo-600 transition-colors cursor-pointer"
          >
            <RotateCcw size={16} />
            清除所有筛选
          </button>
        </div>
      )}

      {/* 卡片视图 */}
      {viewMode === 'card' && items.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <div
              key={`${item.type}-${item.id}`}
              className="group bg-white rounded-2xl border border-slate-200/80 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 relative"
            >
              {/* 选择框 */}
              <div className="absolute top-3 left-3 z-10">
                <button
                  onClick={(e) => { e.stopPropagation(); toggleSelect(item.id) }}
                  className="p-1 hover:bg-slate-100 rounded cursor-pointer"
                >
                  {selectedItems.has(item.id)
                    ? <CheckSquare size={18} className="text-indigo-500" />
                    : <Square size={18} className="text-slate-300" />
                  }
                </button>
              </div>

              {/* 操作菜单 */}
              <div className="absolute top-3 right-3 z-10">
                <button
                  onClick={(e) => { e.stopPropagation(); setActiveMenu(activeMenu === item.id ? null : item.id) }}
                  className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <MoreVertical size={16} className="text-slate-400" />
                </button>

                {activeMenu === item.id && (
                  <div className="absolute right-0 top-8 w-48 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50">
                    <button
                      onClick={() => openDetail(item)}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye size={14} /> 查看详情
                    </button>
                    <button
                      onClick={() => openRename(item)}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 size={14} /> 重命名
                    </button>
                    <button
                      onClick={() => handleDuplicate(item)}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Copy size={14} /> 复制一份
                    </button>
                    <button
                      onClick={() => handleArchive(item)}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Archive size={14} /> 归档
                    </button>
                    <button
                      onClick={() => handleDelete(item)}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 size={14} /> 删除
                    </button>

                    {item.type === 'plan' && (
                      <>
                        <div className="border-t border-slate-100 my-1" />
                        <button
                          onClick={() => handleGoToReview(item)}
                          className="w-full flex items-center gap-2 px-4 py-2 text-sm text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        >
                          <FileEdit size={14} /> 去复盘
                        </button>
                        {item.relation?.has_related_review && (
                          <button
                            onClick={() => handleViewRelatedReview(item)}
                            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Link size={14} /> 查看关联复盘
                          </button>
                        )}
                      </>
                    )}

                    {item.type === 'review' && item.relation?.has_related_plan && (
                      <>
                        <div className="border-t border-slate-100 my-1" />
                        <button
                          onClick={() => handleViewOriginalPlan(item)}
                          className="w-full flex items-center gap-2 px-4 py-2 text-sm text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        >
                          <ArrowLeft size={14} /> 查看原始方案
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* 卡片内容 */}
              <div
                onClick={() => openDetail(item)}
                className="p-5 pt-10 cursor-pointer"
              >
                {/* 类型和状态 */}
                <div className="flex items-center gap-2 mb-3">
                  <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${getTypeBadgeStyle(item.type)}`}>
                    {getTypeLabel(item.type)}
                  </span>
                  {STATUS_CONFIG[item.status] && (
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_CONFIG[item.status].color}`}>
                      {STATUS_CONFIG[item.status].label}
                    </span>
                  )}
                </div>

                {/* 标题 */}
                <h3 className="font-bold text-slate-800 text-base line-clamp-1 mb-2">{item.title}</h3>

                {/* 活动类型和来源 */}
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  {item.activity_type && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-500 text-xs rounded-md">
                      {item.activity_type}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-50 text-slate-400 text-xs rounded-md">
                    {getSourceLabel(item.source_type)}
                  </span>
                </div>

                {/* 结构化摘要 */}
                {item.summary && (
                  <div className="mb-3 p-3 bg-slate-50 rounded-lg">
                    {item.type === 'plan' ? (
                      <div className="space-y-1 text-xs">
                        {item.summary.objective && (
                          <div className="flex items-start gap-2">
                            <span className="text-slate-400 shrink-0">目标:</span>
                            <span className="text-slate-600 line-clamp-1">{item.summary.objective}</span>
                          </div>
                        )}
                        {item.summary.budget && (
                          <div className="flex items-start gap-2">
                            <span className="text-slate-400 shrink-0">预算:</span>
                            <span className="text-slate-600">{item.summary.budget}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1 text-xs">
                        {item.summary.satisfaction && (
                          <div className="flex items-start gap-2">
                            <span className="text-slate-400 shrink-0">满意度:</span>
                            <span className="text-slate-600">{item.summary.satisfaction}</span>
                          </div>
                        )}
                        {item.summary.main_issues && (
                          <div className="flex items-start gap-2">
                            <span className="text-slate-400 shrink-0">问题:</span>
                            <span className="text-slate-600 line-clamp-1">{item.summary.main_issues}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 标签 */}
                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-3">
                    {item.tags.slice(0, 3).map(tag => (
                      <span key={tag} className="px-2 py-0.5 bg-indigo-50 text-indigo-600 text-xs rounded-full">
                        {tag}
                      </span>
                    ))}
                    {item.tags.length > 3 && (
                      <span className="px-2 py-0.5 bg-slate-50 text-slate-400 text-xs rounded-full">
                        +{item.tags.length - 3}
                      </span>
                    )}
                  </div>
                )}

                {/* 关联状态 */}
                {item.relation && (
                  <div className="mb-3 flex items-center gap-2 text-xs">
                    {item.type === 'plan' && (
                      item.relation.has_related_review
                        ? <span className="text-emerald-600 flex items-center gap-1"><Link size={12} /> 已复盘</span>
                        : <span className="text-slate-400 flex items-center gap-1"><Link size={12} /> 暂无复盘</span>
                    )}
                    {item.type === 'review' && item.relation.has_related_plan && (
                      <span className="text-indigo-600 flex items-center gap-1"><Link size={12} /> 来源于方案</span>
                    )}
                  </div>
                )}

                {/* 底部时间 */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                  <div className="flex items-center gap-1">
                    <Calendar size={12} />
                    <span>更新于 {formatDate(item.updated_at)}</span>
                  </div>
                  <ChevronRight size={14} className="text-slate-300 group-hover:text-indigo-400 transition-colors" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 列表视图 */}
      {viewMode === 'list' && items.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">
                  <button onClick={selectAll} className="cursor-pointer">
                    {selectedItems.size === items.length && items.length > 0
                      ? <CheckSquare size={18} className="text-indigo-500" />
                      : <Square size={18} className="text-slate-300" />
                    }
                  </button>
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">名称</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">类型</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">活动类型</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">状态</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">来源</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">创建时间</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">更新时间</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr
                  key={`${item.type}-${item.id}`}
                  className="hover:bg-slate-50 transition-colors"
                >
                  <td className="px-4 py-3">
                    <button onClick={() => toggleSelect(item.id)} className="cursor-pointer">
                      {selectedItems.has(item.id)
                        ? <CheckSquare size={18} className="text-indigo-500" />
                        : <Square size={18} className="text-slate-300" />
                      }
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => openDetail(item)} className="text-sm font-medium text-slate-800 hover:text-indigo-600 text-left cursor-pointer">
                      {item.title}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getTypeBadgeStyle(item.type)}`}>
                      {getTypeLabel(item.type)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-500">{item.activity_type || '-'}</td>
                  <td className="px-4 py-3">
                    {STATUS_CONFIG[item.status] && (
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_CONFIG[item.status].color}`}>
                        {STATUS_CONFIG[item.status].label}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-400">{getSourceLabel(item.source_type)}</td>
                  <td className="px-4 py-3 text-sm text-slate-400">{formatDate(item.created_at)}</td>
                  <td className="px-4 py-3 text-sm text-slate-400">{formatDate(item.updated_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openDetail(item)}
                        className="p-1.5 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                        title="查看"
                      >
                        <Eye size={14} className="text-slate-500" />
                      </button>
                      <button
                        onClick={() => openRename(item)}
                        className="p-1.5 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                        title="重命名"
                      >
                        <Edit3 size={14} className="text-slate-500" />
                      </button>
                      <button
                        onClick={() => handleDuplicate(item)}
                        className="p-1.5 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                        title="复制"
                      >
                        <Copy size={14} className="text-slate-500" />
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="p-1.5 hover:bg-red-50 rounded transition-colors cursor-pointer"
                        title="删除"
                      >
                        <Trash2 size={14} className="text-red-500" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 分页 */}
      {total > pageSize && (
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
          >
            上一页
          </button>
          <span className="text-sm text-slate-500">
            第 {page} 页 / 共 {Math.ceil(total / pageSize)} 页 ({total} 条)
          </span>
          <button
            onClick={() => setPage(p => p + 1)}
            disabled={page >= Math.ceil(total / pageSize)}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
          >
            下一页
          </button>
        </div>
      )}

      {/* 详情侧边抽屉 */}
      {selectedItem && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={closeDetail} />
          <div className="fixed right-0 top-0 bottom-0 w-full max-w-2xl bg-white z-50 shadow-2xl overflow-y-auto">
            <div className="sticky top-0 bg-white/90 backdrop-blur-xl border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold mb-1 ${getTypeBadgeStyle(selectedItem.type)}`}>
                  {getTypeLabel(selectedItem.type)}
                </span>
                <h2 className="text-lg font-bold text-slate-800">{selectedItem.title}</h2>
              </div>
              <div className="flex items-center gap-2">
                {detailContent && (
                  <button
                    onClick={() => navigator.clipboard.writeText(detailContent)}
                    className="p-2 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    title="复制全文"
                  >
                    <Copy size={16} className="text-slate-500" />
                  </button>
                )}
                <button onClick={closeDetail} className="p-2 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer">
                  <X size={20} className="text-slate-500" />
                </button>
              </div>
            </div>
            <div className="p-6 prose prose-slate prose-headings:text-slate-800 max-w-none">
              {detailContent ? (
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-600 leading-relaxed">{detailContent}</pre>
              ) : (
                <div className="flex items-center justify-center py-20">
                  <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-500 rounded-full animate-spin" />
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 重命名弹窗 */}
      {showRenameModal && renameItem && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-bold text-slate-800 mb-4">重命名</h3>
            <input
              type="text"
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-indigo-400 outline-none mb-4"
              placeholder="输入新名称"
              autoFocus
            />
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setShowRenameModal(false)}
                className="px-4 py-2 text-sm text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleRename}
                className="px-4 py-2 bg-indigo-500 text-white rounded-lg text-sm hover:bg-indigo-600 cursor-pointer"
              >
                确认
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量加标签弹窗 */}
      {showTagModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-bold text-slate-800 mb-4">添加标签</h3>
            <div className="flex flex-wrap gap-2 mb-3">
              {allTags.map(tag => (
                <button
                  key={tag}
                  onClick={() => setTagInput(tag)}
                  className="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-xs hover:bg-indigo-100 hover:text-indigo-600 cursor-pointer"
                >
                  {tag}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-indigo-400 outline-none mb-4"
              placeholder="输入新标签或选择上方标签"
              autoFocus
            />
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => { setShowTagModal(false); setTagInput('') }}
                className="px-4 py-2 text-sm text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleAddTag}
                className="px-4 py-2 bg-indigo-500 text-white rounded-lg text-sm hover:bg-indigo-600 cursor-pointer"
              >
                添加
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default HistoryPage
