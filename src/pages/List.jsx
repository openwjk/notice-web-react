import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../utils/request';
import './List.css';

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'text', label: '文本' },
  { key: 'flow', label: '工作流' }
];

function getSummary(item) {
  if (item.type === 'flow') {
    return item.exeCode || '未选择执行编码';
  }
  const fields = Array.isArray(item.fields) ? item.fields : [];
  const first = fields[0] || {};
  return first.value || item.data || '未填写提醒内容';
}

function getValidTab(tab) {
  return TABS.some(item => item.key === tab) ? tab : 'all';
}

function getValidFilter(filter) {
  return ['all', 'enabled', 'matched', 'errors'].includes(filter) ? filter : 'all';
}

function getStatRecords(stats, filter) {
  if (filter === 'enabled') return [];
  if (filter === 'matched') return Array.isArray(stats.todayRecords) ? stats.todayRecords : [];
  if (filter === 'errors') return Array.isArray(stats.errorRecords) ? stats.errorRecords : [];
  return [];
}

function buildStatMap(records) {
  return (records || []).reduce((result, record) => {
    if (record && record.id) result[record.id] = record;
    return result;
  }, {});
}

function getDisplaySummary(item, record, activeFilter) {
  if (activeFilter === 'errors' && record && record.message) return record.message;
  return getSummary(item);
}

function getDisplayMeta(item, record, activeFilter) {
  const prefix = activeFilter === 'matched' ? '今日命中' : (activeFilter === 'errors' ? '异常' : '');
  const time = record && record.occurredAt ? record.occurredAt.replace('T', ' ') : '';
  const base = item.cron || '未设置 Cron';
  if (prefix && time) return `${prefix} · ${time} · ${base}`;
  if (prefix) return `${prefix} · ${base}`;
  return base;
}

function getEmptyText(filter) {
  if (filter === 'enabled') return '暂无已启用配置';
  if (filter === 'matched') return '暂无今日命中记录';
  if (filter === 'errors') return '暂无异常记录';
  return '暂无配置项';
}

