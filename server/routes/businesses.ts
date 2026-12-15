import { Hono } from 'hono';
import { eq, and, like, desc, ne, inArray } from 'drizzle-orm';
import { getDb } from '../db/client';
import { createScopedDb } from '../db/scoped';
import { businesses, qrCodes, customerReviews, locations, memberships } from '../db/schema';
import type { Env } from './public';

export const businessRoutes = new Hono<{ Bindings: Env; Variables: { ownerId: string; user?: any } }>();

const getOwnerId = (c: any): string => c.get('ownerId') || c.req.header('X-Owner-Id') || c.req.header('X-Dev-Owner-Id') || 'owner-default';

export async function purgeBusinessKvCache(kv: any, db: any, businessId: string, knownSlug?: string | null) {
  if (!kv) return;
  try {
    const keys = new Set<string>();
    if (knownSlug) {
      keys.add(`qr:${knownSlug}`);
      keys.add(`qr:${knownSlug.toLowerCase()}`);
      const base = knownSlug.split('-')[0]?.toLowerCase();
      if (base) keys.add(`qr:${base}`);
    }
    keys.add(`qr:${businessId}`);

    // Business record itself
    try {
      const [biz] = await db.select({ slug: businesses.slug }).from(businesses).where(eq(businesses.id, businessId)).limit(1);
      if (biz?.slug) {
        keys.add(`qr:${biz.slug}`);
        keys.add(`qr:${biz.slug.toLowerCase()}`);
        const base = biz.slug.split('-')[0]?.toLowerCase();
        if (base) keys.add(`qr:${base}`);
      }
    } catch {}

    // QR codes
    try {
      const qrs = await db.select({ code: qrCodes.code }).from(qrCodes).where(eq(qrCodes.businessId, businessId));
      for (const q of qrs) {
        if (q.code) {
          keys.add(`qr:${q.code}`);
          keys.add(`qr:${q.code.toLowerCase()}`);
        }
      }
    } catch {}

    // Branch locations
    try {
      const locs = await db.select({ id: locations.id, slug: locations.slug }).from(locations).where(eq(locations.businessId, businessId));
      for (const l of locs) {
        if (l.id) keys.add(`qr:${l.id}`);
        if (l.slug) {
          keys.add(`qr:${l.slug}`);
          keys.add(`qr:${l.slug.toLowerCase()}`);
        }
      }
    } catch {}

    for (const key of keys) {
      await kv.delete(key).catch(() => {});
    }
  } catch (err) {
    console.warn('purgeBusinessKvCache warning:', err);
  }
}

// List all businesses belonging to current owner (with search, filter & location enrichment)
businessRoutes.get('/', async (c) => {
  const ownerId = getOwnerId(c);
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);
  const searchQuery = c.req.query('search')?.toLowerCase().trim() || '';
  const statusFilter = c.req.query('status')?.toLowerCase().trim();
  const includeArchived = c.req.query('archived') === 'true';

  let list = await scoped.getBusinesses();

  // If no direct businesses found, check for Admin privileges or membership roles
  if (list.length === 0) {
    const user = c.get('user');
    const isAdmin =
      (user?.email || '').toLowerCase().trim() === 'smitpanchal734@gmail.com' ||
      ownerId === 'usr_admin_smit';

    if (isAdmin) {
      list = await db.select().from(businesses).orderBy(desc(businesses.createdAt));
    } else {
      const userMemberships = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.userId, ownerId), eq(memberships.status, 'active')));
      const bizIds = userMemberships.map((m: any) => m.businessId).filter(Boolean);
      if (bizIds.length > 0) {
        list = await db
          .select()
          .from(businesses)
          .where(inArray(businesses.id, bizIds))
          .orderBy(desc(businesses.createdAt));
      }
    }
  }

  // Filter archived businesses unless explicitly requested
  if (!includeArchived) {
    list = list.filter((b) => !b.isArchived);
  }

  // Filter by status if specified
  if (statusFilter && statusFilter !== 'all') {
    list = list.filter((b) => b.status === statusFilter);
  }

  // Filter by search query (name, city, category, manager)
  if (searchQuery) {
    list = list.filter(
      (b) =>
        b.name?.toLowerCase().includes(searchQuery) ||
        b.city?.toLowerCase().includes(searchQuery) ||
        b.category?.toLowerCase().includes(searchQuery) ||
        b.assignedManager?.toLowerCase().includes(searchQuery) ||
        b.address?.toLowerCase().includes(searchQuery)
    );
  }

  // Enrich each business with locations
  const allLocations = await db.select().from(locations);
  const locationsByBiz: Record<string, typeof allLocations> = {};
  for (const loc of allLocations) {
    if (!locationsByBiz[loc.businessId]) locationsByBiz[loc.businessId] = [];
    locationsByBiz[loc.businessId].push(loc);
  }

  const enriched = list.map((b) => {
    const bizLocs = locationsByBiz[b.id] || [];
    return {
      ...b,
      locations: bizLocs,
      locationCount: bizLocs.length
    };
  });

  return c.json({ businesses: enriched });
});

