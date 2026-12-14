import { Order } from '../types';

export interface OrderFilters {
  branchId?: string;
  search?: string;
  dateRange?: string; // 'TODAY' | 'WEEK' | 'MONTH' | 'ALL'
  paymentMethod?: string; // 'ALL' | 'CARD' | 'CASH' | 'WALLET'
  limit?: number;
}

export interface SaveOrderOptions {
  idempotencyKey?: string;
  cashierName?: string;
  taxRate?: number;
  notes?: string;
}

export interface SaveOrderResult {
  id: string;
  replay: boolean;
}

export interface IOrderRepository {
  save(order: Order, receiptText?: string, options?: SaveOrderOptions): Promise<SaveOrderResult>;
  findById(orderId: string): Promise<Order | null>;
  findByBranch(branchId: string, limit?: number): Promise<any[]>;
  findAll(filters?: OrderFilters): Promise<any[]>;
  getDashboard(branchId?: string): Promise<any>;
  findByIdempotencyKey(key: string): Promise<{ id: string; receiptText: string | null } | null>;
  findSummary(orderId: string): Promise<any | null>;
}
