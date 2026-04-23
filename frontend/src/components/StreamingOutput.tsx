import React from 'react'
import Markdown from 'react-markdown'

interface StreamingOutputProps {
  content: string
  isLoading?: boolean
}

const StreamingOutput: React.FC<StreamingOutputProps> = ({ content, isLoading }) => {
  if (!content && !isLoading) return null

  return (
    <div className="mt-8 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* 头部 */}
      <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-indigo-50 to-purple-50 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className={`w-2.5 h-2.5 rounded-full ${isLoading ? 'bg-green-400 animate-pulse' : 'bg-emerald-500'}`} />
          <span className="text-sm font-semibold text-slate-700">
            {isLoading ? '正在生成方案...' : '✅ 方案生成完成'}
          </span>
        </div>
        {content && !isLoading && (
          <button
            onClick={() => navigator.clipboard.writeText(content)}
            className="text-xs text-indigo-500 hover:text-indigo-700 font-medium transition-colors cursor-pointer"
          >
            复制全文
          </button>
        )}
      </div>

      {/* 内容区 */}
      <div className="p-6 md:p-8 prose prose-slate prose-headings:text-slate-800 prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg prose-p:text-slate-600 prose-li:text-slate-600 prose-strong:text-slate-800 prose-table:text-sm max-w-none min-h-[200px]">
        {content ? (
          <Markdown>{content}</Markdown>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400">
            <div className="relative mb-4">
              <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-500 rounded-full animate-spin" />
            </div>
            <p className="text-sm">AI 正在分析需求并生成方案，请稍候...</p>
            <p className="text-xs mt-1 text-slate-300">首次响应可能需要几秒钟</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default StreamingOutput