// Create new business (Onboarding or Multi-location)
businessRoutes.post('/', async (c) => {
  const ownerId = getOwnerId(c);
  const body = await c.req.json();

  if (!body.name || !body.googleReviewUrl) {
    return c.json({ error: 'Business name and Google review URL are required' }, 400);
  }

  // Validate Google Review URL format
  const isGoogleLink =
    body.googleReviewUrl.includes('google.com') ||
    body.googleReviewUrl.includes('g.page') ||
    body.googleReviewUrl.includes('maps.app.goo.gl') ||
    body.googleReviewUrl.includes('search.google.com');

  if (!isGoogleLink) {
    return c.json({ error: 'Please enter a valid Google Review or Google Maps link' }, 400);
  }

  const id = `biz_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const slug =
    (body.name as string)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 32) +
    '-' +
    Math.random().toString(36).substring(2, 6);

  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  const business = await scoped.createBusiness({
    id,
    name: body.name,
    slug,
    googlePlaceId: body.googlePlaceId || null,
    googleReviewUrl: body.googleReviewUrl,
    category: body.category || 'general',
    phone: body.phone || null,
    address: body.address || null,
    city: body.city || null,
    logoUrl: body.logoUrl || null,
    coverImageUrl: body.coverImageUrl || null,
    tagline: body.tagline || null,
    whatsapp: body.whatsapp || null,
    instagramUrl: body.instagramUrl || null,
    brandVoice: body.brandVoice || 'warm_grateful',
    brandColor: body.brandColor || '#4338CA',
    brandColorSecondary: body.brandColorSecondary || '#D97706',
    contactResolutionLine: body.contactResolutionLine || null,
    contactEmail: body.contactEmail || null,
    assignedManager: body.assignedManager || null,
    status: body.status || 'active',
    isArchived: false,
    chipsJson: body.chipsJson || (Array.isArray(body.chips) ? JSON.stringify(body.chips) : null)
  });

  // Automatically create the primary location
  try {
    const locId = `loc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    await scoped.createLocation(id, {
      id: locId,
      name: `${body.name} (Main Office / Head Branch)`,
      address: body.address || body.city || null,
      phone: body.phone || null,
      googlePlaceId: body.googlePlaceId || null,
      googleReviewUrl: body.googleReviewUrl,
      status: body.status || 'active',
      isPrimary: true,
      assignedManager: body.assignedManager || null
    });
  } catch (locErr) {
    console.warn('Initial location creation note:', locErr);
  }

  return c.json({ business }, 201);
});

// Get business details
businessRoutes.get('/:id', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);
  const business = await scoped.getBusiness(businessId);

  if (!business) {
    return c.json({ error: 'Business not found or unauthorized' }, 404);
  }

  return c.json({ business });
});

