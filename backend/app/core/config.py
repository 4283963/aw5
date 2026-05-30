from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    API_V1_STR: str = "/api/v1"
    PROJECT_NAME: str = "云主机虚拟化管理平台"
    
    LIBVIRT_URI: str = "qemu:///system"
    
    TIMESCALEDB_HOST: str = "localhost"
    TIMESCALEDB_PORT: int = 5432
    TIMESCALEDB_USER: str = "postgres"
    TIMESCALEDB_PASSWORD: str = "postgres"
    TIMESCALEDB_DB: str = "cloud_host"
    
    NET_TRAFFIC_INTERVAL: int = 5
    
    CORS_ORIGINS: list = ["http://localhost:3000", "http://127.0.0.1:3000"]

    class Config:
        env_file = ".env"


settings = Settings()
