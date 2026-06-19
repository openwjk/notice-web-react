import { useState, useEffect, useCallback, useRef } from 'react';
import { apiRequest } from '../utils/request';
import { DatePickerWheel, TimePickerWheel } from '../components/WheelPicker';
import './Logs.css';

const LEVELS = [
  { key: 'ALL', label: '全部' },
  { key: 'INFO', label: '信息' },
  { key: 'WARN', label: '警告' },
  { key: 'ERROR', label: '错误' },
  { key: 'DEBUG', label: '调试' }
];

const LOG_PAGE_SIZE = 120;
const LIVE_MAX_LOG_ROWS = 320;
const RANGE_MAX_LOG_ROWS = 5000;
const RANGE_AUTO_PAGE_LIMIT = 50;

function getValidLevel(level) {
  return LEVELS.some(item => item.key === level) ? level : 'ALL';
}

function buildDateTime(date, time, defaultTime) {
  if (!date) return '';
  return `${date}T${time || defaultTime}:00`;
}

function toLogItem(entry) {
  const level = entry.level || 'INFO';
  return {
    ...entry,
    level,
    levelClass: level.toLowerCase(),
    displayTime: (entry.timestamp || '').replace('T', ' '),
    logger: entry.logger || 'system',
    message: entry.message || '',
    throwable: entry.throwable || ''
  };
}

