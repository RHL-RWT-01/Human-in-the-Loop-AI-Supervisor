import dotenv from 'dotenv';
import { log } from './utils/logger.js';
import {
    kb,
    supervisorService,
    customerService,
    escalationManager,
    telephonyService,
    voiceAgent,
    handleCall,
    simulateSupervisorResponse
} from './agent.js';
import { CONFIG } from './config.js';

dotenv.config();

/**
 * Human-in-the-Loop AI Supervisor System with Telephony
 * 
 * This system demonstrates a complete workflow where:
 * 1. AI agent tries to answer questions from its knowledge base
 * 2. If it doesn't know the answer, it escalates to a human supervisor via LiveKit
 * 3. Supervisor provides the answer through LiveKit rooms
 * 4. Customer receives follow-up with the answer
 * 5. Knowledge base is automatically updated with the new information
 * 6. Telephony integration allows phone calls with voice AI
 * 
 * Features:
 * - Real-time communication via LiveKit
 * - Automatic knowledge base updates
 * - Customer follow-up system
 * - Escalation tracking and statistics
 * - Phone call handling with voice AI
 * - SIP trunk integration
 */

async function initializeSystem() {
    log.info("🚀 Initializing Human-in-the-Loop AI Supervisor System...\n");

    // Display system information
    log.info("📋 System Components:");
    log.info("  ✓ Knowledge Base");
    log.info("  ✓ Supervisor Service (LiveKit)");
    log.info("  ✓ Customer Service (LiveKit)");
    log.info("  ✓ Escalation Manager");
    log.info("  ✓ Telephony Service");
    log.info("  ✓ Voice AI Agent\n");

    // Display initial knowledge base
    log.info("📚 Initial Knowledge Base:");
    kb.printAll();
    console.log();

    // Setup telephony
    if (CONFIG.PHONE_NUMBER) {
        log.info("📞 Telephony Configuration:");
        await telephonyService.setupPhoneNumber(CONFIG.PHONE_NUMBER);

        if (CONFIG.SIP_TRUNK_ID || CONFIG.SIP_TRUNK_ADDRESS) {
            await telephonyService.configureSIPTrunk({
                trunkId: CONFIG.SIP_TRUNK_ID,
                address: CONFIG.SIP_TRUNK_ADDRESS,
                username: CONFIG.SIP_TRUNK_USERNAME,
                password: CONFIG.SIP_TRUNK_PASSWORD,
            });
        }
        console.log();
    } else {
        log.info("📞 No phone number configured (set PHONE_NUMBER in .env for telephony)\n");
    }

    // Register a demo supervisor
    try {
        const supervisorRoomName = await supervisorService.createSupervisorRoom("supervisor_1");
        supervisorService.registerSupervisor("supervisor_1", supervisorRoomName);
        log.success("✅ Supervisor 'supervisor_1' registered and ready\n");
    } catch (error: any) {
        log.warn(`⚠️  Could not connect to LiveKit server: ${error.message}`);
        log.info("💡 Running in simulation mode without real LiveKit connection\n");
    }
}

async function runDemo() {
    log.info("🎬 Starting demo scenarios...\n");
    log.info("=".repeat(60));

    // Scenario 1: Question answered from knowledge base
    log.info("\n📞 Scenario 1: Known Question");
    log.info("-".repeat(60));
    await handleCall("caller_1", "What are your hours?");

    await new Promise(resolve => setTimeout(resolve, 1500));

    // Scenario 2: Unknown question - escalate to supervisor
    log.info("\n📞 Scenario 2: Unknown Question - Escalation");
    log.info("-".repeat(60));
    await handleCall("caller_2", "Do you offer eyebrow threading?", "Jane Doe");

    // Simulate supervisor response
    const escalations = escalationManager.getPendingEscalations();
    if (escalations.length > 0 && escalations[0]) {
        log.info("⏳ Waiting for supervisor response...\n");
        simulateSupervisorResponse(escalations[0].id);
    }

    // Wait for supervisor response to process
    await new Promise(resolve => setTimeout(resolve, 4000));

    // Show escalation statistics
    log.info("\n📊 Escalation Statistics:");
    log.info("=".repeat(60));
    const stats = escalationManager.getStats();
    console.log(JSON.stringify(stats, null, 2));

    // Scenario 3: Previously escalated question now answered from KB
    log.info("\n📞 Scenario 3: Previously Unknown Question (Now in KB)");
    log.info("-".repeat(60));
    await handleCall("caller_3", "Do you offer eyebrow threading?", "John Smith");

    await new Promise(resolve => setTimeout(resolve, 1500));

    // Show updated knowledge base
    log.info("\n📚 Updated Knowledge Base:");
    log.info("=".repeat(60));
    kb.printAll();

    // Scenario 4: Incoming phone call demo
    log.info("\n📞 Scenario 4: Incoming Phone Call (Voice AI)");
    log.info("-".repeat(60));

    const phoneCallId = `call_${Date.now()}`;
    const phoneNumber = "+1234567890";

    await voiceAgent.handlePhoneCall(phoneNumber, phoneCallId);
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Simulate voice input
    await voiceAgent.processVoiceInput(phoneCallId, "What services do you offer?");
    await new Promise(resolve => setTimeout(resolve, 1500));

    // Simulate escalation via voice
    await voiceAgent.processVoiceInput(phoneCallId, "Do you do perms?");
    await new Promise(resolve => setTimeout(resolve, 1500));

    // End call
    await voiceAgent.endCall(phoneCallId);

    // Show telephony stats
    log.info("\n📊 Telephony Statistics:");
    log.info("=".repeat(60));
    const callStats = telephonyService.getCallStats();
    const voiceStats = voiceAgent.getStats();
    console.log("Call Stats:", JSON.stringify(callStats, null, 2));
    console.log("Voice AI Stats:", JSON.stringify(voiceStats, null, 2));

    log.info("\n✨ Demo completed successfully!\n");
}

async function main() {
    try {
        await initializeSystem();
        await runDemo();

        log.info("💡 Next Steps:");
        log.info("  1. Set up a real LiveKit server (or use LiveKit Cloud)");
        log.info("  2. Update .env with your LiveKit credentials and phone number");
        log.info("  3. Configure SIP trunk for telephony (optional)");
        log.info("  4. Build a supervisor dashboard to handle escalations");
        log.info("  5. Integrate with your customer communication channels");
        log.info("  6. Add persistent storage for knowledge base updates");
        log.info("  7. Connect OpenAI for voice transcription and TTS\n");

    } catch (error: any) {
        log.error(`❌ System error: ${error.message}`);
        console.error(error);
        process.exit(1);
    }
}

main();
