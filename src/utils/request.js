const TOKEN_STORAGE_KEY = 'notice_token';

function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
}

function clearToken() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

/**
 * 发送验证码请求
 */
async function requestCode() {
  const response = await fetch(`/api/auth/code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  const data = await response.json().catch(() => ({}));
  return data;
}

/**
 * 使用验证码登录
 */
async function loginWithCode(code) {
  const response = await fetch(`/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code })
  });
  const data = await response.json().catch(() => ({}));
  if (data.success && data.data && data.data.token) {
    setToken(data.data.token);
  }
  return data;
}

/**
 * 检查是否已登录（Token 存在）
 */
function isLoggedIn() {
  return !!getToken();
}

/**
 * 带认证的请求封装
 */
function request(options) {
  const token = getToken();
  const url = options.path;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.header || {})
  };

  const fetchOptions = {
    method: options.method || 'GET',
    headers
  };

  if (options.data && options.method !== 'GET') {
    fetchOptions.body = JSON.stringify(options.data);
  }

  let status = 0;
  fetch(url, fetchOptions)
    .then((res) => {
      status = res.status;
      return res.json().catch(() => ({}));
    })
    .then((data) => {
      if (status === 401) {
        clearToken();
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        if (options.fail) {
          options.fail({ message: '未登录或登录已过期', statusCode: 401 });
        }
        if (options.complete) {
          options.complete();
        }
        return;
      }
      if (options.success) {
        options.success({ statusCode: status, data });
      }
    })
    .catch((error) => {
      if (options.fail) {
        options.fail(error);
      }
    })
    .finally(() => {
      if (options.complete) {
        options.complete();
      }
    });
}

/**
 * Promise 风格的 API 请求
 */
function apiRequest(options) {
  return new Promise((resolve, reject) => {
    request({
      path: options.path,
      method: options.method,
      data: options.data,
      header: options.header,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.success !== false) {
          resolve(res.data);
        } else {
          const message = res.data && res.data.message ? res.data.message : '后端请求失败';
          reject(new Error(message));
        }
      },
      fail: (error) => {
        reject(new Error(error.message || '无法连接后端'));
      }
    });
  });
}

export { request, apiRequest, getToken, setToken, clearToken, isLoggedIn, requestCode, loginWithCode };
