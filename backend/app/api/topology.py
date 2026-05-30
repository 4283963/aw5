from fastapi import APIRouter, HTTPException
from typing import Dict, List
from app.models.topology import TopologyData, TopologyDeployRequest
from app.services.libvirt_service import libvirt_service

router = APIRouter(prefix="/topology", tags=["topology"])


@router.post("/deploy")
async def deploy_topology(request: TopologyDeployRequest) -> Dict:
    """部署拓扑结构"""
    topology = request.topology
    results = {
        "vms": [],
        "bridges": [],
        "errors": []
    }
    
    for node in topology.nodes:
        node_type = node.get("type")
        
        if node_type == "bridge":
            bridge_result = libvirt_service.create_bridge(
                node.get("bridge_name", node.get("name"))
            )
            if "error" in bridge_result:
                results["errors"].append(bridge_result["error"])
            else:
                results["bridges"].append(bridge_result)
        
        elif node_type == "vm":
            vm_result = libvirt_service.create_vm(node)
            if "error" in vm_result:
                results["errors"].append(vm_result["error"])
            else:
                results["vms"].append(vm_result)
    
    return {
        "success": len(results["errors"]) == 0,
        "results": results,
        "message": "拓扑部署完成" if len(results["errors"]) == 0 else "部署过程中有错误"
    }


@router.post("/validate")
async def validate_topology(topology: TopologyData) -> Dict:
    """验证拓扑结构"""
    errors = []
    warnings = []
    
    vm_nodes = [n for n in topology.nodes if n.get("type") == "vm"]
    bridge_nodes = [n for n in topology.nodes if n.get("type") == "bridge"]
    
    if len(vm_nodes) == 0:
        warnings.append("拓扑中没有虚拟机节点")
    
    for conn in topology.connections:
        has_source = any(n.get("id") == conn.source for n in topology.nodes)
        has_target = any(n.get("id") == conn.target for n in topology.nodes)
        
        if not has_source:
            errors.append(f"连接 {conn.id} 的源节点不存在")
        if not has_target:
            errors.append(f"连接 {conn.id} 的目标节点不存在")
    
    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "vm_count": len(vm_nodes),
        "bridge_count": len(bridge_nodes),
        "connection_count": len(topology.connections)
    }


@router.get("/templates")
async def get_topology_templates() -> List[Dict]:
    """获取拓扑模板"""
    return [
        {
            "id": "single-vm",
            "name": "单虚拟机",
            "description": "单个虚拟机连接到默认网桥",
            "nodes": [
                {
                    "id": "bridge-1",
                    "type": "bridge",
                    "name": "默认网桥",
                    "bridge_name": "virbr0",
                    "position": {"x": 400, "y": 100}
                },
                {
                    "id": "vm-1",
                    "type": "vm",
                    "name": "虚拟机1",
                    "cpu": 2,
                    "memory": 4096,
                    "position": {"x": 400, "y": 300},
                    "interfaces": [
                        {"id": "iface-1", "name": "eth0", "bridge_id": "virbr0"}
                    ]
                }
            ],
            "connections": []
        },
        {
            "id": "two-vm-network",
            "name": "双机互联",
            "description": "两个虚拟机通过网桥连接",
            "nodes": [
                {
                    "id": "bridge-1",
                    "type": "bridge",
                    "name": "内网网桥",
                    "bridge_name": "virbr1",
                    "position": {"x": 400, "y": 150}
                },
                {
                    "id": "vm-1",
                    "type": "vm",
                    "name": "服务器",
                    "cpu": 4,
                    "memory": 8192,
                    "position": {"x": 200, "y": 350},
                    "interfaces": [
                        {"id": "iface-1", "name": "eth0", "bridge_id": "virbr1"}
                    ]
                },
                {
                    "id": "vm-2",
                    "type": "vm",
                    "name": "客户端",
                    "cpu": 2,
                    "memory": 4096,
                    "position": {"x": 600, "y": 350},
                    "interfaces": [
                        {"id": "iface-2", "name": "eth0", "bridge_id": "virbr1"}
                    ]
                }
            ],
            "connections": []
        }
    ]
