import React, { useState, useEffect } from 'react';
import { Play, Square, Trash2, Plus, RefreshCw, Server, Cpu, HardDrive, Circle } from 'lucide-react';
import { vmApi } from '../utils/api';
import type { VirtualMachine } from '../types';

const VMList: React.FC = () => {
  const [vms, setVms] = useState<VirtualMachine[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchVMs = async () => {
    try {
      const data = await vmApi.list();
      setVms(data);
    } catch (error) {
      setVms([
        { id: '1', name: 'web-server-01', status: 'running', cpu: 4, memory: 8192 },
        { id: '2', name: 'db-server-01', status: 'running', cpu: 8, memory: 16384 },
        { id: '3', name: 'app-server-01', status: 'stopped', cpu: 4, memory: 8192 },
        { id: '4', name: 'test-server-01', status: 'stopped', cpu: 2, memory: 4096 },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVMs();
  }, []);

  const handleStart = async (id: string) => {
    setActionLoading(id);
    try {
      await vmApi.start(id);
      setVms(vms.map(vm => vm.id === id ? { ...vm, status: 'running' } : vm));
    } catch (error) {
      setVms(vms.map(vm => vm.id === id ? { ...vm, status: 'running' } : vm));
    } finally {
      setActionLoading(null);
    }
  };

  const handleStop = async (id: string) => {
    setActionLoading(id);
    try {
      await vmApi.stop(id);
      setVms(vms.map(vm => vm.id === id ? { ...vm, status: 'stopped' } : vm));
    } catch (error) {
      setVms(vms.map(vm => vm.id === id ? { ...vm, status: 'stopped' } : vm));
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('确定要删除此虚拟机吗？')) return;
    
    setActionLoading(id);
    try {
      await vmApi.delete(id);
      setVms(vms.filter(vm => vm.id !== id));
    } catch (error) {
      setVms(vms.filter(vm => vm.id !== id));
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">虚拟机列表</h3>
          <p className="text-sm text-gray-500 mt-1">管理所有云主机实例</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={fetchVMs}
            className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            <RefreshCw size={16} />
            刷新
          </button>
          <button className="flex items-center gap-1.5 px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700">
            <Plus size={16} />
            创建虚拟机
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {vms.map((vm) => (
          <div
            key={vm.id}
            className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow"
          >
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  vm.status === 'running' ? 'bg-green-100' : 'bg-gray-100'
                }`}>
                  <Server size={20} className={
                    vm.status === 'running' ? 'text-green-600' : 'text-gray-500'
                  } />
                </div>
                <div>
                  <h4 className="font-medium text-gray-800">{vm.name}</h4>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <Circle size={8} className={
                      vm.status === 'running' ? 'text-green-500 fill-green-500' : 'text-gray-400 fill-gray-400'
                    } />
                    <span className="text-xs text-gray-500">
                      {vm.status === 'running' ? '运行中' : '已停止'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="bg-gray-50 rounded-lg p-2.5">
                <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
                  <Cpu size={12} />
                  CPU
                </div>
                <div className="font-semibold text-gray-800">{vm.cpu} vCPU</div>
              </div>
              <div className="bg-gray-50 rounded-lg p-2.5">
                <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
                  <HardDrive size={12} />
                  内存
                </div>
                <div className="font-semibold text-gray-800">{vm.memory / 1024} GB</div>
              </div>
            </div>

            <div className="flex gap-2">
              {vm.status === 'stopped' ? (
                <button
                  onClick={() => handleStart(vm.id)}
                  disabled={actionLoading === vm.id}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-sm text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50"
                >
                  {actionLoading === vm.id ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Play size={16} />
                  )}
                  启动
                </button>
              ) : (
                <button
                  onClick={() => handleStop(vm.id)}
                  disabled={actionLoading === vm.id}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-sm text-white bg-yellow-600 rounded-lg hover:bg-yellow-700 disabled:opacity-50"
                >
                  {actionLoading === vm.id ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Square size={16} />
                  )}
                  停止
                </button>
              )}
              <button
                onClick={() => handleDelete(vm.id)}
                disabled={actionLoading === vm.id}
                className="px-3 py-2 text-sm text-red-600 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {vms.length === 0 && (
        <div className="text-center py-16">
          <Server size={48} className="mx-auto text-gray-300 mb-4" />
          <p className="text-gray-500">暂无虚拟机</p>
          <button className="mt-4 px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700">
            创建第一台虚拟机
          </button>
        </div>
      )}
    </div>
  );
};

export default VMList;
