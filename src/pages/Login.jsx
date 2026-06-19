import { useState, useRef } from 'react';
import { requestCode, loginWithCode } from '../utils/request';
import './Login.css';

export default function Login({ onLogin }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [loginLoading, setLoginLoading] = useState(false);
  const countdownRef = useRef(null);

  const handleSendCode = async () => {
    if (sending || countdown > 0) return;
    setSending(true);
    setError('');
    try {
      const result = await requestCode();
      if (result.success) {
        startCountdown();
      } else {
        setError(result.message || '发送失败');
      }
    } catch {
      setError('网络错误，请重试');
    } finally {
      setSending(false);
    }
  };

  const startCountdown = () => {
    setCountdown(60);
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(countdownRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleLogin = async () => {
    if (!code.trim()) {
      setError('请输入验证码');
      return;
    }
    setLoginLoading(true);
    setError('');
    try {
      const result = await loginWithCode(code.trim());
      if (result.success) {
        onLogin();
      } else {
        setError(result.message || '登录失败');
      }
    } catch {
      setError('网络错误，请重试');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && code.trim() && !loginLoading) {
      handleLogin();
    }
  };

  const sendButtonText = () => {
    if (sending) return '发送中...';
    if (countdown > 0) return `${countdown}s`;
    return '获取验证码';
  };

  return (
    <div className="login-page">
      <div className="login-orb login-orb-1" />
      <div className="login-orb login-orb-2" />
      <div className="login-orb login-orb-3" />
      <div className="login-card">
        <div className="login-header">
          <div className="login-icon">🔔</div>
          <div className="login-title">给你两拳</div>
          <div className="login-subtitle">输入验证码以登录</div>
        </div>

        <div className="login-form">
          <div className="login-input-group">
            <input
              className="login-input"
              type="text"
              placeholder="6 位验证码"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={handleKeyDown}
              maxLength={6}
              autoComplete="one-time-code"
            />
            <button
              className="login-btn-send"
              onClick={handleSendCode}
              disabled={sending || countdown > 0}
            >
              {sendButtonText()}
            </button>
          </div>

          <div className="login-error-row">{error}</div>

          <button
            className="login-btn-login"
            onClick={handleLogin}
            disabled={loginLoading || !code.trim()}
          >
            <span className="login-btn-text">{loginLoading ? '验证中...' : '登 录'}</span>
          </button>
        </div>

        <div className="login-tip">
          验证码通过企微机器人发送，5 分钟内有效
        </div>
      </div>
    </div>
  );
}
