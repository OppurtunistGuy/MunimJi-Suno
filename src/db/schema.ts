import {
  boolean,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default('Shop Owner'),
  activeRole: text('active_role').notNull().default('owner'), // 'owner' | 'staff'
  ownerPinHash: text('owner_pin_hash').notNull(),
  staffPinHash: text('staff_pin_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const shops = pgTable('shops', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  ownerPhone: text('owner_phone').notNull().default('+919876543210'),
  sheetId: text('sheet_id'),
  sheetTitle: text('sheet_title'),
  morningBriefingTime: text('morning_briefing_time').notNull().default('09:30'),
  eveningBriefingTime: text('evening_briefing_time').notNull().default('21:00'),
  morningRoutineEnabled: boolean('morning_routine_enabled').notNull().default(true),
  eveningRoutineEnabled: boolean('evening_routine_enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const locations = pgTable(
  'locations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('locations_shop_name_idx').on(table.shopId, table.name)]
);

export const skus = pgTable(
  'skus',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    canonicalName: text('canonical_name').notNull(),
    aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
    baseUnit: text('base_unit').notNull().default('unit'),
    unitMultipliers: jsonb('unit_multipliers').$type<Record<string, number>>().notNull().default({}),
    lowStockThreshold: numeric('low_stock_threshold', { precision: 12, scale: 3 })
      .notNull()
      .default('10'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('skus_shop_canonical_idx').on(table.shopId, table.canonicalName)]
);

export const stockBalances = pgTable(
  'stock_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    skuId: uuid('sku_id')
      .notNull()
      .references(() => skus.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    baseQty: numeric('base_qty', { precision: 14, scale: 3 }).notNull().default('0'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('stock_balances_shop_sku_loc_idx').on(table.shopId, table.skuId, table.locationId),
  ]
);

export const inventoryLedger = pgTable(
  'inventory_ledger',
  {
    txId: uuid('tx_id').defaultRandom().primaryKey(),
    transferGroupId: uuid('transfer_group_id'),
    revertedTxId: uuid('reverted_tx_id'),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    skuId: uuid('sku_id')
      .notNull()
      .references(() => skus.id, { onDelete: 'cascade' }),
    skuName: text('sku_name').notNull(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    locationName: text('location_name').notNull(),
    deltaQty: numeric('delta_qty', { precision: 14, scale: 3 }).notNull(),
    spokenQty: numeric('spoken_qty', { precision: 14, scale: 3 }).notNull(),
    unit: text('unit').notNull(),
    baseUnit: text('base_unit').notNull(),
    actionType: text('action_type').notNull(), // 'add' | 'deduct' | 'transfer_in' | 'transfer_out' | 'undo'
    requestId: uuid('request_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    source: text('source').notNull().default('voice'), // 'voice' | 'ui' | 'undo' | 'whatsapp'
    actorRole: text('actor_role').notNull().default('owner'),
    actorUid: text('actor_uid').notNull(),
    syncedToSheet: boolean('synced_to_sheet').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('inventory_ledger_shop_req_idx').on(table.shopId, table.requestId)]
);

export const parties = pgTable(
  'parties',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    partyType: text('party_type').notNull().default('customer'), // 'customer' | 'supplier' | 'utility'
    phone: text('phone'),
    currentBalanceInr: numeric('current_balance_inr', { precision: 14, scale: 2 })
      .notNull()
      .default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('parties_shop_name_idx').on(table.shopId, table.name)]
);

export const cashflowLedger = pgTable('cashflow_ledger', {
  entryId: uuid('entry_id').defaultRandom().primaryKey(),
  shopId: uuid('shop_id')
    .notNull()
    .references(() => shops.id, { onDelete: 'cascade' }),
  partyId: uuid('party_id').references(() => parties.id, { onDelete: 'set null' }),
  partyName: text('party_name').notNull(),
  entryType: text('entry_type').notNull(), // 'receivable' | 'payable'
  category: text('category').notNull().default('udhaar'), // 'udhaar' | 'rent' | 'electricity' | 'distributor' | 'damaged_return'
  amountInr: numeric('amount_inr', { precision: 14, scale: 2 }).notNull(),
  paymentMode: text('payment_mode'), // 'cash' | 'upi' | 'credit_note'
  note: text('note'),
  dueDate: text('due_date'), // YYYY-MM-DD
  status: text('status').notNull().default('open'), // 'open' | 'partial' | 'settled' | 'reverted'
  requestId: uuid('request_id').notNull(),
  revertedEntryId: uuid('reverted_entry_id'),
  actorUid: text('actor_uid').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const salesLedger = pgTable('sales_ledger', {
  saleId: uuid('sale_id').defaultRandom().primaryKey(),
  shopId: uuid('shop_id')
    .notNull()
    .references(() => shops.id, { onDelete: 'cascade' }),
  skuId: uuid('sku_id')
    .notNull()
    .references(() => skus.id, { onDelete: 'cascade' }),
  qtyBase: numeric('qty_base', { precision: 14, scale: 3 }).notNull(),
  totalAmountInr: numeric('total_amount_inr', { precision: 14, scale: 2 }).notNull(),
  paymentMode: text('payment_mode').notNull(), // 'cash' | 'upi' | 'credit'
  soldAt: timestamp('sold_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reminderJobs = pgTable(
  'reminder_jobs',
  {
    reminderId: uuid('reminder_id').defaultRandom().primaryKey(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    partyId: uuid('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'cascade' }),
    partyName: text('party_name').notNull(),
    channel: text('channel').notNull().default('whatsapp'),
    amountDueInr: numeric('amount_due_inr', { precision: 14, scale: 2 }).notNull(),
    messageText: text('message_text').notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).defaultNow().notNull(),
    status: text('status').notNull().default('sent'), // 'queued' | 'sent' | 'failed'
    requestId: uuid('request_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reminder_jobs_shop_req_idx').on(table.shopId, table.requestId)]
);

export const pendingConfirmations = pgTable('pending_confirmations', {
  id: uuid('id').defaultRandom().primaryKey(),
  shopId: uuid('shop_id')
    .notNull()
    .references(() => shops.id, { onDelete: 'cascade' }),
  actorUid: text('actor_uid').notNull(),
  actorRole: text('actor_role').notNull(),
  toolName: text('tool_name').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
  summaryHinglish: text('summary_hinglish').notNull(),
  spokenReadback: text('spoken_readback').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'confirmed' | 'cancelled' | 'expired'
  promptedAt: timestamp('prompted_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const receiptLogs = pgTable('receipt_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  shopId: uuid('shop_id')
    .notNull()
    .references(() => shops.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull().default('whatsapp_preview'),
  recipient: text('recipient').notNull(),
  messageText: text('message_text').notNull(),
  relatedTxId: uuid('related_tx_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
