import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb, initDatabase } from './database.js';
import { recordAuditAction } from '../services/auditService.js';

/**
 * Idempotent PostgreSQL Seed — runs ONLY if the `users` table is empty.
 * Creates real bcrypt-hashed demo accounts (password: `Reclaim@123`) plus realistic campus records
 * across all 12 relational tables so the connected frontend works out of the box.
 */
export async function seedDatabaseIfEmpty(): Promise<boolean> {
  const db = getDb();
  const countRes = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM users');
  if (Number(countRes.rows[0]?.cnt ?? 0) > 0) {
    return false;
  }

  const defaultPassHash = await bcrypt.hash('Reclaim@123', 10);

  // Deterministic UUIDs for initial campus seed
  const uArjun = '11111111-1111-4111-8111-111111111101';
  const uMohan = '11111111-1111-4111-8111-111111111102';
  const uKavitha = '11111111-1111-4111-8111-111111111103';
  const uMeera = '11111111-1111-4111-8111-111111111104';
  const uPadma = '11111111-1111-4111-8111-111111111105';
  const uRohit = '11111111-1111-4111-8111-111111111106';

  const arjunBelongings = JSON.stringify([
    { id: 'reg-1', label: 'MacBook Air M2 (Midnight)', category: 'Laptop', qrTagCode: 'TAG-ARJ-01', serialHint: 'C02X...9F2A', color: 'Dark Blue' },
    { id: 'reg-2', label: 'boAt Airdopes 141 Case', category: 'Earbuds', qrTagCode: 'TAG-ARJ-02', serialHint: 'USB-C nick', color: 'Black' },
    { id: 'reg-3', label: 'Milton Thermosteel 1L Bottle', category: 'Water Bottle', qrTagCode: 'TAG-ARJ-03', serialHint: 'Blue sticker base', color: 'Silver' },
  ]);

  const users = [
    [uArjun, '23CS1042', 'Arjun Reddy', 'B.Tech CSE — 2nd Year', 'student', 'ACTIVE', 'arjun.reddy@campus.edu.in', defaultPassHash, 'arjun.personal@gmail.com', '+91 98480 11223 (Roommate Kiran)', 'en', 94, 0, 45, arjunBelongings],
    [uMohan, 'SEC-0014', 'HC Mohan Lal', 'Campus Security Operations', 'staff', 'ACTIVE', 'mohan.security@campus.edu.in', defaultPassHash, 'security.desk@campus.edu.in', '+91 90001 44556', 'te', 100, 0, 320, '[]'],
    [uKavitha, 'ADM-0003', 'Dr. Kavitha Menon', 'Dean of Student Affairs — Tier-2 Admin', 'admin', 'ACTIVE', 'kavitha.menon@campus.edu.in', defaultPassHash, 'studentaffairs@campus.edu.in', '+91 90001 88990', 'en', 100, 0, 500, '[]'],
    [uMeera, '22EC0419', 'Meera Nair', 'B.Tech ECE — 3rd Year', 'student', 'ACTIVE', 'meera.nair@campus.edu.in', defaultPassHash, 'meera.n@gmail.com', '+91 98490 55412', 'en', 99, 0, 130, '[]'],
    [uPadma, '25BS0118', 'Padma Kumari', 'B.Sc Data Science — 1st Year', 'student', 'ACTIVE', 'padma.k@campus.edu.in', defaultPassHash, 'padma.family@gmail.com', '+91 97012 33219', 'te', 96, 0, 20, '[]'],
    [uRohit, '23ME0882', 'Rohit Sharma', 'B.Tech Mechanical — 2nd Year', 'student', 'TRUST_RESTRICTED', 'rohit.s@campus.edu.in', defaultPassHash, 'rohit882@gmail.com', '+91 99123 77810', 'en', 34, 2, 0, '[]'],
  ];

  for (const u of users) {
    await db.query(
      `INSERT INTO users
        (id, roll_no, name, department, role, status, campus_email, password_hash, alt_recovery_email, alt_phone, preferred_lang, trust_score, fraud_strikes, karma_points, registered_belongings_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)`,
      u
    );
  }

  // Lost Items
  const lr1 = '22222222-2222-4222-8222-222222222201';
  const lr2 = '22222222-2222-4222-8222-222222222202';
  const lr3 = '22222222-2222-4222-8222-222222222203';
  const lr4 = '22222222-2222-4222-8222-222222222204';

  await db.query(
    `INSERT INTO lost_items
      (id, tracking_code, user_id, category, item_name, description, colour, color_families_json, brand, lost_date_window, location, zones_json, location_unknown, distinctive_private_features, contact_preference, alt_contact, contained_items_json, original_language, original_transcript, urgency, status, snapshot_locked)
     VALUES
      ($1, 'LR-2026-0841', $5, 'Earbuds', 'Matte Black boAt Airdopes 141 Charging Case', 'Lost matte black wireless earbuds charging case between CSE Lab 3 and Canteen.', 'Black', '["Black"]'::jsonb, 'boAt', 'Yesterday, 2:00 PM – 5:30 PM', 'Academic Block C (CSE)', '["Academic Block C (CSE)","Central Canteen & Food Court"]'::jsonb, FALSE, 'Small scratch right next to the USB-C port; left earbud tip slightly loose; Bluetooth name Arjun-Airdopes.', 'CAMPUS_EMAIL_AND_ALT', '+91 98480 11223', '[]'::jsonb, 'en', NULL, 'NORMAL', 'MATCH_FOUND', TRUE),
      ($2, 'LR-2026-0849', $5, 'Mobile Phone', 'Samsung Galaxy S24 (Black, Clear Silicone Case)', 'Left phone on Auditorium Row F seat after morning seminar. Screen is locked.', 'Black', '["Black","Clear"]'::jsonb, 'Samsung', 'Today, 9:30 AM – 10:45 AM', 'Main Auditorium & SAC', '["Main Auditorium & SAC"]'::jsonb, FALSE, 'IMEI last 4 digits: 4829. Lock screen shows golden retriever dog. Jio + Airtel dual SIM.', 'CAMPUS_EMAIL_AND_ALT', '+91 98480 11223', '[]'::jsonb, 'en', NULL, 'P0_URGENT', 'MATCH_FOUND', TRUE),
      ($3, 'LR-2026-0820', $5, 'Bag', 'Navy Skybags Backpack (with Lab Record & Charger)', 'Medium navy backpack with broken front zipper pull. Not sure which building I left it in.', 'Dark Blue', '["Dark Blue","Black"]'::jsonb, 'Skybags', '2 days ago, Afternoon', 'Campus-Wide', '["Central Library","Academic Block A & B"]'::jsonb, TRUE, 'Inside front pocket: red Kangaro stapler + Thermodynamics notebook with ARJ on inner cover.', 'CAMPUS_EMAIL_AND_ALT', '+91 98480 11223', '[{"id":"sub-1","name":"Thermodynamics Lab Notebook","category":"Books","status":"RECOVERED"},{"id":"sub-2","name":"Dell 65W USB-C Laptop Charger","category":"Charger","status":"MISSING"}]'::jsonb, 'en', NULL, 'HIGH', 'PARTIALLY_RECOVERED', FALSE),
      ($4, 'LR-2026-0852', $6, 'Other', 'Yellow Cloth Shopping Bag with Medicines & Tiffin', 'My mother dropped her yellow cloth bag containing BP tablets and steel lunch carrier near the Auditorium steps.', 'Yellow', '["Yellow"]'::jsonb, 'Unbranded', 'Today, 10:00 AM', 'Main Auditorium & SAC', '["Main Auditorium & SAC"]'::jsonb, FALSE, 'Telma-40 tablet strip + 3-tier stainless steel carrier engraved K.L. on lid.', 'CAMPUS_EMAIL_AND_ALT', '+91 97012 33219', '[]'::jsonb, 'te', 'మా అమ్మ పసుపు రంగు బట్ట సంచి ఆడిటోరియం దగ్గర పోయింది, అందులో బీపీ మందులు మరియు స్టీల్ డబ్బా ఉన్నాయి.', 'P0_URGENT', 'MATCH_FOUND', TRUE)`,
    [lr1, lr2, lr3, lr4, uArjun, uPadma]
  );

  // Found Items
  const fi1 = '33333333-3333-4333-8333-333333333301';
  const fi2 = '33333333-3333-4333-8333-333333333302';
  const fi3 = '33333333-3333-4333-8333-333333333303';
  const fi4 = '33333333-3333-4333-8333-333333333304';
  const fi5 = '33333333-3333-4333-8333-333333333305';
  const fi6 = '33333333-3333-4333-8333-333333333306';
  const fi7 = '33333333-3333-4333-8333-333333333307';

  await db.query(
    `INSERT INTO found_items
      (id, asset_tag_code, finder_user_id, finder_label, finder_trust_tier, category, description, colour, brand, found_location, keeping_or_deposited, current_custody_location, custody_desk_id, shelf_bin_code, value_tier, custody_status, condition_pill, sensitivity_flags_json, public_coarse_summary, public_browsable, sealed_attributes_json, original_language, original_transcript, image_quality_score, ai_status, deposit_sla_due_at, retention_expires_at)
     VALUES
      ($1, 'REC-2026-04812', $8, 'Verified Student (Deposited at Desk)', 'VERIFIED_STUDENT', 'Mobile Phone', 'Black Samsung smartphone in transparent silicone case found in Auditorium Row F.', 'Black', 'Samsung', 'Main Auditorium & SAC', 'DEPOSITED_SECURITY', 'Main Gate Central Security Desk', 'desk-main', 'SAFE-A1', 'CRITICAL', 'APPROVED_FOR_PICKUP', 'Intact', '["PII_REDACTED"]'::jsonb, 'Hidden — High-value electronic item (Blind Match Only)', FALSE, '{"exactDistinguishingMarks":"Black Samsung Galaxy S24 in clear silicone case, faint scuff on bottom-right corner.","innerContentsOrLockScreen":"Lock-screen wallpaper shows a golden retriever dog; battery 42%; dual SIM.","serialOrIdHint":"Physical unlock + IMEI *#06# last-4 check required at desk.","verificationPrompts":["Describe your lock-screen wallpaper or any case markings.","Provide the last 4 digits of your IMEI or SIM carrier."]}'::jsonb, 'en', NULL, 0.92, 'ENRICHED', NULL, 'Mar 09, 2027 (90 days)'),
      ($2, 'REC-2026-04804', NULL, 'Anonymous Drop-Box Deposit', 'ANONYMOUS_GUEST', 'Earbuds', 'Matte black wireless earbuds case found on canteen table near Block C walkway.', 'Black', 'boAt', 'Central Canteen & Food Court', 'DROP_BOX', 'Central Library Circulation Desk', 'desk-lib', 'SHELF-B2', 'MEDIUM', 'IN_SECURITY_CUSTODY', 'Minor Scratches', '[]'::jsonb, 'Hidden — Personal electronics (Blind Match Only)', FALSE, '{"exactDistinguishingMarks":"Matte black boAt Airdopes charging case with diagonal scratch beside USB-C port.","innerContentsOrLockScreen":"Both buds inside; left silicone tip slightly loose.","verificationPrompts":["Describe any specific scratch, sticker, or defect on the charging case or earbuds.","What Bluetooth device name does it appear as when paired with your phone?"]}'::jsonb, 'en', NULL, 0.86, 'ENRICHED', NULL, 'Feb 07, 2027 (60 days)'),
      ($3, 'REC-2026-04815', $9, 'Housekeeping Staff (Telugu Voice Intake)', 'SECURITY_DESK', 'Other', 'Yellow cloth bag containing blood pressure medication and stainless steel tiffin carrier found at Auditorium steps.', 'Yellow', 'Unbranded', 'Main Auditorium & SAC', 'DEPOSITED_SECURITY', 'Main Gate Central Security Desk', 'desk-main', 'P0-MED-01', 'HIGH', 'CLAIM_UNDER_REVIEW', 'Intact', '["MEDICAL_P0","PERISHABLE"]'::jsonb, 'Hidden — Contains prescription medication (P0 Priority)', FALSE, '{"exactDistinguishingMarks":"Yellow cloth tote bag with temple print; prescription tablet strip and 3-tier steel lunchbox.","innerContentsOrLockScreen":"Blood pressure medicine strip (Telma-40) + steel tiffin engraved K.L.","verificationPrompts":["Name the medication strip inside the bag.","Describe any engraving or label on the lunch container."]}'::jsonb, 'te', 'ఆడిటోరియం మెట్ల దగ్గర పసుపు బట్ట సంచి దొరికింది. లోపల మందుల షీట్ మరియు స్టీల్ క్యారియర్ ఉన్నాయి.', 0.81, 'ENRICHED', NULL, 'Priority Medical Hold'),
      ($4, 'REC-2026-04799', $9, 'Security Desk Intake (PII Vaulted)', 'SECURITY_DESK', 'Wallet', 'Brown leather wallet containing identity cards and cash found near Gate 1 Bus Bay.', 'Brown', 'Wildcraft', 'Main Gate & Campus Bus Bay', 'DEPOSITED_SECURITY', 'Main Gate Central Security Desk', 'desk-main', 'SAFE-A4', 'CRITICAL', 'IN_SECURITY_CUSTODY', 'Intact', '["PII_REDACTED"]'::jsonb, 'Hidden — Wallet with Government ID & Financial Cards', FALSE, '{"exactDistinguishingMarks":"Brown bi-fold leather wallet (Wildcraft). Card numbers blurred.","innerContentsOrLockScreen":"College ID (#23EC104), Aadhaar (masked), SBI Debit Card (masked), ₹2,300 sealed by 2 guards.","cashAmountRecorded":"₹2,300 (Witnessed & Sealed)","verificationPrompts":["State the bank name of the debit card and approximate cash amount inside."]}'::jsonb, 'en', NULL, 0.94, 'ENRICHED', NULL, 'Jun 08, 2027 (180 days)'),
      ($5, 'REC-2026-04809', $8, 'Verified Student (Deposited at Desk)', 'VERIFIED_STUDENT', 'Earbuds', 'White Apple AirPods Pro 2 charging case found near Basketball Court bleachers.', 'White', 'Apple', 'Sports Complex & Courts', 'DEPOSITED_SECURITY', 'Sports Complex Custodian Room', 'desk-sports', 'SAFE-S1', 'HIGH', 'UNDER_CONTESTED_REVIEW', 'Minor Scratches', '[]'::jsonb, 'Hidden — High-value audio item (Contested Review)', FALSE, '{"exactDistinguishingMarks":"Apple AirPods Pro 2nd Gen white MagSafe case; faint ink dot inside lid hinge.","innerContentsOrLockScreen":"Serial ends in L8Q4; right bud M-tip, left bud S-tip.","serialOrIdHint":"Live iPhone Bluetooth auto-connect check mandatory.","verificationPrompts":["Provide last 4 characters of your AirPods serial number.","Mention any difference in eartip sizes or marks inside lid."]}'::jsonb, 'en', NULL, 0.89, 'ENRICHED', NULL, 'Mar 08, 2027 (90 days)'),
      ($6, 'REC-2026-04788', $9, 'Library Floor Sweep', 'SECURITY_DESK', 'Water Bottle', 'Silver stainless steel insulated water bottle found on Library 2nd Floor.', 'Silver', 'Milton', 'Central Library', 'DEPOSITED_SECURITY', 'Central Library Circulation Desk', 'desk-lib', 'BULK-W4', 'LOW', 'IN_SECURITY_CUSTODY', 'Intact', '[]'::jsonb, 'Insulated Metal Water Bottle — Found near Central Library (Visit desk with ID to inspect)', TRUE, '{"exactDistinguishingMarks":"Milton 1L silver steel bottle with circular blue vinyl sticker under base.","innerContentsOrLockScreen":"Empty, clean.","verificationPrompts":["Describe brand, capacity, and any sticker or dent on your bottle."]}'::jsonb, 'en', NULL, 0.84, 'ENRICHED', NULL, 'Jan 08, 2027 (30 days)'),
      ($7, 'REC-2026-04818', $10, 'Student Custodian (WITH_FINDER — SLA Warning)', 'VERIFIED_STUDENT', 'Mobile Phone', 'Blue Vivo smartphone reported found at Canteen; finder deposit overdue.', 'Blue', 'Vivo', 'Central Canteen & Food Court', 'KEPT_BY_FINDER', 'Awaiting Mandatory Deposit at Main Gate Desk', 'desk-main', 'PENDING_DEPOSIT', 'CRITICAL', 'WITH_FINDER', 'Intact', '["PII_REDACTED"]'::jsonb, 'Hidden — High-Value Item (Deposit SLA Overdue)', FALSE, '{"exactDistinguishingMarks":"Blue Vivo V30 smartphone logged by student; overdue for 12h Security Desk deposit.","innerContentsOrLockScreen":"Unverified until Security Desk intake.","verificationPrompts":["Provide IMEI last-4 and lock screen verification at Security Desk."]}'::jsonb, 'en', NULL, 0.62, 'ENRICHED', 'Overdue by 9 hours — Escalated', 'Mar 09, 2027')`,
    [fi1, fi2, fi3, fi4, fi5, fi6, fi7, uMeera, uMohan, uRohit]
  );

  // Verification Questions for Found Items
  const vqRows = [
    [crypto.randomUUID(), fi1, 'Describe your lock-screen wallpaper or any case markings.', 'Golden retriever wallpaper; scuff bottom right', 1],
    [crypto.randomUUID(), fi1, 'Provide the last 4 digits of your IMEI or SIM carrier.', 'IMEI 4829; Jio + Airtel', 2],
    [crypto.randomUUID(), fi2, 'Describe any specific scratch, sticker, or physical defect on the charging case or earbuds.', 'Scratch beside USB-C port; loose left tip', 1],
    [crypto.randomUUID(), fi2, 'What Bluetooth device name does it appear as when paired with your phone?', 'Arjun-Airdopes', 2],
    [crypto.randomUUID(), fi3, 'Name the medication strip inside the bag.', 'Telma-40', 1],
    [crypto.randomUUID(), fi3, 'Describe any engraving or label on the lunch container.', 'K.L. on lid', 2],
  ];
  for (const vq of vqRows) {
    await db.query(
      `INSERT INTO verification_questions (id, found_item_id, question_text, expected_hint_private, display_order)
       VALUES ($1,$2,$3,$4,$5)`,
      vq
    );
  }

  // Matches
  const mat1 = '44444444-4444-4444-8444-444444444401';
  const mat2 = '44444444-4444-4444-8444-444444444402';
  const mat3 = '44444444-4444-4444-8444-444444444403';

  await db.query(
    `INSERT INTO matches
      (id, lost_item_id, found_item_id, match_engine, composite_score, score_breakdown_json, safe_match_reasons_json, ambiguity_warning, ambiguity_note, cross_lingual_matched, status)
     VALUES
      ($1, $4, $7, 'HYBRID_AI', 91, '{"visual":88,"crossLingualText":94,"categoryColor":96,"campusProximity":92,"timePlausibility":90}'::jsonb, '["Category & dark color family match strongly","Found along your reported campus route (Block C ↔ Canteen)","Physical item verified in Central Library Security Custody"]'::jsonb, FALSE, NULL, FALSE, 'NEW'),
      ($2, $5, $8, 'HYBRID_AI', 94, '{"visual":95,"crossLingualText":92,"categoryColor":98,"campusProximity":96,"timePlausibility":93}'::jsonb, '["Same zone: Main Auditorium & SAC","Matched within 40 minutes of reported loss","Physical item securely locked in Main Gate High-Value Safe"]'::jsonb, TRUE, 'High Visual Ambiguity: Two identical black smartphones in clear cases are currently in campus custody. Hardware proof (IMEI last-4 + physical screen unlock at Security Desk) is mandatory.', FALSE, 'CONVERTED_TO_CLAIM'),
      ($3, $6, $9, 'HYBRID_AI', 96, '{"visual":84,"crossLingualText":99,"categoryColor":98,"campusProximity":100,"timePlausibility":98}'::jsonb, '["Cross-lingual Telugu ↔ English semantic match (99%)","Exact location match: Main Auditorium steps","Escalated to P0 Priority because prescription medication is present"]'::jsonb, FALSE, NULL, TRUE, 'CONVERTED_TO_CLAIM')`,
    [mat1, mat2, mat3, lr1, lr2, lr4, fi2, fi1, fi3]
  );

  // Recovery Requests (Claims)
  const clm1 = '55555555-5555-4555-8555-555555555501';
  const clm2 = '55555555-5555-4555-8555-555555555502';
  const clm3 = '55555555-5555-4555-8555-555555555503';

  await db.query(
    `INSERT INTO recovery_requests
      (id, claim_code, match_id, lost_item_id, found_item_id, claimant_user_id, status, attempt_count, max_attempts, fraud_risk_score, ai_evidence_summary, ai_contradictions_json, requires_four_eyes, stage1_approver_label, stage2_approved_by, stage2_approver_label, totp_secret, required_physical_checks_json, timeline_json)
     VALUES
      ($1, 'CLM-2026-0912', $4, $6, $9, $12, 'APPROVED_FOR_PICKUP', 1, 2, 6, 'Strong independent alignment across lock-screen wallpaper, corner scuff, and dual-SIM status. Zero contradictions detected.', '[]'::jsonb, TRUE, 'Student Affairs Coordinator (Tier-1)', $14, 'Dr. Kavitha Menon (Tier-2 Four-Eyes)', 'CLM-2026-0912-SECRET', '["Present physical College ID (#23CS1042)","Unlock device screen in front of Security Guard","Confirm *#06# IMEI last-4 digits (4829) & sign receipt"]'::jsonb, '[{"step":"Blind Claim Submitted","timestamp":"Today, 11:18 AM","detail":"Original lost report snapshot frozen; blind proof sealed.","done":true},{"step":"Tier-1 & Four-Eyes Admin Approval","timestamp":"Today, 11:42 AM","detail":"Dual-approved by Tier-1 + Dr. Kavitha Menon.","done":true},{"step":"Rotating Pickup QR Active (24h)","timestamp":"Active Now","detail":"Ready at Main Gate Security Desk — Shelf SAFE-A1.","done":true},{"step":"Physical ID + Unlock Handover","timestamp":"Pending","detail":"Visit Main Gate Security Desk to complete verified release.","done":false}]'::jsonb),
      ($2, 'CLM-2026-0915', $5, $7, $10, $13, 'AWAITING_2ND_APPROVAL', 1, 2, 4, 'Exact match on medication name (Telma-40) and lid engraving (K.L.) across Telugu-reported found item.', '[]'::jsonb, TRUE, 'Student Affairs Coordinator (Tier-1)', NULL, NULL, 'CLM-2026-0915-SECRET', '["Present College ID (#25BS0118)","Confirm sealed contents & sign P0 medical release"]'::jsonb, '[{"step":"P0 Medical Claim Submitted","timestamp":"Today, 10:48 AM","detail":"Auto-prioritized ahead of routine queue.","done":true},{"step":"Stage-1 Verification Passed","timestamp":"Today, 11:02 AM","detail":"Awaiting Tier-2 confirmation.","done":true},{"step":"Ready for Pickup","timestamp":"Pending","detail":"Pickup QR unlocks immediately upon Tier-2 approval.","done":false}]'::jsonb),
      ($3, 'CLM-2026-0908', NULL, $8, $11, $15, 'CONTESTED', 2, 2, 82, 'HIGH RISK: Claimant failed to identify serial ending (L8Q4), missed mismatched eartip sizes (R=M, L=S), and missed lid hinge ink mark.', '["Claimed standard medium tips on both — Sealed attribute records Right=M, Left=S.","Missed faint ink dot inside lid hinge.","User has 2 prior failed fishing attempts in last 14 days."]'::jsonb, TRUE, NULL, NULL, NULL, 'CLM-2026-0908-SECRET', '["In-Person Bluetooth Auto-Connect Check Mandatory"]'::jsonb, '[{"step":"Claim Submitted","timestamp":"Yesterday, 9:10 PM","detail":"Locked under CONTESTED state (>1 claimant).","done":true},{"step":"AI Contradiction Red Flags Raised","timestamp":"Today, 09:05 AM","detail":"Flagged for Admin Review — DO NOT auto-approve.","done":false}]'::jsonb)`,
    [clm1, clm2, clm3, mat2, mat3, lr2, lr4, lr1, fi1, fi3, fi5, uArjun, uPadma, uKavitha, uRohit]
  );

  // Verification Answers
  const ansRows = [
    [crypto.randomUUID(), clm1, 'Describe your lock-screen wallpaper or any case markings.', 'Golden retriever dog photo on lock screen; tiny scuff on bottom right of clear case.', uArjun, 1],
    [crypto.randomUUID(), clm1, 'Provide last 4 digits of IMEI or SIM carrier.', 'IMEI ends in 4829, Dual SIM (Jio + Airtel).', uArjun, 1],
    [crypto.randomUUID(), clm2, 'Name the medication strip inside the bag.', 'Telma-40 BP tablets.', uPadma, 1],
    [crypto.randomUUID(), clm2, 'Describe any engraving or label on the lunch container.', '3-tier steel carrier with K.L. engraved on top lid.', uPadma, 1],
    [crypto.randomUUID(), clm3, 'Provide last 4 characters of AirPods serial number.', 'Not sure, threw away box.', uRohit, 2],
    [crypto.randomUUID(), clm3, 'Mention any subtle difference in eartip sizes or marks inside lid.', 'Clean white case, standard medium tips on both.', uRohit, 2],
  ];
  for (const a of ansRows) {
    await db.query(
      `INSERT INTO verification_answers (id, recovery_request_id, question_text, answer_text, claimant_user_id, attempt_number)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      a
    );
  }

  // Notifications
  await db.query(
    `INSERT INTO notifications (id, user_id, priority, category, title, message, channels_sent_json, is_read, action_url, action_label)
     VALUES
      ($1, $4, 'P0', 'VERIFICATION', 'Pickup Pass Ready — Samsung Galaxy S24 (REC-2026-04812)', 'Dual-Admin verification approved! Your rotating Pickup QR is ready. Routed to Campus Email + Alternate Phone (+91 98480 11223).', '["IN_APP","CAMPUS_EMAIL","ALT_SMS"]'::jsonb, FALSE, '/recovery', 'Open Pickup QR Pass'),
      ($2, $4, 'P1', 'MATCH', 'Strong Blind Match (91%) — boAt Airdopes 141 Case', 'A wireless earbuds case deposited at Central Library matches your lost report route. Answer 2 quick private verification questions.', '["IN_APP","CAMPUS_EMAIL"]'::jsonb, FALSE, '/matches/44444444-4444-4444-8444-444444444401', 'Inspect Match & Verify'),
      ($3, $4, 'INFO', 'SAFETY', 'Campus Safety Reminder: Never Pay Finder Fees', 'ReclaimAI is 100% free. Never transfer UPI money or meet strangers off-campus; use 24×7 Security Desks.', '["IN_APP"]'::jsonb, TRUE, NULL, NULL)`,
    [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), uArjun]
  );

  // Reports & Abuse
  await db.query(
    `INSERT INTO reports_and_abuse (id, case_code, reported_user_id, reported_user_label, reported_roll_no, related_item_code, abuse_type, severity, summary, evidence_snippet, detected_by, status)
     VALUES
      ($1, 'SEC-2026-019', $4, 'Rohit Sharma', '23ME0882', 'REC-2026-04818', 'SLA_REFUSAL', 'CRITICAL', 'Finder logged high-value Vivo V30 smartphone as WITH_FINDER and missed mandatory 12-hour Security Desk deposit SLA by 9 hours.', 'Custody timestamped Yesterday 3:00 PM. T+6h and T+11h reminders ignored.', 'SECURITY_AUDIT', 'OPEN'),
      ($2, 'SEC-2026-018', $4, 'Rohit Sharma (Relay #482)', '23ME0882', 'REC-2026-04818', 'EXTORTION_UPI', 'CRITICAL', 'AI Chat Guard intercepted extortion attempt requesting ₹2,000 GPay transfer before meeting.', 'Blocked message: "Bro send 2k on gpay first then come behind hostel gate"', 'AI_CHAT_GUARD', 'ESCALATED_CSO'),
      ($3, 'SEC-2026-016', $4, 'Rohit Sharma (+2 linked IPs)', '23ME0882', 'REC-2026-04809', 'FISHING_RING', 'HIGH', 'Velocity rule triggered: 4 vague lost reports submitted within 18 hours + failed blind verification.', 'Attempt 2/2 failed on REC-2026-04809; contradictions on eartip sizes & lid mark.', 'VELOCITY_RULE', 'OPEN')`,
    [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), uRohit]
  );

  // Initial Hash-Chained Audit Entries
  await recordAuditAction({
    actorUserId: uMohan,
    actorName: 'HC Mohan Lal',
    actorRole: 'STAFF',
    actionType: 'INTAKE_CUSTODY_SCAN',
    targetType: 'FOUND_ITEM',
    targetId: 'REC-2026-04812 → SAFE-A1',
  });
  await recordAuditAction({
    actorUserId: uKavitha,
    actorName: 'Dr. Kavitha Menon',
    actorRole: 'ADMIN',
    actionType: 'FOUR_EYES_APPROVE_CLAIM',
    targetType: 'RECOVERY_REQUEST',
    targetId: 'CLM-2026-0912 / REC-2026-04812',
  });

  return true;
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectRun) {
  initDatabase()
    .then(() => seedDatabaseIfEmpty())
    .then((seeded) => {
      console.log(seeded ? 'Seeded ReclaimAI PostgreSQL database.' : 'Database already populated; skipped seed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
