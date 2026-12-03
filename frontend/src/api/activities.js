import axiosInstance from './axios';

export const getMyActivities = async (params) => {
  const response = await axiosInstance.get('/activities/mine', { params });
  return response.data;
};

export const getActivity = async (id) => {
  const response = await axiosInstance.get(`/activities/${id}`);
  return response.data;
};

export const getActivitySummary = async () => {
  const response = await axiosInstance.get('/activities/summary');
  return response.data;
};

export const createActivity = async (formData, onUploadProgress) => {
  const response = await axiosInstance.post('/activities', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress,
  });
  return response.data;
};

export const updateActivity = async (id, payload) => {
  const response = await axiosInstance.patch(`/activities/${id}`, payload);
  return response.data;
};

export const resubmitActivity = async (id, payload) => {
  const isFormData = typeof FormData !== 'undefined' && payload instanceof FormData;
  const response = await axiosInstance.post(
    `/activities/${id}/resubmit`,
    payload,
    isFormData
      ? { headers: { 'Content-Type': 'multipart/form-data' } }
      : undefined
  );
  return response.data;
};

export const deleteActivity = async (id) => {
  const response = await axiosInstance.delete(`/activities/${id}`);
  return response.data;
};

export const getAllActivitiesAdmin = async (params) => {
  const response = await axiosInstance.get('/activities', { params });
  return response.data;
};
