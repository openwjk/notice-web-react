import { useState, useEffect, useCallback, useRef } from 'react';
import { registerAlertShow, registerConfirmShow } from '../utils/alert';
import './AlertDialog.css';

export default function AlertDialog() {
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState('alert'); // 'alert' | 'confirm'
  const [message, setMessage] = useState('');
  const resolveRef = useRef(null);

  const showAlert = useCallback((msg) => {
    return new Promise((resolve) => {
      setMessage(msg);
      setMode('alert');
      setVisible(true);
      resolveRef.current = resolve;
    });
  }, []);

  const showConfirm = useCallback((msg) => {
    return new Promise((resolve) => {
      setMessage(msg);
      setMode('confirm');
      setVisible(true);
      resolveRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    registerAlertShow(showAlert);
    registerConfirmShow(showConfirm);
  }, [showAlert, showConfirm]);

  const handleConfirm = () => {
    setVisible(false);
    if (resolveRef.current) resolveRef.current(mode === 'confirm');
    resolveRef.current = null;
  };

  const handleCancel = () => {
    setVisible(false);
    if (resolveRef.current) resolveRef.current(false);
    resolveRef.current = null;
  };

  const handleMaskClick = (e) => {
    // Only allow mask close for alert mode
    if (e.target === e.currentTarget && mode === 'alert') handleConfirm();
  };

  if (!visible) return null;

  return (
    <div className="alert-mask" onClick={handleMaskClick}>
      <div className="alert-dialog" onClick={e => e.stopPropagation()}>
        <div className="alert-icon-wrapper">
          <div className={`alert-icon ${mode === 'confirm' ? 'confirm' : ''}`}>
            {mode === 'confirm' ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            )}
          </div>
        </div>
        <div className="alert-message">{message}</div>
        {mode === 'confirm' ? (
          <div className="alert-btn-row">
            <button className="alert-btn cancel" onClick={handleCancel}>取消</button>
            <button className="alert-btn" onClick={handleConfirm}>确定</button>
          </div>
        ) : (
          <button className="alert-btn" onClick={handleConfirm}>知道了</button>
        )}
      </div>
    </div>
  );
}
