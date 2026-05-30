from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from enum import Enum


class NodeType(str, Enum):
    VM = "vm"
    BRIDGE = "bridge"


class InterfaceType(str, Enum):
    VIRTUAL = "virtual"
    PHYSICAL = "physical"


class Position(BaseModel):
    x: float
    y: float


class NetworkInterface(BaseModel):
    id: str
    name: str
    mac: Optional[str] = None
    bandwidth_limit: Optional[int] = None
    bridge_id: Optional[str] = None


class VMNode(BaseModel):
    id: str
    type: NodeType = NodeType.VM
    name: str
    position: Position
    interfaces: List[NetworkInterface]
    cpu: int = 2
    memory: int = 4096
    disk_size: int = 50
    image: str = "ubuntu"
    status: str = "stopped"


class BridgeNode(BaseModel):
    id: str
    type: NodeType = NodeType.BRIDGE
    name: str
    position: Position
    bridge_name: str = "virbr0"
    is_external: bool = False


class Connection(BaseModel):
    id: str
    source: str
    source_interface: str
    target: str


class TopologyData(BaseModel):
    nodes: List[Dict[str, Any]]
    connections: List[Connection]
    name: str
    description: Optional[str] = None


class TopologyDeployRequest(BaseModel):
    topology: TopologyData
    action: str = "deploy"
