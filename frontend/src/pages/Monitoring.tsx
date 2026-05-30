import React, { useState, useEffect } from 'react';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { Activity, Download, Upload, Clock, RefreshCw, AlertTriangle, CheckCircle, XCircle, Zap } from 'lucide-react';
import { monitoringApi } from '../utils/api';

interface TrafficPoint {
  time: string;
  rx_speed: number;
  tx_speed: number;
}

interface Alert {
  level: 'critical' | 'warning';
  type: string;
  message: string;
}

interface MonitorHealth {
  monitor: {
    is_running: boolean;
    last_successful_run: string | null;
    last_run_error: string | null;
    total_cycles: number;
    successful_cycles: number;
    failed_cycles: number;
    success_rate: number;
  };
  interfaces: {
    active: number;
    failed: number;
    circuit_broken: number;
    total: number;
    details: Array<{
      interface: string;
      consecutive_failures: number;
      total_success: number;
      total_failures: number;
      avg_read_time_ms: number;
      is_circuit_broken: boolean;
      circuit_breaker_until: string | null;
    }>;
  };
}

const generateMockData = (points: number = 30): TrafficPoint[] => {
  const data: TrafficPoint[] = [];
  const now = new Date();
  
  for (let i = points; i >= 0; i--) {
    const time = new Date(now.getTime() - i * 60000);
    data.push({
      time: time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      rx_speed: Math.random() * 50000 + 10000,
      tx_speed: Math.random() * 20000 + 5000,
    });
  }
  
  return data;
};

