import React from 'react';
import { Handle, Position } from 'reactflow';
import { Network, Globe } from 'lucide-react';

interface BridgeNodeData {
  label: string;
  bridgeName?: string;
  isExternal?: boolean;
}

const BridgeNode: React.FC<{ data: BridgeNodeData }> = ({ data }) => {
  return (
    <div className="react-flow__node-bridge">
      <Handle type="target" position={Position.Top} />
      <Handle type="target" position={Position.Left} />
      
      <div className="p-3">
        <div className="flex items-center gap-2 mb-1">
          <div className="p-1.5 bg-emerald-100 rounded">
            {data.isExternal ? (
              <Globe size={16} className="text-emerald-600" />
            ) : (
              <Network size={16} className="text-emerald-600" />
            )}
          </div>
          <span className="font-medium text-gray-800 text-sm">{data.label}</span>
        </div>
        
        <div className="text-xs text-gray-500">
          {data.bridgeName || 'virbr0'}
        </div>
        
        {data.isExternal && (
          <div className="mt-1">
            <span className="text-xs px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded">
              外部网络
            </span>
          </div>
        )}
      </div>
      
      <Handle type="source" position={Position.Bottom} />
      <Handle type="source" position={Position.Right} />
    </div>
  );
};

export default BridgeNode;
