from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.db.session import init_db, SessionLocal
from app.api import auth, money, planning_api, analytics_api, ai_api

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    # seed demo account in dev so the app is alive immediately
    if settings.environment == "dev":
        try:
            from app.seed import seed
            with SessionLocal() as db:
                seed(db)
        except Exception as e:
            print("seed skipped:", e)
    yield


app = FastAPI(title="AI Wallet API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return resp


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    return JSONResponse(status_code=500,
                        content={"detail": "Something went wrong."})


app.include_router(auth.router)
app.include_router(money.router)
app.include_router(planning_api.router)
app.include_router(analytics_api.router)
app.include_router(ai_api.router)


@app.get("/api/health")
def health():
    return {"ok": True, "service": settings.app_name,
            "ai_provider": settings.ai_provider}
