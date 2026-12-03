import axios from 'axios';

const instance = axios.create({
  baseURL: '/api/v1',
});

instance.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let refreshPromise = null;

instance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const refresh_token = localStorage.getItem('refresh_token');
      if (!refresh_token && !refreshPromise) {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        return Promise.reject(error);
      }

      if (!refreshPromise) {
        refreshPromise = axios
          .post('/api/v1/auth/refresh', { refresh_token })
          .then((res) => {
            const { access_token, refresh_token: rotatedRefreshToken } = res.data || {};
            if (!access_token) {
              throw new Error('Missing access_token in refresh response');
            }
            localStorage.setItem('access_token', access_token);
            if (rotatedRefreshToken) {
              localStorage.setItem('refresh_token', rotatedRefreshToken);
            }
            return access_token;
          })
          .catch((refreshError) => {
            localStorage.removeItem('access_token');
            localStorage.removeItem('refresh_token');
            if (
              typeof window !== 'undefined' &&
              window.location.pathname !== '/login' &&
              !window.location.pathname.startsWith('/verify/')
            ) {
              window.location.href = '/login';
            }
            throw refreshError;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      try {
        const newAccessToken = await refreshPromise;
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return instance(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

export default instance;