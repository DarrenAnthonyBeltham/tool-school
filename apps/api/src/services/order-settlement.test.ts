import type { orders } from '@tool-school/db';
import { describe, expect, it } from 'vitest';
import {
  failOrExpirePendingOrderInTx,
  settlePendingOrderInTx,
  type DbExecutor
} from './order-settlement';

type OrderRecord = typeof orders.$inferSelect;

function buildSampleCourseOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: '22222222-2222-4222-8222-222222222222',
    courseId: '33333333-3333-4333-8333-333333333333',
    orderType: 'COURSE_PURCHASE',
    targetPlanTier: null,
    billingCycle: null,
    amountIdr: 200000,
    discountIdr: 50000,
    promoCode: 'LAUNCH20',
    platformFeeIdr: 20000,
    creatorNetIdr: 180000,
    status: 'PENDING',
    provider: 'MIDTRANS',
    providerRef: 'midtrans-sim-1',
    createdAt: new Date('2026-12-13T00:00:00.000Z'),
    paidAt: null,
    ...overrides
  };
}

describe('Order settlement service', () => {
  it('rejects gross amount mismatches before mutating order state', async () => {
    let updateCalled = false;
    const fakeTx = {
      update: () => {
        updateCalled = true;
        throw new Error('Should not update order on gross amount mismatch');
      }
    } as unknown as DbExecutor;

    await expect(
      settlePendingOrderInTx(fakeTx, {
        order: buildSampleCourseOrder({ amountIdr: 200000 }),
        expectedGrossAmountIdr: 150000
      })
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      statusCode: 400
    });
    expect(updateCalled).toBe(false);
  });

  it('inserts both active enrollment and creator payout ledger on paid course settlement', async () => {
    const insertCalls: Array<{ valuesArg: unknown }> = [];

    const fakeTx = {
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [{ id: '11111111-1111-4111-8111-111111111111' }]
          })
        })
      }),
      insert: () => ({
        values: (valuesArg: unknown) => {
          insertCalls.push({ valuesArg });
          return {
            onConflictDoUpdate: async () => [],
            onConflictDoNothing: async () => []
          };
        }
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                creatorId: '44444444-4444-4444-8444-444444444444',
                title: 'Distributed Systems Playbook',
                slug: 'distributed-systems-playbook'
              }
            ]
          })
        })
      })
    } as unknown as DbExecutor;

    const result = await settlePendingOrderInTx(fakeTx, {
      order: buildSampleCourseOrder(),
      providerRef: 'txn-settled-123',
      recipientName: 'Raka'
    });

    expect(result.transitioned).toBe(true);
    expect(insertCalls).toHaveLength(2);
    expect(insertCalls[0]?.valuesArg).toMatchObject({
      userId: '22222222-2222-4222-8222-222222222222',
      courseId: '33333333-3333-4333-8333-333333333333',
      status: 'ACTIVE'
    });
    expect(insertCalls[1]?.valuesArg).toMatchObject({
      creatorId: '44444444-4444-4444-8444-444444444444',
      orderId: '11111111-1111-4111-8111-111111111111',
      grossIdr: 200000,
      platformFeeIdr: 20000,
      netIdr: 180000
    });
  });

  it('refunds promo code usage when pending order fails or expires unless transferred on retry', async () => {
    let updateCount = 0;
    const makeTx = () =>
      ({
        update: () => ({
          set: () => ({
            where: () => {
              updateCount += 1;
              return {
                returning: async () => [
                  {
                    id: '11111111-1111-4111-8111-111111111111',
                    promoCode: 'LAUNCH20'
                  }
                ]
              };
            }
          })
        })
      }) as unknown as DbExecutor;

    updateCount = 0;
    await failOrExpirePendingOrderInTx(makeTx(), {
      orderId: '11111111-1111-4111-8111-111111111111',
      nextStatus: 'EXPIRED',
      refundPromoUsage: true
    });
    expect(updateCount).toBe(2);

    updateCount = 0;
    await failOrExpirePendingOrderInTx(makeTx(), {
      orderId: '11111111-1111-4111-8111-111111111111',
      nextStatus: 'EXPIRED',
      refundPromoUsage: false
    });
    expect(updateCount).toBe(1);
  });
});
