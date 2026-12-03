import axiosInstance from './axios';

export const listEvents = async (params) => {
  const response = await axiosInstance.get('/events', { params });
  return response.data;
};

export const createEvent = async (payload) => {
  const response = await axiosInstance.post('/events', payload);
  return response.data;
};

export const updateEvent = async (id, payload) => {
  const response = await axiosInstance.patch(`/events/${id}`, payload);
  return response.data;
};

export const getEventQrBlob = async (id) => {
  const response = await axiosInstance.get(`/events/${id}/qr`, {
    responseType: 'blob',
  });
  return response.data;
};

export const getEventAttendees = async (id, params) => {
  const response = await axiosInstance.get(`/events/${id}/attendees`, { params });
  return response.data;
};

export const downloadEventAttendeesCsv = async (id) => {
  const response = await axiosInstance.get(`/events/${id}/attendees`, {
    params: { format: 'csv' },
    responseType: 'blob',
  });
  return response.data;
};

export const checkinEvent = async (qrToken) => {
  const response = await axiosInstance.post('/events/checkin', { qr_token: qrToken });
  return response.data;
};
