import React, { useState, useEffect } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { Server, Cpu, HardDrive, Network, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { monitoringApi, vmApi } from '../utils/api';
import type { VirtualMachine, SystemStatus } from '../types';

const generateMockChartData = () => {
  const data = [];
  for (let i = 0; i < 24; i++) {
    data.push({
      hour: `${i}:00`,
      cpu: Math.random() * 40 + 30,
      memory: Math.random() * 30 + 50,
      network: Math.random() * 100000 + 50000,
    });
  }
  return data;
};

const Dashboard: React.FC = () => {
  const [vms, setVms] = useState<VirtualMachine[]>([]);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [chartData] = useState(generateMockChartData());

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [vmData, statusData] = await Promise.all([
          vmApi.list(),
          monitoringApi.getSystemStatus(),
        ]);
        setVms(vmData);
        setSystemStatus(statusData);
      } catch (error) {
        setVms([
          { id: '1', name: 'web-server-01', status: 'running', cpu: 4, memory: 8192 },
          { id: '2', name: 'db-server-01', status: 'running', cpu: 8, memory: 16384 },
          { id: '3', name: 'app-server-01', status: 'stopped', cpu: 4, memory: 8192 },
        ]);
        setSystemStatus({
          cpu: { usage: 45.2, count: 16 },
          memory: { total: 68719476736, available: 34359738368, used: 34359738368, percent: 50 },
          disk: { total: 1073741824000, used: 322122547200, percent: 30 },
          network: { bytes_sent: 1234567890, bytes_recv: 2345678901, packets_sent: 0, packets_recv: 0 },
        });
      }
    };

    fetchData();
  }, []);

  const runningVMs = vms.filter(vm => vm.status === 'running').length;

  const stats = [
    {
      label: '运行中虚拟机',
      value: runningVMs,
      total: vms.length,
      icon: Server,
      color: 'green',
      trend: '+2',
      trendUp: true,
    },
    {
      label: 'CPU 使用率',
      value: `${systemStatus?.cpu?.usage?.toFixed(1) || 0}%`,
      icon: Cpu,
      color: 'blue',
      trend: '+5.2%',
      trendUp: true,
    },
    {
      label: '内存使用',
      value: `${systemStatus?.memory?.percent || 0}%`,
      icon: HardDrive,
      color: 'purple',
      trend: '-2.1%',
      trendUp: false,
    },
    {
      label: '网络吞吐',
      value: `${((systemStatus?.network?.bytes_recv || 0) / 1024 / 1024).toFixed(1)} MB/s`,
      icon: Network,
      color: 'orange',
      trend: '+12.5%',
      trendUp: true,
    },
  ];

  const colorClasses: Record<string, string> = {
    green: 'bg-green-100 text-green-600',
    blue: 'bg-blue-100 text-blue-600',
    purple: 'bg-purple-100 text-purple-600',
    orange: 'bg-orange-100 text-orange-600',
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-gray-800">仪表盘</h3>
        <p className="text-sm text-gray-500 mt-1">云主机虚拟化管理平台概览</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div key={index} className="bg-white rounded-xl p-5 border border-gray-200">
              <div className="flex items-start justify-between">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorClasses[stat.color]}`}>
                  <Icon size={20} />
                </div>
                <div className={`flex items-center gap-1 text-xs ${
                  stat.trendUp ? 'text-green-600' : 'text-red-600'
                }`}>
                  {stat.trendUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {stat.trend}
                </div>
              </div>
              <div className="mt-4">
                <div className="text-2xl font-bold text-gray-800">{stat.value}</div>
                <div className="text-sm text-gray-500 mt-1">{stat.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl p-6 border border-gray-200">
          <h4 className="font-semibold text-gray-800 mb-4">CPU & 内存使用率</h4>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="hour" tick={{ fontSize: 12, fill: '#6b7280' }} />
                <YAxis tick={{ fontSize: 12, fill: '#6b7280' }} />
                <Tooltip />
                <Legend />
                <Line 
                  type="monotone" 
                  dataKey="cpu" 
                  name="CPU" 
                  stroke="#3b82f6" 
                  strokeWidth={2}
                  dot={false}
                />
                <Line 
                  type="monotone" 
                  dataKey="memory" 
                  name="内存" 
                  stroke="#8b5cf6" 
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl p-6 border border-gray-200">
          <h4 className="font-semibold text-gray-800 mb-4">网络流量</h4>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorNetwork" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="hour" tick={{ fontSize: 12, fill: '#6b7280' }} />
                <YAxis tick={{ fontSize: 12, fill: '#6b7280' }} />
                <Tooltip />
                <Area 
                  type="monotone" 
                  dataKey="network" 
                  name="流量" 
                  stroke="#10b981" 
                  fillOpacity={1}
                  fill="url(#colorNetwork)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-5 border-b border-gray-200 flex items-center justify-between">
          <h4 className="font-semibold text-gray-800">虚拟机状态</h4>
          <span className="text-sm text-gray-500">共 {vms.length} 台虚拟机</span>
        </div>
        <div className="divide-y divide-gray-100">
          {vms.slice(0, 5).map((vm) => (
            <div key={vm.id} className="p-4 flex items-center justify-between hover:bg-gray-50">
              <div className="flex items-center gap-3">
                <div className={`w-2 h-2 rounded-full ${
                  vm.status === 'running' ? 'bg-green-500' : 'bg-gray-400'
                }`} />
                <Server size={18} className="text-gray-400" />
                <div>
                  <div className="font-medium text-gray-800">{vm.name}</div>
                  <div className="text-xs text-gray-500">
                    {vm.cpu} vCPU · {vm.memory / 1024} GB 内存
                  </div>
                </div>
              </div>
              <div className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                vm.status === 'running' 
                  ? 'bg-green-100 text-green-700' 
                  : 'bg-gray-100 text-gray-600'
              }`}>
                {vm.status === 'running' ? '运行中' : '已停止'}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
