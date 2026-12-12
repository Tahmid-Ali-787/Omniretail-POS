import { PoolClient } from 'pg';
import { dbPool } from './pool';
import { IProductRepository } from '../../domain/repositories/IProductRepository';
import { IOrderRepository } from '../../domain/repositories/IOrderRepository';
import { IAuditRepository } from '../../domain/repositories/IAuditRepository';
import { IBarcodeRepository } from '../../domain/repositories/IBarcodeRepository';
import { PostgresProductRepository } from '../repositories/PostgresProductRepository';
import { PostgresOrderRepository } from '../repositories/PostgresOrderRepository';
import { PostgresAuditRepository } from '../repositories/PostgresAuditRepository';
import { PostgresBarcodeRepository } from '../repositories/PostgresBarcodeRepository';

export class UnitOfWork {
  private client: PoolClient | null = null;
  public products!: IProductRepository;
  public orders!: IOrderRepository;
  public audit!: IAuditRepository;
  public barcodes!: IBarcodeRepository;

  async begin(tenantId: string): Promise<void> {
    this.client = await dbPool.connect();
    await this.client.query('BEGIN');
    await this.client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);

    this.products = new PostgresProductRepository(this.client);
    this.orders = new PostgresOrderRepository(this.client);
    this.audit = new PostgresAuditRepository(this.client);
    this.barcodes = new PostgresBarcodeRepository(this.client);
  }

  async commit(): Promise<void> {
    if (!this.client) throw new Error('No active transaction to commit.');
    try {
      await this.client.query('COMMIT');
    } finally {
      this.client.release();
      this.client = null;
    }
  }

  async rollback(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.query('ROLLBACK');
    } finally {
      this.client.release();
      this.client = null;
    }
  }

  static async execute<T>(tenantId: string, work: (uow: UnitOfWork) => Promise<T>): Promise<T> {
    const uow = new UnitOfWork();
    await uow.begin(tenantId);
    try {
      const result = await work(uow);
      await uow.commit();
      return result;
    } catch (err) {
      await uow.rollback();
      throw err;
    }
  }
}
