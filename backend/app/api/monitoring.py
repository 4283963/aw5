from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from typing import Dict, List, Optional
from datetime import datetime, timedelta
from app.core.database import get_db
from app.services.traffic_monitor import TrafficMonitor, traffic_monitor

router = APIRouter(prefix="/monitoring", tags=["monitoring"])


@router.get("/traffic/current")
async def get_current_traffic(
    vm_id: Optional[str] = None,
    db: Session = Depends(get_db)
) -> List[Dict]:
    """获取当前网络流量数据"""
    return TrafficMonitor.get_current_traffic(db, vm_id)


@router.get("/traffic/history")
async def get_traffic_history(
    vm_id: str,
    hours: int = Query(1, ge=1, le=168),
    db: Session = Depends(get_db)
) -> Dict:
    """获取网络流量历史数据"""
    end_time = datetime.utcnow()
    start_time = end_time - timedelta(hours=hours)
    
    data = TrafficMonitor.get_traffic_history(db, vm_id, start_time, end_time)
    
    interfaces = {}
    for record in data:
        iface = record["interface"]
        if iface not in interfaces:
            interfaces[iface] = []
        interfaces[iface].append(record)
    
    return {
        "vm_id": vm_id,
        "start_time": start_time.isoformat(),
        "end_time": end_time.isoformat(),
        "interfaces": interfaces,
        "summary": {
            "total_records": len(data),
            "interface_count": len(interfaces)
        }
    }


@router.get("/traffic/realtime")
async def get_realtime_traffic(
    vm_id: Optional[str] = None
) -> Dict:
    """获取实时流量统计（模拟）"""
    import random
    
    if vm_id:
        vms = [vm_id]
    else:
        vms = [f"vm-{i:03d}" for i in range(1, 6)]
    
    result = {}
    for vm in vms:
        result[vm] = {
            "rx_speed": random.randint(1000, 100000) / 8,
            "tx_speed": random.randint(1000, 50000) / 8,
            "rx_total": random.randint(1000000, 100000000),
            "tx_total": random.randint(1000000, 50000000)
        }
    
    return result


@router.get("/system/status")
async def get_system_status() -> Dict:
    """获取系统状态"""
    import psutil
    
    return {
        "cpu": {
            "usage": psutil.cpu_percent(),
            "count": psutil.cpu_count()
        },
        "memory": {
            "total": psutil.virtual_memory().total,
            "available": psutil.virtual_memory().available,
            "used": psutil.virtual_memory().used,
            "percent": psutil.virtual_memory().percent
        },
        "disk": {
            "total": psutil.disk_usage('/').total,
            "used": psutil.disk_usage('/').used,
            "percent": psutil.disk_usage('/').percent
        },
        "network": {
            "bytes_sent": psutil.net_io_counters().bytes_sent,
            "bytes_recv": psutil.net_io_counters().bytes_recv,
            "packets_sent": psutil.net_io_counters().packets_sent,
            "packets_recv": psutil.net_io_counters().packets_recv
        }
    }


@router.get("/health")
async def get_monitor_health() -> Dict:
    """获取流量监控器健康状态"""
    return traffic_monitor.get_health_status()


@router.post("/circuit-breaker/reset")
async def reset_circuit_breaker(
    interface: Optional[str] = Query(None, description="要重置的接口名称，不提供则重置所有")
) -> Dict:
    """重置接口的熔断状态"""
    result = traffic_monitor.reset_circuit_breaker(interface)
    return {
        "success": True,
        "message": f"已重置 {result['reset_count']} 个接口的熔断状态"
    }


@router.get("/alerts")
async def get_monitoring_alerts() -> Dict:
    """获取监控告警信息"""
    health = traffic_monitor.get_health_status()
    alerts = []
    
    monitor = health.get('monitor', {})
    if monitor.get('success_rate', 100) < 80:
        alerts.append({
            'level': 'critical',
            'type': 'monitor_failure_rate',
            'message': f"监控成功率过低: {monitor.get('success_rate', 0)}%"
        })
    
    interfaces = health.get('interfaces', {})
    if interfaces.get('circuit_broken', 0) > 0:
        alerts.append({
            'level': 'warning',
            'type': 'circuit_breaker_active',
            'message': f"{interfaces['circuit_broken']} 个接口处于熔断状态"
        })
    
    if interfaces.get('failed', 0) > 0:
        alerts.append({
            'level': 'warning',
            'type': 'interface_read_failure',
            'message': f"{interfaces['failed']} 个接口读取失败"
        })
    
    for iface_detail in interfaces.get('details', []):
        if iface_detail.get('avg_read_time_ms', 0) > 500:
            alerts.append({
                'level': 'warning',
                'type': 'slow_interface_read',
                'message': f"接口 {iface_detail['interface']} 读取缓慢: {iface_detail['avg_read_time_ms']}ms"
            })
        if iface_detail.get('consecutive_failures', 0) > 0:
            alerts.append({
                'level': 'warning',
                'type': 'interface_consecutive_failures',
                'message': f"接口 {iface_detail['interface']} 连续失败 {iface_detail['consecutive_failures']} 次"
            })
    
    return {
        "alerts": alerts,
        "alert_count": len(alerts),
        "critical_count": sum(1 for a in alerts if a['level'] == 'critical'),
        "warning_count": sum(1 for a in alerts if a['level'] == 'warning')
    }
