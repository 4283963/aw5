from fastapi import APIRouter, Query
from typing import Dict, List, Optional
from pydantic import BaseModel
from app.services.quota_manager import quota_manager

router = APIRouter(prefix="/quota", tags=["quota"])


class QuotaSetRequest(BaseModel):
    vm_id: str
    vm_name: str = ""
    monthly_traffic_limit_bytes: int = 107374182400
    bandwidth_limit_mbps: int = 100
    throttled_bandwidth_mbps: int = 10


class RestoreRequest(BaseModel):
    vm_id: str
    interface: str


@router.get("/")
async def list_quotas() -> List[Dict]:
    """列出所有虚拟机配额"""
    return quota_manager.list_quotas()


@router.get("/{vm_id}")
async def get_quota(vm_id: str) -> Dict:
    """获取虚拟机配额详情"""
    result = quota_manager.get_quota(vm_id)
    if not result:
        return {
            "vm_id": vm_id,
            "monthly_traffic_limit": 0,
            "bandwidth_limit_mbps": 0,
            "throttled_bandwidth_mbps": 0,
            "is_throttled": False,
            "current_month_usage": {
                "rx_bytes": 0,
                "tx_bytes": 0,
                "total_bytes": 0,
                "usage_percent": 0,
                "year_month": ""
            }
        }
    return result


@router.post("/")
async def set_quota(request: QuotaSetRequest) -> Dict:
    """设置虚拟机流量配额"""
    return quota_manager.set_quota(
        vm_id=request.vm_id,
        vm_name=request.vm_name,
        monthly_limit_bytes=request.monthly_traffic_limit_bytes,
        bandwidth_mbps=request.bandwidth_limit_mbps,
        throttled_mbps=request.throttled_bandwidth_mbps
    )


@router.post("/restore")
async def restore_bandwidth(request: RestoreRequest) -> Dict:
    """恢复虚拟机带宽"""
    return quota_manager.restore_bandwidth(request.vm_id, request.interface)


@router.get("/throttled/list")
async def list_throttled_vms() -> List[Dict]:
    """获取被降速的虚拟机列表"""
    return quota_manager.get_throttled_vms()


@router.get("/logs/throttle")
async def get_throttle_logs(
    vm_id: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200)
) -> List[Dict]:
    """获取降速日志"""
    return quota_manager.get_throttle_logs(vm_id, limit)


@router.get("/events")
async def poll_events(
    since_id: int = Query(0, ge=0, description="上次拉取的最后事件 ID")
) -> Dict:
    """轮询降速/恢复事件（前端用于同步拓扑图状态）"""
    events = quota_manager.poll_events(since_id)
    last_id = max((e["id"] for e in events), default=since_id)
    return {
        "events": events,
        "last_id": last_id,
        "count": len(events)
    }