export default function List() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(() => getValidTab(searchParams.get('tab') || 'all'));
  const [activeFilter, setActiveFilter] = useState(() => getValidFilter(searchParams.get('filter') || 'all'));
  const [reminders, setReminders] = useState([]);
  const [stats, setStats] = useState({});
  const [visibleReminders, setVisibleReminders] = useState([]);
  const [swipeOpenId, setSwipeOpenId] = useState('');
  const swipeTouchRef = useRef({});
  const lastSwipeAtRef = useRef(0);

  const canEditList = activeFilter === 'all';

  const refreshVisibleReminders = useCallback((remindersData, statsData, tab, filter) => {
    const statRecords = getStatRecords(statsData, filter);
    const statMap = buildStatMap(statRecords);
    const visible = remindersData
      .filter(item => filter !== 'enabled' || item.enabled)
      .filter(item => filter === 'all' || filter === 'enabled' || statMap[item.id])
      .filter(item => tab === 'all' || item.type === tab)
      .map(item => ({
        ...item,
        typeInitial: item.type === 'flow' ? '流' : '文',
        typeLabel: item.type === 'flow' ? '工作流' : '普通文本',
        statusText: item.enabled ? '启用' : '停用',
        statusClass: item.enabled ? 'is-on' : 'is-off',
        toggleLabel: item.enabled ? '停用' : '启用',
        toggleClass: item.enabled ? 'toggle-disable' : 'toggle-enable',
        summary: getDisplaySummary(item, statMap[item.id], filter),
        meta: getDisplayMeta(item, statMap[item.id], filter)
      }));
    setVisibleReminders(visible);
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiRequest({ path: '/api/reminders', method: 'GET' });
      const dashboard = payload.data || {};
      const newReminders = Array.isArray(dashboard.items) ? dashboard.items : [];
      const newStats = dashboard.stats || {};
      setReminders(newReminders);
      setStats(newStats);
      refreshVisibleReminders(newReminders, newStats, activeTab, activeFilter);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [activeTab, activeFilter, refreshVisibleReminders]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const selectTab = (key) => {
    setActiveTab(key);
    setSwipeOpenId('');
    refreshVisibleReminders(reminders, stats, key, activeFilter);
  };

  const createReminder = () => {
    navigate('/editor');
  };

  const editReminder = (id) => {
    navigate(`/editor?id=${encodeURIComponent(id)}`);
  };

  const removeReminder = async (id) => {
    if (!window.confirm('删除后会标记为已删除，不会从 JSON 中物理移除。确定删除？')) {
      return;
    }
    setLoading(true);
    try {
      const payload = await apiRequest({ path: `/api/reminders/${id}`, method: 'DELETE' });
      const dashboard = payload.data.dashboard || {};
      const newReminders = Array.isArray(dashboard.items) ? dashboard.items : [];
      setReminders(newReminders);
      setSwipeOpenId('');
      refreshVisibleReminders(newReminders, stats, activeTab, activeFilter);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const toggleReminder = async (id) => {
    const item = reminders.find(r => r.id === id);
    const nextEnabled = item ? !item.enabled : true;
    const label = nextEnabled ? '启用' : '停用';
    setLoading(true);
    try {
      const payload = await apiRequest({ path: `/api/reminders/${id}/toggle`, method: 'PUT' });
      const dashboard = payload.data.dashboard || {};
      const newReminders = Array.isArray(dashboard.items) ? dashboard.items : [];
      setReminders(newReminders);
      setSwipeOpenId('');
      refreshVisibleReminders(newReminders, stats, activeTab, activeFilter);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const touchReminderStart = (e, id) => {
    if (!canEditList) return;
    const touch = e.touches[0];
    if (!touch) return;
    swipeTouchRef.current = { id, startX: touch.clientX, startY: touch.clientY, horizontal: false };
  };

  const touchReminderMove = (e) => {
    const st = swipeTouchRef.current;
    if (!canEditList || !st.id || !e.touches.length) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - st.startX;
    const deltaY = touch.clientY - st.startY;
    st.horizontal = Math.abs(deltaX) > 6 && Math.abs(deltaX) > Math.abs(deltaY);
  };

  const touchReminderEnd = (e) => {
    const st = swipeTouchRef.current;
    if (!canEditList || !st.id) return;
    const touch = e.changedTouches[0];
    const deltaX = touch ? touch.clientX - st.startX : 0;
    const deltaY = touch ? touch.clientY - st.startY : 0;
    const id = st.id;
    swipeTouchRef.current = {};
    if (Math.abs(deltaX) <= 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    lastSwipeAtRef.current = Date.now();
    setSwipeOpenId(deltaX < 0 ? id : '');
  };

  const closeSwipe = () => {
    if (lastSwipeAtRef.current && Date.now() - lastSwipeAtRef.current < 250) return;
    if (swipeOpenId) setSwipeOpenId('');
  };

  return (
    <div className="page list-page">
      {loading && (
        <div className="loading-mask">
          <div className="loading-spinner"></div>
          <span className="loading-text">加载中</span>
        </div>
      )}

      <div className="list">
        {!visibleReminders.length && (
          <div className="empty">
            <span>{getEmptyText(activeFilter)}</span>
          </div>
        )}
        {visibleReminders.map(item => (
          <div
            key={item.id}
            className={`reminder ${canEditList && swipeOpenId === item.id ? 'swiped' : ''}`}
            onTouchStart={(e) => touchReminderStart(e, item.id)}
            onTouchMove={touchReminderMove}
            onTouchEnd={touchReminderEnd}
          >
            {canEditList && (
              <div className="swipe-actions">
                <button
                  className={`swipe-button ${item.toggleClass}`}
                  onClick={(e) => { e.stopPropagation(); toggleReminder(item.id); }}
                >
                  {item.toggleLabel}
                </button>
                <button
                  className="swipe-button edit"
                  onClick={(e) => { e.stopPropagation(); editReminder(item.id); }}
                >
                  编辑
                </button>
                <button
                  className="swipe-button danger"
                  onClick={(e) => { e.stopPropagation(); removeReminder(item.id); }}
                >
                  删除
                </button>
              </div>
            )}
            <div className="swipe-content" onClick={closeSwipe}>
              <div className="reminder-body">
                <div className="avatar">{item.typeInitial}</div>
                <div className="reminder-content">
                  <div className="reminder-line">
                    <span className="reminder-title">{item.title}</span>
                    <span className={`badge ${item.statusClass}`}>{item.statusText}</span>
                  </div>
                  <span className="summary">{item.summary}</span>
                  <span className="meta">{item.typeLabel} · {item.meta}</span>
                </div>
              </div>
            </div>
            <div className="actions desktop-actions">
              <button className="link-button" onClick={() => editReminder(item.id)}>编辑</button>
              <button className="link-button danger" onClick={() => removeReminder(item.id)}>删除</button>
            </div>
          </div>
        ))}
      </div>

      <div className="fab" onClick={createReminder}>
        <span className="fab-plus">+</span>
      </div>

      <div className="bottom-filter">
        <div className="tabs">
          {TABS.map(tab => (
            <div
              key={tab.key}
              className={`tab ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => selectTab(tab.key)}
            >
              {tab.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
