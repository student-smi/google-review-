import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Better Auth Tables (SQLite compatible)
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).default(false).notNull(),
  image: text('image'),
  role: text('role').default('owner').notNull(), // 'admin' | 'owner'
  isBlocked: integer('is_blocked', { mode: 'boolean' }).default(false).notNull(),
  blockReason: text('block_reason'),
  planId: text('plan_id'),
  planName: text('plan_name'),
  planExpiresAt: integer('plan_expires_at'),
  planStatus: text('plan_status').default('active'),
  lastUpiRef: text('last_upi_ref'),
  billingCycle: text('billing_cycle').default('monthly'),
  phone: text('phone'),
  lastLoginAt: integer('last_login_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verifications = sqliteTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
});

// ReviewQR Multi-Entity Hierarchy Tables

// Tier 1: Brand / Organization (e.g. ABC Wellness Group)
export const brands = sqliteTable('brands', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  logoUrl: text('logo_url'),
  description: text('description'),
  plan: text('plan').default('growth').notNull(), // 'starter' | 'growth' | 'enterprise'
  status: text('status').default('active').notNull(), // 'active' | 'suspended'
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  index('idx_brands_owner').on(t.ownerId),
  index('idx_brands_slug').on(t.slug)
]);

// Tier 2: Business / Entity (e.g. ABC Wellness Pvt Ltd / Franchise)
export const businesses = sqliteTable('businesses', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  brandId: text('brand_id').references(() => brands.id, { onDelete: 'set null' }),
  businessType: text('business_type').default('company_owned').notNull(), // 'company_owned' | 'franchise' | 'independent'
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  googlePlaceId: text('google_place_id'),
  googleReviewUrl: text('google_review_url').notNull(),
  category: text('category'), // restaurant, retail, salon, healthcare, services
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  logoUrl: text('logo_url'),
  coverImageUrl: text('cover_image_url'), // Hero banner on the customer review page
  tagline: text('tagline'), // Short line under the business name on the customer page
  whatsapp: text('whatsapp'), // WhatsApp number (digits, with country code)
  instagramUrl: text('instagram_url'),
  brandVoice: text('brand_voice').default('warm_grateful').notNull(), // warm_grateful, professional, concise, enthusiastic
  brandColor: text('brand_color').default('#4338CA').notNull(), // Primary accent
  brandColorSecondary: text('brand_color_secondary').default('#D97706').notNull(), // Saffron accent
  contactResolutionLine: text('contact_resolution_line'), // offline resolution phone or email
  contactEmail: text('contact_email'),
  assignedManager: text('assigned_manager'), // Assigned review executive / manager
  isArchived: integer('is_archived', { mode: 'boolean' }).default(false).notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'inactive' | 'connection_error'
  isPrimary: integer('is_primary', { mode: 'boolean' }).default(false).notNull(), // Main Branch / Headquarter
  chipsJson: text('chips_json'), // Custom keywords / highlights chosen by shopkeeper
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  index('idx_businesses_owner').on(t.ownerId),
  index('idx_businesses_brand').on(t.brandId),
  index('idx_businesses_slug').on(t.slug)
]);

// Tier 3: Branch / Location (e.g. Ahmedabad Branch, Place ID A1)
export const locations = sqliteTable('locations', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug'),
  address: text('address'),
  city: text('city'),
  phone: text('phone'),
  googlePlaceId: text('google_place_id'),
  googleReviewUrl: text('google_review_url'),
  status: text('status').default('active').notNull(), // 'active' | 'inactive' | 'connection_error'
  isPrimary: integer('is_primary', { mode: 'boolean' }).default(false).notNull(),
  assignedManager: text('assigned_manager'),
  assignedManagerId: text('assigned_manager_id').references(() => users.id, { onDelete: 'set null' }),
  category: text('category'),
  brandColor: text('brand_color'),
  chipsJson: text('chips_json'), // Branch-specific local keywords / chips
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at')
}, (t) => [
  index('idx_locations_business').on(t.businessId),
  index('idx_locations_place').on(t.googlePlaceId)
]);

