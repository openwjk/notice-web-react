import { useRef, useEffect, useCallback } from 'react';
import './WheelPicker.css';

const ITEM_H = 36;

function WheelColumn({ items, value, onChange }) {
  const ref = useRef(null);
  const activeRef = useRef(false);
  const timerRef = useRef(null);

  const scrollToValue = useCallback((val, smooth) => {
    const el = ref.current;
    if (!el) return;
    const idx = items.findIndex(i => i.value === val);
    if (idx < 0) return;
    el.scrollTo({ top: idx * ITEM_H, behavior: smooth ? 'smooth' : 'auto' });
  }, [items]);

  useEffect(() => {
    scrollToValue(value, false);
  }, [items]); // only re-scroll when items change

  useEffect(() => {
    // On value change from outside, scroll
    if (!activeRef.current) scrollToValue(value, true);
  }, [value, scrollToValue]);

  const handleScroll = () => {
    const el = ref.current;
    if (!el) return;
    activeRef.current = true;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const idx = Math.round(el.scrollTop / ITEM_H);
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      if (items[clamped]?.value !== value) {
        onChange(items[clamped].value);
      }
      activeRef.current = false;
      // Snap to nearest
      el.scrollTo({ top: clamped * ITEM_H, behavior: 'smooth' });
    }, 120);
  };

  return (
    <div className="wheel-column">
      <div className="wheel-scroll" ref={ref} onScroll={handleScroll}>
        <div className="wheel-spacer" />
        {items.map(item => (
          <div
            key={item.value}
            className="wheel-item"
            onClick={() => {
              onChange(item.value);
              scrollToValue(item.value, true);
            }}
          >
            {item.label}
          </div>
        ))}
        <div className="wheel-spacer" />
      </div>
    </div>
  );
}

export function DatePickerWheel({ value, onChange, onConfirm, onCancel, title = '选择日期' }) {
  const [year, month, day] = (value || '').split('-').map(Number);
  const y = year || new Date().getFullYear();
  const m = month || 1;
  const d = day || 1;

  const years = [];
  const curYear = new Date().getFullYear();
  for (let i = curYear - 5; i <= curYear + 5; i++) {
    years.push({ value: i, label: `${i}年` });
  }

  const months = [];
  for (let i = 1; i <= 12; i++) {
    months.push({ value: i, label: `${i}月` });
  }

  const maxDay = new Date(y, m, 0).getDate();
  const days = [];
  for (let i = 1; i <= maxDay; i++) {
    days.push({ value: i, label: `${i}日` });
  }

  const clampDay = (v) => Math.min(v, maxDay);

  const result = `${y}-${String(m).padStart(2, '0')}-${String(clampDay(d)).padStart(2, '0')}`;

  return (
    <div className="wheel-overlay" onClick={onCancel}>
      <div className="wheel-sheet" onClick={e => e.stopPropagation()}>
        <div className="wheel-header">
          <span className="wheel-title">{title}</span>
          <button className="wheel-confirm" onClick={() => onConfirm(result)}>确定</button>
        </div>
        <div className="wheel-body">
          <WheelColumn items={years} value={y} onChange={v => onChange(`${v}-${String(m).padStart(2, '0')}-${String(clampDay(d)).padStart(2, '0')}`)} />
          <WheelColumn items={months} value={m} onChange={v => onChange(`${y}-${String(v).padStart(2, '0')}-${String(clampDay(d)).padStart(2, '0')}`)} />
          <WheelColumn items={days} value={clampDay(d)} onChange={v => onChange(`${y}-${String(m).padStart(2, '0')}-${String(v).padStart(2, '0')}`)} />
        </div>
      </div>
    </div>
  );
}

