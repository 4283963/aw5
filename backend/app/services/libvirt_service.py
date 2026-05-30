import libvirt
import subprocess
import time
import uuid
from typing import Dict, List, Optional
from app.core.config import settings


class LibvirtService:
    def __init__(self):
        self._conn = None
    
    @property
    def conn(self):
        if self._conn is None or self._conn.isAlive() == 0:
            self._conn = libvirt.open(settings.LIBVIRT_URI)
        return self._conn
    
    def close(self):
        if self._conn:
            self._conn.close()
    
    def create_vm(self, vm_config: Dict) -> Dict:
        """创建虚拟机"""
        vm_name = vm_config.get("name", f"vm-{uuid.uuid4().hex[:8]}")
        cpu = vm_config.get("cpu", 2)
        memory = vm_config.get("memory", 4096) * 1024
        
        interfaces = vm_config.get("interfaces", [])
        network_xml = ""
        
        for iface in interfaces:
            bridge_name = iface.get("bridge_id", "virbr0")
            mac = iface.get("mac", self._generate_mac())
            network_xml += f"""
            <interface type='bridge'>
                <mac address='{mac}'/>
                <source bridge='{bridge_name}'/>
                <model type='virtio'/>
            </interface>
            """
        
        xml = f"""
        <domain type='kvm'>
            <name>{vm_name}</name>
            <memory unit='KiB'>{memory}</memory>
            <vcpu placement='static'>{cpu}</vcpu>
            <os>
                <type arch='x86_64' machine='pc-q35-6.0'>hvm</type>
                <boot dev='hd'/>
            </os>
            <devices>
                {network_xml}
                <graphics type='vnc' port='-1' autoport='yes'/>
            </devices>
        </domain>
        """
        
        try:
            dom = self.conn.defineXML(xml)
            dom.create()
            
            for iface in interfaces:
                bandwidth = iface.get("bandwidth_limit")
                if bandwidth:
                    self._set_bandwidth_limit(vm_name, iface.get("id"), bandwidth)
            
            return {
                "id": dom.UUIDString(),
                "name": vm_name,
                "status": "running",
                "cpu": cpu,
                "memory": memory
            }
        except Exception as e:
            return {"error": str(e)}
    
    def _generate_mac(self) -> str:
        """生成随机 MAC 地址"""
        return f"52:54:00:{uuid.uuid4().hex[:2]}:{uuid.uuid4().hex[:2]}:{uuid.uuid4().hex[:2]}"
    
    def _set_bandwidth_limit(self, vm_name: str, iface_name: str, bandwidth_mbps: int):
        """使用 TC 命令设置带宽限制"""
        try:
            iface = f"vnet{hash(iface_name) % 100}"
            rate = bandwidth_mbps * 1024
            
            subprocess.run([
                "tc", "qdisc", "add", "dev", iface,
                "root", "tbf", "rate", f"{rate}kbit",
                "burst", "15k", "latency", "50ms"
            ], check=True, capture_output=True)
        except Exception:
            pass
    
    def start_vm(self, vm_id: str) -> Dict:
        """启动虚拟机"""
        try:
            dom = self.conn.lookupByUUIDString(vm_id)
            if dom.isActive() == 0:
                dom.create()
            return {"id": vm_id, "status": "running"}
        except Exception as e:
            return {"error": str(e)}
    
    def stop_vm(self, vm_id: str) -> Dict:
        """停止虚拟机"""
        try:
            dom = self.conn.lookupByUUIDString(vm_id)
            if dom.isActive() == 1:
                dom.shutdown()
            return {"id": vm_id, "status": "stopped"}
        except Exception as e:
            return {"error": str(e)}
    
    def delete_vm(self, vm_id: str) -> Dict:
        """删除虚拟机"""
        try:
            dom = self.conn.lookupByUUIDString(vm_id)
            if dom.isActive() == 1:
                dom.destroy()
            dom.undefine()
            return {"id": vm_id, "status": "deleted"}
        except Exception as e:
            return {"error": str(e)}
    
    def list_vms(self) -> List[Dict]:
        """列出所有虚拟机"""
        vms = []
        try:
            for dom in self.conn.listAllDomains():
                info = dom.info()
                vms.append({
                    "id": dom.UUIDString(),
                    "name": dom.name(),
                    "status": "running" if dom.isActive() else "stopped",
                    "cpu": info[3],
                    "memory": info[2] // 1024
                })
        except Exception:
            pass
        return vms
    
    def get_vm_interfaces(self, vm_id: str) -> List[Dict]:
        """获取虚拟机的网络接口"""
        interfaces = []
        try:
            dom = self.conn.lookupByUUIDString(vm_id)
            ifaces = dom.interfaceAddresses(
                libvirt.VIR_DOMAIN_INTERFACE_ADDRESSES_SRC_AGENT, 0
            )
            for name, addr in ifaces.items():
                interfaces.append({
                    "name": name,
                    "hwaddr": addr["hwaddr"],
                    "addrs": addr.get("addrs", [])
                })
        except Exception:
            pass
        return interfaces
    
    def create_bridge(self, bridge_name: str) -> Dict:
        """创建网桥"""
        try:
            subprocess.run(["brctl", "addbr", bridge_name], check=True)
            subprocess.run(["ip", "link", "set", bridge_name, "up"], check=True)
            return {"name": bridge_name, "status": "created"}
        except Exception as e:
            return {"error": str(e)}
    
    def delete_bridge(self, bridge_name: str) -> Dict:
        """删除网桥"""
        try:
            subprocess.run(["ip", "link", "set", bridge_name, "down"], check=True)
            subprocess.run(["brctl", "delbr", bridge_name], check=True)
            return {"name": bridge_name, "status": "deleted"}
        except Exception as e:
            return {"error": str(e)}


libvirt_service = LibvirtService()
