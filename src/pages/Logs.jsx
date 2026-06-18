import { useState, useEffect, useCallback, useRef } from 'react';
import { apiRequest } from '../utils/request';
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

function pad(value) {
  return value < 10 ? `0${value}` : `${value}`;
}

function getValidLevel(level) {
  return LEVELS.some(item => item.key === level) ? level : 'ALL';
}

function buildDateTime(date, time, defaultTime) {
  if (!date) return '';
  return `${date}T${time || defaultTime}:00`;
}

function formatDate(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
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
  const [cursor, setCursor] = useState(0);
  const [live, setLive] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingPrevious, setLoadingPrevious] = useState(false);
  const [hasMoreBefore, setHasMoreBefore] = useState(true);
  const [readingHistory, setReadingHistory] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');

  const timerRef = useRef(null);
  const logFetchSeqRef = useRef(0);
  const terminalRef = useRef(null);
  const logsRef = useRef([]);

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

  const getMaxLogRows = useCallback(() => {
    return hasTimeFilter() || readingHistory ? RANGE_MAX_LOG_ROWS : LIVE_MAX_LOG_ROWS;
  }, [hasTimeFilter, readingHistory]);

  const getEmptyText = useCallback(() => {
    if (startDate || endDate) return '该时间范围暂无日志';
    return activeLevel === 'ALL' ? '暂无日志' : '暂无该级别日志';
  }, [startDate, endDate, activeLevel]);

  const fetchLogs = useCallback(async (reset = false) => {
    if (loading) return;
    const seq = ++logFetchSeqRef.current;
    setLoading(true);
    if (reset) {
      setHasMoreBefore(true);
      setReadingHistory(false);
    }

    const after = reset ? 0 : cursor;
    const query = [`after=${after}`, `limit=${LOG_PAGE_SIZE}`];
    if (activeLevel !== 'ALL') query.push(`level=${encodeURIComponent(activeLevel)}`);
    const start = buildDateTime(startDate, startTime, '00:00');
    const end = buildDateTime(endDate, endTime, '23:59');
    if (start) query.push(`start=${encodeURIComponent(start)}`);
    if (end) query.push(`end=${encodeURIComponent(end)}`);

    let page = 0;
    let currentAfter = after;
    let shouldContinue = true;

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
          const maxRows = hasTimeFilter() || readingHistory ? RANGE_MAX_LOG_ROWS : LIVE_MAX_LOG_ROWS;
          return merged.slice(0, maxRows).map(toLogItem);
        });

        setCursor(newCursor);

        // Check if we should continue fetching
        const shouldContinueRange = (
          hasTimeFilter() &&
          entries.length >= LOG_PAGE_SIZE &&
          newCursor && newCursor > currentAfter &&
          page + 1 < RANGE_AUTO_PAGE_LIMIT
        );

        if (shouldContinueRange) {
          page++;
          currentAfter = newCursor;
          // Update query with new after value
          query[0] = `after=${currentAfter}`;
        } else {
          shouldContinue = false;
        }
      } catch {
        shouldContinue = false;
      }
    }

    setLoading(false);
  }, [loading, cursor, activeLevel, startDate, startTime, endDate, endTime, hasTimeFilter, readingHistory]);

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

  // Start/stop polling
  const startPolling = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!live || hasEndTimeFilter()) return;
    timerRef.current = setInterval(() => {
      fetchLogs(false);
    }, 2000);
  }, [live, hasEndTimeFilter, fetchLogs]);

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

  const selectLevel = (level) => {
    const validLevel = getValidLevel(level);
    setActiveLevel(validLevel);
    setCursor(0);
    setLogs([]);
    setHasMoreBefore(true);
    setReadingHistory(false);
    // Fetch with new level
    setTimeout(() => fetchLogs(true), 0);
  };

  const toggleLive = () => {
    if (!live && hasEndTimeFilter()) {
      stopPolling();
      setLive(false);
      alert('结束时间筛选下不支持实时刷新');
      return;
    }
    const newLive = !live;
    setLive(newLive);
    if (newLive) {
      startPolling();
      fetchLogs(false);
    } else {
      stopPolling();
    }
  };

  const refreshNow = () => {
    fetchLogs(hasTimeFilter() || readingHistory);
  };

  const clearLocal = () => {
    setLogs([]);
    setHasMoreBefore(true);
    setLoadingPrevious(false);
    setReadingHistory(false);
  };

  const clearTimeFilter = () => {
    setStartDate('');
    setStartTime('');
    setEndDate('');
    setEndTime('');
    setCursor(0);
    setLogs([]);
    setHasMoreBefore(true);
    setReadingHistory(false);
    setTimeout(() => fetchLogs(true), 0);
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
              <input
                type="datetime-local"
                className="time-input"
                value={startDate ? `${startDate}T${startTime || '00:00'}` : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    const [d, t] = val.split('T');
                    setStartDate(d);
                    setStartTime(t);
                  } else {
                    setStartDate('');
                    setStartTime('');
                  }
                  setCursor(0);
                  setLogs([]);
                  setHasMoreBefore(true);
                  setReadingHistory(false);
                  setTimeout(() => fetchLogs(true), 0);
                }}
                placeholder="开始时间"
              />
            </div>
            <div className="time-picker">
              <input
                type="datetime-local"
                className="time-input"
                value={endDate ? `${endDate}T${endTime || '23:59'}` : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    const [d, t] = val.split('T');
                    setEndDate(d);
                    setEndTime(t);
                    setLive(false);
                  } else {
                    setEndDate('');
                    setEndTime('');
                  }
                  setCursor(0);
                  setLogs([]);
                  setHasMoreBefore(true);
                  setReadingHistory(false);
                  setTimeout(() => fetchLogs(true), 0);
                }}
                placeholder="结束时间"
              />
            </div>
          </div>
          {(startDate || endDate) && (
            <div className="clear-time" onClick={clearTimeFilter}>清除时间筛选</div>
          )}
        </div>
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
