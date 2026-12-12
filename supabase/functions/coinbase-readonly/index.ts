import { generateJwt } from "npm:@coinbase/cdp-sdk@1.64.1/auth";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Supabase function environment is incomplete.");
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});
const encoder = new TextEncoder();
const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

class RequestError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function response(body: unknown, status: number, origin: string | null): Response {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin"
  });

  if (origin && allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }

  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function base64Decode(value: string): ArrayBuffer {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function encryptionKeyBytes(): ArrayBuffer {
  const value = Deno.env.get("COINBASE_ENCRYPTION_KEY");
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new RequestError("The Coinbase credential encryption key is not configured.", 503);
  }
  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes.buffer;
}

async function encryptSecret(secret: string): Promise<{ ciphertext: string; iv: string }> {
  const key = await crypto.subtle.importKey("raw", encryptionKeyBytes(), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(secret));
  return { ciphertext: base64Encode(new Uint8Array(ciphertext)), iv: base64Encode(iv) };
}

async function decryptSecret(ciphertext: string, iv: string): Promise<string> {
  try {
    const key = await crypto.subtle.importKey("raw", encryptionKeyBytes(), "AES-GCM", false, ["decrypt"]);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64Decode(iv) },
      key,
      base64Decode(ciphertext)
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    throw new RequestError("Could not decrypt this Coinbase connection. Reconnect it or restore its encryption key.", 503);
  }
}

function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new RequestError("Coinbase returned an unexpected response.", 502);
  }
  return value as Record<string, unknown>;
}

function textValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function decimalValue(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new RequestError("Coinbase returned an invalid account balance.", 502);
  }
  const decimal = String(value);
  if (!/^\d+(\.\d+)?$/.test(decimal)) {
    throw new RequestError("Coinbase returned an invalid account balance.", 502);
  }
  return decimal;
}

function coinbaseError(status: number): RequestError {
  if (status === 401 || status === 403) {
    return new RequestError("Coinbase rejected this key. Check its ID and confirm it has View-only permission.", 400);
  }
  if (status === 429) {
    return new RequestError("Coinbase rate limit reached. Wait before refreshing.", 429);
  }
  if (status >= 500) {
    return new RequestError("Coinbase is temporarily unavailable. Try again shortly.", 502);
  }
  return new RequestError("Coinbase could not return this data. Check the key's account access.", 400);
}

