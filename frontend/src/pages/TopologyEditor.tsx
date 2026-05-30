import React, { useState, useCallback, useRef, useEffect } from 'react';
import ReactFlow, {
  ReactFlowProvider,
  addEdge,
  useNodesState,
  useEdgesState,
  Controls,
  Background,
  MiniMap,
  Connection,
  Edge,
  Node,
  useReactFlow,
} from 'reactflow';
import { Play, Trash2, Download, CheckCircle, AlertCircle, AlertTriangle } from 'lucide-react';
import VMNode from '../components/Topology/VMNode';
import BridgeNode from '../components/Topology/BridgeNode';
import { topologyApi, quotaApi } from '../utils/api';
import type { TopologyData } from '../types';

const nodeTypes = {
  vm: VMNode,
  bridge: BridgeNode,
};

const initialNodes: Node[] = [
  {
    id: 'bridge-1',
    type: 'bridge',
    position: { x: 400, y: 100 },
    data: { 
      label: '默认网桥', 
      bridgeName: 'virbr0',
      isExternal: false 
    },
  },
  {
    id: 'vm-1',
    type: 'vm',
    position: { x: 250, y: 300 },
    data: { 
      label: '虚拟机1', 
      cpu: 2, 
      memory: 4096,
      interfaces: [{ id: 'iface-1', name: 'eth0' }]
    },
  },
];

const initialEdges: Edge[] = [];

const Sidebar: React.FC<{ onDragStart: (event: React.DragEvent, nodeType: string) => void }> = ({ onDragStart }) => {
  return (
    <div className="w-56 bg-white border-r border-gray-200 p-4">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">组件库</h3>
      
      <div className="space-y-3">
        <div
          className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg cursor-grab hover:bg-blue-100 transition-colors border border-blue-200"
          draggable
          onDragStart={(e) => onDragStart(e, 'vm')}
        >
          <div className="w-8 h-8 bg-blue-500 rounded flex items-center justify-center">
            <span className="text-white text-xs">VM</span>
          </div>
          <div>
            <div className="text-sm font-medium text-gray-800">虚拟机</div>
            <div className="text-xs text-gray-500">云主机节点</div>
          </div>
        </div>
        
        <div
          className="flex items-center gap-3 p-3 bg-emerald-50 rounded-lg cursor-grab hover:bg-emerald-100 transition-colors border border-emerald-200"
          draggable
          onDragStart={(e) => onDragStart(e, 'bridge')}
        >
          <div className="w-8 h-8 bg-emerald-500 rounded flex items-center justify-center">
            <span className="text-white text-xs">BR</span>
          </div>
          <div>
            <div className="text-sm font-medium text-gray-800">网桥</div>
            <div className="text-xs text-gray-500">虚拟网桥</div>
          </div>
        </div>
      </div>
      
      <div className="mt-6 pt-4 border-t border-gray-200">
        <h4 className="text-sm font-semibold text-gray-700 mb-3">操作提示</h4>
        <ul className="text-xs text-gray-500 space-y-2">
          <li>• 拖拽组件到画布添加节点</li>
          <li>• 点击节点连线建立连接</li>
          <li>• 双击节点编辑属性</li>
          <li>• 按 Delete 删除选中节点</li>
        </ul>
      </div>
    </div>
  );
};

