from __future__ import annotations

"""知识库服务 - 分库索引、分任务检索、TF-IDF语义检索、配额控制、并行读取优化"""

import os
import re
import math
import concurrent.futures
from pathlib import Path
from typing import Optional, List, Dict
from docx import Document
from collections import Counter


# ==================== 知识库分类定义 ====================

KB_CATEGORIES = {
    "线下沙龙": "offline_salon",
    "线上直播": "online_livestream",
    "招商会": "investment_meeting",
    "复盘": "review",
    "通用模板": "general_template",
    "活动文案素材库": "copywriting_material",
}

ACTIVITY_TYPE_TO_KB = {
    "线下沙龙": "offline_salon",
    "线上直播": "online_livestream",
    "招商会": "investment_meeting",
}

TASK_ROUTES: Dict[str, List[Dict]] = {
    "plan": [
        {"kb_category": "activity_type", "quota": 2, "label": "当前活动类型库"},
        {"kb_category": "general_template", "quota": 1, "label": "通用模板"},
        {"kb_category": "copywriting_material", "quota": 1, "label": "活动文案素材库"},
    ],
    "review": [
        {"kb_category": "review", "quota": 2, "label": "复盘库"},
        {"kb_category": "activity_type", "quota": 1, "label": "当前活动类型库"},
        {"kb_category": "general_template", "quota": 1, "label": "通用模板"},
    ],
    "copywriting": [
        {"kb_category": "copywriting_material", "quota": 2, "label": "活动文案素材库"},
        {"kb_category": "activity_type", "quota": 1, "label": "当前活动类型库"},
        {"kb_category": "general_template", "quota": 1, "label": "通用模板"},
    ],
}


class TFIDFIndex:
    """轻量级 TF-IDF 索引，纯 Python 实现，无需外部依赖"""

    def __init__(self):
        self.documents: List[str] = []
        self.doc_vectors: List[Dict[str, float]] = []
        self.idf: Dict[str, float] = {}
        self._stop_words = {
            "的", "了", "是", "在", "和", "与", "等", "及", "对", "中", "为",
            "有", "不", "也", "就", "都", "而", "之", "着", "或", "被",
            "把", "从", "到", "以", "于", "由", "因", "但", "如果", "这个",
            "那个", "什么", "怎么", "为什么", "我们", "你们", "他们", "自己",
            "可以", "可能", "应该", "需要", "进行", "通过", "关于", "以及",
            "一个", "一些", "这种", "这样", "这里", "那里", "哪里", "没有",
            "不是", "不会", "不能", "所以", "因此", "然后", "最后", "已经",
            "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
            "have", "has", "had", "do", "does", "did", "will", "would", "could",
            "should", "may", "might", "shall", "can", "to", "of", "in", "for",
            "on", "with", "at", "by", "from", "as", "into", "through", "during",
            "before", "after", "above", "below", "between", "under", "again",
            "further", "then", "once", "here", "there", "when", "where", "why",
            "how", "all", "each", "few", "more", "most", "other", "some", "such",
            "no", "nor", "not", "only", "own", "same", "so", "than", "too", "very",
            "and", "but", "or", "because", "if", "while", "about", "this", "that",
            "these", "those", "it", "its", "i", "me", "my", "we", "our", "you",
            "your", "he", "him", "his", "she", "her", "they", "them", "their",
        }

    def _tokenize(self, text: str) -> List[str]:
        text = text.lower()
        words = re.findall(r'[\u4e00-\u9fff]{2,6}|[a-z]{2,}', text)
        return [w for w in words if w not in self._stop_words]

    def build(self, documents: List[str]) -> None:
        self.documents = documents
        n_docs = len(documents)
        if n_docs == 0:
            return

        tokenized_docs = [self._tokenize(doc) for doc in documents]

        doc_freq: Dict[str, int] = Counter()
        for tokens in tokenized_docs:
            unique_tokens = set(tokens)
            for token in unique_tokens:
                doc_freq[token] += 1

        self.idf = {}
        for term, df in doc_freq.items():
            self.idf[term] = math.log((n_docs + 1) / (df + 1)) + 1

        self.doc_vectors = []
        for tokens in tokenized_docs:
            tf = Counter(tokens)
            max_tf = max(tf.values()) if tf else 1
            vector = {}
            for term, count in tf.items():
                norm_tf = 0.5 + 0.5 * count / max_tf
                vector[term] = norm_tf * self.idf.get(term, 1)
            self.doc_vectors.append(vector)

    def search(self, query: str, top_k: int = 5) -> List[tuple]:
        if not self.doc_vectors:
            return []

        query_tokens = self._tokenize(query)
        if not query_tokens:
            return []

        query_tf = Counter(query_tokens)
        max_tf = max(query_tf.values()) if query_tf else 1
        query_vector = {}
        for term, count in query_tf.items():
            norm_tf = 0.5 + 0.5 * count / max_tf
            query_vector[term] = norm_tf * self.idf.get(term, 1)

        scores = []
        for i, doc_vec in enumerate(self.doc_vectors):
            score = self._cosine_similarity(query_vector, doc_vec)
            if score > 0:
                scores.append((i, score))

        scores.sort(key=lambda x: x[1], reverse=True)
        return scores[:top_k]

    @staticmethod
    def _cosine_similarity(vec1: Dict[str, float], vec2: Dict[str, float]) -> float:
        common_keys = set(vec1.keys()) & set(vec2.keys())
        if not common_keys:
            return 0.0

        dot_product = sum(vec1[k] * vec2[k] for k in common_keys)
        norm1 = math.sqrt(sum(v * v for v in vec1.values()))
        norm2 = math.sqrt(sum(v * v for v in vec2.values()))

        if norm1 == 0 or norm2 == 0:
            return 0.0

        return dot_product / (norm1 * norm2)


