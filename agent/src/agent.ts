import axios from "axios";
import { CONFIG } from "./config.js";
import { KnowledgeBase } from "./knowledge.js";
import { log } from "./utils/logger.js";
import { SupervisorService } from "./services/supervisor.js";
import { CustomerService } from "./services/customer.js";
import { EscalationManager } from "./services/escalation.js";
import { TelephonyService } from "./services/telephony.js";
import { VoiceAgent } from "./services/voice-agent.js";
import type { AgentResponse } from "./types.js";

const kb = new KnowledgeBase([
  { question: "what are your hours", answer: "We're open from 9 AM to 7 PM, Monday to Saturday." },
  { question: "what services do you offer", answer: "We offer haircuts, styling, coloring, and manicures." }
]);

// Initialize Human-in-the-Loop services
const supervisorService = new SupervisorService();
const customerService = new CustomerService();
const escalationManager = new EscalationManager(supervisorService, customerService, kb);

// Initialize Telephony services
const telephonyService = new TelephonyService();
const voiceAgent = new VoiceAgent(telephonyService, escalationManager, kb);

async function askBackend(callerId: string, question: string): Promise<AgentResponse> {
  const resp = await axios.post(`${CONFIG.BACKEND_URL}/agent/call`, { callerId, question });
  return resp.data;
}

async function handleCall(callerId: string, question: string, customerName?: string) {
  log.info(`Caller ${callerId} asks: "${question}"`);

  // Try local knowledge first
  const localAnswer = kb.findAnswer(question);
  if (localAnswer) {
    log.success(`Agent answered locally: ${localAnswer}`);
    return;
  }

  // If not in local KB, escalate to human supervisor
  log.warn(`❓ No local answer found. Escalating to human supervisor...`);

  try {
    // Create customer session
    await customerService.createCustomerRoom(callerId, customerName);

    // Create escalation
    const escalation = await escalationManager.createEscalation(
      callerId,
      customerName,
      question,
      "Customer inquiry via AI agent"
    );

    log.info(`Escalation created with ID: ${escalation.id}`);

    // In a real system, the supervisor would respond via LiveKit
    // For demo, we'll simulate a supervisor response after a delay
    // simulateSupervisorResponse(escalation.id);

  } catch (err: any) {
    log.error(`Escalation error: ${err.message}`);
  }
}

// Simulate supervisor response (for testing without real LiveKit connection)
function simulateSupervisorResponse(escalationId: string) {
  setTimeout(async () => {
    const responses = {
      threading: "Yes, we offer eyebrow threading! It's $15 and takes about 15 minutes. Would you like to book an appointment?",
      balayage: "Our balayage service starts at $150 depending on hair length. It includes a consultation, color application, and styling. The process typically takes 2-3 hours.",
      default: "Let me connect you with our receptionist for detailed information about this service."
    };

    const escalation = escalationManager.getEscalation(escalationId);
    if (escalation) {
      const question = escalation.question.toLowerCase();
      let response = responses.default;

      if (question.includes("threading")) {
        response = responses.threading;
      } else if (question.includes("balayage")) {
        response = responses.balayage;
      }

      await escalationManager.handleSupervisorResponse(
        escalationId,
        escalation.supervisorId || "supervisor_1",
        response
      );
    }
  }, 3000); // Simulate 3 second supervisor response time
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

// Export for use in other modules
export {
  kb,
  supervisorService,
  customerService,
  escalationManager,
  telephonyService,
  voiceAgent,
  handleCall,
  refreshKnowledge,
  simulateSupervisorResponse,
};

async function main() {
  log.info("🤖 Agent initialized with Human-in-the-Loop system");
  log.info("📚 Initial Knowledge Base:");
  kb.printAll();

  // Register a demo supervisor
  const supervisorRoomName = await supervisorService.createSupervisorRoom("supervisor_1");
  supervisorService.registerSupervisor("supervisor_1", supervisorRoomName);
  log.success("✅ Supervisor registered and ready");

  await handleCall("caller_1", "What are your hours?");
  await handleCall("caller_2", "Do you offer eyebrow threading?", "Jane Doe");

  // Simulate supervisor response for the escalated question
  const escalations = escalationManager.getPendingEscalations();
  if (escalations.length > 0 && escalations[0]) {
    simulateSupervisorResponse(escalations[0].id);
  }

  // Wait a bit for the supervisor response to process
  await new Promise(resolve => setTimeout(resolve, 5000));

  // Show stats
  log.info("📊 Escalation Statistics:");
  console.log(escalationManager.getStats());

  // Now try the same question again - should be answered from KB
  log.info("\n🔄 Testing knowledge base update...");
  await handleCall("caller_3", "Do you offer eyebrow threading?", "John Smith");
}

// Only run main if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