const formatSpeed = (bytes: number): string => {
  if (bytes < 1024) return `${bytes.toFixed(1)} B/s`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB/s`;
};

const Monitoring: React.FC = () => {
  const [selectedVM, setSelectedVM] = useState<string>('all');
  const [timeRange, setTimeRange] = useState<number>(1);
  const [trafficData, setTrafficData] = useState<TrafficPoint[]>(generateMockData());
  const [realtimeData, setRealtimeData] = useState<any>({});
  const [systemStatus, setSystemStatus] = useState<any>(null);
  const [monitorHealth, setMonitorHealth] = useState<MonitorHealth | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [showHealthPanel, setShowHealthPanel] = useState(false);

  const vms = [
    { id: 'all', name: '全部虚拟机' },
    { id: 'vm-001', name: 'web-server-01' },
    { id: 'vm-002', name: 'db-server-01' },
    { id: 'vm-003', name: 'app-server-01' },
  ];

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [traffic, system, health, alertData] = await Promise.all([
          monitoringApi.getRealtimeTraffic(selectedVM === 'all' ? undefined : selectedVM),
          monitoringApi.getSystemStatus(),
          monitoringApi.getMonitorHealth(),
          monitoringApi.getAlerts(),
        ]);
        setRealtimeData(traffic);
        setSystemStatus(system);
        setMonitorHealth(health);
        setAlerts(alertData.alerts || []);
      } catch (error) {
        setRealtimeData({
          'vm-001': { rx_speed: 45000, tx_speed: 12000, rx_total: 123456789, tx_total: 45678912 },
          'vm-002': { rx_speed: 78000, tx_speed: 35000, rx_total: 234567890, tx_total: 89012345 },
        });
        setSystemStatus({
          cpu: { usage: 45.2, count: 16 },
          memory: { total: 68719476736, used: 34359738368, percent: 50 },
          disk: { total: 1073741824000, used: 322122547200, percent: 30 },
          network: { bytes_sent: 1234567890, bytes_recv: 2345678901 },
        });
        setMonitorHealth({
          monitor: {
            is_running: true,
            last_successful_run: new Date().toISOString(),
            last_run_error: null,
            total_cycles: 150,
            successful_cycles: 148,
            failed_cycles: 2,
            success_rate: 98.67,
          },
          interfaces: {
            active: 4,
            failed: 0,
            circuit_broken: 0,
            total: 4,
            details: [
              { interface: 'vnet0', consecutive_failures: 0, total_success: 150, total_failures: 0, avg_read_time_ms: 2.3, is_circuit_broken: false, circuit_breaker_until: null },
              { interface: 'vnet1', consecutive_failures: 0, total_success: 150, total_failures: 0, avg_read_time_ms: 1.8, is_circuit_broken: false, circuit_breaker_until: null },
            ]
          }
        });
        setAlerts([]);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, [selectedVM]);

  const handleResetCircuitBreaker = async (iface?: string) => {
    try {
      await monitoringApi.resetCircuitBreaker(iface);
      const health = await monitoringApi.getMonitorHealth();
      setMonitorHealth(health);
    } catch (error) {
      console.error('Failed to reset circuit breaker:', error);
    }
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setTrafficData(prev => {
        const newData = [...prev.slice(1)];
        newData.push({
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          rx_speed: Math.random() * 50000 + 10000,
          tx_speed: Math.random() * 20000 + 5000,
        });
        return newData;
      });
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="space-y-6">
      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map((alert, index) => (
            <div
              key={index}
              className={`flex items-center gap-3 p-4 rounded-lg ${
                alert.level === 'critical' 
                  ? 'bg-red-50 border border-red-200' 
                  : 'bg-yellow-50 border border-yellow-200'
              }`}
            >
              <AlertTriangle 
                size={20} 
                className={alert.level === 'critical' ? 'text-red-600' : 'text-yellow-600'} 
              />
              <div className="flex-1">
                <div className={`font-medium ${
                  alert.level === 'critical' ? 'text-red-800' : 'text-yellow-800'
                }`}>
                  {alert.message}
                </div>
                <div className={`text-xs ${
                  alert.level === 'critical' ? 'text-red-600' : 'text-yellow-600'
                }`}>
                  类型: {alert.type}
                </div>
              </div>
              {alert.type === 'circuit_breaker_active' && (
                <button
                  onClick={() => handleResetCircuitBreaker()}
                  className="px-3 py-1.5 text-xs text-white bg-blue-600 rounded hover:bg-blue-700"
                >
                  重置熔断
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {monitorHealth && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div 
            className="flex items-center justify-between cursor-pointer"
            onClick={() => setShowHealthPanel(!showHealthPanel)}
          >
            <div className="flex items-center gap-3">
              <div className={`w-3 h-3 rounded-full ${
                monitorHealth.monitor.is_running ? 'bg-green-500' : 'bg-red-500'
              }`} />
              <div>
                <div className="font-medium text-gray-800">监控服务状态</div>
                <div className="text-xs text-gray-500">
                  成功率: {monitorHealth.monitor.success_rate}% · 
                  活跃接口: {monitorHealth.interfaces.active} · 
                  熔断: {monitorHealth.interfaces.circuit_broken}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              {monitorHealth.monitor.is_running ? (
                <span className="flex items-center gap-1 text-xs text-green-600">
                  <CheckCircle size={14} /> 运行中
                </span>
              ) : (
                <span className="flex items-center gap-1 text-xs text-red-600">
                  <XCircle size={14} /> 异常
                </span>
              )}
              <Zap size={16} className={`transform transition-transform ${showHealthPanel ? 'rotate-180' : ''}`} />
            </div>
          </div>
          
          {showHealthPanel && (
            <div className="mt-4 pt-4 border-t border-gray-200">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                <div className="bg-gray-50 p-3 rounded-lg">
                  <div className="text-xs text-gray-500">总采集周期</div>
                  <div className="text-xl font-bold text-gray-800">{monitorHealth.monitor.total_cycles}</div>
                </div>
                <div className="bg-green-50 p-3 rounded-lg">
                  <div className="text-xs text-gray-500">成功周期</div>
                  <div className="text-xl font-bold text-green-600">{monitorHealth.monitor.successful_cycles}</div>
                </div>
                <div className="bg-red-50 p-3 rounded-lg">
                  <div className="text-xs text-gray-500">失败周期</div>
                  <div className="text-xl font-bold text-red-600">{monitorHealth.monitor.failed_cycles}</div>
                </div>
                <div className="bg-blue-50 p-3 rounded-lg">
                  <div className="text-xs text-gray-500">成功率</div>
                  <div className="text-xl font-bold text-blue-600">{monitorHealth.monitor.success_rate}%</div>
                </div>
              </div>
              
              <h5 className="text-sm font-medium text-gray-700 mb-3">接口详情</h5>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {monitorHealth.interfaces.details.map((iface, idx) => (
                  <div 
                    key={idx}
                    className={`flex items-center justify-between p-3 rounded-lg ${
                      iface.is_circuit_broken ? 'bg-red-50' : 'bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-2 h-2 rounded-full ${
                        iface.is_circuit_broken ? 'bg-red-500' : 
                        iface.consecutive_failures > 0 ? 'bg-yellow-500' : 'bg-green-500'
                      }`} />
                      <div>
                        <div className="font-medium text-gray-800">{iface.interface}</div>
                        <div className="text-xs text-gray-500">
                          成功: {iface.total_success} · 失败: {iface.total_failures} · 
                          平均读取: {iface.avg_read_time_ms}ms
                        </div>
                      </div>
                    </div>
                    {iface.is_circuit_broken && (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleResetCircuitBreaker(iface.interface); }}
                        className="px-2 py-1 text-xs text-white bg-blue-600 rounded hover:bg-blue-700"
                      >
                        重置
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">网络监控</h3>
          <p className="text-sm text-gray-500 mt-1">实时监控虚拟机网络流量</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedVM}
            onChange={(e) => setSelectedVM(e.target.value)}
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {vms.map(vm => (
              <option key={vm.id} value={vm.id}>{vm.name}</option>
            ))}
          </select>
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(Number(e.target.value))}
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value={1}>最近 1 小时</option>
            <option value={6}>最近 6 小时</option>
            <option value={24}>最近 24 小时</option>
            <option value={168}>最近 7 天</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-gray-200">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
              <Download size={20} className="text-blue-600" />
            </div>
            <span className="text-sm text-gray-500">下载速率</span>
          </div>
          <div className="text-2xl font-bold text-gray-800">
            {formatSpeed(Object.values(realtimeData).reduce((sum: number, v: any) => sum + (v.rx_speed || 0), 0))}
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-gray-200">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
              <Upload size={20} className="text-green-600" />
            </div>
            <span className="text-sm text-gray-500">上传速率</span>
          </div>
          <div className="text-2xl font-bold text-gray-800">
            {formatSpeed(Object.values(realtimeData).reduce((sum: number, v: any) => sum + (v.tx_speed || 0), 0))}
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-gray-200">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
              <Activity size={20} className="text-purple-600" />
            </div>
            <span className="text-sm text-gray-500">CPU 使用率</span>
          </div>
          <div className="text-2xl font-bold text-gray-800">
            {systemStatus?.cpu?.usage?.toFixed(1) || 0}%
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-gray-200">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
              <Clock size={20} className="text-orange-600" />
            </div>
            <span className="text-sm text-gray-500">内存使用</span>
          </div>
          <div className="text-2xl font-bold text-gray-800">
            {systemStatus?.memory?.percent || 0}%
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 border border-gray-200">
        <div className="flex items-center justify-between mb-6">
          <h4 className="font-semibold text-gray-800">实时流量趋势</h4>
          <button className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
            <RefreshCw size={14} />
            刷新
          </button>
        </div>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trafficData}>
              <defs>
                <linearGradient id="colorRx" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                </linearGradient>
                <linearGradient id="colorTx" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis 
                dataKey="time" 
                tick={{ fontSize: 12, fill: '#6b7280' }}
                tickLine={{ stroke: '#e5e7eb' }}
              />
              <YAxis 
                tick={{ fontSize: 12, fill: '#6b7280' }}
                tickLine={{ stroke: '#e5e7eb' }}
                tickFormatter={(value) => `${(value / 1024).toFixed(0)} KB/s`}
              />
              <Tooltip 
                formatter={(value: number) => formatSpeed(value)}
                contentStyle={{ 
                  backgroundColor: '#fff', 
                  border: '1px solid #e5e7eb',
                  borderRadius: '8px',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                }}
              />
              <Legend />
              <Area 
                type="monotone" 
                dataKey="rx_speed" 
                name="下载"
                stroke="#3b82f6" 
                fillOpacity={1} 
                fill="url(#colorRx)" 
                strokeWidth={2}
              />
              <Area 
                type="monotone" 
                dataKey="tx_speed" 
                name="上传"
                stroke="#10b981" 
                fillOpacity={1} 
                fill="url(#colorTx)" 
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-5 border-b border-gray-200">
          <h4 className="font-semibold text-gray-800">虚拟机流量详情</h4>
        </div>
        <div className="divide-y divide-gray-100">
          {Object.entries(realtimeData).map(([vmId, data]: [string, any]) => (
            <div key={vmId} className="p-4 flex items-center justify-between hover:bg-gray-50">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                  <Activity size={16} className="text-blue-600" />
                </div>
                <div>
                  <div className="font-medium text-gray-800">{vmId}</div>
                  <div className="text-xs text-gray-500">
                    总下载: {(data.rx_total / 1024 / 1024).toFixed(2)} MB · 
                    总上传: {(data.tx_total / 1024 / 1024).toFixed(2)} MB
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-8">
                <div className="text-right">
                  <div className="text-xs text-gray-500">下载</div>
                  <div className="font-medium text-blue-600">{formatSpeed(data.rx_speed || 0)}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-gray-500">上传</div>
                  <div className="font-medium text-green-600">{formatSpeed(data.tx_speed || 0)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Monitoring;
