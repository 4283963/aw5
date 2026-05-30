from fastapi import APIRouter, HTTPException
from typing import Dict, List
from app.services.libvirt_service import libvirt_service

router = APIRouter(prefix="/vms", tags=["virtual machines"])


@router.get("/")
async def list_vms() -> List[Dict]:
    """列出所有虚拟机"""
    return libvirt_service.list_vms()


@router.post("/")
async def create_vm(vm_config: Dict) -> Dict:
    """创建虚拟机"""
    result = libvirt_service.create_vm(vm_config)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.get("/{vm_id}")
async def get_vm(vm_id: str) -> Dict:
    """获取虚拟机详情"""
    vms = libvirt_service.list_vms()
    vm = next((v for v in vms if v["id"] == vm_id), None)
    if not vm:
        raise HTTPException(status_code=404, detail="虚拟机不存在")
    
    vm["interfaces"] = libvirt_service.get_vm_interfaces(vm_id)
    return vm


@router.post("/{vm_id}/start")
async def start_vm(vm_id: str) -> Dict:
    """启动虚拟机"""
    result = libvirt_service.start_vm(vm_id)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.post("/{vm_id}/stop")
async def stop_vm(vm_id: str) -> Dict:
    """停止虚拟机"""
    result = libvirt_service.stop_vm(vm_id)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.delete("/{vm_id}")
async def delete_vm(vm_id: str) -> Dict:
    """删除虚拟机"""
    result = libvirt_service.delete_vm(vm_id)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.get("/{vm_id}/interfaces")
async def get_vm_interfaces(vm_id: str) -> List[Dict]:
    """获取虚拟机网络接口"""
    return libvirt_service.get_vm_interfaces(vm_id)
