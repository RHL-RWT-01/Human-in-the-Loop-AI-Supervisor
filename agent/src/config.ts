export const CONFIG = {
  BACKEND_URL: process.env.BACKEND_URL || "http://localhost:4000",
  BUSINESS_INFO: `
Welcome to Shine Salon!
We offer haircuts, styling, coloring, and manicures.
Open 9AM–7PM, Monday to Saturday.
`,
  // LiveKit Configuration
  LIVEKIT_URL: process.env.LIVEKIT_URL || "ws://localhost:7880",
  LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY || "devkey",
  LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET || "secret",

  // Telephony Configuration
  PHONE_NUMBER: process.env.PHONE_NUMBER || "",
  SIP_TRUNK_ID: process.env.SIP_TRUNK_ID || "",
  SIP_TRUNK_ADDRESS: process.env.SIP_TRUNK_ADDRESS || "",
  SIP_TRUNK_USERNAME: process.env.SIP_TRUNK_USERNAME || "",
  SIP_TRUNK_PASSWORD: process.env.SIP_TRUNK_PASSWORD || "",

  // Twilio Configuration
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || "",
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || "",
  TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER || "",
  TWILIO_WEBHOOK_URL: process.env.TWILIO_WEBHOOK_URL || "",

  // OpenAI Configuration (optional, for AI enhancements)
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || "",

  // Escalation Settings
  ESCALATION_TIMEOUT_MS: parseInt(process.env.ESCALATION_TIMEOUT_MS || "300000"), // 5 minutes
  MAX_SUPERVISOR_CONCURRENT: parseInt(process.env.MAX_SUPERVISOR_CONCURRENT || "5"),
};

