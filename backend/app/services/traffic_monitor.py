import time
import os
import re
import threading
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError
from typing import Dict, List, Optional, Tuple
from datetime import datetime, timedelta
from collections import defaultdict, deque
from dataclasses import dataclass, field
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.core.config import settings
from app.core.database import NetworkTraffic, SessionLocal
from app.services.quota_manager import quota_manager


READ_TIMEOUT = 1.0
MAX_WORKERS = 10
FAILURE_THRESHOLD = 3
CIRCUIT_BREAKER_DURATION = 30
MAX_RETRY_DELAY = 5
MAX_STATS_HISTORY = 100


@dataclass
class InterfaceStats:
    rx_bytes: int = 0
    rx_packets: int = 0
    rx_errors: int = 0
    rx_drop: int = 0
    tx_bytes: int = 0
    tx_packets: int = 0
    tx_errors: int = 0
    tx_drop: int = 0


@dataclass
class InterfaceHealth:
    consecutive_failures: int = 0
    last_failure_time: Optional[datetime] = None
    circuit_breaker_until: Optional[datetime] = None
    total_success: int = 0
    total_failures: int = 0
    avg_read_time: float = 0.0
    read_times: deque = field(default_factory=lambda: deque(maxlen=MAX_STATS_HISTORY))


@dataclass
class MonitorHealth:
    is_running: bool = False
    last_successful_run: Optional[datetime] = None
    last_run_error: Optional[str] = None
    total_cycles: int = 0
    successful_cycles: int = 0
    failed_cycles: int = 0
    active_interfaces: int = 0
    failed_interfaces: int = 0
    circuit_broken_interfaces: int = 0