export function TimePickerWheel({ value, onChange, onConfirm, onCancel, title = '选择时间' }) {
  const parts = (value || '00:00').split(':');
  const h = parseInt(parts[0], 10) || 0;
  const min = parseInt(parts[1], 10) || 0;

  const hours = [];
  for (let i = 0; i < 24; i++) {
    hours.push({ value: i, label: `${String(i).padStart(2, '0')}时` });
  }

  const minutes = [];
  for (let i = 0; i < 60; i += 1) {
    minutes.push({ value: i, label: `${String(i).padStart(2, '0')}分` });
  }

  const result = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

  return (
    <div className="wheel-overlay" onClick={onCancel}>
      <div className="wheel-sheet" onClick={e => e.stopPropagation()}>
        <div className="wheel-header">
          <span className="wheel-title">{title}</span>
          <button className="wheel-confirm" onClick={() => onConfirm(result)}>确定</button>
        </div>
        <div className="wheel-body">
          <WheelColumn items={hours} value={h} onChange={v => onChange(`${String(v).padStart(2, '0')}:${String(min).padStart(2, '0')}`)} />
          <span className="wheel-separator">:</span>
          <WheelColumn items={minutes} value={min} onChange={v => onChange(`${String(h).padStart(2, '0')}:${String(v).padStart(2, '0')}`)} />
        </div>
      </div>
    </div>
  );
}

export function DateTimePickerWheel({ value, onChange, onConfirm, onCancel, title = '选择日期时间' }) {
  // value = "2026-06-20 14:30"
  const [datePart, timePart] = (value || '').split(' ');
  const [year, month, day] = (datePart || '').split('-').map(Number);
  const y = year || new Date().getFullYear();
  const m = month || 1;
  const d = day || 1;

  const tp = (timePart || '00:00').split(':');
  const h = parseInt(tp[0], 10) || 0;
  const min = parseInt(tp[1], 10) || 0;

  const years = [];
  const curYear = new Date().getFullYear();
  for (let i = curYear - 5; i <= curYear + 5; i++) {
    years.push({ value: i, label: `${i}` });
  }

  const months = [];
  for (let i = 1; i <= 12; i++) {
    months.push({ value: i, label: `${String(i).padStart(2, '0')}` });
  }

  const maxDay = new Date(y, m, 0).getDate();
  const days = [];
  for (let i = 1; i <= maxDay; i++) {
    days.push({ value: i, label: `${String(i).padStart(2, '0')}` });
  }

  const hours = [];
  for (let i = 0; i < 24; i++) {
    hours.push({ value: i, label: `${String(i).padStart(2, '0')}` });
  }

  const minutes = [];
  for (let i = 0; i < 60; i += 5) {
    minutes.push({ value: i, label: `${String(i).padStart(2, '0')}` });
  }

  const clampDay = (v) => Math.min(v, maxDay);
  const buildResult = (ny, nm, nd, nh, nmin) =>
    `${ny}-${String(nm).padStart(2, '0')}-${String(clampDay(nd)).padStart(2, '0')} ${String(nh).padStart(2, '0')}:${String(nmin).padStart(2, '0')}`;

  const result = buildResult(y, m, d, h, min);

  return (
    <div className="wheel-overlay" onClick={onCancel}>
      <div className="wheel-sheet" onClick={e => e.stopPropagation()}>
        <div className="wheel-header">
          <span className="wheel-title">{title}</span>
          <button className="wheel-confirm" onClick={() => onConfirm(result)}>确定</button>
        </div>
        <div className="wheel-body">
          <WheelColumn items={years} value={y} onChange={v => onChange(buildResult(v, m, d, h, min))} />
          <span className="wheel-separator">-</span>
          <WheelColumn items={months} value={m} onChange={v => onChange(buildResult(y, v, d, h, min))} />
          <span className="wheel-separator">-</span>
          <WheelColumn items={days} value={clampDay(d)} onChange={v => onChange(buildResult(y, m, v, h, min))} />
          <span className="wheel-separator" />
          <WheelColumn items={hours} value={h} onChange={v => onChange(buildResult(y, m, d, v, min))} />
          <span className="wheel-separator">:</span>
          <WheelColumn items={minutes} value={min} onChange={v => onChange(buildResult(y, m, d, h, v))} />
        </div>
      </div>
    </div>
  );
}