async function coinbaseGet(
  apiKeyId: string,
  apiKeySecret: string,
  path: string,
  query: string
): Promise<Record<string, unknown>> {
  const token = await generateJwt({
    apiKeyId,
    apiKeySecret,
    requestMethod: "GET",
    requestHost: "api.coinbase.com",
    requestPath: path,
    expiresIn: 120
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const result = await fetch(`https://api.coinbase.com${path}${query}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: controller.signal
    });
    if (!result.ok) throw coinbaseError(result.status);
    return objectValue(await result.json());
  } catch (error) {
    if (error instanceof RequestError) throw error;
    if (controller.signal.aborted) {
      throw new RequestError("Coinbase took too long to respond. Try again.", 504);
    }
    throw new RequestError("Could not reach Coinbase. Try again shortly.", 502);
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeAccounts(payload: Record<string, unknown>): Array<Record<string, string>> {
  if (!Array.isArray(payload.accounts)) {
    throw new RequestError("Coinbase returned an invalid accounts list.", 502);
  }

  return payload.accounts.slice(0, 250).map((value) => {
    const account = objectValue(value);
    const available = objectValue(account.available_balance);
    const hold = account.hold ? objectValue(account.hold) : {};
    return {
      name: textValue(account.name, "Coinbase account"),
      currency: textValue(account.currency, "UNKNOWN"),
      availableBalance: decimalValue(available.value),
      holdBalance: hold.value === undefined ? "0" : decimalValue(hold.value)
    };
  });
}

function normalizeFills(payload: Record<string, unknown>): Array<Record<string, string>> {
  if (!Array.isArray(payload.fills)) {
    throw new RequestError("Coinbase returned an invalid trade history.", 502);
  }

  return payload.fills.slice(0, 100).map((value) => {
    const fill = objectValue(value);
    return {
      id: textValue(fill.entry_id),
      productId: textValue(fill.product_id),
      side: textValue(fill.side),
      size: textValue(fill.size),
      price: textValue(fill.price),
      commission: textValue(fill.commission),
      tradeTime: textValue(fill.trade_time),
      tradeType: textValue(fill.trade_type)
    };
  });
}

async function getSnapshot(apiKeyId: string, apiKeySecret: string): Promise<Record<string, unknown>> {
  const accountsPayload = await coinbaseGet(
    apiKeyId,
    apiKeySecret,
    "/api/v3/brokerage/accounts",
    "?limit=250"
  );
  const accounts = normalizeAccounts(accountsPayload);
  let fills: Array<Record<string, string>> = [];
  let activityWarning: string | null = null;

  try {
    const fillsPayload = await coinbaseGet(
      apiKeyId,
      apiKeySecret,
      "/api/v3/brokerage/orders/historical/fills",
      "?limit=100"
    );
    if (fillsPayload.proof_token_required === true) {
      activityWarning = "Coinbase requires an additional security check before it will share trade history.";
    } else {
      fills = normalizeFills(fillsPayload);
    }
  } catch (error) {
    activityWarning = error instanceof RequestError
      ? error.message
      : "Coinbase trade history is temporarily unavailable.";
  }

  return { connected: true, accounts, fills, activityWarning, updatedAt: new Date().toISOString() };
}

async function loadCredentials(userId: string): Promise<{ apiKeyId: string; apiKeySecret: string } | null> {
  const { data, error } = await admin
    .from("coinbase_connections")
    .select("api_key_id, secret_ciphertext, secret_iv")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new RequestError("Could not load the saved Coinbase connection.", 503);
  if (!data) return null;

  return {
    apiKeyId: data.api_key_id,
    apiKeySecret: await decryptSecret(data.secret_ciphertext, data.secret_iv)
  };
}

function normalizePrivateKey(value: unknown): string {
  if (typeof value !== "string") {
    throw new RequestError("Enter the private key from your Coinbase API key.");
  }
  const secret = value.replace(/\\n/g, "\n").trim();
  if (secret.length < 20 || secret.length > 8192) {
    throw new RequestError("The Coinbase private key is empty or too long.");
  }
  return secret;
}

function validateKeyId(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 256 ||
    !/^organizations\/[^/]+\/apiKeys\/[^/]+$/.test(value)
  ) {
    throw new RequestError("Enter the Coinbase CDP API key name in organizations/.../apiKeys/... format.");
  }
  return value;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (origin && allowedOrigins.length === 0) {
    return response({ error: "The allowed website origins are not configured." }, 503, null);
  }
  if (origin && !allowedOrigins.includes(origin)) {
    return response({ error: "This site is not allowed to use the Coinbase connection." }, 403, null);
  }

  if (request.method === "OPTIONS") return response({}, 204, origin);
  if (request.method !== "POST") return response({ error: "Use POST for this endpoint." }, 405, origin);

  const authorization = request.headers.get("Authorization");
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return response({ error: "Sign in before connecting Coinbase." }, 401, origin);

  let userId: string;
  try {
    const { data, error } = await admin.auth.getUser(accessToken);
    if (error || !data.user) return response({ error: "Your session expired. Sign in again." }, 401, origin);
    userId = data.user.id;
  } catch {
    return response({ error: "Could not verify your session. Try signing in again." }, 503, origin);
  }

  try {
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 12_000) throw new RequestError("Request is too large.", 413);
    const rawBody = await request.text();
    if (rawBody.length > 12_000) throw new RequestError("Request is too large.", 413);
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      throw new RequestError("Request body must be valid JSON.");
    }
    const body = objectValue(parsedBody);
    const action = body.action;

    if (action === "connect") {
      const apiKeyId = validateKeyId(body.apiKeyId);
      const apiKeySecret = normalizePrivateKey(body.privateKey);
      const snapshot = await getSnapshot(apiKeyId, apiKeySecret);
      const encrypted = await encryptSecret(apiKeySecret);
      const { error } = await admin.from("coinbase_connections").upsert({
        user_id: userId,
        api_key_id: apiKeyId,
        secret_ciphertext: encrypted.ciphertext,
        secret_iv: encrypted.iv,
        updated_at: new Date().toISOString()
      }, { onConflict: "user_id" });
      if (error) throw new RequestError("Could not securely save the Coinbase connection.", 503);
      return response(snapshot, 200, origin);
    }

    if (action === "disconnect") {
      const { error } = await admin
        .from("coinbase_connections")
        .delete()
        .eq("user_id", userId);
      if (error) throw new RequestError("Could not remove the Coinbase connection.", 503);
      return response({ connected: false }, 200, origin);
    }

    if (action === "sync") {
      const credentials = await loadCredentials(userId);
      if (!credentials) return response({ connected: false }, 200, origin);
      return response(await getSnapshot(credentials.apiKeyId, credentials.apiKeySecret), 200, origin);
    }

    throw new RequestError("Unknown Coinbase action.");
  } catch (error) {
    if (error instanceof RequestError) return response({ error: error.message }, error.status, origin);
    return response({ error: "Coinbase request failed. Try again or check the function setup." }, 500, origin);
  }
});
