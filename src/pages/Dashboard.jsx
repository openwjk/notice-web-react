import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../utils/request';
import './Dashboard.css';

function getSummary(item) {
  if (item.type === 'flow') {
    return item.exeCode || '未选择执行编码';
  }
  const fields = Array.isArray(item.fields) ? item.fields : [];
  const first = fields[0] || {};
  return first.value || item.data || '未填写提醒内容';
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [connectionText, setConnectionText] = useState('未连接');
  const [loading, setLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [statCards, setStatCards] = useState([]);
  const [typeCards, setTypeCards] = useState([]);
  const [recentReminders, setRecentReminders] = useState([]);

  const applyDashboard = useCallback((dashboard) => {
    const reminders = Array.isArray(dashboard.items) ? dashboard.items : [];
    const stats = { enabled: 0, todayMatched: 0, errors: 0, ...(dashboard.stats || {}) };
    const textCount = reminders.filter(item => item.type !== 'flow').length;
    const flowCount = reminders.filter(item => item.type === 'flow').length;
    const disabledCount = Math.max(reminders.length - stats.enabled, 0);
    const recent = reminders.slice(0, 4).map(item => ({
      id: item.id,
      title: item.title || '未命名提醒',
      typeLabel: item.type === 'flow' ? '工作流' : '普通文本',
      statusText: item.enabled ? '启用' : '停用',
      summary: getSummary(item)
    }));

    setTotalCount(reminders.length);
    setStatCards([
      { label: '已启用', value: stats.enabled, desc: `${disabledCount} 项停用`, tone: 'blue', tab: 'all', filter: 'enabled' },
      { label: '今日命中', value: stats.todayMatched, desc: '查看命中记录', tone: 'blue', tab: 'all', filter: 'matched' },
      { label: '异常', value: stats.errors, desc: stats.errors ? '查看异常记录' : '当前无异常', tone: 'amber', tab: 'all', filter: 'errors' }
    ]);
    setTypeCards([
      { label: '普通文本', value: textCount, desc: '文本字段提醒', tone: 'soft-blue', tab: 'text', filter: 'all' },
      { label: '工作流', value: flowCount, desc: '执行编码填充数据', tone: 'pale-blue', tab: 'flow', filter: 'all' }
    ]);
    setRecentReminders(recent);
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setConnectionText('连接中');
    try {
      const payload = await apiRequest({ path: '/api/reminders', method: 'GET' });
      applyDashboard(payload.data || {});
      setConnectionText('已连接');
    } catch {
      setConnectionText('连接失败');
    } finally {
      setLoading(false);
    }
  }, [applyDashboard]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const navigateToList = (tab, filter) => {
    navigate(`/list?tab=${encodeURIComponent(tab)}&filter=${encodeURIComponent(filter)}`);
  };

  const navigateToLogs = () => {
    navigate('/logs');
  };

  return (
    <div className="page dashboard-page">

      <div className="overview" onClick={() => navigateToList('all', 'all')}>
        <div>
          <span className="overview-label">配置总数</span>
          <span className="overview-num">{totalCount}</span>
        </div>
        <div className="overview-action">
          <span>查看列表</span>
          <span className="arrow">›</span>
        </div>
      </div>

      <div className="stat-grid">
        {statCards.map(card => (
          <div
            key={card.label}
            className={`stat-card ${card.tone}`}
            onClick={() => navigateToList(card.tab, card.filter)}
          >
            <span className="stat-name">{card.label}</span>
            <span className="stat-num">{card.value}</span>
            <span className="stat-desc">{card.desc}</span>
          </div>
        ))}
      </div>

      <div className="section-head">
        <span className="section-title">提醒类型</span>
      </div>

      <div className="type-grid">
        {typeCards.map(card => (
          <div
            key={card.label}
            className={`type-card ${card.tone}`}
            onClick={() => navigateToList(card.tab, card.filter)}
          >
            <div>
              <span className="type-name">{card.label}</span>
              <span className="type-desc">{card.desc}</span>
            </div>
            <span className="type-num">{card.value}</span>
          </div>
        ))}
      </div>

      <div className="section-head">
        <span className="section-title">系统</span>
      </div>

      <div className="module-card" onClick={navigateToLogs}>
        <div>
          <span className="module-name">系统日志</span>
          <span className="module-desc">实时查看运行日志</span>
        </div>
        <span className="module-action">查看</span>
      </div>

      <div className="section-head">
        <span className="section-title">最近配置</span>
      </div>

      <div className="recent-list">
        {!recentReminders.length && (
          <div className="empty" onClick={() => navigateToList('all', 'all')}>
            <span>暂无配置</span>
          </div>
        )}
        {recentReminders.map(item => (
          <div
            key={item.id}
            className="recent-item"
            onClick={() => navigateToList('all', 'all')}
          >
            <div className="recent-main">
              <span className="recent-title">{item.title}</span>
              <span className="recent-summary">{item.summary}</span>
            </div>
            <div className="recent-meta">
              <span>{item.typeLabel}</span>
              <span>{item.statusText}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
