import axios from 'axios';
import type { VirtualMachine, TopologyData, TrafficData, SystemStatus } from '../types';

const API_BASE = '/api/v1';

export const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const vmApi = {
  list: async (): Promise<VirtualMachine[]> => {
    const response = await api.get('/vms/');
    return response.data;
  },
  
  create: async (config: any): Promise<VirtualMachine> => {
    const response = await api.post('/vms/', config);
    return response.data;
  },
  
  get: async (id: string): Promise<VirtualMachine> => {
    const response = await api.get(`/vms/${id}`);
    return response.data;
  },
  
  start: async (id: string): Promise<any> => {
    const response = await api.post(`/vms/${id}/start`);
    return response.data;
  },
  
  stop: async (id: string): Promise<any> => {
    const response = await api.post(`/vms/${id}/stop`);
    return response.data;
  },
  
  delete: async (id: string): Promise<any> => {
    const response = await api.delete(`/vms/${id}`);
    return response.data;
  },
};

export const topologyApi = {
  deploy: async (topology: TopologyData): Promise<any> => {
    const response = await api.post('/topology/deploy', {
      topology,
      action: 'deploy'
    });
    return response.data;
  },
  
  validate: async (topology: TopologyData): Promise<any> => {
    const response = await api.post('/topology/validate', topology);
    return response.data;
  },
  
  getTemplates: async (): Promise<any[]> => {
    const response = await api.get('/topology/templates');
    return response.data;
  },
};

export const monitoringApi = {
  getCurrentTraffic: async (vmId?: string): Promise<TrafficData[]> => {
    const response = await api.get('/monitoring/traffic/current', {
      params: vmId ? { vm_id: vmId } : {}
    });
    return response.data;
  },
  
  getTrafficHistory: async (vmId: string, hours: number = 1): Promise<any> => {
    const response = await api.get('/monitoring/traffic/history', {
      params: { vm_id: vmId, hours }
    });
    return response.data;
  },
  
  getRealtimeTraffic: async (vmId?: string): Promise<any> => {
    const response = await api.get('/monitoring/traffic/realtime', {
      params: vmId ? { vm_id: vmId } : {}
    });
    return response.data;
  },
  
  getSystemStatus: async (): Promise<SystemStatus> => {
    const response = await api.get('/monitoring/system/status');
    return response.data;
  },
  
  getMonitorHealth: async (): Promise<any> => {
    const response = await api.get('/monitoring/health');
    return response.data;
  },
  
  getAlerts: async (): Promise<any> => {
    const response = await api.get('/monitoring/alerts');
    return response.data;
  },
  
  resetCircuitBreaker: async (iface?: string): Promise<any> => {
    const params: Record<string, string> = {};
    if (iface) {
      params['interface'] = iface;
    }
    const response = await api.post('/monitoring/circuit-breaker/reset', null, {
      params
    });
    return response.data;
  },
};

export const quotaApi = {
  list: async (): Promise<any[]> => {
    const response = await api.get('/quota/');
    return response.data;
  },

  get: async (vmId: string): Promise<any> => {
    const response = await api.get(`/quota/${vmId}`);
    return response.data;
  },

  set: async (data: {
    vm_id: string;
    vm_name?: string;
    monthly_traffic_limit_bytes?: number;
    bandwidth_limit_mbps?: number;
    throttled_bandwidth_mbps?: number;
  }): Promise<any> => {
    const response = await api.post('/quota/', data);
    return response.data;
  },

  restore: async (vmId: string, iface: string): Promise<any> => {
    const response = await api.post('/quota/restore', { vm_id: vmId, interface: iface });
    return response.data;
  },

  listThrottled: async (): Promise<any[]> => {
    const response = await api.get('/quota/throttled/list');
    return response.data;
  },

  getThrottleLogs: async (vmId?: string, limit: number = 50): Promise<any> => {
    const response = await api.get('/quota/logs/throttle', {
      params: { vm_id: vmId, limit }
    });
    return response.data;
  },

  pollEvents: async (sinceId: number = 0): Promise<any> => {
    const response = await api.get('/quota/events', {
      params: { since_id: sinceId }
    });
    return response.data;
  },
};