const FlowEditor: React.FC = () => {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [topologyName, setTopologyName] = useState('未命名拓扑');
  const [deployStatus, setDeployStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [throttleNotifications, setThrottleNotifications] = useState<Array<{vm_id: string; type: string; message: string}>>([]);
  const lastEventIdRef = useRef(0);
  const { screenToFlowPosition } = useReactFlow();

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const type = event.dataTransfer.getData('application/reactflow');
      if (!type) return;

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const id = `${type}-${Date.now()}`;
      
      let newNode: Node;
      if (type === 'vm') {
        newNode = {
          id,
          type,
          position,
          data: {
            label: `虚拟机${nodes.filter(n => n.type === 'vm').length + 1}`,
            cpu: 2,
            memory: 4096,
            interfaces: [{ id: `iface-${id}`, name: 'eth0' }],
          },
        };
      } else {
        newNode = {
          id,
          type,
          position,
          data: {
            label: `网桥${nodes.filter(n => n.type === 'bridge').length + 1}`,
            bridgeName: `virbr${nodes.filter(n => n.type === 'bridge').length}`,
            isExternal: false,
          },
        };
      }

      setNodes((nds) => nds.concat(newNode));
    },
    [screenToFlowPosition, nodes, setNodes]
  );

  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    event.dataTransfer.setData('application/reactflow', nodeType);
    event.dataTransfer.effectAllowed = 'move';
  };

  const onDeleteSelected = useCallback(() => {
    setNodes((nds) => nds.filter((n) => !n.selected));
    setEdges((eds) => eds.filter((e) => !e.selected));
  }, [setNodes, setEdges]);

  const exportTopology = () => {
    const topology: TopologyData = {
      name: topologyName,
      nodes: nodes.map(n => {
        if (n.type === 'vm') {
          return {
            id: n.id,
            type: 'vm' as const,
            name: n.data.label,
            position: n.position,
            cpu: n.data.cpu || 2,
            memory: n.data.memory || 4096,
            disk_size: 50,
            image: 'ubuntu',
            status: 'stopped',
            interfaces: n.data.interfaces || [],
          };
        } else {
          return {
            id: n.id,
            type: 'bridge' as const,
            name: n.data.label,
            position: n.position,
            bridge_name: n.data.bridgeName || 'virbr0',
            is_external: n.data.isExternal || false,
          };
        }
      }),
      connections: edges.map(e => ({
        id: e.id,
        source: e.source,
        source_interface: 'eth0',
        target: e.target,
      })),
    };

    const blob = new Blob([JSON.stringify(topology, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${topologyName}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const deployTopology = async () => {
    setDeployStatus('loading');
    
    const topology: TopologyData = {
      name: topologyName,
      nodes: nodes.map(n => {
        if (n.type === 'vm') {
          return {
            id: n.id,
            type: 'vm' as const,
            name: n.data.label,
            position: n.position,
            cpu: n.data.cpu || 2,
            memory: n.data.memory || 4096,
            disk_size: 50,
            image: 'ubuntu',
            status: 'stopped',
            interfaces: n.data.interfaces || [],
          };
        } else {
          return {
            id: n.id,
            type: 'bridge' as const,
            name: n.data.label,
            position: n.position,
            bridge_name: n.data.bridgeName || 'virbr0',
            is_external: n.data.isExternal || false,
          };
        }
      }),
      connections: edges.map(e => ({
        id: e.id,
        source: e.source,
        source_interface: 'eth0',
        target: e.target,
      })),
    };

    try {
      await topologyApi.deploy(topology);
      setDeployStatus('success');
      setTimeout(() => setDeployStatus('idle'), 3000);
    } catch (error) {
      setDeployStatus('error');
      setTimeout(() => setDeployStatus('idle'), 3000);
    }
  };

  useEffect(() => {
    const pollEvents = async () => {
      try {
        const result = await quotaApi.pollEvents(lastEventIdRef.current);
        if (result.events && result.events.length > 0) {
          lastEventIdRef.current = result.last_id;

          const notifications: Array<{vm_id: string; type: string; message: string}> = [];

          setNodes(prevNodes => prevNodes.map(node => {
            if (node.type !== 'vm') return node;

            const event = result.events.find((e: any) => e.vm_id === node.id);
            if (!event) return node;

            if (event.type === 'vm_throttled') {
              notifications.push({
                vm_id: event.vm_id,
                type: 'throttled',
                message: `${node.data.label} 因月流量超额已被降速至 ${event.new_bandwidth_mbps}Mbps`
              });
              return {
                ...node,
                data: {
                  ...node.data,
                  throttled: true,
                  throttledBandwidth: event.new_bandwidth_mbps,
                  originalBandwidth: event.original_bandwidth_mbps,
                }
              };
            }

            if (event.type === 'vm_restored') {
              notifications.push({
                vm_id: event.vm_id,
                type: 'restored',
                message: `${node.data.label} 带宽已恢复至 ${event.restored_bandwidth_mbps}Mbps`
              });
              return {
                ...node,
                data: {
                  ...node.data,
                  throttled: false,
                  throttledBandwidth: undefined,
                  originalBandwidth: undefined,
                }
              };
            }

            return node;
          }));

          if (notifications.length > 0) {
            setThrottleNotifications(prev => [...notifications, ...prev].slice(0, 5));
            setTimeout(() => setThrottleNotifications(prev => prev.slice(notifications.length)), 8000);
          }
        }
      } catch (error) {
        // ignore
      }
    };

    pollEvents();
    const interval = setInterval(pollEvents, 3000);
    return () => clearInterval(interval);
  }, [setNodes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Delete') {
        onDeleteSelected();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDeleteSelected]);

  return (
    <div className="flex h-full">
      <Sidebar onDragStart={onDragStart} />
      
      <div className="flex-1 flex flex-col">
        {throttleNotifications.length > 0 && (
          <div className="absolute top-16 right-4 z-50 space-y-2 max-w-sm">
            {throttleNotifications.map((n, idx) => (
              <div
                key={`${n.vm_id}-${idx}`}
                className={`flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg animate-in slide-in-from-right ${
                  n.type === 'throttled' 
                    ? 'bg-orange-50 border border-orange-300' 
                    : 'bg-green-50 border border-green-300'
                }`}
              >
                <AlertTriangle size={16} className={n.type === 'throttled' ? 'text-orange-600' : 'text-green-600'} />
                <span className={`text-sm ${n.type === 'throttled' ? 'text-orange-800' : 'text-green-800'}`}>
                  {n.message}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={topologyName}
              onChange={(e) => setTopologyName(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="text-xs text-gray-500">
              {nodes.length} 节点 · {edges.length} 连接
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={onDeleteSelected}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded transition-colors"
            >
              <Trash2 size={16} />
              删除
            </button>
            <button
              onClick={exportTopology}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded transition-colors"
            >
              <Download size={16} />
              导出
            </button>
            <button
              onClick={deployTopology}
              disabled={deployStatus === 'loading'}
              className="flex items-center gap-1.5 px-4 py-1.5 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors disabled:opacity-50"
            >
              {deployStatus === 'loading' ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : deployStatus === 'success' ? (
                <CheckCircle size={16} />
              ) : deployStatus === 'error' ? (
                <AlertCircle size={16} />
              ) : (
                <Play size={16} />
              )}
              {deployStatus === 'loading' ? '部署中...' : deployStatus === 'success' ? '部署成功' : '部署拓扑'}
            </button>
          </div>
        </div>
        
        <div ref={reactFlowWrapper} className="flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onDrop={onDrop}
            onDragOver={onDragOver}
            nodeTypes={nodeTypes}
            fitView
            className="bg-gray-50"
          >
            <Background color="#aaa" gap={16} />
            <Controls />
            <MiniMap 
              nodeColor={(node) => {
                if (node.type === 'vm') {
                  return node.data?.throttled ? '#f97316' : '#3b82f6';
                }
                return '#10b981';
              }}
            />
          </ReactFlow>
        </div>
      </div>
    </div>
  );
};

const TopologyEditor: React.FC = () => {
  return (
    <div className="h-full -m-6">
      <ReactFlowProvider>
        <FlowEditor />
      </ReactFlowProvider>
    </div>
  );
};

export default TopologyEditor;
