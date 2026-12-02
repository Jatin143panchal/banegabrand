export interface WhatsAppTemplate {
  id: string;
  name: string;
  body: string;
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: "intro",
    name: "Intro & Brand Pitch",
    body: "Namaste {{name}} ji, main {{sender}} bol raha hoon BanegaBrand se. Aapne {{lead_type}} brand launch ke liye enquiry ki thi — kya hum 2 minute call par discuss kar sakte hain?",
  },
  {
    id: "missed_call",
    name: "Missed Call Follow-up",
    body: "Hi {{name}} ji, BanegaBrand se {{sender}} here. Maine aapko abhi call kiya tha regarding {{company}} brand setup. Jab free hon, please call back ya message karein!",
  },
  {
    id: "meeting",
    name: "Meeting Confirmation",
    body: "Hi {{name}} ji, aapki BanegaBrand consultation meeting confirm ho gayi hai. Koi bhi specific product idea ya reference ho to yahan share kar sakte hain.",
  },
  {
    id: "proposal",
    name: "Catalog & Pricing Follow-up",
    body: "Hi {{name}} ji, humne {{company}} ke liye pricing & brand launch details share ki thi. Batayein aapko kaunsa package best laga, aage ka process start karte hain!",
  },
];

export interface TemplateVars {
  name?: string | null;
  company?: string | null;
  sender?: string | null;
  lead_type?: string | null;
}

export function fillWhatsAppTemplate(body: string, vars: TemplateVars): string {
  const safeName = (vars.name || "there").trim();
  const safeCompany = (vars.company || "your brand").trim();
  const safeSender = (vars.sender || "BanegaBrand Team").trim();
  const safeType = (vars.lead_type || "custom").trim();

  return body
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*company\s*\}\}/gi, safeCompany)
    .replace(/\{\{\s*sender\s*\}\}/gi, safeSender)
    .replace(/\{\{\s*lead_type\s*\}\}/gi, safeType);
}

export function normalizeWhatsAppDigits(phone: string | null | undefined): string {
  const digits = (phone || "").replace(/[^0-9]/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message?: string): string | null {
  const digits = normalizeWhatsAppDigits(phone);
  if (!digits) return null;
  const base = `https://wa.me/${digits}`;
  if (!message?.trim()) return base;
  return `${base}?text=${encodeURIComponent(message.trim())}`;
}