// Membership-Based RBAC Permissions
export const memberships = sqliteTable('memberships', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // 'super_admin' | 'brand_admin' | 'business_admin' | 'branch_manager' | 'review_executive' | 'finance_manager'
  brandId: text('brand_id').references(() => brands.id, { onDelete: 'cascade' }),
  businessId: text('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
  branchId: text('branch_id').references(() => locations.id, { onDelete: 'cascade' }),
  status: text('status').default('active').notNull(), // 'active' | 'invited' | 'suspended'
  invitedEmail: text('invited_email'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  index('idx_memberships_user').on(t.userId),
  index('idx_memberships_brand').on(t.brandId),
  index('idx_memberships_business').on(t.businessId),
  index('idx_memberships_branch').on(t.branchId)
]);

export const qrCodes = sqliteTable('qr_codes', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  branchId: text('branch_id').references(() => locations.id, { onDelete: 'set null' }),
  code: text('code').notNull().unique(), // Short code scanned by customer (e.g. /r/cafe101)
  label: text('label').notNull(), // e.g. "Main Cash Counter", "Table 1"
  destinationUrl: text('destination_url').notNull(), // Target review destination
  styleJson: text('style_json').notNull(), // JSON configuration for QR styling (dots, corners, colors)
  isActive: integer('is_active').default(1).notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  uniqueIndex('idx_qr_codes_code').on(t.code),
  index('idx_qr_codes_business').on(t.businessId),
  index('idx_qr_codes_branch').on(t.branchId)
]);

export const scanDailyStats = sqliteTable('scan_daily_stats', {
  id: text('id').primaryKey(),
  qrId: text('qr_id').notNull().references(() => qrCodes.id, { onDelete: 'cascade' }),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  day: text('day').notNull(), // 'YYYY-MM-DD' UTC
  scanCount: integer('scan_count').default(0).notNull(),
  helpMeWriteCount: integer('help_me_write_count').default(0).notNull(),
  googleClickCount: integer('google_click_count').default(0).notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  uniqueIndex('idx_scan_daily_qr_day').on(t.qrId, t.day),
  index('idx_scan_daily_business_day').on(t.businessId, t.day)
]);

export const scans = sqliteTable('scans', {
  id: text('id').primaryKey(),
  qrId: text('qr_id').notNull().references(() => qrCodes.id, { onDelete: 'cascade' }),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  deviceClass: text('device_class'), // mobile, desktop, tablet
  referrer: text('referrer'),
  createdAt: integer('created_at').notNull()
}, (t) => [
  index('idx_scans_qr').on(t.qrId),
  index('idx_scans_created').on(t.createdAt)
]);

export const aiDraftEvents = sqliteTable('ai_draft_events', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  language: text('language').notNull(), // en, hi, gu, hinglish
  tone: text('tone').notNull(),
  wordCount: integer('word_count').notNull(),
  copied: integer('copied').default(0).notNull(),
  createdAt: integer('created_at').notNull()
}, (t) => [
  index('idx_ai_draft_events_business').on(t.businessId)
]);

export const aiUsageDaily = sqliteTable('ai_usage_daily', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  day: text('day').notNull(), // 'YYYY-MM-DD'
  callCount: integer('call_count').default(0).notNull(),
  neuronEstimate: integer('neuron_estimate').default(0).notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  uniqueIndex('idx_ai_usage_business_day').on(t.businessId, t.day)
]);

export const customerReviews = sqliteTable('customer_reviews', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  branchId: text('branch_id').references(() => locations.id, { onDelete: 'set null' }),
  customerName: text('customer_name').default('Verified Customer').notNull(),
  customerPhone: text('customer_phone'),
  rating: integer('rating').default(5).notNull(),
  reviewText: text('review_text').notNull(),
  chipsJson: text('chips_json'),
  language: text('language').default('en').notNull(),
  isPrivateFeedback: integer('is_private_feedback', { mode: 'boolean' }).default(false).notNull(),
  resolutionStatus: text('resolution_status').default('open'), // 'open' | 'in_progress' | 'resolved'
  replyText: text('reply_text'),
  replyStyle: text('reply_style'),
  repliedAt: integer('replied_at'),
  createdAt: integer('created_at').notNull()
}, (t) => [
  index('idx_customer_reviews_business').on(t.businessId),
  index('idx_customer_reviews_branch').on(t.branchId),
  index('idx_customer_reviews_created').on(t.createdAt)
]);

export const replyDrafts = sqliteTable('reply_drafts', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  reviewSnippet: text('review_snippet'),
  rating: integer('rating'),
  replyText: text('reply_text').notNull(),
  style: text('style').notNull(), // warm, professional, concise
  createdAt: integer('created_at').notNull()
}, (t) => [
  index('idx_reply_drafts_business').on(t.businessId)
]);

