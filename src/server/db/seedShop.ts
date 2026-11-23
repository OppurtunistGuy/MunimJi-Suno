import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  cashflowLedger,
  locations,
  parties,
  receiptLogs,
  salesLedger,
  shops,
  skus,
  stockBalances,
  users,
} from '../../db/schema.ts';

export function hashPin(pin: string): string {
  return crypto.createHash('sha256').update(pin).digest('hex');
}

export async function getOrSeedUserAndShop(uid: string, email: string, name?: string) {
  const displayName = name?.trim() || email.split('@')[0] || 'Ramesh Gupta';

  await db
    .insert(users)
    .values({
      uid,
      email,
      name: displayName,
      activeRole: 'owner',
      ownerPinHash: hashPin('1234'),
      staffPinHash: hashPin('0000'),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email },
    });

  const [userRow] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

  const existingShops = await db.select().from(shops).where(eq(shops.ownerUid, uid)).limit(1);
  if (existingShops.length > 0) {
    return { user: userRow, shop: existingShops[0] };
  }

  return db.transaction(async (tx) => {
    const [shop] = await tx
      .insert(shops)
      .values({
        ownerUid: uid,
        name: 'Gupta Kirana & General Store',
        ownerPhone: '+919876543210',
      })
      .returning();

    const [locMain, locGodown, locBranch2] = await tx
      .insert(locations)
      .values([
        { shopId: shop.id, name: 'Main Store', isDefault: true },
        { shopId: shop.id, name: 'Godown', isDefault: false },
        { shopId: shop.id, name: 'Branch 2', isDefault: false },
      ])
      .returning();

    const [skuFortune, skuAtta, skuParle, skuSalt] = await tx
      .insert(skus)
      .values([
        {
          shopId: shop.id,
          canonicalName: 'Fortune Sunlite Refined Oil 1L',
          aliases: ['fortune oil', 'peela tel', 'fortune 1L', 'sarso peela tel'],
          baseUnit: 'pouch',
          unitMultipliers: { carton: 12, peti: 12 },
          lowStockThreshold: '24',
        },
        {
          shopId: shop.id,
          canonicalName: 'Aashirvaad Atta 10kg',
          aliases: ['atta', 'aashirvaad atta', 'gehu atta', 'chakki atta'],
          baseUnit: 'bag',
          unitMultipliers: { bag: 1, katta: 1 },
          lowStockThreshold: '10',
        },
        {
          shopId: shop.id,
          canonicalName: 'Parle-G Gold 100g',
          aliases: ['chhota parle', 'chhota parle-g', 'parle g', '5 wala parle'],
          baseUnit: 'pack',
          unitMultipliers: { peti: 48, carton: 24 },
          lowStockThreshold: '48',
        },
        {
          shopId: shop.id,
          canonicalName: 'Tata Salt 1kg',
          aliases: ['namak', 'tata namak', 'salt'],
          baseUnit: 'pack',
          unitMultipliers: { bag: 25, peti: 50 },
          lowStockThreshold: '20',
        },
      ])
      .returning();

    await tx.insert(stockBalances).values([
      { shopId: shop.id, skuId: skuFortune.id, locationId: locMain.id, baseQty: '36' },
      { shopId: shop.id, skuId: skuFortune.id, locationId: locGodown.id, baseQty: '264' },
      { shopId: shop.id, skuId: skuFortune.id, locationId: locBranch2.id, baseQty: '18' },

      { shopId: shop.id, skuId: skuAtta.id, locationId: locMain.id, baseQty: '14' },
      { shopId: shop.id, skuId: skuAtta.id, locationId: locGodown.id, baseQty: '50' },
      { shopId: shop.id, skuId: skuAtta.id, locationId: locBranch2.id, baseQty: '3' },

      { shopId: shop.id, skuId: skuParle.id, locationId: locMain.id, baseQty: '96' },
      { shopId: shop.id, skuId: skuParle.id, locationId: locGodown.id, baseQty: '144' },
      { shopId: shop.id, skuId: skuParle.id, locationId: locBranch2.id, baseQty: '24' },

      { shopId: shop.id, skuId: skuSalt.id, locationId: locMain.id, baseQty: '45' },
      { shopId: shop.id, skuId: skuSalt.id, locationId: locGodown.id, baseQty: '100' },
      { shopId: shop.id, skuId: skuSalt.id, locationId: locBranch2.id, baseQty: '12' },
    ]);

    const [pSharmaTraders, pSharmaKirana, pRakesh, pVerma] = await tx
      .insert(parties)
      .values([
        {
          shopId: shop.id,
          name: 'Sharma Traders',
          partyType: 'customer',
          phone: '+919800000001',
          currentBalanceInr: '15000',
        },
        {
          shopId: shop.id,
          name: 'Sharma Kirana',
          partyType: 'customer',
          phone: '+919800000002',
          currentBalanceInr: '6500',
        },
        {
          shopId: shop.id,
          name: 'Rakesh Sharma',
          partyType: 'customer',
          phone: '+919800000003',
          currentBalanceInr: '3200',
        },
        {
          shopId: shop.id,
          name: 'Verma Provision',
          partyType: 'customer',
          phone: '+919800000004',
          currentBalanceInr: '4800',
        },
      ])
      .returning();

    const now = Date.now();
    const h = 3600 * 1000;
    await tx.insert(salesLedger).values([
      {
        shopId: shop.id,
        skuId: skuFortune.id,
        qtyBase: '60',
        totalAmountInr: '8400',
        paymentMode: 'upi',
        soldAt: new Date(now - 2 * h),
      },
      {
        shopId: shop.id,
        skuId: skuAtta.id,
        qtyBase: '22',
        totalAmountInr: '9240',
        paymentMode: 'cash',
        soldAt: new Date(now - 5 * h),
      },
      {
        shopId: shop.id,
        skuId: skuParle.id,
        qtyBase: '144',
        totalAmountInr: '1440',
        paymentMode: 'upi',
        soldAt: new Date(now - 18 * h),
      },
      {
        shopId: shop.id,
        skuId: skuSalt.id,
        qtyBase: '50',
        totalAmountInr: '1400',
        paymentMode: 'cash',
        soldAt: new Date(now - 26 * h),
      },
      {
        shopId: shop.id,
        skuId: skuFortune.id,
        qtyBase: '48',
        totalAmountInr: '6720',
        paymentMode: 'upi',
        soldAt: new Date(now - 8 * 24 * h),
      },
      {
        shopId: shop.id,
        skuId: skuAtta.id,
        qtyBase: '18',
        totalAmountInr: '7560',
        paymentMode: 'cash',
        soldAt: new Date(now - 9 * 24 * h),
      },
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const fiveDaysAgo = new Date(now - 5 * 24 * h).toISOString().slice(0, 10);
    const threeDaysAgo = new Date(now - 3 * 24 * h).toISOString().slice(0, 10);
    const tomorrowStr = new Date(now + 1 * 24 * h).toISOString().slice(0, 10);

    await tx.insert(cashflowLedger).values([
      {
        shopId: shop.id,
        partyId: pSharmaTraders.id,
        partyName: pSharmaTraders.name,
        entryType: 'receivable',
        category: 'udhaar',
        amountInr: '15000',
        dueDate: fiveDaysAgo,
        status: 'open',
        requestId: crypto.randomUUID(),
        actorUid: uid,
      },
      {
        shopId: shop.id,
        partyId: pSharmaKirana.id,
        partyName: pSharmaKirana.name,
        entryType: 'receivable',
        category: 'udhaar',
        amountInr: '6500',
        dueDate: threeDaysAgo,
        status: 'open',
        requestId: crypto.randomUUID(),
        actorUid: uid,
      },
      {
        shopId: shop.id,
        partyId: pRakesh.id,
        partyName: pRakesh.name,
        entryType: 'receivable',
        category: 'udhaar',
        amountInr: '3200',
        dueDate: todayStr,
        status: 'open',
        requestId: crypto.randomUUID(),
        actorUid: uid,
      },
      {
        shopId: shop.id,
        partyId: pVerma.id,
        partyName: pVerma.name,
        entryType: 'receivable',
        category: 'udhaar',
        amountInr: '4800',
        dueDate: threeDaysAgo,
        status: 'open',
        requestId: crypto.randomUUID(),
        actorUid: uid,
      },
      {
        shopId: shop.id,
        partyId: null,
        partyName: 'Shop Rent — Main Store',
        entryType: 'payable',
        category: 'rent',
        amountInr: '18000',
        dueDate: tomorrowStr,
        status: 'open',
        requestId: crypto.randomUUID(),
        actorUid: uid,
      },
      {
        shopId: shop.id,
        partyId: null,
        partyName: 'BESCOM Electricity Bill',
        entryType: 'payable',
        category: 'electricity',
        amountInr: '3400',
        dueDate: tomorrowStr,
        status: 'open',
        requestId: crypto.randomUUID(),
        actorUid: uid,
      },
    ]);

    await tx.insert(receiptLogs).values({
      shopId: shop.id,
      channel: 'whatsapp_preview',
      recipient: shop.ownerPhone,
      messageText: 'VoiceMunim ready for Gupta Kirana & General Store. Owner PIN: 1234 · Staff PIN: 0000.',
    });

    return { user: userRow, shop };
  });
}
