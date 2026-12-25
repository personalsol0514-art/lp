type LockStatement = { bind(...values: (string | number)[]): LockStatement; run(): Promise<{ meta: { changes: number } }> };
type Env = {
  BLOG_DB?: { prepare(sql: string): LockStatement };
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?: string;
  GOOGLE_CALENDAR_ID?: string;
  RESEND_API_KEY?: string;
  RESERVE_FROM_EMAIL?: string;
  RESERVE_TO_EMAIL?: string;
};

type ReservePayload = {
  name?: string;
  email?: string;
  phone?: string;
  selectedDate?: string;
  slotStartIso?: string;
  slotEndIso?: string;
  note?: string;
};

const TIME_ZONE = "Asia/Tokyo";
class SlotUnavailableError extends Error {}

function validSlot(date: string, start: string, end: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const a = Date.parse(start), b = Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= Date.now() || b - a !== 3600000) return false;
  for (let h = 11; h < 20; h++) {
    const expected = Date.parse(date + "T" + String(h).padStart(2, "0") + ":00:00+09:00");
    if (a === expected && new Date(a + 9 * 3600000).toISOString().slice(0, 10) === date) return true;
  }
  return false;
}

const DEFAULT_RESERVE_FROM_EMAIL = "send@natural-fitness-gym.jp";

function isBlank(value: string | undefined) {
  return !value || value.trim().length === 0;
}

function normalizeEmail(value: string | undefined) {
  return value?.trim().toLowerCase() ?? "";
}

function escapeHtml(str: string) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getCalendarId(env: Env) {
  return env.GOOGLE_CALENDAR_ID || "personal.sol0514@gmail.com";
}

function base64UrlEncode(input: string | ArrayBuffer) {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem: string) {
  const normalized = pem.replace(/\\n/g, "\n");
  const base64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getServiceAccountAccessToken(env: Env) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
    throw new Error(
      "Googleサービスアカウント設定が不足しています。GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY を設定してください。",
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    scope: "https://www.googleapis.com/auth/calendar",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const unsignedToken = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(
    JSON.stringify(claim),
  )}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsignedToken),
  );
  const assertion = `${unsignedToken}.${base64UrlEncode(signature)}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Googleサービスアカウントtoken取得失敗: ${response.status} ${detail}`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Googleサービスアカウントtoken取得結果にaccess_tokenがありません。");
  }

  return data.access_token;
}

function formatReservationMailDateTime(
  selectedDate: string,
  slotStartIso: string,
  slotEndIso: string,
): { date: string; time: string } {
  const parts = selectedDate.split("-").map((p) => parseInt(p, 10));
  const [y, m, d] = parts;
  if (
    parts.length !== 3 ||
    Number.isNaN(y) ||
    Number.isNaN(m) ||
    Number.isNaN(d)
  ) {
    return {
      date: selectedDate,
      time: `${slotStartIso} - ${slotEndIso}`,
    };
  }

  const date = `${y}年${m}月${d}日`;
  const start = new Date(slotStartIso);
  const end = new Date(slotEndIso);
  const tf = new Intl.DateTimeFormat("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  });
  const time = `${tf.format(start)}〜${tf.format(end)}`;
  return { date, time };
}

async function getGoogleAccessToken(env: Env) {
  if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
    return getServiceAccountAccessToken(env);
  }

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN) {
    throw new Error(
      "Google連携設定が不足しています。サービスアカウントまたはOAuth refresh tokenの設定をしてください。",
    );
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google token取得失敗: ${response.status} ${detail}`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Google token取得結果にaccess_tokenがありません。");
  }
  return data.access_token;
}

async function createCalendarReservation(
  env: Env,
  params: {
    name: string;
    email: string;
    phone: string;
    note: string;
    slotStartIso: string;
    slotEndIso: string;
  },
) {
  console.log("GOOGLE_CLIENT_ID exists:", !!env.GOOGLE_CLIENT_ID);
  console.log("GOOGLE_CLIENT_SECRET exists:", !!env.GOOGLE_CLIENT_SECRET);
  console.log("GOOGLE_REFRESH_TOKEN exists:", !!env.GOOGLE_REFRESH_TOKEN);
  console.log("GOOGLE_SERVICE_ACCOUNT_EMAIL exists:", !!env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  console.log(
    "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY exists:",
    !!env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
  );
  console.log("GOOGLE_CALENDAR_ID:", env.GOOGLE_CALENDAR_ID);

  const accessToken = await getGoogleAccessToken(env);
  const calendarId = getCalendarId(env);
  const busyResponse = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: params.slotStartIso, timeMax: params.slotEndIso, timeZone: TIME_ZONE, items: [{ id: calendarId }] }),
  });
  if (!busyResponse.ok) throw new Error("空き状況を確認できませんでした。");
  const data = await busyResponse.json() as { calendars?: Record<string, { busy?: unknown[]; errors?: unknown[] }> };
  const calendar = data.calendars?.[calendarId];
  if (!calendar || calendar.errors?.length || !Array.isArray(calendar.busy)) throw new Error("空き状況を確認できませんでした。");
  if (calendar.busy.length || Date.parse(params.slotStartIso) <= Date.now()) throw new SlotUnavailableError("その時間枠は予約できなくなりました。別の日時をお選びください。");
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(getCalendarId(env))}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: `【体験予約】${params.name}`,
        description: `メール: ${params.email}\n電話番号: ${params.phone}\n相談内容: ${params.note || "未入力"}`,
        start: { dateTime: params.slotStartIso, timeZone: TIME_ZONE },
        end: { dateTime: params.slotEndIso, timeZone: TIME_ZONE },
      }),
    },
  );

  if (response.status === 409) throw new SlotUnavailableError("その時間枠は予約できなくなりました。別の日時をお選びください。");
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google calendar登録失敗: ${response.status} ${detail}`);
  }
}

