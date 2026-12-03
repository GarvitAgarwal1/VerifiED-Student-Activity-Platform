import axiosInstance from './axios';

export const listDepartments = async () => {
  const response = await axiosInstance.get('/departments');
  return response.data;
};

export const createDepartment = async (payload) => {
  const response = await axiosInstance.post('/departments', payload);
  return response.data;
};

export const updateDepartment = async (id, payload) => {
  const response = await axiosInstance.patch(`/departments/${id}`, payload);
  return response.data;
};

export const deleteDepartment = async (id) => {
  const response = await axiosInstance.delete(`/departments/${id}`);
  return response.data;
};
