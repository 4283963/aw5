from sqlalchemy import create_engine, Column, Integer, String, BigInteger, DateTime, Float, Boolean, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime
from .config import settings

SQLALCHEMY_DATABASE_URL = f"postgresql://{settings.TIMESCALEDB_USER}:{settings.TIMESCALEDB_PASSWORD}@{settings.TIMESCALEDB_HOST}:{settings.TIMESCALEDB_PORT}/{settings.TIMESCALEDB_DB}"

engine = create_engine(SQLALCHEMY_DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


class NetworkTraffic(Base):
    __tablename__ = "network_traffic"
    
    time = Column(DateTime(timezone=True), primary_key=True, default=datetime.utcnow)
    vm_id = Column(String, primary_key=True)
    interface = Column(String, primary_key=True)
    rx_bytes = Column(BigInteger)
    tx_bytes = Column(BigInteger)
    rx_packets = Column(BigInteger)
    tx_packets = Column(BigInteger)
    rx_speed = Column(Float)
    tx_speed = Column(Float)


class VMQuota(Base):
    __tablename__ = "vm_quota"

    vm_id = Column(String, primary_key=True)
    vm_name = Column(String, default="")
    monthly_traffic_limit = Column(BigInteger, default=107374182400)
    bandwidth_limit_mbps = Column(Integer, default=100)
    throttled_bandwidth_mbps = Column(Integer, default=10)
    is_throttled = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class MonthlyTrafficUsage(Base):
    __tablename__ = "monthly_traffic_usage"

    id = Column(Integer, primary_key=True, autoincrement=True)
    vm_id = Column(String, nullable=False, index=True)
    year_month = Column(String, nullable=False, index=True)
    total_rx_bytes = Column(BigInteger, default=0)
    total_tx_bytes = Column(BigInteger, default=0)
    total_bytes = Column(BigInteger, default=0)
    last_updated = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    class Config:
        unique_constraints = [('vm_id', 'year_month')]


class ThrottleLog(Base):
    __tablename__ = "throttle_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    vm_id = Column(String, nullable=False, index=True)
    interface = Column(String, nullable=False)
    event_type = Column(String, nullable=False)
    original_bandwidth_mbps = Column(Integer)
    new_bandwidth_mbps = Column(Integer)
    monthly_usage_bytes = Column(BigInteger)
    monthly_limit_bytes = Column(BigInteger)
    reason = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_timescaledb():
    with engine.connect() as conn:
        conn.execute("""
            SELECT create_hypertable('network_traffic', 'time', 
            if_not_exists => TRUE);
        """)
