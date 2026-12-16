-- Setup script for ZPay Exchange Postman walkthrough
-- This creates the test market and balances for the four test users
--
-- Usage:
-- 1. Start the local environment: bun run dev:composer
-- 2. Get the DATABASE_URL: bun prisma dev url server.app --database
-- 3. Apply this script: psql "$DATABASE_URL" -f setup-market-balances.sql
--
-- IMPORTANT: Adjust userId values to match your actual signup responses
-- After signup, check the user IDs in the response and update them below

-- Create the test market
INSERT INTO "Stock" (title, symbol) VALUES ('Test Stock', 'XYZ')
ON CONFLICT (symbol) DO NOTHING;

-- Create balances for the four test users
-- NOTE: Replace userId values (1, 2, 3, 4) with actual IDs from signup responses
INSERT INTO "Balance" (userId, asset, available, reserved) VALUES
  -- Limit buyer: has USD, no base asset
  (1, 'USD', 1000, 0),
  (1, 'XYZ', 0, 0),

  -- Market seller: has base asset, no USD
  (2, 'USD', 0, 0),
  (2, 'XYZ', 5, 0),

  -- Limit seller: has base asset, no USD
  (3, 'USD', 0, 0),
  (3, 'XYZ', 3, 0),

  -- Market buyer: has USD, no base asset
  (4, 'USD', 1000, 0),
  (4, 'XYZ', 0, 0)
ON CONFLICT (userId, asset) DO UPDATE SET
  available = EXCLUDED.available,
  reserved = EXCLUDED.reserved;