function mergeLogEntries(prefix, suffix) {
  const seen = {};
  return prefix.concat(suffix).filter(item => {
    const key = `${item.sequence}`;
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

export default function Logs() {
  const [activeLevel, setActiveLevel] = useState('ALL');
  const [logs, setLogs] = useState([]);
  const [live, setLive] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingPrevious, setLoadingPrevious] = useState(false);
  const [hasMoreBefore, setHasMoreBefore] = useState(true);
  const [readingHistory, setReadingHistory] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [showStartPicker, setShowStartPicker] = useState(null); // 'date' | 'time' | null
  const [showEndPicker, setShowEndPicker] = useState(null);

  const timerRef = useRef(null);
  const logFetchSeqRef = useRef(0);
  const terminalRef = useRef(null);
  const logsRef = useRef([]);

  // 查询参数的 ref，确保 fetchLogs 能拿到最新值
  const filtersRef = useRef({ activeLevel, startDate, startTime, endDate, endTime, readingHistory });
  filtersRef.current = { activeLevel, startDate, startTime, endDate, endTime, readingHistory };

  // Keep logsRef in sync
  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);

  const hasTimeFilter = useCallback(() => {
    return Boolean(startDate || endDate);
  }, [startDate, endDate]);

  const hasEndTimeFilter = useCallback(() => {
    return Boolean(endDate);
  }, [endDate]);

  const getEmptyText = useCallback(() => {
    if (startDate || endDate) return '该时间范围暂无日志';
    return activeLevel === 'ALL' ? '暂无日志' : '暂无该级别日志';
  }, [startDate, endDate, activeLevel]);

  // 核心查询方法：接受参数而非依赖 state，避免闭包陷阱
  const fetchLogs = useCallback(async (reset = false, overrideFilters) => {
    if (loading && !reset) return;
    const seq = ++logFetchSeqRef.current;
    setLoading(true);
    if (reset) {
      setHasMoreBefore(true);
      setReadingHistory(false);
    }

    const filters = overrideFilters || filtersRef.current;
    const level = filters.activeLevel;
    const sDate = filters.startDate;
    const sTime = filters.startTime;
    const eDate = filters.endDate;
    const eTime = filters.endTime;
    const isReadingHistory = filters.readingHistory;

    const query = [`after=0`, `limit=${LOG_PAGE_SIZE}`];
    if (level !== 'ALL') query.push(`level=${encodeURIComponent(level)}`);
    const start = buildDateTime(sDate, sTime, '00:00');
    const end = buildDateTime(eDate, eTime, '23:59');
    if (start) query.push(`start=${encodeURIComponent(start)}`);
    if (end) query.push(`end=${encodeURIComponent(end)}`);

    let page = 0;
    let currentAfter = 0;
    let shouldContinue = true;
    const hasTime = Boolean(sDate || eDate);

    while (shouldContinue) {
      try {
        const payload = await apiRequest({ path: `/api/system/logs?${query.join('&')}`, method: 'GET' });
        if (seq !== logFetchSeqRef.current) return;

        const data = payload.data || {};
        const entries = Array.isArray(data.entries) ? data.entries : [];
        const displayEntries = entries.slice().reverse();
        const newCursor = data.cursor || currentAfter;

        setLogs(prev => {
          const merged = reset && page === 0
            ? displayEntries
            : mergeLogEntries(displayEntries, prev);
          const maxRows = hasTime || isReadingHistory ? RANGE_MAX_LOG_ROWS : LIVE_MAX_LOG_ROWS;
          return merged.slice(0, maxRows).map(toLogItem);
        });

        // Check if we should continue fetching
        const shouldContinueRange = (
          hasTime &&
          entries.length >= LOG_PAGE_SIZE &&
          newCursor && newCursor > currentAfter &&
          page + 1 < RANGE_AUTO_PAGE_LIMIT
        );

        if (shouldContinueRange) {
          page++;
          currentAfter = newCursor;
          query[0] = `after=${currentAfter}`;
        } else {
          shouldContinue = false;
        }
      } catch {
        shouldContinue = false;
      }
    }

    setLoading(false);
  }, [loading]);

  const loadPreviousLogs = useCallback(async () => {
    if (loading || loadingPrevious || !hasMoreBefore || !logs.length) return;
    const currentLogs = logsRef.current;
    const before = currentLogs[currentLogs.length - 1]?.sequence;
    if (!before) return;

    const query = [`before=${before}`, `limit=${LOG_PAGE_SIZE}`];
    if (activeLevel !== 'ALL') query.push(`level=${encodeURIComponent(activeLevel)}`);
    const start = buildDateTime(startDate, startTime, '00:00');
    const end = buildDateTime(endDate, endTime, '23:59');
    if (start) query.push(`start=${encodeURIComponent(start)}`);
    if (end) query.push(`end=${encodeURIComponent(end)}`);

    setLoadingPrevious(true);
    setReadingHistory(true);
    try {
      const payload = await apiRequest({ path: `/api/system/logs?${query.join('&')}`, method: 'GET' });
      const data = payload.data || {};
      const entries = Array.isArray(data.entries) ? data.entries : [];
      if (!entries.length) {
        setHasMoreBefore(false);
        return;
      }
      const newLogs = mergeLogEntries(currentLogs, entries.slice().reverse());
      const maxRows = hasTimeFilter() ? RANGE_MAX_LOG_ROWS : LIVE_MAX_LOG_ROWS;
      setLogs(newLogs.slice(0, maxRows).map(toLogItem));
      setHasMoreBefore(entries.length >= LOG_PAGE_SIZE);
    } catch {
      // ignore
    } finally {
      setLoadingPrevious(false);
    }
  }, [loading, loadingPrevious, hasMoreBefore, activeLevel, startDate, startTime, endDate, endTime, hasTimeFilter]);

  // 增量拉取（轮询用）
  const fetchIncremental = useCallback(async () => {
    const currentLogs = logsRef.current;
    const after = currentLogs.length ? currentLogs[0]?.sequence || 0 : 0;
    const level = filtersRef.current.activeLevel;
    const sDate = filtersRef.current.startDate;
    const sTime = filtersRef.current.startTime;
    const eDate = filtersRef.current.endDate;
    const eTime = filtersRef.current.endTime;

    const query = [`after=${after}`, `limit=${LOG_PAGE_SIZE}`];
    if (level !== 'ALL') query.push(`level=${encodeURIComponent(level)}`);
    const start = buildDateTime(sDate, sTime, '00:00');
    const end = buildDateTime(eDate, eTime, '23:59');
    if (start) query.push(`start=${encodeURIComponent(start)}`);
    if (end) query.push(`end=${encodeURIComponent(end)}`);

    try {
      const payload = await apiRequest({ path: `/api/system/logs?${query.join('&')}`, method: 'GET' });
      const data = payload.data || {};
      const entries = Array.isArray(data.entries) ? data.entries : [];
      if (!entries.length) return;
      const displayEntries = entries.slice().reverse();
      setLogs(prev => {
        const merged = mergeLogEntries(displayEntries, prev);
        return merged.slice(0, LIVE_MAX_LOG_ROWS).map(toLogItem);
      });
    } catch {
      // ignore
    }
  }, []);

  // Start/stop polling
  const startPolling = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!live || hasEndTimeFilter()) return;
    timerRef.current = setInterval(() => {
      fetchIncremental();
    }, 2000);
  }, [live, hasEndTimeFilter, fetchIncremental]);

  const stopPolling = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    fetchLogs(true);
    return () => stopPolling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (live && !hasEndTimeFilter()) {
      startPolling();
    } else {
      stopPolling();
    }
  }, [live, hasEndTimeFilter, startPolling, stopPolling]);

  // Auto scroll to top when new logs arrive
  useEffect(() => {
    if (!readingHistory && terminalRef.current) {
      terminalRef.current.scrollTop = 0;
    }
  }, [logs, readingHistory]);

  // 点击级别按钮：立即用新级别查询
  const selectLevel = (level) => {
    const validLevel = getValidLevel(level);
    stopPolling();
    setActiveLevel(validLevel);
    setLogs([]);
    setHasMoreBefore(true);
    setReadingHistory(false);
    // 直接传参，绕过 state 闭包问题
    const filters = { ...filtersRef.current, activeLevel: validLevel };
    logFetchSeqRef.current++;
    setLoading(true);
    fetchLogs(true, filters);
  };

  // 切换实时刷新
  const toggleLive = () => {
    if (!live && hasEndTimeFilter()) {
      stopPolling();
      setLive(false);
      return;
    }
    const newLive = !live;
    setLive(newLive);
    if (newLive) {
      // 切换到实时时，重置查询
      setLogs([]);
      setHasMoreBefore(true);
      setReadingHistory(false);
      fetchLogs(true);
      startPolling();
    } else {
      stopPolling();
    }
  };

  // 刷新按钮：按当前筛选条件重新查询
  const refreshNow = () => {
    stopPolling();
    setLogs([]);
    setHasMoreBefore(true);
    setReadingHistory(false);
    fetchLogs(true);
    if (live && !hasEndTimeFilter()) {
      startPolling();
    }
  };

  // 清屏按钮：清空本地日志并重新查询
  const clearLocal = () => {
    stopPolling();
    setLogs([]);
    setHasMoreBefore(true);
    setLoadingPrevious(false);
    setReadingHistory(false);
    fetchLogs(true);
    if (live && !hasEndTimeFilter()) {
      startPolling();
    }
  };

  // 清除时间筛选
  const clearTimeFilter = () => {
    setStartDate('');
    setStartTime('');
    setEndDate('');
    setEndTime('');
    stopPolling();
    setLogs([]);
    setHasMoreBefore(true);
    setReadingHistory(false);
    const filters = { ...filtersRef.current, startDate: '', startTime: '', endDate: '', endTime: '' };
    logFetchSeqRef.current++;
    fetchLogs(true, filters);
    if (live) {
      startPolling();
    }
  };

  // 时间筛选变更通用处理
  const handleTimeChange = (newFilters) => {
    stopPolling();
    setLogs([]);
    setHasMoreBefore(true);
    setReadingHistory(false);
    if (newFilters.endDate) {
      setLive(false);
    }
    const filters = { ...filtersRef.current, ...newFilters };
    logFetchSeqRef.current++;
    fetchLogs(true, filters);
  };

  return (
    <div className="page logs-page">
      <div className="control-panel">
        <div className="level-scroll">
          {LEVELS.map(l => (
            <div
              key={l.key}
              className={`level ${activeLevel === l.key ? 'active' : ''}`}
              onClick={() => selectLevel(l.key)}
            >
              {l.label}
            </div>
          ))}
        </div>
        <div className="actions">
          <div className={`status ${live ? 'live' : 'paused'}`} onClick={toggleLive}>
            {live ? '实时刷新中' : '已暂停'}
          </div>
          <div className="action" onClick={refreshNow}>刷新</div>
          <div className="action muted" onClick={clearLocal}>清屏</div>
        </div>
        <div className="time-panel">
          <div className="time-filter-row">
            <div className="time-picker">
              <div
                className={`time-input date-trigger ${startDate ? 'has-value' : ''}`}
                onClick={() => setShowStartPicker('date')}
              >
                {startDate || '开始日期'}
              </div>
            </div>
            <div className="time-picker">
              <div
                className={`time-input time date-trigger ${endDate ? 'has-value' : ''}`}
                onClick={() => setShowEndPicker('date')}
              >
                {endDate || '结束日期'}
              </div>
            </div>
          </div>
          {(startDate || endDate) && (
            <div className="clear-time" onClick={clearTimeFilter}>清除时间筛选</div>
          )}
        </div>
        {showStartPicker === 'date' && (
          <DatePickerWheel
            value={startDate || undefined}
            onChange={v => setStartDate(v)}
            onConfirm={v => {
              setStartDate(v);
              setShowStartPicker('time');
            }}
            onCancel={() => setShowStartPicker(null)}
            title="选择开始日期"
          />
        )}
        {showStartPicker === 'time' && (
          <TimePickerWheel
            value={startTime || '00:00'}
            onChange={v => setStartTime(v)}
            onConfirm={v => {
              setStartTime(v);
              setShowStartPicker(null);
              handleTimeChange({ startDate, startTime: v });
            }}
            onCancel={() => {
              setShowStartPicker(null);
              handleTimeChange({ startDate, startTime });
            }}
            title="选择开始时间"
          />
        )}
        {showEndPicker === 'date' && (
          <DatePickerWheel
            value={endDate || undefined}
            onChange={v => setEndDate(v)}
            onConfirm={v => {
              setEndDate(v);
              setShowEndPicker('time');
            }}
            onCancel={() => setShowEndPicker(null)}
            title="选择结束日期"
          />
        )}
        {showEndPicker === 'time' && (
          <TimePickerWheel
            value={endTime || '23:59'}
            onChange={v => setEndTime(v)}
            onConfirm={v => {
              setEndTime(v);
              setShowEndPicker(null);
              handleTimeChange({ endDate, endTime: v });
            }}
            onCancel={() => {
              setShowEndPicker(null);
              handleTimeChange({ endDate, endTime });
            }}
            title="选择结束时间"
          />
        )}
      </div>

      <div
        className="terminal"
        ref={terminalRef}
        onScroll={(e) => {
          const el = e.target;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
            loadPreviousLogs();
          }
        }}
      >
        {!logs.length && <div className="empty">{getEmptyText()}</div>}
        {logs.map(item => (
          <div key={item.sequence} className={`log-row ${item.levelClass}`}>
            <div className="log-head">
              <span className="log-time">{item.displayTime}</span>
              <span className="log-level">{item.level}</span>
              <span className="log-logger">{item.logger}</span>
            </div>
            <span className="log-message">{item.message}</span>
            {item.throwable && (
              <div className="stack-panel">
                <span className="stack-title">异常堆栈</span>
                <span className="log-throwable">{item.throwable}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