async function sendEmail(
  env: Env,
  params: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
  },
) {
  const fromEmail = env.RESERVE_FROM_EMAIL || DEFAULT_RESERVE_FROM_EMAIL;
  const toEmail = params.to.trim();

  if (!env.RESEND_API_KEY) {
    throw new Error(
      "メール送信設定が未完了です。RESEND_API_KEY を設定してください。",
    );
  }

  if (!toEmail) {
    throw new Error("メール送信先が空です。");
  }

  if (normalizeEmail(toEmail) === normalizeEmail(fromEmail)) {
    throw new Error(
      `送信元専用アドレス ${fromEmail} は受信先として使用できません。`,
    );
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: params.subject,
      text: params.text,
      html: params.html,
      ...(params.replyTo?.trim() ? { reply_to: params.replyTo.trim() } : {}),
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Resend送信失敗: ${response.status} ${detail}`);
  }
}

export async function onRequestPost(context: {
  request: Request;
  env: Env;
}) {
  console.log("reserve function called");
  console.log("reserve API called");

  try {
    const body = (await context.request.json()) as ReservePayload;
    const name = body.name?.trim() ?? "";
    const email = body.email?.trim() ?? "";
    const phone = body.phone?.trim() ?? "";
    const selectedDate = body.selectedDate?.trim() ?? "";
    const slotStartIso = body.slotStartIso?.trim() ?? "";
    const slotEndIso = body.slotEndIso?.trim() ?? "";
    const note = body.note?.trim() ?? "";

    if (
      isBlank(name) ||
      (isBlank(email) && isBlank(phone)) ||
      isBlank(selectedDate) ||
      isBlank(slotStartIso) ||
      isBlank(slotEndIso)
    ) {
      console.log("reserve API response:", { status: 400, message: "必須項目不足" });
      return Response.json(
        {
          success: false,
          message: "お名前・電話番号またはメールアドレス・予約日時は必須です。",
        },
        { status: 400 },
      );
    }

    if (!validSlot(selectedDate, slotStartIso, slotEndIso)) {
      return Response.json({ success: false, message: "予約日時が正しくありません。空き枠を選び直してください。" }, { status: 400 });
    }
    const db = context.env.BLOG_DB;
    if (!db) throw new Error("予約ロックが利用できません。");
    const slotKey = String(Date.parse(slotStartIso));
    const lockToken = crypto.randomUUID();
    const now = Date.now();
    await db.prepare("CREATE TABLE IF NOT EXISTS reservation_locks (slot TEXT PRIMARY KEY, token TEXT NOT NULL, expires INTEGER NOT NULL)").run();
    const lock = await db.prepare("INSERT INTO reservation_locks(slot, token, expires) VALUES (?, ?, ?) ON CONFLICT(slot) DO UPDATE SET token=excluded.token, expires=excluded.expires WHERE reservation_locks.expires < ?").bind(slotKey, lockToken, now+120000, now).run();
    if (!lock.meta.changes) throw new SlotUnavailableError("予約処理中です。別の日時をお選びください。");
    try {
      await createCalendarReservation(context.env, { name, email, phone, note, slotStartIso, slotEndIso });
    } finally {
      try { await db.prepare("DELETE FROM reservation_locks WHERE slot=? AND token=?").bind(slotKey, lockToken).run(); }
      catch (error) { console.error("予約ロック解除失敗", error); }
    }

    const adminTextBody = `体験予約フォームから新規送信がありました。

お名前: ${name}
メールアドレス: ${email}
電話番号: ${phone}
予約日: ${selectedDate}
予約時間: ${slotStartIso} - ${slotEndIso}

相談内容:
${note || "未入力"}
`;

    if (context.env.RESERVE_TO_EMAIL) {
      try {
        await sendEmail(context.env, {
          to: context.env.RESERVE_TO_EMAIL,
          subject: `【体験予約】${name}さんからのお問い合わせ`,
          text: adminTextBody,
          replyTo: email || undefined,
        });
        console.log("管理者通知メール送信成功:", {
          to: context.env.RESERVE_TO_EMAIL,
        });
      } catch (adminMailError) {
        console.error("管理者通知メール送信に失敗しました:", adminMailError);
      }
    } else {
      console.error("管理者通知メール送信に失敗しました: RESERVE_TO_EMAIL が未設定です。");
    }

    const { date, time } = formatReservationMailDateTime(
      selectedDate,
      slotStartIso,
      slotEndIso,
    );
    const customerSubject =
      "【予約完了】ご予約ありがとうございます｜NATURAL FITNESS";
    const customerText = `${name}様

この度は「NATURAL FITNESS」へのご予約ありがとうございます。
以下の内容でご予約を承りました。

――――――――――――――――
■ ご予約内容

・日時：${date} ${time}
・お名前：${name}

――――――――――――――――

■ 店舗情報
https://share.google/hpcGLzlxCvXok9nZE

■ 駐車場
https://share.google/mGZNxrMdQfTS8wx2b

■ 持ち物
ウェア・室内シューズは無料レンタルできます。ご自身のものをご持参いただいても構いません。

当日はお時間の5分前を目安にお越しください。

※ご予約の変更・キャンセルは事前にご連絡ください。
※お問い合わせ先：090-1819-5050

それではお会いできることを楽しみにしております。

――――――――――――――――
NATURAL FITNESS`;
    const customerHtml = `
      <div style="font-family: sans-serif; line-height: 1.8; color: #222;">
        <p>${escapeHtml(name)}様</p>
        <p>この度は「NATURAL FITNESS」へのご予約ありがとうございます。<br />以下の内容でご予約を承りました。</p>
        <div style="padding: 16px; border: 1px solid #ddd; border-radius: 8px; margin: 16px 0;">
          <p style="margin: 0 0 8px;"><strong>■ ご予約内容</strong></p>
          <p style="margin: 0;">・日時：${escapeHtml(date)} ${escapeHtml(time)}</p>
          <p style="margin: 0;">・お名前：${escapeHtml(name)}</p>
        </div>
        <p><strong>■ 店舗情報</strong><br /><a href="https://share.google/hpcGLzlxCvXok9nZE">店舗はこちら</a></p>
        <p><strong>■ 駐車場</strong><br /><a href="https://share.google/mGZNxrMdQfTS8wx2b">駐車場はこちら</a></p>
        <p><strong>■ 持ち物</strong><br />ウェア・室内シューズは無料レンタルできます。ご自身のものをご持参いただいても構いません。</p>
        <p>当日はお時間の5分前を目安にお越しください。<br />※ご予約の変更・キャンセルは事前にご連絡ください。<br />※お問い合わせ先：<a href="tel:09018195050">090-1819-5050</a></p>
        <p>それではお会いできることを楽しみにしております。</p>
        <hr style="border: none; border-top: 1px solid #ddd; margin: 24px 0;" />
        <p>NATURAL FITNESS</p>
      </div>
    `;

    if (email) {
      try {
        await sendEmail(context.env, {
          to: email,
          subject: customerSubject,
          text: customerText,
          html: customerHtml,
          replyTo: context.env.RESERVE_TO_EMAIL,
        });
        console.log("予約者確認メール送信成功:", { to: email });
      } catch (customerMailError) {
        console.error("予約者への確認メール送信に失敗しました:", customerMailError);
      }
    }

    console.log("reserve API response:", { status: 200, message: "送信に成功しました。" });
    return Response.json({ success: true, message: "送信に成功しました。" });
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      return Response.json({ success: false, message: error.message }, { status: 409 });
    }
    console.error("reserve API error:", error);
    const message =
      "予約処理に失敗しました。時間をおいて再度お試しください。";
    console.log("reserve API response:", { status: 500, message });
    return Response.json({ success: false, message }, { status: 500 });
  }
}
