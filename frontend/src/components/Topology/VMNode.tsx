import React from 'react';
import { Handle, Position } from 'reactflow';
import { Server, Cpu, HardDrive, AlertTriangle } from 'lucide-react';

interface VMNodeData {
  label: string;
  cpu?: number;
  memory?: number;
  status?: string;
  throttled?: boolean;
  throttledBandwidth?: number;
  originalBandwidth?: number;
  usagePercent?: number;
  interfaces?: Array<{ id: string; name: string }>;
}

const VMNode: React.FC<{ data: VMNodeData }> = ({ data }) => {
  const isThrottled = data.throttled || false;

  return (
    <div className={`react-flow__node-vm ${isThrottled ? 'throttled' : ''}`}
         style={{
           borderColor: isThrottled ? '#f97316' : '#3b82f6',
           borderWidth: 2,
           borderStyle: 'solid',
         }}>
      <Handle type="target" position={Position.Top} />
      
      <div className="p-3">
        <div className="flex items-center gap-2 mb-2">
          <div className={`p-1.5 rounded ${isThrottled ? 'bg-orange-100' : 'bg-blue-100'}`}>
            {isThrottled ? (
              <AlertTriangle size={16} className="text-orange-600" />
            ) : (
              <Server size={16} className="text-blue-600" />
            )}
          </div>
          <span className="font-medium text-gray-800 text-sm">{data.label}</span>
          {isThrottled && (
            <span className="text-[10px] px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded font-medium">
              已降速
            </span>
          )}
        </div>
        
        <div className="text-xs text-gray-500 space-y-1">
          <div className="flex items-center gap-1">
            <Cpu size={12} />
            <span>{data.cpu || 2} vCPU</span>
          </div>
          <div className="flex items-center gap-1">
            <HardDrive size={12} />
            <span>{data.memory || 4096} MB</span>
          </div>
          {isThrottled && (
            <div className="flex items-center gap-1 text-orange-600 font-medium">
              <AlertTriangle size={10} />
              <span>{data.throttledBandwidth || 10}Mbps (原{data.originalBandwidth || 100}Mbps)</span>
            </div>
          )}
          {data.usagePercent !== undefined && data.usagePercent > 0 && (
            <div className="mt-1">
              <div className="flex justify-between text-[10px] mb-0.5">
                <span>月流量</span>
                <span className={data.usagePercent > 80 ? 'text-orange-600 font-medium' : ''}>
                  {data.usagePercent.toFixed(1)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    data.usagePercent > 100 ? 'bg-red-500' :
                    data.usagePercent > 80 ? 'bg-orange-500' :
                    'bg-blue-500'
                  }`}
                  style={{ width: `${Math.min(data.usagePercent, 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
        
        <div className="mt-2 flex gap-1">
          {data.interfaces?.map((iface) => (
            <div
              key={iface.id}
              className={`w-3 h-3 rounded-full border-2 border-white ${
                isThrottled ? 'bg-orange-500' : 'bg-blue-500'
              }`}
              title={iface.name}
            />
          ))}
        </div>
      </div>
      
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
};

export default VMNode;
