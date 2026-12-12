import { Order } from '../types';

export interface OrderFilters {
  branchId?: string;
  search?: string;
  dateRange?: string; // 'TODAY' | 'WEEK' | 'MONTH' | 'ALL'
  paymentMethod?: string; // 'ALL' | 'CARD' | 'CASH' | 'WALLET'
  limit?: number;
}

export interface IOrderRepository {
  save(order: Order, receiptText?: string): Promise<string>;
  findById(orderId: string): Promise<Order | null>;
  findByBranch(branchId: string, limit?: number): Promise<any[]>;
  findAll(filters?: OrderFilters): Promise<any[]>;
  getDashboard(branchId?: string): Promise<any>;
}
