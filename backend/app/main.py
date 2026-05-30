from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import threading
import time

from app.core.config import settings
from app.api import topology, vms, monitoring, quota
from app.services.traffic_monitor import traffic_monitor


@asynccontextmanager
async def lifespan(app: FastAPI):
    monitor_thread = threading.Thread(
        target=traffic_monitor.start_monitoring,
        daemon=True
    )
    monitor_thread.start()
    yield
    traffic_monitor.stop()


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(topology.router, prefix=settings.API_V1_STR)
app.include_router(vms.router, prefix=settings.API_V1_STR)
app.include_router(monitoring.router, prefix=settings.API_V1_STR)
app.include_router(quota.router, prefix=settings.API_V1_STR)


@app.get("/")
async def root():
    return {"message": "云主机虚拟化管理平台 API", "version": "1.0.0"}


@app.get("/health")
async def health_check():
    return {"status": "healthy"}
