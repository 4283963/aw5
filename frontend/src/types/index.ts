export interface Position {
  x: number;
  y: number;
}

export interface NetworkInterface {
  id: string;
  name: string;
  mac?: string;
  bandwidth_limit?: number;
  bridge_id?: string;
}

export interface VMNode {
  id: string;
  type: 'vm';
  name: string;
  position: Position;
  interfaces: NetworkInterface[];
  cpu: number;
  memory: number;
  disk_size: number;
  image: string;
  status: 'running' | 'stopped' | 'paused' | 'deleted';
}

export interface BridgeNode {
  id: string;
  type: 'bridge';
  name: string;
  position: Position;
  bridge_name: string;
  is_external: boolean;
}

export type TopologyNode = VMNode | BridgeNode;

export interface Connection {
  id: string;
  source: string;
  source_interface: string;
  target: string;
}

export interface TopologyData {
  nodes: TopologyNode[];
  connections: Connection[];
  name: string;
  description?: string;
}

export interface VirtualMachine {
  id: string;
  name: string;
  status: 'running' | 'stopped';
  cpu: number;
  memory: number;
  interfaces?: NetworkInterface[];
}

export interface TrafficData {
  time: string;
  interface: string;
  rx_bytes: number;
  tx_bytes: number;
  rx_speed: number;
  tx_speed: number;
}

export interface SystemStatus {
  cpu: {
    usage: number;
    count: number;
  };
  memory: {
    total: number;
    available: number;
    used: number;
    percent: number;
  };
  disk: {
    total: number;
    used: number;
    percent: number;
  };
  network: {
    bytes_sent: number;
    bytes_recv: number;
    packets_sent: number;
    packets_recv: number;
  };
}
