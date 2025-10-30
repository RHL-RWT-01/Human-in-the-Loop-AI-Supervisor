import axios from "axios";
import { CONFIG } from "./config.js";
import { KnowledgeBase } from "./knowledge.js";
import { log } from "./utils/logger.js";
import type { AgentResponse } from "./types.js";

const kb = new KnowledgeBase([
  { question: "what are your hours", answer: "We’re open from 9 AM to 7 PM, Monday to Saturday." },
  { question: "what services do you offer", answer: "We offer haircuts, styling, coloring, and manicures." }
]);

async function askBackend(callerId: string, question: string): Promise<AgentResponse> {
  const resp = await axios.post(`${CONFIG.BACKEND_URL}/agent/call`, { callerId, question });
  return resp.data;
}

async function handleCall(callerId: string, question: string) {
  log.info(`Caller ${callerId} asks: "${question}"`);
  
  // Try local knowledge first
  const localAnswer = kb.findAnswer(question);
  if (localAnswer) {
    log.success(`Agent answered locally: ${localAnswer}`);
    return;
  }

  // Call backend
  try {
    const resp = await askBackend(callerId, question);
    if (resp.status === "answered" && resp.answer) {
      log.success(`Agent answered via backend: ${resp.answer}`);
    } else if (resp.status === "escalated") {
      log.warn(`Agent escalated to supervisor. Request ID: ${resp.requestId}`);
      log.info(resp.message || "Let me check with my supervisor...");
    }
  } catch (err: any) {
    log.error(`Backend error: ${err.message}`);
  }
}

// Optional: poll KB updates periodically (simulate AI learning)
async function refreshKnowledge() {
  try {
    const resp = await axios.get(`${CONFIG.BACKEND_URL}/kb`);
    const data = resp.data;
    for (const item of data) {
      kb.addEntry(item.question, item.answer);
    }
    log.info("Knowledge base refreshed from backend.");
  } catch (err: any) {
    log.error("Failed to fetch KB: " + err.message);
  }
}

async function main() {
  log.info("🤖 Agent initialized with fake salon prompt");
  kb.printAll();

  await handleCall("caller_1", "What are your hours?");
  await handleCall("caller_2", "Do you offer eyebrow threading?");
  await handleCall("caller_3", "How much for balayage?");
  
  // After supervisor answers, you can call refreshKnowledge() to update
  // await refreshKnowledge();
}

main();
