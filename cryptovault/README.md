# CryptoVault Coinbase read-only connection

CryptoVault can show each signed-in user's Coinbase Advanced Trade balances and up to 100 recent trade fills. It does not place orders, transfer funds, or access seed phrases. Demo trading remains separate and simulated.

## One-time Supabase setup

1. In the Supabase SQL Editor for the existing project, run [`supabase/migrations/20261212163000_coinbase_connections.sql`](../supabase/migrations/20261212163000_coinbase_connections.sql).
2. In **Project Settings → Edge Functions → Secrets**, set:
   - `COINBASE_ENCRYPTION_KEY`: 64 hexadecimal characters generated from 32 random bytes. Keep this value; existing connections cannot be decrypted if it is lost or changed.
   - `APP_ALLOWED_ORIGINS`: comma-separated exact origins for the deployed site, such as `https://your-site.example` (no trailing slash).
   Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions automatically.
3. In the GitHub repository settings, add Actions secrets:
   - `SUPABASE_ACCESS_TOKEN`
   - `SUPABASE_PROJECT_ID` (the project's reference)
4. The `Deploy Coinbase read-only function` workflow deploys the Edge Function on pushes to `main` that change its source. It can also be run manually from the Actions tab.

Generate the encryption key locally in PowerShell; do not commit it or send it in chat:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
([BitConverter]::ToString($bytes)).Replace("-", "").ToLower()
```

## Connect a Coinbase account

Each user creates a Coinbase Developer Platform API key for Advanced Trade with **View** permission only. Do not grant trade or transfer permissions. The connection form sends the key name and private key to the authenticated Edge Function over HTTPS. The function verifies the key, encrypts the private key with AES-256-GCM using `COINBASE_ENCRYPTION_KEY`, and stores only ciphertext in the database. The private key is never written to browser storage or returned to the browser.

The function reads account balances and trade fills from Coinbase. Balances remain in their native currencies; this integration does not estimate USD portfolio value. Coinbase may require an additional security proof for some trade-history requests, in which case the app shows balances and explains that fills were unavailable. Deposits, withdrawals, and transfers are not part of this first read-only integration.

Disconnecting deletes the encrypted key from this app; it does not revoke the API key at Coinbase. Revoke the key in Coinbase separately if it should no longer be valid.

The credential encryption key is a recovery dependency: keep a secure backup outside GitHub. If it is lost, users must disconnect and reconnect their Coinbase accounts with a newly generated key.
