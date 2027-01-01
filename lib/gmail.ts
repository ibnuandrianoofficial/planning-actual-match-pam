import { z } from "zod";

const settings = z.object({
  from: z.string().email(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  refreshToken: z.string().min(1),
});

function configuration() {
  return settings.safeParse({
    from: process.env.GMAIL_FROM,
    clientId: process.env.GMAIL_CLIENT_ID,
    clientSecret: process.env.GMAIL_CLIENT_SECRET,
    refreshToken: process.env.GMAIL_REFRESH_TOKEN,
  });
}

export function gmailConfigured() {
  return configuration().success;
}

export async function sendResetOtp(recipient: string, code: string, minutes: number) {
  const config = configuration();
  if (!config.success) throw new Error("Konfigurasi Gmail belum lengkap.");
  const { from, clientId, clientSecret, refreshToken } = config.data;
  const to = z.string().email().parse(recipient);
  const token = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!token.ok) throw new Error("Otorisasi pengirim Gmail gagal.");
  const { access_token: accessToken } = z.object({ access_token: z.string().min(1) }).parse(await token.json());
  const raw = Buffer.from([
    `From: PT Adis Dimension Footwear <${from}>`,
    `To: ${to}`,
    "Subject: Kode reset kata sandi Warehouse Scanner",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    `Kode OTP Anda: ${code}`,
    `Kode berlaku selama ${minutes} menit dan hanya dapat digunakan sekali.`,
    "Jika Anda tidak meminta reset kata sandi, abaikan email ini.",
  ].join("\r\n"), "utf8").toString("base64url");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Gmail tidak dapat mengirim kode reset.");
}
