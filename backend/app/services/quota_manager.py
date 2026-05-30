import subprocess
import threading
import json
from typing import Dict, List, Optional
from datetime import datetime
from collections import deque

from app.core.database import SessionLocal, VMQuota, MonthlyTrafficUsage, ThrottleLog


class QuotaManager:
    THROTTLE_RATIO = 0.1

    def __init__(self):
        self._lock = threading.RLock()
        self._pending_events: deque = deque(maxlen=200)
        self._last_event_id = 0

    def accumulate_and_check(self, vm_id: str, iface: str, rx_diff: int, tx_diff: int):
        if rx_diff < 0 or tx_diff < 0:
            return

        now = datetime.utcnow()
        year_month = now.strftime("%Y-%m")

        db = SessionLocal()
        try:
            usage = db.query(MonthlyTrafficUsage).filter(
                MonthlyTrafficUsage.vm_id == vm_id,
                MonthlyTrafficUsage.year_month == year_month
            ).first()

            if not usage:
                usage = MonthlyTrafficUsage(
                    vm_id=vm_id,
                    year_month=year_month,
                    total_rx_bytes=0,
                    total_tx_bytes=0,
                    total_bytes=0
                )
                db.add(usage)
                db.flush()

            usage.total_rx_bytes += rx_diff
            usage.total_tx_bytes += tx_diff
            usage.total_bytes = usage.total_rx_bytes + usage.total_tx_bytes
            usage.last_updated = now

            quota = db.query(VMQuota).filter(VMQuota.vm_id == vm_id).first()
            if not quota:
                db.commit()
                return

            if usage.total_bytes >= quota.monthly_traffic_limit and not quota.is_throttled:
                self._apply_throttle(db, vm_id, iface, quota, usage)

            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()

    def _apply_throttle(self, db, vm_id: str, iface: str, quota: VMQuota, usage: MonthlyTrafficUsage):
        original_bw = quota.bandwidth_limit_mbps
        throttled_bw = quota.throttled_bandwidth_mbps

        self._execute_tc_throttle(iface, throttled_bw)

        quota.is_throttled = True
        quota.updated_at = datetime.utcnow()

        log = ThrottleLog(
            vm_id=vm_id,
            interface=iface,
            event_type="throttle",
            original_bandwidth_mbps=original_bw,
            new_bandwidth_mbps=throttled_bw,
            monthly_usage_bytes=usage.total_bytes,
            monthly_limit_bytes=quota.monthly_traffic_limit,
            reason=f"月流量超额: {usage.total_bytes} >= {quota.monthly_traffic_limit}, "
                   f"带宽从 {original_bw}Mbps 降至 {throttled_bw}Mbps"
        )
        db.add(log)

        self._push_event({
            "type": "vm_throttled",
            "vm_id": vm_id,
            "interface": iface,
            "original_bandwidth_mbps": original_bw,
            "new_bandwidth_mbps": throttled_bw,
            "monthly_usage_bytes": usage.total_bytes,
            "monthly_limit_bytes": quota.monthly_traffic_limit,
            "timestamp": datetime.utcnow().isoformat()
        })

    def _execute_tc_throttle(self, iface: str, bandwidth_mbps: int):
        rate_kbit = bandwidth_mbps * 1024
        try:
            subprocess.run(
                ["tc", "qdisc", "del", "dev", iface, "root"],
                capture_output=True, timeout=5
            )
        except Exception:
            pass

        try:
            subprocess.run([
                "tc", "qdisc", "add", "dev", iface,
                "root", "tbf",
                "rate", f"{rate_kbit}kbit",
                "burst", "15k",
                "latency", "50ms"
            ], check=True, capture_output=True, timeout=5)
        except Exception:
            pass

    def restore_bandwidth(self, vm_id: str, iface: str) -> Dict:
        db = SessionLocal()
        try:
            quota = db.query(VMQuota).filter(VMQuota.vm_id == vm_id).first()
            if not quota:
                return {"error": f"VM {vm_id} 无配额记录"}

            original_bw = quota.bandwidth_limit_mbps
            self._execute_tc_throttle(iface, original_bw)

            quota.is_throttled = False
            quota.updated_at = datetime.utcnow()

            year_month = datetime.utcnow().strftime("%Y-%m")
            usage = db.query(MonthlyTrafficUsage).filter(
                MonthlyTrafficUsage.vm_id == vm_id,
                MonthlyTrafficUsage.year_month == year_month
            ).first()

            log = ThrottleLog(
                vm_id=vm_id,
                interface=iface,
                event_type="restore",
                original_bandwidth_mbps=quota.throttled_bandwidth_mbps,
                new_bandwidth_mbps=original_bw,
                monthly_usage_bytes=usage.total_bytes if usage else 0,
                monthly_limit_bytes=quota.monthly_traffic_limit,
                reason=f"带宽恢复至 {original_bw}Mbps"
            )
            db.add(log)
            db.commit()

            self._push_event({
                "type": "vm_restored",
                "vm_id": vm_id,
                "interface": iface,
                "restored_bandwidth_mbps": original_bw,
                "timestamp": datetime.utcnow().isoformat()
            })

            return {"success": True, "vm_id": vm_id, "restored_bandwidth_mbps": original_bw}
        except Exception as e:
            db.rollback()
            return {"error": str(e)}
        finally:
            db.close()

    def set_quota(self, vm_id: str, vm_name: str, monthly_limit_bytes: int,
                  bandwidth_mbps: int, throttled_mbps: int) -> Dict:
        db = SessionLocal()
        try:
            quota = db.query(VMQuota).filter(VMQuota.vm_id == vm_id).first()
            if not quota:
                quota = VMQuota(vm_id=vm_id)
                db.add(quota)
                db.flush()

            quota.vm_name = vm_name
            quota.monthly_traffic_limit = monthly_limit_bytes
            quota.bandwidth_limit_mbps = bandwidth_mbps
            quota.throttled_bandwidth_mbps = throttled_mbps
            db.commit()

            return {
                "vm_id": vm_id,
                "monthly_traffic_limit": quota.monthly_traffic_limit,
                "bandwidth_limit_mbps": quota.bandwidth_limit_mbps,
                "throttled_bandwidth_mbps": quota.throttled_bandwidth_mbps,
                "is_throttled": quota.is_throttled
            }
        except Exception as e:
            db.rollback()
            return {"error": str(e)}
        finally:
            db.close()

    def get_quota(self, vm_id: str) -> Optional[Dict]:
        db = SessionLocal()
        try:
            quota = db.query(VMQuota).filter(VMQuota.vm_id == vm_id).first()
            if not quota:
                return None

            year_month = datetime.utcnow().strftime("%Y-%m")
            usage = db.query(MonthlyTrafficUsage).filter(
                MonthlyTrafficUsage.vm_id == vm_id,
                MonthlyTrafficUsage.year_month == year_month
            ).first()

            return {
                "vm_id": quota.vm_id,
                "vm_name": quota.vm_name,
                "monthly_traffic_limit": quota.monthly_traffic_limit,
                "bandwidth_limit_mbps": quota.bandwidth_limit_mbps,
                "throttled_bandwidth_mbps": quota.throttled_bandwidth_mbps,
                "is_throttled": quota.is_throttled,
                "current_month_usage": {
                    "rx_bytes": usage.total_rx_bytes if usage else 0,
                    "tx_bytes": usage.total_tx_bytes if usage else 0,
                    "total_bytes": usage.total_bytes if usage else 0,
                    "usage_percent": round(
                        (usage.total_bytes / quota.monthly_traffic_limit * 100) if usage and quota.monthly_traffic_limit > 0 else 0, 2
                    ),
                    "year_month": year_month
                }
            }
        finally:
            db.close()

    def list_quotas(self) -> List[Dict]:
        db = SessionLocal()
        try:
            quotas = db.query(VMQuota).all()
            year_month = datetime.utcnow().strftime("%Y-%m")
            result = []
            for q in quotas:
                usage = db.query(MonthlyTrafficUsage).filter(
                    MonthlyTrafficUsage.vm_id == q.vm_id,
                    MonthlyTrafficUsage.year_month == year_month
                ).first()
                result.append({
                    "vm_id": q.vm_id,
                    "vm_name": q.vm_name,
                    "monthly_traffic_limit": q.monthly_traffic_limit,
                    "bandwidth_limit_mbps": q.bandwidth_limit_mbps,
                    "throttled_bandwidth_mbps": q.throttled_bandwidth_mbps,
                    "is_throttled": q.is_throttled,
                    "current_month_usage": {
                        "total_bytes": usage.total_bytes if usage else 0,
                        "usage_percent": round(
                            (usage.total_bytes / q.monthly_traffic_limit * 100) if usage and q.monthly_traffic_limit > 0 else 0, 2
                        )
                    }
                })
            return result
        finally:
            db.close()

    def get_throttle_logs(self, vm_id: Optional[str] = None, limit: int = 50) -> List[Dict]:
        db = SessionLocal()
        try:
            query = db.query(ThrottleLog).order_by(ThrottleLog.created_at.desc())
            if vm_id:
                query = query.filter(ThrottleLog.vm_id == vm_id)
            logs = query.limit(limit).all()
            return [
                {
                    "id": log.id,
                    "vm_id": log.vm_id,
                    "interface": log.interface,
                    "event_type": log.event_type,
                    "original_bandwidth_mbps": log.original_bandwidth_mbps,
                    "new_bandwidth_mbps": log.new_bandwidth_mbps,
                    "monthly_usage_bytes": log.monthly_usage_bytes,
                    "monthly_limit_bytes": log.monthly_limit_bytes,
                    "reason": log.reason,
                    "created_at": log.created_at.isoformat() if log.created_at else None
                }
                for log in logs
            ]
        finally:
            db.close()

    def _push_event(self, event: Dict):
        with self._lock:
            self._last_event_id += 1
            event["id"] = self._last_event_id
            self._pending_events.append(event)

    def poll_events(self, since_id: int = 0) -> List[Dict]:
        with self._lock:
            return [e for e in self._pending_events if e["id"] > since_id]

    def get_throttled_vms(self) -> List[Dict]:
        db = SessionLocal()
        try:
            throttled = db.query(VMQuota).filter(VMQuota.is_throttled == True).all()
            return [
                {
                    "vm_id": q.vm_id,
                    "vm_name": q.vm_name,
                    "throttled_bandwidth_mbps": q.throttled_bandwidth_mbps,
                    "original_bandwidth_mbps": q.bandwidth_limit_mbps
                }
                for q in throttled
            ]
        finally:
            db.close()


quota_manager = QuotaManager()
