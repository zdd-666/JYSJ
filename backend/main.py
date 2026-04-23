from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from config import CORS_ORIGINS

app = FastAPI(
    title="活动策划与复盘智能体",
    description="基于AI大模型的活动策划方案生成与复盘报告系统",
    version="1.0.0"
)

# CORS中间件配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {"message": "活动策划与复盘智能体 API", "status": "running"}

# 路由注册
from routes.plan import router as plan_router
from routes.review import router as review_router
from routes.knowledge import router as knowledge_router
from routes.history import router as history_router

app.include_router(plan_router, prefix="/api")
app.include_router(review_router, prefix="/api")
app.include_router(knowledge_router, prefix="/api")
app.include_router(history_router, prefix="/api")

# 启动时预加载知识库
@app.on_event("startup")
async def startup_event():
    from services.knowledge_service import get_knowledge_service
    get_knowledge_service()
    print("[OK] 系统启动完成")
