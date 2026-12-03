import axiosInstance from './axios';

export const getAnalyticsOverview = async () => {
  const response = await axiosInstance.get('/analytics/overview');
  return response.data;
};

export const listUsers = async (params) => {
  const response = await axiosInstance.get('/users', { params });
  return response.data;
};

export const createUser = async (payload) => {
  const response = await axiosInstance.post('/users', payload);
  return response.data;
};

export const updateUser = async (id, payload) => {
  const response = await axiosInstance.patch(`/users/${id}`, payload);
  return response.data;
};

export const deleteUser = async (id) => {
  const response = await axiosInstance.delete(`/users/${id}`);
  return response.data;
};

export const importUsersCsv = async (formData) => {
  const response = await axiosInstance.post('/users/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const listRules = async () => {
  const response = await axiosInstance.get('/rules');
  return response.data;
};

export const createRule = async (payload) => {
  const response = await axiosInstance.post('/rules', payload);
  return response.data;
};

export const updateRule = async (id, payload) => {
  const response = await axiosInstance.put(`/rules/${id}`, payload);
  return response.data;
};

export const listAuditLogs = async (params) => {
  const response = await axiosInstance.get('/audit-logs', { params });
  return response.data;
};

export const listReports = async () => {
  const response = await axiosInstance.get('/reports');
  return response.data;
};

export const previewReport = async (params) => {
  const response = await axiosInstance.get('/reports/preview', { params });
  return response.data;
};

export const generateReport = async (payload) => {
  const response = await axiosInstance.post('/reports/generate', payload);
  return response.data;
};

export const downloadReportBlob = async (filename) => {
  const response = await axiosInstance.get(`/reports/download/${encodeURIComponent(filename)}`, {
    responseType: 'blob',
  });
  return response.data;
};