// Update business
businessRoutes.patch('/:id', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const body = await c.req.json();
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  // Normalize chips / chipsJson / keywords
  const updatePayload = { ...body };
  if (Array.isArray(body.chips)) {
    updatePayload.chipsJson = JSON.stringify(body.chips);
    delete updatePayload.chips;
  } else if (Array.isArray(body.keywords)) {
    updatePayload.chipsJson = JSON.stringify(body.keywords);
    delete updatePayload.keywords;
  } else if (Array.isArray(body.chipsJson)) {
    updatePayload.chipsJson = JSON.stringify(body.chipsJson);
  }

  try {
    const updated = await scoped.updateBusiness(businessId, updatePayload);

    // Invalidate KV cache so updated chips show up on customer scan immediately
    await purgeBusinessKvCache(c.env.KV, db, businessId, updated?.slug);

    return c.json({ business: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Dedicated fast endpoint to save custom review keywords / chips
businessRoutes.post('/:id/keywords', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const body = await c.req.json();
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  let chipsList: string[] = [];
  if (Array.isArray(body.chips)) {
    chipsList = body.chips;
  } else if (typeof body.chipsJson === 'string') {
    try {
      chipsList = JSON.parse(body.chipsJson);
    } catch {}
  } else if (Array.isArray(body.keywords)) {
    chipsList = body.keywords;
  }

  const chipsJson = JSON.stringify(chipsList);

  try {
    const updated = await scoped.updateBusiness(businessId, {
      chipsJson
    });

    await purgeBusinessKvCache(c.env.KV, db, businessId, updated?.slug);

    return c.json({ success: true, chips: chipsList, chipsJson, business: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// ──────────────────────────────────────────────
// Archive & Unarchive Business Endpoints
// ──────────────────────────────────────────────
businessRoutes.post('/:id/archive', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const updated = await scoped.updateBusiness(businessId, {
      isArchived: true,
      status: 'inactive'
    });
    return c.json({ success: true, message: 'Business archived successfully', business: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

businessRoutes.post('/:id/unarchive', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const updated = await scoped.updateBusiness(businessId, {
      isArchived: false,
      status: 'active'
    });
    return c.json({ success: true, message: 'Business unarchived successfully', business: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Set Business as Main Branch (Head Office / Flagship)
businessRoutes.post('/:id/set-primary', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const target = await scoped.getBusiness(businessId);
    if (!target) return c.json({ error: 'Business not found' }, 404);

    // Unset primary on sibling businesses
    if (target.brandId) {
      await db.update(businesses).set({ isPrimary: false }).where(eq(businesses.brandId, target.brandId));
    } else {
      await db.update(businesses).set({ isPrimary: false }).where(eq(businesses.ownerId, ownerId));
    }

    // Set target business as primary Main Branch
    await db.update(businesses).set({ isPrimary: true }).where(eq(businesses.id, businessId));

    const updated = await scoped.getBusiness(businessId);
    return c.json({ success: true, message: 'Designated as Main Branch successfully', business: updated });
  } catch (err: any) {
    console.error('Failed to set primary business:', err);
    return c.json({ error: err.message }, 403);
  }
});

// ──────────────────────────────────────────────
// Multiple Google Locations Manager Endpoints
// ──────────────────────────────────────────────
businessRoutes.get('/:id/locations', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const locList = await scoped.getLocations(businessId);
    return c.json({ success: true, locations: locList });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

businessRoutes.post('/:id/locations', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const body = await c.req.json();
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  if (!body.name) {
    return c.json({ error: 'Location name is required' }, 400);
  }

  const locId = `loc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const rawSlug = (body.name || 'branch').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'branch';
  const slug = `${rawSlug}-${Math.random().toString(36).substring(2, 6)}`;

  try {
    const created = await scoped.createLocation(businessId, {
      id: locId,
      name: body.name.trim(),
      slug: slug,
      address: body.address?.trim() || null,
      city: body.city?.trim() || null,
      phone: body.phone?.trim() || null,
      googlePlaceId: body.googlePlaceId?.trim() || null,
      googleReviewUrl: body.googleReviewUrl?.trim() || null,
      status: body.status || 'active',
      isPrimary: Boolean(body.isPrimary),
      assignedManager: body.assignedManager?.trim() || null,
      chipsJson: body.chipsJson || (Array.isArray(body.chips) ? JSON.stringify(body.chips) : null)
    });

    // Auto-create dedicated QR code for this specific branch outlet
    try {
      const qrId = `qr_${locId}`;
      const qrCodeValue = `qr_${slug}`;
      const now = Math.floor(Date.now() / 1000);
      await db.insert(qrCodes).values({
        id: qrId,
        businessId: businessId,
        branchId: locId,
        code: qrCodeValue,
        label: `${body.name.trim()} Standee QR`,
        destinationUrl: `/r/${slug}`,
        styleJson: JSON.stringify({ dots: 'rounded', color: '#2563EB' }),
        isActive: 1,
        createdAt: now,
        updatedAt: now
      }).onConflictDoNothing();
    } catch (qrErr) {
      console.warn('Branch QR auto-creation notice:', qrErr);
    }

    return c.json({ success: true, location: created }, 201);
  } catch (err: any) {
    console.error('Failed to create location:', err);
    return c.json({ error: err.message }, 403);
  }
});

businessRoutes.patch('/:id/locations/:locId', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const locId = c.req.param('locId');
  const body = await c.req.json();
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const updated = await scoped.updateLocation(businessId, locId, body);
    await purgeBusinessKvCache(c.env.KV, db, businessId, updated?.slug);
    return c.json({ success: true, location: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

businessRoutes.delete('/:id/locations/:locId', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const locId = c.req.param('locId');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    await scoped.deleteLocation(businessId, locId);
    await purgeBusinessKvCache(c.env.KV, db, businessId);
    return c.json({ success: true, message: 'Location deleted successfully' });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

businessRoutes.post('/:id/locations/:locId/set-primary', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const locId = c.req.param('locId');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const target = await scoped.getBusiness(businessId);
    if (!target) return c.json({ error: 'Business not found' }, 404);

    await db.update(locations).set({ isPrimary: false }).where(eq(locations.businessId, businessId));
    await db.update(locations).set({ isPrimary: true }).where(and(eq(locations.businessId, businessId), eq(locations.id, locId)));
    await purgeBusinessKvCache(c.env.KV, db, businessId);

    return c.json({ success: true, message: 'Primary branch location updated successfully' });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Dedicated fast endpoint to save custom review keywords / chips for a specific branch
businessRoutes.post('/:id/locations/:locId/keywords', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const locId = c.req.param('locId');
  const body = await c.req.json();
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  let chipsList: string[] = [];
  if (Array.isArray(body.chips)) {
    chipsList = body.chips;
  } else if (typeof body.chipsJson === 'string') {
    try {
      chipsList = JSON.parse(body.chipsJson);
    } catch {}
  } else if (Array.isArray(body.keywords)) {
    chipsList = body.keywords;
  }

  const chipsJson = JSON.stringify(chipsList);

  try {
    const updated = await scoped.updateLocation(businessId, locId, {
      chipsJson
    });

    await purgeBusinessKvCache(c.env.KV, db, businessId, updated?.slug);

    return c.json({ success: true, location: updated, chips: chipsList });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Get customer reviews for a business (scoped by branch if requested or if caller is an executive)
businessRoutes.get('/:id/reviews', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const branchId = c.req.query('branchId');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    let effectiveBranchId = branchId;
    const [mem] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, ownerId), eq(memberships.status, 'active')))
      .limit(1);

    if (mem && (mem.role === 'review_executive' || mem.role === 'branch_manager') && mem.branchId) {
      effectiveBranchId = mem.branchId;
    }

    const reviews = await scoped.getCustomerReviews(businessId, effectiveBranchId);
    return c.json({ reviews });
  } catch (err: any) {
    // Only permit Super Admin to view unowned business reviews
    const currentUser = (c as any).get('user') as any;
    const isAdmin =
      (currentUser?.email || '').toLowerCase().trim() === 'smitpanchal734@gmail.com';

    if (isAdmin) {
      const reviews = await db
        .select()
        .from(customerReviews)
        .where(eq(customerReviews.businessId, businessId))
        .orderBy(desc(customerReviews.createdAt))
        .limit(100);
      return c.json({ reviews });
    }
    return c.json({ error: err.message || 'Unauthorized business' }, 403);
  }
});

// Save reply to customer review
businessRoutes.post('/:id/reviews/:reviewId/reply', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const reviewId = c.req.param('reviewId');
  const body = await c.req.json();

  if (!body.replyText || typeof body.replyText !== 'string' || !body.replyText.trim()) {
    return c.json({ error: 'Reply text is required' }, 400);
  }

  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const updated = await scoped.updateCustomerReviewReply(businessId, reviewId, {
      replyText: body.replyText.trim(),
      replyStyle: body.replyStyle || 'warm'
    });
    return c.json({ review: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Update customer review (e.g. edit customer name, rating, text, or resolution status)
businessRoutes.patch('/:id/reviews/:reviewId', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const reviewId = c.req.param('reviewId');
  const body = await c.req.json();

  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const updated = await scoped.updateCustomerReview(businessId, reviewId, {
      customerName: body.customerName,
      rating: body.rating,
      reviewText: body.reviewText,
      resolutionStatus: body.resolutionStatus,
      isPrivateFeedback: body.isPrivateFeedback
    });
    return c.json({ success: true, review: updated });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Create customer review or private customer request
businessRoutes.post('/:id/reviews', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const body = await c.req.json();

  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const created = await scoped.createCustomerReview(businessId, {
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      rating: body.rating,
      reviewText: body.reviewText,
      isPrivateFeedback: body.isPrivateFeedback,
      resolutionStatus: body.resolutionStatus,
      branchId: body.branchId
    });
    return c.json({ success: true, review: created });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Delete customer review
businessRoutes.delete('/:id/reviews/:reviewId', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const reviewId = c.req.param('reviewId');

  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    await scoped.deleteCustomerReview(businessId, reviewId);
    return c.json({ success: true, message: 'Review deleted successfully' });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

// Clear scanner test drafts (leaving only genuine Google reviews)
businessRoutes.delete('/:id/reviews-scanner-drafts', async (c) => {
  const ownerId = getOwnerId(c);
  const businessId = c.req.param('id');
  const db = getDb(c.env.DB);
  const scoped = createScopedDb(db, ownerId);

  try {
    const business = await scoped.getBusiness(businessId);
    if (!business) return c.json({ error: 'Business not found' }, 404);

    // Delete reviews where id starts with 'rev_' (scanner temporary events)
    await db
      .delete(customerReviews)
      .where(and(eq(customerReviews.businessId, businessId), like(customerReviews.id, 'rev_%')));

    const remaining = await scoped.getCustomerReviews(businessId);
    return c.json({ success: true, count: remaining.length, reviews: remaining });
  } catch (err: any) {
    return c.json({ error: err.message }, 403);
  }
});