export const seoChecklistItems = sqliteTable('seo_checklist_items', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  itemKey: text('item_key').notNull(),
  isCompleted: integer('is_completed').default(0).notNull(),
  notes: text('notes'),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  uniqueIndex('idx_seo_items_business_item').on(t.businessId, t.itemKey)
]);

export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(), // ip:YYYY-MM-DD-HH or token
  count: integer('count').default(0).notNull(),
  expiresAt: integer('expires_at').notNull()
}, (t) => [
  index('idx_rate_limits_expires').on(t.expiresAt)
]);

export const mediaAssets = sqliteTable('media_assets', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  category: text('category').default('general').notNull(),
  mimeType: text('mime_type').default('image/jpeg').notNull(),
  isRecommended: integer('is_recommended').default(1).notNull(),
  createdAt: integer('created_at').notNull()
}, (t) => [
  index('idx_media_assets_business').on(t.businessId)
]);

export const enquiries = sqliteTable('enquiries', {
  id: text('id').primaryKey(),
  company: text('company').notNull(),
  contactPerson: text('contact_person').notNull(),
  mobile: text('mobile').notNull(),
  email: text('email').notNull(),
  locations: integer('locations').default(1).notNull(),
  quantity: text('quantity').notNull(),
  product: text('product').notNull(),
  message: text('message'),
  status: text('status').default('new').notNull(), // 'new' | 'contacted' | 'qualified' | 'converted' | 'archived'
  notes: text('notes'),
  source: text('source').default('landing_page').notNull(),
  assignedTo: text('assigned_to'),
  stage: text('stage').default('new'),
  followUpDate: text('follow_up_date'),
  followUpStatus: text('follow_up_status').default('pending'),
  dealValue: integer('deal_value').default(0),
  activityLog: text('activity_log'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  index('idx_enquiries_created').on(t.createdAt),
  index('idx_enquiries_status').on(t.status),
  index('idx_enquiries_stage').on(t.stage)
]);

export const invoices = sqliteTable('invoices', {
  id: text('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  customerId: text('customer_id'),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull(),
  customerPhone: text('customer_phone'),
  businessId: text('business_id'),
  businessName: text('business_name'),
  itemsJson: text('items_json').notNull(),
  subtotal: integer('subtotal').notNull(),
  taxRate: integer('tax_rate').default(18),
  taxAmount: integer('tax_amount').notNull(),
  totalAmount: integer('total_amount').notNull(),
  status: text('status').default('pending').notNull(), // 'paid' | 'pending' | 'overdue' | 'cancelled'
  paymentMethod: text('payment_method').default('upi'), // 'razorpay' | 'upi' | 'bank_transfer' | 'cash'
  paymentId: text('payment_id'),
  paidAt: integer('paid_at'),
  dueDate: integer('due_date'),
  notes: text('notes'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  index('idx_invoices_customer').on(t.customerId),
  index('idx_invoices_status').on(t.status)
]);

export const plans = sqliteTable('plans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  badge: text('badge'), // e.g. 'Popular', 'Bestseller', 'Starter', 'Enterprise'
  price: integer('price').notNull(), // in INR (e.g. 999, 2499, 4999)
  billingPeriod: text('billing_period').default('monthly').notNull(), // 'monthly' | 'yearly' | 'one_time'
  maxLocations: integer('max_locations').default(1).notNull(),
  featuresJson: text('features_json').notNull(), // JSON array of feature bullets
  isActive: integer('is_active').default(1).notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
});

export const gmbPosts = sqliteTable('gmb_posts', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  branchId: text('branch_id'),
  topicType: text('topic_type').default('STANDARD').notNull(), // 'STANDARD' | 'EVENT' | 'OFFER'
  headline: text('headline'),
  summary: text('summary').notNull(),
  couponCode: text('coupon_code'),
  callToActionType: text('call_to_action_type'), // 'CALL' | 'BOOK' | 'ORDER' | 'LEARN_MORE' | 'SIGN_UP'
  callToActionUrl: text('call_to_action_url'),
  mediaUrl: text('media_url'),
  googlePostId: text('google_post_id'),
  searchUrl: text('search_url'),
  status: text('status').default('draft').notNull(), // 'draft' | 'published' | 'failed'
  errorMessage: text('error_message'),
  publishedAt: integer('published_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
}, (t) => [
  index('idx_gmb_posts_business').on(t.businessId),
  index('idx_gmb_posts_status').on(t.status),
  index('idx_gmb_posts_created').on(t.createdAt)
]);





