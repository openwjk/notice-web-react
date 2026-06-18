const BASE_URL = '/api';

const USER_ID_STORAGE_KEY = 'noticeUserId';

let pendingIdCallbacks = [];
let resolvingId = false;

function getUserId() {
  return localStorage.getItem(USER_ID_STORAGE_KEY) || localStorage.getItem('userId') || '';
}

function setUserId(id) {
  if (id) {
    localStorage.setItem(USER_ID_STORAGE_KEY, id);
  }
}

function clearUserId() {
  localStorage.removeItem(USER_ID_STORAGE_KEY);
}

function isEmptyObject(value) {
  return value && Object.prototype.toString.call(value) === '[object Object]' && !Object.keys(value).length;
}

function finishUserId(userId) {
  resolvingId = false;
  const callbacks = pendingIdCallbacks;
  pendingIdCallbacks = [];
  callbacks.forEach(callback => callback(userId));
}

function ensureUserId(callback) {
  const cachedId = getUserId();
  if (cachedId) {
    callback(cachedId);
    return;
  }

  pendingIdCallbacks.push(callback);
  if (resolvingId) {
    return;
  }

  resolvingId = true;
  // In web context, we generate a persistent user ID or use a simple auth flow
  // For compatibility with the backend that expects a wxid, we generate a UUID
  const newId = 'web-' + crypto.randomUUID();
  setUserId(newId);
  finishUserId(newId);
}

function request(options) {
  requestWithUserId(options, false);
}

function requestWithUserId(options, retried) {
  ensureUserId((userId) => {
    if (!userId) {
      const error = { message: 'missing userId' };
      if (options.fail) {
        options.fail(error);
      }
      if (options.complete) {
        options.complete(error);
      }
      return;
    }

    let skipComplete = false;
    const url = BASE_URL + options.path;
    const fetchOptions = {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        'wxid': userId,
        'X-Wx-Id': userId,
        ...(options.header || {})
      }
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
        const res = { statusCode: status, data };
        if (isEmptyObject(res.data) && !retried) {
          skipComplete = true;
          clearUserId();
          requestWithUserId(options, true);
          return;
        }
        if (options.success) {
          options.success(res);
        }
      })
      .catch((error) => {
        if (options.fail) {
          options.fail(error);
        }
      })
      .finally(() => {
        if (!skipComplete && options.complete) {
          options.complete();
        }
      });
  });
}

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
          const message = res.statusCode === 401 ? 'Token 无效' : '后端请求失败';
          reject(new Error(message));
        }
      },
      fail: (error) => {
        reject(new Error('无法连接后端'));
      }
    });
  });
}

export { request, apiRequest, ensureUserId, getUserId, setUserId };