class KnowledgeService:
    """知识库管理服务，支持分库索引、TF-IDF语义检索、分任务检索、配额控制、并行读取"""

    def __init__(self, knowledge_base_path: Path):
        self.knowledge_base_path = knowledge_base_path
        self.chunks: list[dict] = []
        self._loaded = False
        self.tfidf_index = TFIDFIndex()

    # ==================== 索引加载（并行优化） ====================

    def load_knowledge_base(self) -> None:
        """启动时加载并解析知识库中所有文件，建立分库索引和TF-IDF索引（含并行读取优化）"""
        if self._loaded:
            return

        if not self.knowledge_base_path.exists():
            print(f"[WARN] 知识库目录不存在: {self.knowledge_base_path}")
            self._loaded = True
            return

        # 收集所有待解析的文件
        files_to_parse = []
        for category_dir in self.knowledge_base_path.iterdir():
            if not category_dir.is_dir() or category_dir.name.startswith('.'):
                continue
            dir_name = category_dir.name
            kb_category = KB_CATEGORIES.get(dir_name, dir_name)
            for ext in ["*.docx", "*.txt", "*.md"]:
                for fpath in category_dir.glob(ext):
                    files_to_parse.append((fpath, kb_category))

        def _parse_worker(args):
            fpath, kb_cat = args
            try:
                if fpath.suffix == '.docx':
                    return self._parse_docx(fpath, kb_cat)
                else:
                    return self._parse_text_file(fpath, kb_cat)
            except Exception as e:
                print(f"[FAIL] 解析失败 {fpath.name}: {e}")
                return []

        # 并行解析文件（4线程）
        all_new_chunks = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            chunk_lists = executor.map(_parse_worker, files_to_parse)
            for chunks in chunk_lists:
                all_new_chunks.extend(chunks)

        self.chunks.extend(all_new_chunks)
        self._loaded = True
        print(f"[OK] 知识库加载完成, 共 {len(self.chunks)} 个文本块, 分类: {self._get_category_stats()}")

        self._build_tfidf_index()

    def _build_tfidf_index(self) -> None:
        if not self.chunks:
            return
        texts = [c["content"] for c in self.chunks]
        self.tfidf_index.build(texts)
        print(f"[OK] TF-IDF 索引构建完成, 词表大小: {len(self.tfidf_index.idf)}")

    def _get_category_stats(self) -> str:
        stats: Dict[str, int] = {}
        for c in self.chunks:
            cat = c.get("kb_category", "unknown")
            stats[cat] = stats.get(cat, 0) + 1
        return ", ".join(f"{k}: {v}" for k, v in stats.items())

    def _parse_docx(self, file_path: Path, kb_category: str) -> list[dict]:
        doc = Document(str(file_path))
        paragraphs = []
        for para in doc.paragraphs:
            text = para.text.strip()
            if text:
                paragraphs.append(text)
        for table in doc.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    paragraphs.append(" | ".join(cells))

        full_text = "\n".join(paragraphs)
        if not full_text.strip():
            return []

        chunks = self._split_into_chunks(full_text)
        return [
            {
                "source": f"{kb_category}/{file_path.name}",
                "content": chunk,
                "kb_category": kb_category,
                "chunk_index": i,
                "file_name": file_path.name,
            }
            for i, chunk in enumerate(chunks)
        ]

    def _parse_text_file(self, file_path: Path, kb_category: str) -> list[dict]:
        text = file_path.read_text(encoding="utf-8")
        if not text.strip():
            return []

        chunks = self._split_into_chunks(text)
        return [
            {
                "source": f"{kb_category}/{file_path.name}",
                "content": chunk,
                "kb_category": kb_category,
                "chunk_index": i,
                "file_name": file_path.name,
            }
            for i, chunk in enumerate(chunks)
        ]

    def _split_into_chunks(self, text: str, chunk_size: int = 500, overlap: int = 50) -> list[str]:
        """将长文本分割为重叠的块（优化：800→500，减少TF-IDF计算量）"""
        paragraphs = text.split('\n')
        chunks = []
        current_chunk = []
        current_size = 0

        for paragraph in paragraphs:
            para = paragraph.strip()
            if not para:
                continue
            para_len = len(para)
            if para_len > chunk_size:
                if current_chunk:
                    chunks.append('\n'.join(current_chunk))
                    current_chunk = []
                    current_size = 0
                for i in range(0, para_len, chunk_size - overlap):
                    chunks.append(para[i : i + chunk_size])
                continue

            if current_size + para_len > chunk_size and current_chunk:
                chunks.append('\n'.join(current_chunk))
                current_chunk = []
                current_size = 0

            current_chunk.append(para)
            current_size += para_len

        if current_chunk:
            chunks.append('\n'.join(current_chunk))

        return [c for c in chunks if len(c.strip()) >= 50]

    # ==================== 分任务检索 ====================

    def search_by_task(self, query: str, task_type: str, activity_type: str = "", top_k_per_route: int = 0, debug: bool = False) -> dict:
        if not self._loaded:
            self.load_knowledge_base()

        if not self.chunks:
            return {"results": {}, "all_results": [], "debug": {"hit_routes": [], "total_chunks": 0}}

        route_config = TASK_ROUTES.get(task_type, TASK_ROUTES["plan"])
        debug_info = {"hit_routes": [], "route_details": [], "total_chunks": 0}
        grouped_results: Dict[str, list] = {}
        all_results: list = []

        for route in route_config:
            kb_cat = route["kb_category"]
            quota = top_k_per_route if top_k_per_route > 0 else route["quota"]
            route_label = route["label"]

            if kb_cat == "activity_type":
                actual_kb = ACTIVITY_TYPE_TO_KB.get(activity_type, "")
                if not actual_kb:
                    debug_info["route_details"].append({
                        "label": route_label,
                        "kb_category": "activity_type",
                        "resolved_kb": "未指定活动类型，跳过",
                        "count": 0,
                    })
                    continue
            else:
                actual_kb = kb_cat

            candidates = [c for c in self.chunks if c.get("kb_category") == actual_kb]
            scored = self._score_chunks_tfidf(candidates, query)
            scored.sort(key=lambda x: x["relevance_score"], reverse=True)
            selected = scored[:quota]

            if selected:
                grouped_results[actual_kb] = selected
                all_results.extend(selected)
                debug_info["hit_routes"].append(route_label)

            debug_info["route_details"].append({
                "label": route_label,
                "kb_category": kb_cat,
                "resolved_kb": actual_kb,
                "count": len(selected),
                "quota": quota,
            })

        debug_info["total_chunks"] = len(all_results)

        if debug:
            return {"results": grouped_results, "all_results": all_results, "debug": debug_info}

        return {"results": grouped_results, "all_results": all_results}

    def _score_chunks_tfidf(self, chunks: list[dict], query: str) -> list[dict]:
        if not self.tfidf_index.doc_vectors:
            return self._score_chunks_keyword(chunks, query)

        chunk_indices = {id(c): i for i, c in enumerate(self.chunks)}
        target_indices = []
        for c in chunks:
            idx = chunk_indices.get(id(c))
            if idx is not None:
                target_indices.append(idx)

        tfidf_results = self.tfidf_index.search(query, top_k=len(chunks))

        scored = []
        for doc_idx, tfidf_score in tfidf_results:
            if doc_idx in target_indices:
                chunk = self.chunks[doc_idx]
                scored.append({**chunk, "relevance_score": round(tfidf_score * 100, 2)})

        return scored

    def _score_chunks_keyword(self, chunks: list[dict], query: str) -> list[dict]:
        keywords = self._extract_keywords(query)
        scored = []
        for chunk in chunks:
            score = self._calculate_relevance(chunk["content"], keywords, query)
            scored.append({**chunk, "relevance_score": score})
        return scored

    # ==================== 兼容旧接口 ====================

    def search(self, query: str, top_k: int = 3) -> list[dict]:
        result = self.search_by_task(query, task_type="plan", activity_type="", top_k_per_route=top_k)
        return result["all_results"]

    def search_by_category(self, activity_type: str, top_k: int = 3) -> list[dict]:
        result = self.search_by_task("", task_type="plan", activity_type=activity_type, top_k_per_route=top_k)
        return result["all_results"]

    # ==================== Prompt 联动 ====================

    def get_context_text_grouped(self, grouped_results: Dict[str, list]) -> str:
        """将分组检索结果转换为带分类标注的Prompt上下文（含长度裁剪优化）"""
        if not grouped_results:
            return "暂无相关参考模板"

        category_labels = {
            "offline_salon": "线下沙龙参考",
            "online_livestream": "线上直播参考",
            "investment_meeting": "招商会参考",
            "review": "复盘参考",
            "general_template": "通用模板参考",
            "copywriting_material": "文案素材参考",
        }

        parts = []
        global_idx = 1
        for kb_cat, chunks in grouped_results.items():
            label = category_labels.get(kb_cat, kb_cat)
            parts.append(f"\n=== {label} ===\n")
            for chunk in chunks:
                content = chunk['content']
                # 限制每个 chunk 的长度，保留前后 200 字即可
                if len(content) > 400:
                    content = content[:200] + "\n...\n" + content[-200:]
                parts.append(f"【参考{global_idx}】来源: {chunk['source']}\n{content}\n")
                global_idx += 1

        return "\n".join(parts)

    def get_context_text(self, results: List[dict]) -> str:
        grouped: Dict[str, list] = {}
        for r in results:
            cat = r.get("kb_category", "unknown")
            grouped.setdefault(cat, []).append(r)
        return self.get_context_text_grouped(grouped)

    # ==================== 工具方法 ====================

    def _extract_keywords(self, text: str) -> list[str]:
        stop_words = {"的", "了", "是", "在", "和", "与", "等", "及", "对", "中", "为"}
        words = re.findall(r'[\u4e00-\u9fff]+', text)
        return [w for w in words if w not in stop_words and len(w) >= 2]

    def _calculate_relevance(self, content: str, keywords: list[str], original_query: str) -> float:
        score = 0.0
        content_lower = content.lower()
        for kw in keywords:
            count = content_lower.count(kw.lower())
            score += count * len(kw)
        if original_query.lower() in content_lower:
            score += 10
        return score

    def get_status(self) -> dict:
        if not self._loaded:
            self.load_knowledge_base()
        stats: Dict[str, int] = {}
        for c in self.chunks:
            cat = c.get("kb_category", "unknown")
            stats[cat] = stats.get(cat, 0) + 1
        return {
            "loaded": self._loaded,
            "total_chunks": len(self.chunks),
            "categories": stats,
            "kb_categories": list(KB_CATEGORIES.keys()),
            "tfidf_vocab_size": len(self.tfidf_index.idf),
        }


# ==================== 全局单例 ====================

_knowledge_service: Optional[KnowledgeService] = None


def get_knowledge_service() -> KnowledgeService:
    """获取知识库服务单例"""
    global _knowledge_service
    if _knowledge_service is None:
        from config import KNOWLEDGE_BASE_PATH
        _knowledge_service = KnowledgeService(KNOWLEDGE_BASE_PATH)
        _knowledge_service.load_knowledge_base()
    return _knowledge_service
