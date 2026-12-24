import { api } from './axios';

export interface RiderPartner {
  _id: string;
  name: string;
  email: string;
  phone: string;
  activeTasks: number;
  completedTasks: number;
  liveLocation?: {
    lat: number | null;
    lng: number | null;
    accuracy?: number | null;
    updatedAt?: string | null;
  };
}

export interface RiderTaskOrder {
  _id: string;
  orderRef: string;
  status: string;
  riderStatus: 'unassigned' | 'assigned' | 'out_for_pickup' | 'picked_up' | 'out_for_delivery' | 'delivered';
  riderTaskType: 'pickup' | 'delivery' | null;
  assignedRiderId: string | null;
  assignedRiderName: string | null;
  pickupZone: string | null;
  pickupLocation?: {
    lat: number | null;
    lng: number | null;
    accuracy?: number | null;
  };
  total: number;
  notes: string | null;
  createdAt: string;
  whatsappMessage?: string;
  whatsappUrl?: string;
  customerId?: {
    _id: string;
    name: string;
    phone: string;
    address: string | null;
    city: string | null;
    pincode: string | null;
    location?: { lat: number | null; lng: number | null };
  };
}

export async function fetchRiders(): Promise<RiderPartner[]> {
  const res = await api.get('/riders');
  return res.data.data.riders;
}

export async function createRider(payload: { name: string; phone: string; email: string; password?: string }): Promise<RiderPartner> {
  const res = await api.post('/riders', payload);
  return res.data.data.rider;
}

export async function fetchRiderTasks(params?: { riderId?: string; riderStatus?: string }): Promise<RiderTaskOrder[]> {
  const res = await api.get('/riders/tasks', { params });
  return res.data.data.orders;
}

export async function allotOrderToRider(payload: {
  orderId: string;
  riderId: string;
  taskType: 'pickup' | 'delivery';
  pickupZone?: string;
}): Promise<RiderTaskOrder> {
  const res = await api.post('/riders/allot', payload);
  return res.data.data.order;
}

export async function updateRiderProgress(
  orderId: string,
  riderStatus: 'out_for_pickup' | 'picked_up' | 'out_for_delivery' | 'delivered',
  note?: string,
): Promise<RiderTaskOrder> {
  const res = await api.patch(`/riders/tasks/${orderId}/progress`, { riderStatus, note });
  return res.data.data.order;
}

export async function updateRiderLiveLocation(lat: number, lng: number, accuracy?: number): Promise<void> {
  await api.post('/riders/location', { lat, lng, accuracy });
}
