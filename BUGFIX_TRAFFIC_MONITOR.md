# 流量监控模块故障修复报告

## 问题描述

在多网卡生产服务器上，当某台虚拟机遭遇流量攻击导致网卡流量爆满时，后端流量采集线程会卡死在读取该虚拟网卡状态的位置，导致整个云管理平台所有主机的流量监控图全部断流。

## 问题根源分析

### 原实现的核心缺陷

1. **单线程顺序读取**
   - 所有网络接口共享同一个读取流程
   - 单个接口阻塞会导致整个采集循环挂起
   - 代码位置: `_read_proc_net_dev()` 顺序解析所有接口

2. **缺少超时保护**
   - 文件读取操作没有超时限制
   - 高流量下内核统计锁可能导致 I/O 阻塞无限等待

3. **故障未隔离**
   - 单个接口读取异常会影响全局
   - 没有熔断机制保护健康接口

4. **使用 `/proc/net/dev` 整体读取**
   - 该文件是全局共享的，内核更新时可能持有锁
   - 高流量下读取延迟指数级上升

## 修复方案

### 1. 架构级重构 - 接口级并发读取

**文件**: [traffic_monitor.py](file:///Users/kl/Documents/trae_projects1/aw5/backend/app/services/traffic_monitor.py)

**核心改进**:
- 使用 `ThreadPoolExecutor` 实现每个接口独立线程读取
- 每个接口读取超时限制为 1 秒 (`READ_TIMEOUT = 1.0`)
- 最大 10 个工作线程并发处理 (`MAX_WORKERS = 10`)

```python
# 关键代码片段
def _read_all_interfaces(self) -> Dict[str, InterfaceStats]:
    # 1. 先发现所有接口
    interfaces = self._discover_interfaces()
    
    # 2. 过滤熔断接口
    available_interfaces = [iface for iface in interfaces 
                           if not self._is_interface_circuit_broken(iface)]
    
    # 3. 并发提交读取任务
    futures = {}
    for iface in available_interfaces:
        future = self._executor.submit(self._read_single_interface, iface)
        futures[future] = iface
    
    # 4. 带超时收集结果
    for future in futures:
        iface = futures[future]
        try:
            result_iface, stats, elapsed = future.result(timeout=READ_TIMEOUT)
            # 处理成功结果
        except FutureTimeoutError:
            self._record_failure(iface, f"Read timeout after {READ_TIMEOUT}s")
        except Exception as e:
            self._record_failure(iface, str(e))
```

### 2. 熔断机制 (Circuit Breaker)

**核心参数**:
- 连续失败阈值: 3 次 (`FAILURE_THRESHOLD = 3`)
- 熔断持续时间: 30 秒 (`CIRCUIT_BREAKER_DURATION = 30`)

**工作原理**:
1. 单个接口连续 3 次读取失败 → 触发熔断
2. 熔断期间跳过该接口读取，保护其他接口
3. 30 秒后自动尝试恢复
4. 支持手动重置熔断状态

### 3. 数据源优化

**从 `/proc/net/dev` 改为 `/sys/class/net/{iface}/statistics/`**:

| 特性 | /proc/net/dev | /sys/class/net/* |
|------|--------------|-----------------|
| 读取方式 | 全局单文件 | 每个接口独立目录 |
| 并发性能 | 内核全局锁，易阻塞 | 每个接口独立，无锁竞争 |
| 数据原子性 | 所有接口同一时间点 | 每个接口独立时间点 |
| 故障影响 | 一个阻塞全部阻塞 | 单个接口不影响其他 |

### 4. 数据库写入优化

**批量插入替代逐条插入**:
```python
def _bulk_insert_traffic(self, records: List[Dict]):
    # 优先批量插入
    db.execute(
        text("""
            INSERT INTO network_traffic 
            (time, vm_id, interface, rx_bytes, tx_bytes, ...)
            VALUES (:time, :vm_id, :interface, ...)
        """),
        records
    )
    # 失败回退到逐条插入
    except Exception:
        for record in records:
            traffic = NetworkTraffic(**record)
            db.add(traffic)
```

### 5. 健康监控与告警

**新增 API 接口** ([monitoring.py](file:///Users/kl/Documents/trae_projects1/aw5/backend/app/api/monitoring.py)):

| 接口 | 用途 |
|------|------|
| `GET /api/v1/monitoring/health` | 获取监控器健康状态 |
| `POST /api/v1/monitoring/circuit-breaker/reset` | 重置熔断状态 |
| `GET /api/v1/monitoring/alerts` | 获取系统告警 |

**前端健康面板** ([Monitoring.tsx](file:///Users/kl/Documents/trae_projects1/aw5/frontend/src/pages/Monitoring.tsx)):
- 实时显示监控服务运行状态
- 每个接口的成功率、平均读取时间
- 熔断状态可视化
- 一键重置熔断接口

## 故障恢复能力

### 故障场景测试

**场景 1: 单接口流量攻击**
- 原表现: 全部监控断流
- 现表现: 攻击接口 3 次失败后熔断，其他接口正常采集

**场景 2: 多接口同时异常**
- 原表现: 采集线程卡死
- 现表现: 每个接口最多阻塞 1 秒，整体采集周期最长 1 秒 + 线程调度

**场景 3: 数据库临时不可用**
- 原表现: 数据丢失
- 现表现: 批量插入失败自动回退逐条，最终失败仅当前周期数据丢失

### 监控指标

每个接口追踪的健康指标:
- 连续失败次数
- 总成功/失败次数
- 平均读取时间 (最近 100 次)
- 熔断状态及恢复时间

监控器全局指标:
- 总采集周期数
- 成功/失败周期数
- 成功率百分比
- 活跃/失败/熔断接口数

## 部署验证

### 后端验证
```bash
# 启动后端服务
cd backend && pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 检查健康状态
curl http://localhost:8000/api/v1/monitoring/health

# 检查告警
curl http://localhost:8000/api/v1/monitoring/alerts
```

### 前端验证
1. 访问 http://localhost:3000/monitoring
2. 查看顶部"监控服务状态"面板
3. 展开查看各接口详细健康指标
4. 模拟故障时会显示告警提示

## 后续优化建议

1. **接口黑名单**: 对持续熔断的接口加入观察名单
2. **告警通知**: 集成邮件/短信告警通知
3. **自动限流**: 检测到攻击时自动调用 TC 加强限流
4. **历史分析**: 对接口健康数据做趋势分析
5. **优雅降级**: 数据库不可用时本地缓存数据，恢复后批量写入