class TrafficMonitor:
    def __init__(self):
        self._running = False
        self._lock = threading.RLock()
        self._last_read: Dict[str, InterfaceStats] = {}
        self._interface_health: Dict[str, InterfaceHealth] = defaultdict(InterfaceHealth)
        self._health = MonitorHealth()
        self._executor = ThreadPoolExecutor(max_workers=MAX_WORKERS, thread_name_prefix="traffic-reader")
        self._collector_thread: Optional[threading.Thread] = None

    def start_monitoring(self):
        self._running = True
        self._health.is_running = True
        interval = settings.NET_TRAFFIC_INTERVAL
        
        while self._running:
            cycle_start = time.time()
            try:
                self._collect_and_save()
                self._health.successful_cycles += 1
                self._health.last_successful_run = datetime.utcnow()
                self._health.last_run_error = None
            except Exception as e:
                self._health.failed_cycles += 1
                self._health.last_run_error = str(e)
            finally:
                self._health.total_cycles += 1
            
            elapsed = time.time() - cycle_start
            sleep_time = max(0, interval - elapsed)
            time.sleep(sleep_time)
        
        self._health.is_running = False

    def stop(self):
        self._running = False
        if self._executor:
            self._executor.shutdown(wait=False)

    def _is_interface_circuit_broken(self, iface: str) -> bool:
        health = self._interface_health[iface]
        if health.circuit_breaker_until and datetime.utcnow() < health.circuit_breaker_until:
            return True
        if health.circuit_breaker_until and datetime.utcnow() >= health.circuit_breaker_until:
            health.circuit_breaker_until = None
            health.consecutive_failures = 0
        return False

    def _record_failure(self, iface: str, error: str):
        health = self._interface_health[iface]
        health.consecutive_failures += 1
        health.total_failures += 1
        health.last_failure_time = datetime.utcnow()
        
        if health.consecutive_failures >= FAILURE_THRESHOLD:
            health.circuit_breaker_until = datetime.utcnow() + timedelta(seconds=CIRCUIT_BREAKER_DURATION)

    def _record_success(self, iface: str, read_time: float):
        health = self._interface_health[iface]
        health.consecutive_failures = 0
        health.total_success += 1
        health.read_times.append(read_time)
        if health.read_times:
            health.avg_read_time = sum(health.read_times) / len(health.read_times)

    def _read_single_interface(self, iface: str) -> Tuple[str, Optional[InterfaceStats], float]:
        start_time = time.time()
        
        try:
            stats = InterfaceStats()
            sys_net_path = f"/sys/class/net/{iface}/statistics"
            
            if os.path.exists(sys_net_path):
                stats_files = {
                    'rx_bytes': 'rx_bytes',
                    'rx_packets': 'rx_packets',
                    'rx_errors': 'rx_errors',
                    'rx_drop': 'rx_dropped',
                    'tx_bytes': 'tx_bytes',
                    'tx_packets': 'tx_packets',
                    'tx_errors': 'tx_errors',
                    'tx_drop': 'tx_dropped',
                }
                
                for attr, filename in stats_files.items():
                    filepath = os.path.join(sys_net_path, filename)
                    try:
                        with open(filepath, 'r', buffering=0) as f:
                            content = f.read().strip()
                            if content:
                                setattr(stats, attr, int(content))
                    except (IOError, ValueError):
                        pass
            else:
                raise FileNotFoundError(f"Interface {iface} statistics not found")
            
            elapsed = time.time() - start_time
            return (iface, stats, elapsed)
            
        except Exception as e:
            elapsed = time.time() - start_time
            raise RuntimeError(f"Failed to read {iface}: {str(e)}") from e

    def _discover_interfaces(self) -> List[str]:
        interfaces = []
        
        try:
            with open('/proc/net/dev', 'r', buffering=8192) as f:
                for line in f.readlines()[2:]:
                    line = line.strip()
                    if not line:
                        continue
                    
                    parts = re.split(r'[:\s]+', line)
                    if len(parts) < 2:
                        continue
                    
                    iface = parts[0]
                    if iface.startswith(('vnet', 'virbr', 'tap')):
                        interfaces.append(iface)
        except Exception:
            pass
        
        return interfaces

    def _read_all_interfaces(self) -> Dict[str, InterfaceStats]:
        interfaces = self._discover_interfaces()
        results: Dict[str, InterfaceStats] = {}
        
        if not interfaces:
            return results
        
        available_interfaces = []
        circuit_broken_count = 0
        
        for iface in interfaces:
            if self._is_interface_circuit_broken(iface):
                circuit_broken_count += 1
                continue
            available_interfaces.append(iface)
        
        self._health.active_interfaces = len(available_interfaces)
        self._health.circuit_broken_interfaces = circuit_broken_count
        self._health.failed_interfaces = 0
        
        if not available_interfaces:
            return results
        
        futures = {}
        for iface in available_interfaces:
            try:
                future = self._executor.submit(self._read_single_interface, iface)
                futures[future] = iface
            except Exception:
                self._record_failure(iface, "Failed to submit read task")
        
        failed_count = 0
        for future in futures:
            iface = futures[future]
            try:
                result_iface, stats, elapsed = future.result(timeout=READ_TIMEOUT)
                if stats:
                    results[result_iface] = stats
                    self._record_success(iface, elapsed)
            except FutureTimeoutError:
                self._record_failure(iface, f"Read timeout after {READ_TIMEOUT}s")
                failed_count += 1
            except Exception as e:
                self._record_failure(iface, str(e))
                failed_count += 1
        
        self._health.failed_interfaces = failed_count
        
        return results

    def _collect_and_save(self):
        current_data = self._read_all_interfaces()
        now = datetime.utcnow()
        interval = settings.NET_TRAFFIC_INTERVAL
        
        if not current_data:
            return
        
        traffic_records = []
        
        with self._lock:
            for iface, stats in current_data.items():
                vm_id = self._get_vm_id_from_interface(iface)
                last_stats = self._last_read.get(iface)
                
                rx_speed = 0.0
                tx_speed = 0.0
                
                if last_stats:
                    rx_diff = stats.rx_bytes - last_stats.rx_bytes
                    tx_diff = stats.tx_bytes - last_stats.tx_bytes
                    
                    rx_speed = max(0, rx_diff) / interval
                    tx_speed = max(0, tx_diff) / interval
                    
                    if rx_diff > 0 or tx_diff > 0:
                        try:
                            quota_manager.accumulate_and_check(vm_id, iface, max(0, rx_diff), max(0, tx_diff))
                        except Exception:
                            pass
                
                traffic_records.append({
                    'time': now,
                    'vm_id': vm_id,
                    'interface': iface,
                    'rx_bytes': stats.rx_bytes,
                    'tx_bytes': stats.tx_bytes,
                    'rx_packets': stats.rx_packets,
                    'tx_packets': stats.tx_packets,
                    'rx_speed': rx_speed,
                    'tx_speed': tx_speed
                })
                
                self._last_read[iface] = stats
        
        if traffic_records:
            self._bulk_insert_traffic(traffic_records)

    def _bulk_insert_traffic(self, records: List[Dict]):
        if not records:
            return
        
        db = SessionLocal()
        try:
            db.execute(
                text("""
                    INSERT INTO network_traffic 
                    (time, vm_id, interface, rx_bytes, tx_bytes, rx_packets, tx_packets, rx_speed, tx_speed)
                    VALUES 
                    (:time, :vm_id, :interface, :rx_bytes, :tx_bytes, :rx_packets, :tx_packets, :rx_speed, :tx_speed)
                """),
                records
            )
            db.commit()
        except Exception:
            try:
                for record in records:
                    traffic = NetworkTraffic(**record)
                    db.add(traffic)
                db.commit()
            except Exception:
                db.rollback()
        finally:
            db.close()

    def _get_vm_id_from_interface(self, iface: str) -> str:
        return f"vm-{hash(iface) % 1000:03d}"

    def get_health_status(self) -> Dict:
        with self._lock:
            interface_stats = []
            for iface, health in self._interface_health.items():
                is_broken = self._is_interface_circuit_broken(iface)
                interface_stats.append({
                    'interface': iface,
                    'consecutive_failures': health.consecutive_failures,
                    'total_success': health.total_success,
                    'total_failures': health.total_failures,
                    'avg_read_time_ms': round(health.avg_read_time * 1000, 2),
                    'is_circuit_broken': is_broken,
                    'circuit_breaker_until': health.circuit_breaker_until.isoformat() 
                        if health.circuit_breaker_until else None
                })
            
            return {
                'monitor': {
                    'is_running': self._health.is_running,
                    'last_successful_run': self._health.last_successful_run.isoformat() 
                        if self._health.last_successful_run else None,
                    'last_run_error': self._health.last_run_error,
                    'total_cycles': self._health.total_cycles,
                    'successful_cycles': self._health.successful_cycles,
                    'failed_cycles': self._health.failed_cycles,
                    'success_rate': round(
                        self._health.successful_cycles / max(1, self._health.total_cycles) * 100, 2
                    )
                },
                'interfaces': {
                    'active': self._health.active_interfaces,
                    'failed': self._health.failed_interfaces,
                    'circuit_broken': self._health.circuit_broken_interfaces,
                    'total': self._health.active_interfaces + self._health.failed_interfaces + self._health.circuit_broken_interfaces,
                    'details': interface_stats
                }
            }

    def reset_circuit_breaker(self, iface: Optional[str] = None) -> Dict:
        reset_count = 0
        if iface:
            if iface in self._interface_health:
                health = self._interface_health[iface]
                health.circuit_breaker_until = None
                health.consecutive_failures = 0
                reset_count = 1
        else:
            for health in self._interface_health.values():
                if health.circuit_breaker_until:
                    health.circuit_breaker_until = None
                    health.consecutive_failures = 0
                    reset_count += 1
        
        return {'reset_count': reset_count}

    @staticmethod
    def get_traffic_history(db: Session, vm_id: str, start_time: datetime, end_time: datetime) -> List[Dict]:
        records = db.query(NetworkTraffic).filter(
            NetworkTraffic.vm_id == vm_id,
            NetworkTraffic.time >= start_time,
            NetworkTraffic.time <= end_time
        ).order_by(NetworkTraffic.time).all()
        
        return [
            {
                "time": r.time.isoformat(),
                "interface": r.interface,
                "rx_bytes": r.rx_bytes,
                "tx_bytes": r.tx_bytes,
                "rx_speed": r.rx_speed,
                "tx_speed": r.tx_speed
            }
            for r in records
        ]

    @staticmethod
    def get_current_traffic(db: Session, vm_id: Optional[str] = None) -> List[Dict]:
        query = db.query(NetworkTraffic).order_by(NetworkTraffic.time.desc())
        
        if vm_id:
            query = query.filter(NetworkTraffic.vm_id == vm_id)
        
        records = query.limit(200).all()
        
        result = {}
        for r in records:
            key = f"{r.vm_id}-{r.interface}"
            if key not in result or r.time > result[key]["time"]:
                result[key] = {
                    "vm_id": r.vm_id,
                    "interface": r.interface,
                    "time": r.time.isoformat() if hasattr(r.time, 'isoformat') else r.time,
                    "rx_speed": r.rx_speed,
                    "tx_speed": r.tx_speed
                }
        
        return list(result.values())


traffic_monitor = TrafficMonitor()
