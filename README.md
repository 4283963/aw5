# 云主机虚拟化管理平台

一个基于 React + TypeScript 前端和 Python FastAPI 后端的云主机虚拟化管理平台，支持通过拓扑图拖拽方式管理虚拟机和网络拓扑。

## 功能特性

### 前端管理面板
- **拓扑图编辑器**：可视化拖拽编辑虚拟机和网桥拓扑
- **虚拟机管理**：虚拟机列表、启动、停止、删除操作
- **流量监控**：实时网络流量监控图表
- **仪表盘**：系统资源概览

### 后端控制服务
- **Libvirt API 集成**：动态创建/管理 KVM 虚拟机
- **TC 带宽限制**：使用 Linux TC 命令配置网卡带宽
- **网络流量监控**：常驻线程读取 `/proc/net/dev` 数据
- **TimeScaleDB 存储**：时序数据存储用于流量分析

## 项目结构

```
aw5/
├── backend/                 # Python FastAPI 后端
│   ├── app/
│   │   ├── api/            # API 路由
│   │   │   ├── topology.py # 拓扑管理 API
│   │   │   ├── vms.py      # 虚拟机管理 API
│   │   │   └── monitoring.py # 监控 API
│   │   ├── core/           # 核心配置
│   │   │   ├── config.py   # 配置文件
│   │   │   └── database.py # 数据库连接
│   │   ├── models/         # 数据模型
│   │   ├── services/       # 服务层
│   │   │   ├── libvirt_service.py  # Libvirt 服务
│   │   │   └── traffic_monitor.py # 流量监控
│   │   └── main.py         # 应用入口
│   └── requirements.txt    # Python 依赖
└── frontend/               # React + TypeScript 前端
    ├── src/
    │   ├── components/     # 组件
    │   ├── pages/          # 页面
    │   │   ├── Dashboard.tsx      # 仪表盘
    │   │   ├── TopologyEditor.tsx # 拓扑编辑器
    │   │   ├── VMList.tsx         # 虚拟机列表
    │   │   └── Monitoring.tsx     # 监控页面
    │   ├── types/          # TypeScript 类型
    │   └── utils/          # 工具函数
    └── package.json        # Node 依赖
```

## 快速开始

### 后端启动

1. 安装 Python 依赖：
```bash
cd backend
pip install -r requirements.txt
```

2. 配置环境变量（可选）：
```bash
cp .env.example .env
# 编辑 .env 文件配置数据库和 Libvirt
```

3. 启动服务：
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API 文档：http://localhost:8000/docs

### 前端启动

1. 安装 Node 依赖：
```bash
cd frontend
npm install
```

2. 启动开发服务器：
```bash
npm run dev
```

3. 访问：http://localhost:3000

## API 接口

### 拓扑管理
- `POST /api/v1/topology/deploy` - 部署拓扑结构
- `POST /api/v1/topology/validate` - 验证拓扑
- `GET /api/v1/topology/templates` - 获取拓扑模板

### 虚拟机管理
- `GET /api/v1/vms/` - 获取虚拟机列表
- `POST /api/v1/vms/` - 创建虚拟机
- `GET /api/v1/vms/{id}` - 获取虚拟机详情
- `POST /api/v1/vms/{id}/start` - 启动虚拟机
- `POST /api/v1/vms/{id}/stop` - 停止虚拟机
- `DELETE /api/v1/vms/{id}` - 删除虚拟机

### 监控
- `GET /api/v1/monitoring/traffic/current` - 当前流量
- `GET /api/v1/monitoring/traffic/history` - 流量历史
- `GET /api/v1/monitoring/traffic/realtime` - 实时流量
- `GET /api/v1/monitoring/system/status` - 系统状态

## 技术栈

### 前端
- React 18 + TypeScript
- ReactFlow (拓扑图编辑)
- Recharts (图表)
- Tailwind CSS (样式)
- Vite (构建工具)

### 后端
- Python 3.10+
- FastAPI (Web 框架)
- Libvirt Python (虚拟化管理)
- SQLAlchemy (ORM)
- TimeScaleDB (时序数据库)
- psutil (系统监控)

## 注意事项

1. **Libvirt 权限**：确保运行服务的用户有 Libvirt 访问权限
2. **网络配置**：需要 brctl、ip、tc 等命令权限
3. **数据库**：TimeScaleDB 需要 PostgreSQL 扩展
4. **开发环境**：前端已配置代理到后端 8000 端口

## 开发说明

- 前端 TypeScript 已通过类型检查
- 后端 API 遵循 RESTful 设计
- 所有接口都有详细的 Swagger 文档
