from __future__ import annotations
import os
from pathlib import Path
from typing import List
from dotenv import load_dotenv

load_dotenv()

# 项目根目录
BASE_DIR = Path(__file__).parent.parent

# DeepSeek API 配置
DEEPSEEK_API_KEY: str = os.getenv("DEEPSEEK_API_KEY", "sk-7ebb06a8f6764967b4220019c1991409")
DEEPSEEK_BASE_URL: str = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1")
DEEPSEEK_MODEL: str = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")

# 知识库路径
KNOWLEDGE_BASE_PATH: Path = BASE_DIR / "知识库"

# 数据存储目录
DATA_DIR: Path = BASE_DIR / "backend" / "data"
PLANS_DIR: Path = DATA_DIR / "plans"
REVIEWS_DIR: Path = DATA_DIR / "reviews"

# CORS配置
CORS_ORIGINS: List[str] = ["http://localhost:5176", "http://127.0.0.1:5176"]

# 确保数据目录存在
for dir_path in [DATA_DIR, PLANS_DIR, REVIEWS_DIR]:
    dir_path.mkdir(parents=True, exist_ok=True)
